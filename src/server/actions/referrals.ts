"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { audit, logAccess } from "@/lib/audit";
import { notifyPatient, notifyProfessional } from "@/lib/notify";
import { referralExpiry } from "@/lib/policies";
import { parseSharedItems } from "@/lib/access";
import { fail, type ActionResult } from "@/server/types";
import {
  NEVER_SHAREABLE_SPECIALTIES,
  REFERRAL_READABLE_STATUSES,
  SHARED_ITEM_KINDS,
  SPECIALTY_LABEL,
  type Specialty,
} from "@/lib/enums";

/**
 * Referencia interna / interconsulta (spec §6.2).
 *
 * Orden implementado: el profesional destino **no ve contenido clínico hasta
 * que el paciente autoriza**; antes solo ve nombre, área de origen y motivo.
 */

const createSchema = z.object({
  patientId: z.string().min(1),
  toSpecialty: z.enum([
    "FISIO",
    "NUTRI",
    "PSICO",
    "MEDICINA",
    "ESPECIALIDADES",
    "LABORATORIO",
  ]),
  toProfessionalId: z.string().optional(),
  reason: z.string().min(5, "Escribe el motivo de la referencia."),
  validity: z.enum(["30D", "90D", "UNTIL_DISCHARGE"]),
  items: z
    .array(
      z.object({
        kind: z.enum(SHARED_ITEM_KINDS),
        label: z.string(),
        ids: z.array(z.string()),
      }),
    )
    .min(1, "Elige al menos un elemento para compartir."),
});

export type CreateReferralInput = z.infer<typeof createSchema>;

export async function createReferral(
  input: CreateReferralInput,
): Promise<ActionResult<{ referralId: string }>> {
  const user = await requireUser();
  if (!user.professional) {
    return fail("Solo un profesional puede crear una referencia interna.");
  }

  const parsed = createSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa los datos.");
  }
  const data = parsed.data;

  const fromSpecialty = user.professional.specialty;

  // Regla 4: Psicología nunca forma parte de una referencia, ni como origen
  // de la información compartida ni como contenido.
  if (NEVER_SHAREABLE_SPECIALTIES.includes(fromSpecialty)) {
    return fail(
      "Las notas de Psicología están protegidas y no pueden compartirse por referencia interna.",
    );
  }

  // Debe existir relación de atención con el paciente.
  const relation = await prisma.appointment.findFirst({
    where: { patientId: data.patientId, professionalId: user.professional.id },
    select: { id: true },
  });
  if (!relation) {
    return fail("No tienes una relación de atención con este paciente.");
  }

  const referral = await prisma.referral.create({
    data: {
      patientId: data.patientId,
      fromProfessionalId: user.professional.id,
      fromSpecialty,
      toSpecialty: data.toSpecialty,
      toProfessionalId: data.toProfessionalId ?? null,
      reason: data.reason,
      sharedItems: JSON.stringify(data.items),
      validity: data.validity,
      status: "AWAITING_PATIENT",
    },
  });

  await audit({
    actorId: user.id,
    action: "REFERRAL_CREATED",
    entityType: "Referral",
    entityId: referral.id,
    detail: { toSpecialty: data.toSpecialty, items: data.items.map((i) => i.kind) },
  });

  await notifyPatient(data.patientId, {
    type: "REFERRAL_PENDING",
    title: "Una referencia necesita tu autorización",
    body: `${SPECIALTY_LABEL[fromSpecialty]} quiere compartir información con ${SPECIALTY_LABEL[data.toSpecialty]}.`,
    link: "/app/salud",
    channels: ["INAPP", "PUSH"],
  });

  revalidatePath("/pro");
  revalidatePath("/app/salud");

  return { ok: true, referralId: referral.id };
}

// ------------------------------------------------- Decisión del paciente

export async function decideReferral(
  referralId: string,
  decision: "AUTHORIZE" | "DECLINE",
): Promise<ActionResult<{ message: string }>> {
  const user = await requireUser();
  if (!user.patientId) {
    return fail("Solo el paciente puede autorizar una referencia.");
  }

  const referral = await prisma.referral.findUnique({
    where: { id: referralId },
    include: { fromProfessional: true },
  });
  if (!referral || referral.patientId !== user.patientId) {
    return fail("No encontramos esa referencia.");
  }
  if (!["AWAITING_PATIENT", "DECLINED"].includes(referral.status)) {
    return fail("Esta referencia ya no está pendiente de tu decisión.");
  }

  const now = new Date();

  if (decision === "DECLINE") {
    await prisma.referral.update({
      where: { id: referralId },
      data: { status: "DECLINED", patientDecisionAt: now },
    });
    await audit({
      actorId: user.id,
      action: "REFERRAL_DECLINED",
      entityType: "Referral",
      entityId: referralId,
    });
    // No revalidamos /app/salud: la tarjeta que muestra el resultado vive en
    // esa pantalla y se desmontaría antes de que dé tiempo de leerlo. El
    // componente refresca por su cuenta unos segundos después.
    revalidatePath("/app/privacidad");
    revalidatePath("/pro");
    return {
      ok: true,
      message:
        "Referencia en pausa. Puedes autorizarla después desde Privacidad.",
    };
  }

  const expiresAt = referralExpiry(
    referral.validity as "30D" | "90D" | "UNTIL_DISCHARGE",
    now,
  );

  await prisma.referral.update({
    where: { id: referralId },
    data: { status: "AUTHORIZED", patientDecisionAt: now, expiresAt },
  });

  await prisma.consent.create({
    data: {
      patientId: user.patientId,
      kind: "REFERRAL",
      version: referralId,
    },
  });

  await audit({
    actorId: user.id,
    action: "REFERRAL_AUTHORIZED",
    entityType: "Referral",
    entityId: referralId,
    detail: { expiresAt },
  });

  if (referral.toProfessionalId) {
    await notifyProfessional(referral.toProfessionalId, {
      type: "REFERRAL_AUTHORIZED",
      title: "Referencia autorizada",
      body: `Ya puedes ver la información compartida desde ${SPECIALTY_LABEL[referral.fromSpecialty as Specialty]}.`,
      link: "/pro",
    });
  }
  await notifyProfessional(referral.fromProfessionalId, {
    type: "REFERRAL_AUTHORIZED",
    title: "Tu referencia fue autorizada",
    body: `El paciente autorizó compartir con ${SPECIALTY_LABEL[referral.toSpecialty as Specialty]}.`,
    link: "/pro",
  });

  // Igual que al posponer: /app/salud lo refresca el propio componente para
  // que el mensaje de confirmación alcance a verse.
  revalidatePath("/app/privacidad");
  revalidatePath("/pro");

  return {
    ok: true,
    message: `Autorizado. ${SPECIALTY_LABEL[referral.toSpecialty as Specialty]} ya puede ver la información compartida.`,
  };
}

// ----------------------------------------------- Aceptación del destino

export async function acceptReferral(
  referralId: string,
): Promise<ActionResult<{ message: string }>> {
  const user = await requireUser();
  if (!user.professional) return fail("Solo el profesional destino puede aceptar.");

  const referral = await prisma.referral.findUnique({
    where: { id: referralId },
    include: { patient: true },
  });
  if (!referral) return fail("No encontramos esa referencia.");

  const isTarget =
    referral.toProfessionalId === user.professional.id ||
    (referral.toProfessionalId === null &&
      referral.toSpecialty === user.professional.specialty);
  if (!isTarget) return fail("Esta referencia no está dirigida a ti.");

  if (referral.status !== "AUTHORIZED") {
    return fail(
      "Aún no puedes aceptarla: falta la autorización del paciente.",
    );
  }

  await prisma.referral.update({
    where: { id: referralId },
    data: {
      status: "ACCEPTED",
      acceptedAt: new Date(),
      toProfessionalId: user.professional.id,
    },
  });

  await audit({
    actorId: user.id,
    action: "REFERRAL_ACCEPTED",
    entityType: "Referral",
    entityId: referralId,
  });

  await notifyPatient(referral.patientId, {
    type: "REFERRAL_ACCEPTED",
    title: "Tu referencia fue aceptada",
    body: `${SPECIALTY_LABEL[referral.toSpecialty as Specialty]} te enviará opciones de horario.`,
    link: "/app/citas",
    channels: ["INAPP", "PUSH"],
  });

  revalidatePath("/pro");
  revalidatePath("/app/salud");

  return {
    ok: true,
    message: "Aceptada · el paciente recibió opciones de horario",
  };
}

// ------------------------------------------------------------- Revocar

export async function revokeReferral(
  referralId: string,
): Promise<ActionResult<{ message: string }>> {
  const user = await requireUser();
  const referral = await prisma.referral.findUnique({
    where: { id: referralId },
  });
  if (!referral) return fail("No encontramos esa referencia.");

  const isPatient = user.patientId === referral.patientId;
  const isAuthor = user.professional?.id === referral.fromProfessionalId;
  if (!isPatient && !isAuthor) {
    return fail("No puedes revocar esta referencia.");
  }

  await prisma.referral.update({
    where: { id: referralId },
    data: { status: "REVOKED", revokedAt: new Date() },
  });

  await audit({
    actorId: user.id,
    action: "REFERRAL_REVOKED",
    entityType: "Referral",
    entityId: referralId,
  });

  if (referral.toProfessionalId) {
    await notifyProfessional(referral.toProfessionalId, {
      type: "REFERRAL_REVOKED",
      title: "Acceso revocado",
      body: "El paciente retiró el acceso a la información compartida.",
      link: "/pro",
    });
  }

  revalidatePath("/app/privacidad");
  revalidatePath("/app/salud");
  revalidatePath("/pro");

  return { ok: true, message: "Acceso revocado." };
}

// --------------------------------------------------- Lectura de lo compartido

export type SharedBundle = {
  referralId: string;
  fromSpecialty: Specialty;
  sharedAt: Date;
  expiresAt: Date | null;
  validityDays: number | null;
  items: {
    kind: string;
    label: string;
    entries: { title: string; detail: string }[];
  }[];
};

/**
 * Devuelve el contenido compartido por una referencia y registra el
 * `AccessLog` correspondiente (spec §4.2 regla 5).
 */
export async function getSharedBundle(
  referralId: string,
): Promise<ActionResult<{ bundle: SharedBundle }>> {
  const user = await requireUser();
  if (!user.professional) return fail("Sin acceso.");

  const referral = await prisma.referral.findUnique({
    where: { id: referralId },
  });
  if (!referral) return fail("No encontramos esa referencia.");

  if (referral.toProfessionalId !== user.professional.id) {
    return fail("Esta referencia no está dirigida a ti.");
  }
  if (!REFERRAL_READABLE_STATUSES.includes(referral.status as never)) {
    return fail("El paciente todavía no autoriza esta referencia.");
  }
  if (referral.expiresAt && referral.expiresAt <= new Date()) {
    return fail("La vigencia de esta referencia ya terminó.");
  }

  const specs = parseSharedItems(referral.sharedItems);
  const items: SharedBundle["items"] = [];

  for (const spec of specs) {
    const entries: { title: string; detail: string }[] = [];

    switch (spec.kind) {
      case "DIAGNOSIS":
      case "HISTORY": {
        const records = await prisma.clinicalRecord.findMany({
          where: { id: { in: spec.ids } },
        });
        for (const record of records) {
          if (spec.kind === "DIAGNOSIS") {
            entries.push({
              title: record.diagnosisCode
                ? `Diagnóstico · ${record.diagnosisCode}`
                : "Diagnóstico",
              detail: record.diagnosis ?? "Sin diagnóstico registrado.",
            });
          } else {
            entries.push(
              { title: "Motivo de consulta", detail: record.reason ?? "—" },
              { title: "Antecedentes", detail: record.background ?? "—" },
              { title: "Exploración", detail: record.examination ?? "—" },
            );
          }
        }
        break;
      }
      case "PROGRESS_NOTES": {
        const notes = await prisma.progressNote.findMany({
          where: { id: { in: spec.ids } },
          orderBy: { createdAt: "desc" },
        });
        for (const note of notes) {
          entries.push({
            title: `Nota del ${note.createdAt.toLocaleDateString("es-MX")}${note.painScore !== null ? ` · EVA ${note.painScore}/10` : ""}`,
            detail: `S: ${note.subjective}\nO: ${note.objective}\nA: ${note.assessment}\nP: ${note.plan}`,
          });
        }
        break;
      }
      case "POSTURAL_ASSESSMENT":
      case "PHOTOS":
      case "PRESCRIPTIONS": {
        const docs = await prisma.clinicalDocument.findMany({
          where: { id: { in: spec.ids } },
        });
        for (const doc of docs) {
          entries.push({
            title: doc.title,
            detail: `${doc.mime} · ${doc.issuedAt.toLocaleDateString("es-MX")}`,
          });
        }
        break;
      }
      case "LAB_RESULTS": {
        const studies = await prisma.labStudy.findMany({
          where: { id: { in: spec.ids } },
        });
        for (const study of studies) {
          const values = JSON.parse(study.values) as {
            analyte: string;
            value: string;
            unit: string;
            flag: string;
          }[];
          entries.push({
            title: study.name,
            detail:
              values.length > 0
                ? values
                    .map((v) => `${v.analyte}: ${v.value} ${v.unit} (${v.flag})`)
                    .join("\n")
                : "Sin valores publicados.",
          });
        }
        break;
      }
    }

    items.push({ kind: spec.kind, label: spec.label, entries });
  }

  await logAccess({
    actorId: user.id,
    patientId: referral.patientId,
    referralId: referral.id,
    resourceType: "SHARED_BUNDLE",
    resourceId: referral.id,
  });

  const validityDays =
    referral.validity === "30D" ? 30 : referral.validity === "90D" ? 90 : null;

  return {
    ok: true,
    bundle: {
      referralId: referral.id,
      fromSpecialty: referral.fromSpecialty as Specialty,
      sharedAt: referral.patientDecisionAt ?? referral.createdAt,
      expiresAt: referral.expiresAt,
      validityDays,
      items,
    },
  };
}

/** Vence las referencias cuya vigencia terminó (tarea programada, spec §4.2). */
export async function expireReferrals(now = new Date()): Promise<number> {
  const result = await prisma.referral.updateMany({
    where: {
      status: { in: ["AUTHORIZED", "ACCEPTED", "SCHEDULED"] },
      expiresAt: { not: null, lte: now },
    },
    data: { status: "EXPIRED" },
  });
  return result.count;
}

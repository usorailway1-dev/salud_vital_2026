"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { prisma } from "@/lib/db";
import { requirePatient, requireUser, type SessionUser } from "@/lib/auth";
import { actorOf } from "@/lib/access";
import { audit } from "@/lib/audit";
import { publishAll, type EventChannel } from "@/lib/events";
import { notifyPatient, notifyProfessional } from "@/lib/notify";
import { can } from "@/lib/permissions";
import { LAB_FLAGS, LAB_STAGES, LAB_STAGE_LABEL, type LabStage } from "@/lib/enums";
import { inferLabFlag } from "@/lib/lab-flag";
import { fail, type ActionResult } from "@/server/types";

/**
 * Acciones de Laboratorio (spec §6.5, §9.7, §10 "lab", §11).
 *
 * Las del panel verifican el rol en el servidor con `can()` sobre el área
 * `laboratorio`: el personal de laboratorio ve nombre del paciente, folio,
 * estudio y valores, nunca contenido de otras áreas.
 * Las del paciente exigen `requirePatient()` y comprueban que el estudio sea
 * suyo antes de tocar nada.
 */

// ------------------------------------------------------------ Autorización

async function requireLabWrite(): Promise<SessionUser | { error: string }> {
  const user = await requireUser();
  const allowed = can(actorOf(user), "admin:write", {
    type: "admin",
    area: "laboratorio",
  }).allowed;
  if (!allowed) {
    return {
      error: "Solo el personal de laboratorio puede registrar o publicar estudios.",
    };
  }
  return user;
}

function isDenied(value: unknown): value is { error: string } {
  return typeof value === "object" && value !== null && "error" in value;
}

/** Refresca el panel y la pantalla del paciente tras cada cambio. */
function revalidateLab() {
  revalidatePath("/admin/laboratorio");
  revalidatePath("/app/laboratorio");
  revalidatePath("/app/salud");
  revalidatePath("/app");
}

// -------------------------------------------------- Etapas (spec §6.5)

const studyIdSchema = z.string().min(1);

/**
 * Registrar la toma de muestra: `SAMPLE` → `ANALYSIS` y sello de hora
 * (spec §9.7).
 */
export async function registerLabSample(
  studyId: string,
): Promise<ActionResult<{ stage: LabStage }>> {
  const user = await requireLabWrite();
  if (isDenied(user)) return fail(user.error);
  if (!studyIdSchema.safeParse(studyId).success) {
    return fail("No encontramos el estudio.");
  }

  const study = await prisma.labStudy.findUnique({ where: { id: studyId } });
  if (!study) return fail("No encontramos el estudio.");
  if (study.stage !== "SAMPLE") {
    return fail("Este estudio ya tiene la muestra registrada.");
  }

  const now = new Date();
  await prisma.labStudy.update({
    where: { id: study.id },
    data: { stage: "ANALYSIS", sampleTakenAt: study.sampleTakenAt ?? now },
  });

  await audit({
    actorId: user.id,
    action: "LAB_SAMPLE_REGISTERED",
    entityType: "LabStudy",
    entityId: study.id,
    detail: { stage: "ANALYSIS" },
  });

  revalidateLab();
  return { ok: true, stage: "ANALYSIS" };
}

/**
 * Avance manual entre etapas. Solo se permite la etapa inmediata siguiente:
 * ni saltos ni retrocesos (spec §6.5). `READY` se alcanza únicamente con
 * "Validar y publicar", que es quien avisa al paciente.
 */
export async function advanceLabStage(input: {
  studyId: string;
  toStage: LabStage;
}): Promise<ActionResult<{ stage: LabStage }>> {
  const user = await requireLabWrite();
  if (isDenied(user)) return fail(user.error);

  const parsed = z
    .object({ studyId: studyIdSchema, toStage: z.enum(LAB_STAGES) })
    .safeParse(input);
  if (!parsed.success) return fail("Revisa la etapa que quieres registrar.");

  const study = await prisma.labStudy.findUnique({
    where: { id: parsed.data.studyId },
  });
  if (!study) return fail("No encontramos el estudio.");

  const from = LAB_STAGES.indexOf(study.stage as LabStage);
  const to = LAB_STAGES.indexOf(parsed.data.toStage);

  if (to === from) return fail("El estudio ya está en esa etapa.");
  if (to < from) {
    return fail("Un estudio no puede regresar a una etapa anterior.");
  }
  if (to > from + 1) {
    return fail(
      `Antes hay que pasar por ${LAB_STAGE_LABEL[LAB_STAGES[from + 1]]}.`,
    );
  }
  if (parsed.data.toStage === "READY") {
    return fail("Para marcarlo como listo usa “Validar y publicar”.");
  }

  await prisma.labStudy.update({
    where: { id: study.id },
    data: {
      stage: parsed.data.toStage,
      // Si la muestra se registra junto con el avance, sellamos la hora.
      sampleTakenAt:
        parsed.data.toStage === "ANALYSIS" && !study.sampleTakenAt
          ? new Date()
          : study.sampleTakenAt,
    },
  });

  await audit({
    actorId: user.id,
    action: "LAB_STAGE_ADVANCED",
    entityType: "LabStudy",
    entityId: study.id,
    detail: { from: study.stage, to: parsed.data.toStage },
  });

  revalidateLab();
  return { ok: true, stage: parsed.data.toStage };
}

// --------------------------------------------- Captura de valores (§9.7)

const valuesSchema = z.object({
  studyId: studyIdSchema,
  values: z
    .array(
      z.object({
        analyte: z.string().trim().min(1, "Falta el analito").max(80),
        value: z.string().trim().min(1, "Falta el valor").max(40),
        unit: z.string().trim().max(24).default(""),
        refRange: z.string().trim().max(40).default(""),
        /** Si no viene, se deduce del rango de referencia. */
        flag: z.enum(LAB_FLAGS).optional(),
      }),
    )
    .min(1, "Captura al menos un analito")
    .max(60),
});

export type LabValueInput = z.input<typeof valuesSchema>["values"][number];

/**
 * Guarda los valores del estudio. La bandera se vuelve a deducir en el
 * servidor cuando el rango es numérico y quien captura no la corrigió.
 */
export async function saveLabValues(input: {
  studyId: string;
  values: LabValueInput[];
}): Promise<ActionResult<{ count: number }>> {
  const user = await requireLabWrite();
  if (isDenied(user)) return fail(user.error);

  const parsed = valuesSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa los valores capturados.");
  }

  const study = await prisma.labStudy.findUnique({
    where: { id: parsed.data.studyId },
  });
  if (!study) return fail("No encontramos el estudio.");
  if (study.stage === "SAMPLE") {
    return fail("Primero registra la toma de muestra.");
  }
  if (study.stage === "READY") {
    return fail(
      "Este estudio ya se publicó. Para corregirlo hay que emitir uno nuevo.",
    );
  }

  const values = parsed.data.values.map((row) => ({
    analyte: row.analyte,
    value: row.value,
    unit: row.unit,
    refRange: row.refRange,
    flag: row.flag ?? inferLabFlag(row.value, row.refRange) ?? "NORMAL",
  }));

  await prisma.labStudy.update({
    where: { id: study.id },
    data: { values: JSON.stringify(values) },
  });

  await audit({
    actorId: user.id,
    action: "LAB_VALUES_RECORDED",
    entityType: "LabStudy",
    entityId: study.id,
    detail: { analytes: values.length },
  });

  revalidateLab();
  return { ok: true, count: values.length };
}

// ------------------------------------------- Validar y publicar (§9.7, §11)

/**
 * Pasa el estudio a `READY`, fija `validatedAt`, avisa al paciente (si tiene
 * el aviso activo) y al médico solicitante, y publica `lab:ready` para que la
 * pantalla del paciente reaccione en vivo.
 */
export async function publishLabStudy(
  studyId: string,
): Promise<ActionResult<{ notified: boolean }>> {
  const user = await requireLabWrite();
  if (isDenied(user)) return fail(user.error);
  if (!studyIdSchema.safeParse(studyId).success) {
    return fail("No encontramos el estudio.");
  }

  const study = await prisma.labStudy.findUnique({
    where: { id: studyId },
    include: { patient: { select: { id: true, folio: true } } },
  });
  if (!study) return fail("No encontramos el estudio.");
  if (study.stage === "READY") return fail("Este estudio ya está publicado.");
  if (study.stage !== "VALIDATION") {
    return fail("Solo se publican los estudios que están en validación.");
  }

  let values: unknown = [];
  try {
    values = JSON.parse(study.values);
  } catch {
    values = [];
  }
  if (!Array.isArray(values) || values.length === 0) {
    return fail("Captura los valores antes de validar y publicar.");
  }

  const now = new Date();
  await prisma.labStudy.update({
    where: { id: study.id },
    data: { stage: "READY", validatedAt: now },
  });

  await audit({
    actorId: user.id,
    action: "LAB_RESULT_PUBLISHED",
    entityType: "LabStudy",
    entityId: study.id,
    detail: { source: "panel", analytes: values.length },
  });

  if (study.notifyPatient) {
    await notifyPatient(study.patientId, {
      type: "LAB_READY",
      title: "Tus resultados están listos",
      body: `${study.name}, ya disponible en Laboratorio.`,
      link: "/app/laboratorio",
      channels: ["INAPP", "PUSH", "EMAIL"],
      externalBody:
        "Ya tienes un resultado de laboratorio disponible en tu app de Salud Vital.",
    });
  }

  // El médico solicitante siempre se entera (spec §11).
  if (study.orderedById) {
    await notifyProfessional(study.orderedById, {
      type: "LAB_READY",
      title: "Resultado validado",
      body: `${study.name} · expediente ${study.patient.folio}`,
      link: "/pro",
      channels: ["INAPP", "PUSH"],
    });
  }

  const channels: EventChannel[] = [`patient:${study.patientId}`, "ops"];
  if (study.orderedById) channels.push(`professional:${study.orderedById}`);
  publishAll(channels, { type: "lab:ready", studyId: study.id });

  // La actividad de Operación no lleva datos clínicos (spec §9.1).
  publishAll(["ops"], {
    type: "ops:activity",
    label: "Resultado de laboratorio publicado",
    detail: `Expediente ${study.patient.folio}`,
    tone: "green",
  });

  revalidateLab();
  revalidatePath("/pro");
  return { ok: true, notified: study.notifyPatient };
}

// ------------------------------------------------ Acciones del paciente

/** Switch "Avisarme cuando esté listo" (spec §7.10). */
export async function setLabNotify(input: {
  studyId: string;
  notify: boolean;
}): Promise<ActionResult<{ notify: boolean }>> {
  const { patientId } = await requirePatient();

  const parsed = z
    .object({ studyId: studyIdSchema, notify: z.boolean() })
    .safeParse(input);
  if (!parsed.success) return fail("No pudimos cambiar el aviso.");

  // El paciente solo toca sus estudios.
  const study = await prisma.labStudy.findFirst({
    where: { id: parsed.data.studyId, patientId },
    select: { id: true },
  });
  if (!study) return fail("No encontramos ese estudio en tu expediente.");

  await prisma.labStudy.update({
    where: { id: study.id },
    data: { notifyPatient: parsed.data.notify },
  });

  revalidatePath("/app/laboratorio");
  return { ok: true, notify: parsed.data.notify };
}

/**
 * Marca el resultado como visto al desplegar el resumen, igual que hace la
 * descarga del PDF: así desaparecen el badge NUEVO y el banner (spec §6.5).
 */
export async function markLabStudySeen(
  studyId: string,
): Promise<ActionResult> {
  const { patientId } = await requirePatient();
  if (!studyIdSchema.safeParse(studyId).success) {
    return fail("No encontramos ese estudio.");
  }

  const study = await prisma.labStudy.findFirst({
    where: { id: studyId, patientId, stage: "READY" },
    select: { id: true, seenByPatientAt: true },
  });
  if (!study) return fail("No encontramos ese estudio en tu expediente.");

  if (!study.seenByPatientAt) {
    await prisma.labStudy.update({
      where: { id: study.id },
      data: { seenByPatientAt: new Date() },
    });
    revalidatePath("/app/laboratorio");
    revalidatePath("/app/salud");
  }

  return { ok: true };
}

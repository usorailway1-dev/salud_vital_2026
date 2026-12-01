"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { prisma } from "@/lib/db";
import { requirePatient, requireUser } from "@/lib/auth";
import { assertClinicalAccess } from "@/lib/access";
import { audit } from "@/lib/audit";
import { notifyPatient, notifyProfessional } from "@/lib/notify";
import { clinicWallTime, dayKey, dayMonth } from "@/lib/format";
import {
  THERAPY_RESOURCE_TYPES,
  type TherapyResourceType,
} from "@/lib/enums";
import { fail, type ActionResult } from "@/server/types";
import { getPsicoInbox, getTherapistName } from "@/server/queries/psicologia";
import type { PsicoInbox } from "@/server/queries/psicologia";

/**
 * Acciones de Psicología (spec §7.7, §8.2).
 *
 * Privacidad (spec §4.2 regla 4): nada de lo que se escribe aquí —ánimo,
 * recursos y respuestas del paciente— puede salir del área. Por eso:
 * - las acciones del paciente solo tocan filas que cuelgan de **su** expediente
 *   de Psicología;
 * - las del profesional pasan siempre por `assertClinicalAccess` con
 *   `specialty: "PSICO"`, que exige ser psicólogo con relación de atención y
 *   bloquea cualquier acceso por referencia.
 */

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "No pudimos completar la acción. Intenta de nuevo.";
}

/** Refresca la pantalla del paciente y, si aplica, el expediente. */
function revalidatePatient(patientId?: string) {
  revalidatePath("/app/salud/psicologia");
  revalidatePath("/app/salud");
  revalidatePath("/app");
  if (patientId) revalidatePath(`/pro/pacientes/${patientId}`);
}

// ------------------------------------------------------- Ánimo (§7.7)

const moodSchema = z.object({
  level: z.number().int().min(0).max(4),
});

/**
 * Registro de ánimo del día. Un registro por día y editable: el índice único
 * `(patientId, day)` del modelo hace que volver a elegir una cara sustituya
 * el valor en lugar de acumular filas.
 */
export async function logMood(
  input: z.input<typeof moodSchema>,
): Promise<ActionResult<{ message: string; level: number }>> {
  const parsed = moodSchema.safeParse(input);
  if (!parsed.success) return fail("Elige cómo te sientes hoy.");
  const { level } = parsed.data;

  try {
    const { patientId } = await requirePatient();
    const day = dayKey(new Date());

    await prisma.moodLog.upsert({
      where: { patientId_day: { patientId, day } },
      create: { patientId, day, level },
      update: { level },
    });

    const therapist = await getTherapistName(patientId);

    revalidatePatient(patientId);

    return {
      ok: true,
      level,
      message: `Registrado. ${therapist ?? "Tu psicóloga"} podrá ver tu tendencia antes de la sesión.`,
    };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

// ------------------------------------------------ Recursos del paciente

/** Recurso del buzón del paciente de la sesión, o `null` si no es suyo. */
async function ownResource(resourceId: string) {
  const { patientId } = await requirePatient();
  const resource = await prisma.therapyResource.findFirst({
    where: { id: resourceId, record: { patientId, specialty: "PSICO" } },
  });
  return resource ? { patientId, resource } : null;
}

/** Abrir un recurso lo marca como leído (spec §7.7). */
export async function openResource(
  resourceId: string,
): Promise<ActionResult<{ alreadyRead: boolean }>> {
  try {
    const found = await ownResource(resourceId);
    if (!found) return fail("No encontramos ese recurso en tu buzón.");
    if (found.resource.readAt) return { ok: true, alreadyRead: true };

    await prisma.therapyResource.update({
      where: { id: resourceId },
      data: { readAt: new Date() },
    });

    revalidatePatient();
    return { ok: true, alreadyRead: false };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

const completeSchema = z.object({
  resourceId: z.string().min(1),
  response: z.string().max(4000).optional(),
});

const COMPLETED_MESSAGE: Record<TherapyResourceType, string> = {
  REFLECTION: "Listo. Marcamos esta reflexión como trabajada.",
  EXERCISE: "¡Bien hecho! Registramos tu práctica.",
  ACTIVITY: "Actividad marcada como completada.",
  PDF: "Listo. Marcamos este recurso como revisado.",
};

/**
 * "Lo practiqué" y "Marcar como completada" (spec §7.7).
 * La respuesta del paciente solo la verá su psicóloga.
 */
export async function completeResource(
  input: z.input<typeof completeSchema>,
): Promise<ActionResult<{ message: string }>> {
  const parsed = completeSchema.safeParse(input);
  if (!parsed.success) return fail("Revisa tu respuesta.");
  const data = parsed.data;

  try {
    const found = await ownResource(data.resourceId);
    if (!found) return fail("No encontramos ese recurso en tu buzón.");
    const { resource, patientId } = found;

    const response = data.response?.trim();
    const now = new Date();

    await prisma.therapyResource.update({
      where: { id: resource.id },
      data: {
        completedAt: now,
        readAt: resource.readAt ?? now,
        patientResponse: response ? response : resource.patientResponse,
      },
    });

    // La psicóloga necesita saber que hay algo nuevo que leer. El aviso es
    // interno y sin contenido clínico.
    if (response && !resource.completedAt) {
      const appointment = await prisma.appointment.findFirst({
        where: {
          patientId,
          service: { specialty: "PSICO" },
          status: { not: "CANCELLED" },
        },
        orderBy: { startsAt: "desc" },
        select: { professionalId: true },
      });
      const patient = await prisma.patient.findUnique({
        where: { id: patientId },
        select: { user: { select: { name: true } } },
      });

      if (appointment) {
        await notifyProfessional(appointment.professionalId, {
          type: "THERAPY_RESOURCE",
          title: "Respuesta en el buzón",
          body: `${patient?.user.name.split(" ")[0] ?? "Tu paciente"} completó una actividad.`,
          link: `/pro/pacientes/${patientId}`,
          channels: ["INAPP"],
        });
      }
    }

    revalidatePatient(patientId);

    return {
      ok: true,
      message: COMPLETED_MESSAGE[resource.type as TherapyResourceType],
    };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

const favoriteSchema = z.object({
  resourceId: z.string().min(1),
  favorite: z.boolean(),
});

/** "Guardar en favoritos" de las reflexiones (spec §7.7). */
export async function setResourceFavorite(
  input: z.input<typeof favoriteSchema>,
): Promise<ActionResult<{ message: string; favorite: boolean }>> {
  const parsed = favoriteSchema.safeParse(input);
  if (!parsed.success) return fail("No pudimos guardar el recurso.");
  const data = parsed.data;

  try {
    const found = await ownResource(data.resourceId);
    if (!found) return fail("No encontramos ese recurso en tu buzón.");

    await prisma.therapyResource.update({
      where: { id: found.resource.id },
      data: {
        favorite: data.favorite,
        readAt: found.resource.readAt ?? new Date(),
      },
    });

    revalidatePatient();

    return {
      ok: true,
      favorite: data.favorite,
      message: data.favorite
        ? "Guardada en favoritos."
        : "Quitada de favoritos.",
    };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

// -------------------------------------------- Buzón del profesional (§8.2)

/** Psicóloga con relación de atención sobre este paciente, o error legible. */
async function requireTherapist(patientId: string) {
  const user = await requireUser();
  if (!user.professional || user.professional.specialty !== "PSICO") {
    throw new Error("El buzón de Psicología es del área de Psicología.");
  }
  await assertClinicalAccess(user, "clinical:write", {
    patientId,
    specialty: "PSICO",
  });
  return { user, professional: user.professional };
}

/** Carga del buzón para la pestaña del expediente. Solo lectura. */
export async function loadPsicoInbox(
  patientId: string,
): Promise<ActionResult<{ inbox: PsicoInbox }>> {
  try {
    const user = await requireUser();
    if (!user.professional || user.professional.specialty !== "PSICO") {
      return fail("El buzón de Psicología es del área de Psicología.");
    }
    await assertClinicalAccess(user, "clinical:read", {
      patientId,
      specialty: "PSICO",
    });

    return { ok: true, inbox: await getPsicoInbox(patientId) };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

const sendSchema = z.object({
  patientId: z.string().min(1),
  type: z.enum(THERAPY_RESOURCE_TYPES),
  title: z.string().trim().min(3, "Ponle un título al recurso."),
  body: z.string().trim().min(5, "Escribe el contenido del recurso."),
  /** "YYYY-MM-DD" de la fecha de entrega, solo para actividades. */
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Elige una fecha de entrega válida.")
    .optional()
    .or(z.literal("")),
  fileKey: z.string().optional().or(z.literal("")),
  /** Adjunta la guía interactiva de respiración 4-7-8. */
  breathing: z.boolean().optional(),
});

export type SendTherapyResourceInput = z.input<typeof sendSchema>;

const NOTIFICATION_TITLE: Record<TherapyResourceType, string> = {
  REFLECTION: "Nueva reflexión de tu terapeuta",
  EXERCISE: "Nuevo ejercicio de tu terapeuta",
  ACTIVITY: "Nueva actividad de tu terapeuta",
  PDF: "Nuevo recurso de tu terapeuta",
};

/**
 * Envía una reflexión, un ejercicio, una actividad con fecha de entrega o un
 * recurso en PDF al buzón del paciente, y lo notifica (spec §8.2, §11).
 */
export async function sendTherapyResource(
  input: SendTherapyResourceInput,
): Promise<ActionResult<{ message: string }>> {
  const parsed = sendSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa el recurso.");
  }
  const data = parsed.data;

  if (data.type === "ACTIVITY" && !data.dueDate) {
    return fail("Elige la fecha de entrega de la actividad.");
  }
  if (data.type === "PDF" && !data.fileKey) {
    return fail("Sube el PDF que quieres enviar.");
  }

  try {
    const { user } = await requireTherapist(data.patientId);

    const record =
      (await prisma.clinicalRecord.findUnique({
        where: {
          patientId_specialty: {
            patientId: data.patientId,
            specialty: "PSICO",
          },
        },
        select: { id: true },
      })) ??
      (await prisma.clinicalRecord.create({
        data: { patientId: data.patientId, specialty: "PSICO" },
        select: { id: true },
      }));

    let dueAt: Date | null = null;
    if (data.dueDate) {
      const [year, month, day] = data.dueDate.split("-").map(Number);
      // Mediodía de la clínica: una fecha de entrega no necesita hora exacta
      // y así no cambia de día según la zona horaria del navegador.
      dueAt = clinicWallTime(year, month, day, 12, 0);
    }

    const resource = await prisma.therapyResource.create({
      data: {
        recordId: record.id,
        type: data.type,
        title: data.title,
        body: data.body,
        fileKey: data.fileKey || null,
        dueAt,
        interactive:
          data.type === "EXERCISE" && data.breathing ? "BREATHING_478" : null,
      },
    });

    // La bitácora registra el envío, nunca el contenido.
    await audit({
      actorId: user.id,
      action: "THERAPY_RESOURCE_SENT",
      entityType: "TherapyResource",
      entityId: resource.id,
      detail: { type: data.type, hasDueDate: Boolean(dueAt) },
    });

    await notifyPatient(data.patientId, {
      type: "THERAPY_RESOURCE",
      title: NOTIFICATION_TITLE[data.type],
      body: data.title,
      link: "/app/salud/psicologia",
      channels: ["INAPP", "PUSH"],
    });

    const patient = await prisma.patient.findUnique({
      where: { id: data.patientId },
      select: { user: { select: { name: true } } },
    });
    const firstName = patient?.user.name.split(" ")[0] ?? "El paciente";

    revalidatePatient(data.patientId);

    return {
      ok: true,
      message: dueAt
        ? `Enviado · ${firstName} la verá en su buzón, con entrega el ${dayMonth(dueAt)}`
        : `Enviado · ${firstName} lo verá en su buzón de Psicología`,
    };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

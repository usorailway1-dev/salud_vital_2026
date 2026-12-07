"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { assertClinicalAccess, checkClinicalAccess } from "@/lib/access";
import { audit } from "@/lib/audit";
import { clinicalSignature } from "@/lib/crypto";
import { notifyPatient } from "@/lib/notify";
import { prescriptionValidUntil } from "@/lib/policies";
import { publishAll } from "@/lib/events";
import { buildKey, storage, validateUpload } from "@/lib/storage";
import { dayKey, startOfDay } from "@/lib/format";
import { DOCUMENT_KINDS, type Specialty } from "@/lib/enums";
import { fail, type ActionResult } from "@/server/types";
import { getSettings } from "@/server/queries/settings";
import { searchPatients, type PatientHit } from "@/server/queries/pro";

/**
 * Acciones del expediente clínico (spec §8.2, §10, §13).
 *
 * Reglas que se aplican en **todas** ellas:
 * - El profesional solo escribe en el expediente de su propia especialidad y
 *   solo si tiene relación de atención (`assertClinicalAccess`).
 * - Las notas firmadas son inmutables: únicamente admiten adenda (NOM-004).
 * - Toda acción sensible deja `AuditLog`.
 */

// ------------------------------------------------------------- Utilidades

type Ctx = {
  user: Awaited<ReturnType<typeof requireUser>>;
  specialty: Specialty;
  recordId: string;
};

/**
 * Resuelve el expediente propio del profesional para ese paciente,
 * tras comprobar el permiso de escritura.
 */
async function ownRecord(
  patientId: string,
  action: "clinical:write" | "clinical:sign" = "clinical:write",
): Promise<Ctx> {
  const user = await requireUser();
  if (!user.professional) {
    throw new Error("Esta acción es para profesionales de la salud.");
  }
  const specialty = user.professional.specialty;

  await assertClinicalAccess(user, action, { patientId, specialty });

  const record =
    (await prisma.clinicalRecord.findUnique({
      where: { patientId_specialty: { patientId, specialty } },
      select: { id: true },
    })) ??
    (await prisma.clinicalRecord.create({
      data: { patientId, specialty },
      select: { id: true },
    }));

  return { user, specialty, recordId: record.id };
}

function revalidateRecord(patientId: string) {
  revalidatePath(`/pro/pacientes/${patientId}`);
  revalidatePath("/pro");
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "No pudimos completar la acción. Intenta de nuevo.";
}

// ------------------------------------------------------------- Buscador

/** Buscador de la agenda: solo pacientes con relación de atención. */
export async function searchMyPatients(
  query: string,
): Promise<ActionResult<{ hits: PatientHit[] }>> {
  try {
    const user = await requireUser();
    if (!user.professional) return fail("Esta búsqueda es para profesionales.");
    return { ok: true, hits: await searchPatients(user, query) };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

// -------------------------------------------------------- Historia clínica

const historySchema = z.object({
  patientId: z.string().min(1),
  reason: z.string().max(4000).default(""),
  background: z.string().max(4000).default(""),
  examination: z.string().max(4000).default(""),
  diagnosis: z.string().max(4000).default(""),
  plan: z.string().max(4000).default(""),
  diagnosisCode: z.string().max(16).default(""),
});

export type UpdateHistoryInput = z.input<typeof historySchema>;

/** Guarda la historia clínica y archiva la versión anterior (spec §8.2). */
export async function updateHistory(
  input: UpdateHistoryInput,
): Promise<ActionResult<{ message: string }>> {
  const parsed = historySchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa los datos.");
  }
  const data = parsed.data;

  try {
    const { user, recordId } = await ownRecord(data.patientId);

    const previous = await prisma.clinicalRecord.findUnique({
      where: { id: recordId },
    });

    // Historial de versiones: guardamos el estado previo antes de pisarlo.
    if (previous) {
      await prisma.recordVersion.create({
        data: {
          recordId,
          authorId: user.id,
          snapshot: JSON.stringify({
            reason: previous.reason,
            background: previous.background,
            examination: previous.examination,
            diagnosis: previous.diagnosis,
            plan: previous.plan,
            diagnosisCode: previous.diagnosisCode,
          }),
        },
      });
    }

    await prisma.clinicalRecord.update({
      where: { id: recordId },
      data: {
        reason: data.reason || null,
        background: data.background || null,
        examination: data.examination || null,
        diagnosis: data.diagnosis || null,
        plan: data.plan || null,
        diagnosisCode: data.diagnosisCode || null,
      },
    });

    await audit({
      actorId: user.id,
      action: "RECORD_HISTORY_UPDATED",
      entityType: "ClinicalRecord",
      entityId: recordId,
    });

    revalidateRecord(data.patientId);
    return { ok: true, message: "Historia clínica guardada." };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

// ---------------------------------------------------- Notas de evolución

const noteSchema = z.object({
  patientId: z.string().min(1),
  appointmentId: z.string().optional(),
  subjective: z.string().min(1, "Escribe el apartado S (subjetivo)."),
  objective: z.string().min(1, "Escribe el apartado O (objetivo)."),
  assessment: z.string().min(1, "Escribe el apartado A (análisis)."),
  plan: z.string().min(1, "Escribe el apartado P (plan)."),
  painScore: z.number().int().min(0).max(10).nullable().default(null),
});

export type CreateNoteInput = z.input<typeof noteSchema>;

/**
 * Crea la nota SOAP y la firma (hash SHA-256 + autor + sello de tiempo).
 * A partir de la firma la nota es inmutable: solo admite adendas.
 */
export async function createProgressNote(
  input: CreateNoteInput,
): Promise<ActionResult<{ message: string; noteId: string }>> {
  const parsed = noteSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa la nota.");
  }
  const data = parsed.data;

  try {
    const { user, recordId } = await ownRecord(data.patientId, "clinical:sign");

    const signedAt = new Date();
    const content = `${data.subjective}|${data.objective}|${data.assessment}|${data.plan}|${data.painScore ?? ""}`;
    const signatureHash = clinicalSignature({
      content,
      authorId: user.id,
      signedAt,
    });

    const note = await prisma.progressNote.create({
      data: {
        recordId,
        appointmentId: data.appointmentId ?? null,
        authorId: user.id,
        subjective: data.subjective,
        objective: data.objective,
        assessment: data.assessment,
        plan: data.plan,
        painScore: data.painScore,
        signedAt,
        signatureHash,
      },
    });

    // La EVA alimenta la gráfica de dolor del paciente (spec §7.1, §8.2).
    if (data.painScore !== null) {
      const today = startOfDay(signedAt);
      const existing = await prisma.wellbeingLog.findFirst({
        where: {
          patientId: data.patientId,
          metric: "PAIN_EVA",
          date: { gte: today },
        },
      });
      if (existing) {
        await prisma.wellbeingLog.update({
          where: { id: existing.id },
          data: { value: data.painScore },
        });
      } else {
        await prisma.wellbeingLog.create({
          data: {
            patientId: data.patientId,
            metric: "PAIN_EVA",
            date: signedAt,
            value: data.painScore,
          },
        });
      }
    }

    await audit({
      actorId: user.id,
      action: "PROGRESS_NOTE_SIGNED",
      entityType: "ProgressNote",
      entityId: note.id,
      detail: { signatureHash },
    });

    revalidateRecord(data.patientId);
    revalidatePath("/app/salud");

    return { ok: true, message: "Nota firmada y guardada.", noteId: note.id };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

const addendumSchema = z.object({
  noteId: z.string().min(1),
  body: z.string().min(5, "Escribe el contenido de la adenda."),
});

/** Corrección de una nota firmada: adenda con autor y fecha (NOM-004). */
export async function addNoteAddendum(
  input: z.input<typeof addendumSchema>,
): Promise<ActionResult<{ message: string }>> {
  const parsed = addendumSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa la adenda.");
  }

  try {
    const user = await requireUser();
    if (!user.professional) return fail("Esta acción es para profesionales.");

    const note = await prisma.progressNote.findUnique({
      where: { id: parsed.data.noteId },
      include: { record: { select: { patientId: true, specialty: true } } },
    });
    if (!note) return fail("No encontramos la nota.");

    await assertClinicalAccess(user, "clinical:write", {
      patientId: note.record.patientId,
      specialty: note.record.specialty as Specialty,
    });

    await prisma.noteAddendum.create({
      data: { noteId: note.id, authorId: user.id, body: parsed.data.body },
    });

    await audit({
      actorId: user.id,
      action: "NOTE_ADDENDUM_ADDED",
      entityType: "ProgressNote",
      entityId: note.id,
    });

    revalidateRecord(note.record.patientId);
    return { ok: true, message: "Adenda agregada a la nota." };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

// --------------------------------------------------- Documentos y fotos

/**
 * Subida real de documentos y fotos (spec §8.2).
 * Acepta varios archivos; valida tipo y tamaño en el servidor.
 */
export async function uploadDocuments(
  formData: FormData,
): Promise<ActionResult<{ message: string; uploaded: number }>> {
  const patientId = String(formData.get("patientId") ?? "");
  const kindRaw = String(formData.get("kind") ?? "CLINICAL_DOC");
  const visibleToPatient = formData.get("visibleToPatient") === "true";
  const titleBase = String(formData.get("title") ?? "").trim();

  if (!patientId) return fail("Falta el paciente.");
  const kind = (DOCUMENT_KINDS as readonly string[]).includes(kindRaw)
    ? kindRaw
    : "CLINICAL_DOC";

  const files = formData
    .getAll("files")
    .filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return fail("Elige al menos un archivo.");

  try {
    const { user, recordId } = await ownRecord(patientId);

    let uploaded = 0;
    for (const file of files) {
      const check = validateUpload({ size: file.size, type: file.type });
      if (!check.ok) return fail(`${file.name}: ${check.error}`);

      const key = buildKey({
        scope: "expediente",
        ownerId: patientId,
        filename: file.name,
      });
      await storage.put(
        key,
        Buffer.from(await file.arrayBuffer()),
        file.type,
      );

      await prisma.clinicalDocument.create({
        data: {
          recordId,
          kind: file.type.startsWith("image/") && kind === "CLINICAL_DOC" ? "PHOTO" : kind,
          title: titleBase && files.length === 1 ? titleBase : file.name,
          fileKey: key,
          mime: file.type,
          sizeBytes: file.size,
          uploadedBy: user.id,
          visibleToPatient,
        },
      });
      uploaded++;
    }

    await audit({
      actorId: user.id,
      action: "CLINICAL_DOCUMENTS_UPLOADED",
      entityType: "ClinicalRecord",
      entityId: recordId,
      detail: { uploaded, kind },
    });

    if (visibleToPatient) {
      await notifyPatient(patientId, {
        type: "DOCUMENT_SHARED",
        title: "Nuevo documento en tu expediente",
        body: `Tu profesional agregó ${uploaded === 1 ? "un documento" : `${uploaded} documentos`}.`,
        link: "/app/salud",
        channels: ["INAPP", "PUSH"],
      });
    }

    revalidateRecord(patientId);
    return {
      ok: true,
      uploaded,
      message:
        uploaded === 1
          ? "Archivo agregado al expediente."
          : `${uploaded} archivos agregados al expediente.`,
    };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

export async function setDocumentVisibility(
  documentId: string,
  visibleToPatient: boolean,
): Promise<ActionResult<{ message: string }>> {
  try {
    const user = await requireUser();
    if (!user.professional) return fail("Esta acción es para profesionales.");

    const doc = await prisma.clinicalDocument.findUnique({
      where: { id: documentId },
      include: { record: { select: { patientId: true, specialty: true } } },
    });
    if (!doc) return fail("No encontramos el documento.");

    await assertClinicalAccess(user, "clinical:write", {
      patientId: doc.record.patientId,
      specialty: doc.record.specialty as Specialty,
    });

    await prisma.clinicalDocument.update({
      where: { id: documentId },
      data: { visibleToPatient },
    });

    await audit({
      actorId: user.id,
      action: "DOCUMENT_VISIBILITY_CHANGED",
      entityType: "ClinicalDocument",
      entityId: documentId,
      detail: { visibleToPatient },
    });

    revalidateRecord(doc.record.patientId);
    return {
      ok: true,
      message: visibleToPatient
        ? "Visible para el paciente."
        : "Oculto para el paciente.",
    };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

// ------------------------------------------------------------ Indicaciones

const instructionSchema = z.object({
  patientId: z.string().min(1),
  rows: z
    .array(
      z.object({
        indication: z.string().min(1, "Escribe la indicación."),
        frequency: z.string().min(1, "Escribe la frecuencia o duración."),
      }),
    )
    .min(1, "Agrega al menos una indicación."),
  observations: z.string().max(2000).optional(),
});

export type IssueInstructionsInput = z.input<typeof instructionSchema>;

/** Emite las indicaciones y las envía a la app del paciente (spec §8.2). */
export async function issueInstructions(
  input: IssueInstructionsInput,
): Promise<ActionResult<{ message: string; instructionId: string }>> {
  const parsed = instructionSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa las indicaciones.");
  }
  const data = parsed.data;

  try {
    const { user, recordId } = await ownRecord(data.patientId);

    const instruction = await prisma.instruction.create({
      data: {
        recordId,
        rows: JSON.stringify(data.rows),
        observations: data.observations?.trim() || null,
        sentAt: new Date(),
      },
    });

    const patient = await prisma.patient.findUnique({
      where: { id: data.patientId },
      select: { user: { select: { name: true } } },
    });
    const firstName = patient?.user.name.split(" ")[0] ?? "El paciente";

    await audit({
      actorId: user.id,
      action: "INSTRUCTIONS_ISSUED",
      entityType: "Instruction",
      entityId: instruction.id,
      detail: { rows: data.rows.length },
    });

    await notifyPatient(data.patientId, {
      type: "INSTRUCTIONS_NEW",
      title: "Nuevas indicaciones",
      body: "Tu profesional te envió indicaciones de cuidado.",
      link: "/app/salud/medicina",
      channels: ["INAPP", "PUSH"],
    });

    revalidateRecord(data.patientId);
    revalidatePath("/app");
    revalidatePath("/app/salud");

    return {
      ok: true,
      instructionId: instruction.id,
      message: `Enviado · ${firstName} lo verá en Medicina y especialidades`,
    };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

// ----------------------------------------------------------------- Recetas

const prescriptionSchema = z.object({
  patientId: z.string().min(1),
  items: z
    .array(
      z.object({
        drug: z.string().min(1, "Escribe el medicamento."),
        dose: z.string().min(1, "Escribe la dosis."),
        frequency: z.string().min(1, "Escribe la frecuencia."),
        duration: z.string().min(1, "Escribe la duración."),
        notes: z.string().optional(),
      }),
    )
    .min(1, "Agrega al menos un medicamento."),
  indications: z.string().max(2000).optional(),
});

export type IssuePrescriptionInput = z.input<typeof prescriptionSchema>;

/** Receta con vigencia de 30 días y firma electrónica interna (spec §13). */
export async function issuePrescription(
  input: IssuePrescriptionInput,
): Promise<ActionResult<{ message: string; prescriptionId: string }>> {
  const parsed = prescriptionSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa la receta.");
  }
  const data = parsed.data;

  try {
    const user = await requireUser();
    if (!user.professional) return fail("Esta acción es para profesionales.");
    if (!["MEDICINA", "ESPECIALIDADES"].includes(user.professional.specialty)) {
      return fail("Solo Medicina y Especialidades pueden emitir recetas.");
    }

    const { recordId } = await ownRecord(data.patientId, "clinical:sign");

    const issuedAt = new Date();
    const itemsJson = JSON.stringify(data.items);
    const { prescriptionValidDays } = await getSettings();

    const prescription = await prisma.prescription.create({
      data: {
        recordId,
        professionalId: user.professional.id,
        items: itemsJson,
        indications: data.indications?.trim() || null,
        issuedAt,
        validUntil: prescriptionValidUntil(issuedAt, prescriptionValidDays),
        signatureHash: clinicalSignature({
          content: itemsJson,
          authorId: user.id,
          signedAt: issuedAt,
        }),
      },
    });

    await audit({
      actorId: user.id,
      action: "PRESCRIPTION_ISSUED",
      entityType: "Prescription",
      entityId: prescription.id,
      detail: { items: data.items.length },
    });

    await notifyPatient(data.patientId, {
      type: "PRESCRIPTION_NEW",
      title: "Nueva receta disponible",
      body: `${data.items.length} ${data.items.length === 1 ? "medicamento" : "medicamentos"} · válida 30 días`,
      link: "/app/salud/medicina",
      channels: ["INAPP", "PUSH"],
    });

    revalidateRecord(data.patientId);
    revalidatePath("/app/salud");

    return {
      ok: true,
      prescriptionId: prescription.id,
      message: "Receta emitida · enviada a la app del paciente",
    };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

// ------------------------------------------------- Órdenes de laboratorio

const labOrderSchema = z.object({
  patientId: z.string().min(1),
  name: z.string().min(3, "Escribe el nombre del estudio."),
  notifyPatient: z.boolean().default(true),
});

/** Crea el estudio en etapa "Muestra" (spec §6.5, §8.2). */
export async function createLabOrder(
  input: z.input<typeof labOrderSchema>,
): Promise<ActionResult<{ message: string }>> {
  const parsed = labOrderSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa la orden.");
  }
  const data = parsed.data;

  try {
    const user = await requireUser();
    if (!user.professional) return fail("Esta acción es para profesionales.");
    if (!["MEDICINA", "ESPECIALIDADES"].includes(user.professional.specialty)) {
      return fail("Solo Medicina y Especialidades pueden ordenar estudios.");
    }

    await ownRecord(data.patientId);

    const study = await prisma.labStudy.create({
      data: {
        patientId: data.patientId,
        name: data.name.trim(),
        orderedById: user.professional.id,
        stage: "SAMPLE",
        notifyPatient: data.notifyPatient,
      },
    });

    await audit({
      actorId: user.id,
      action: "LAB_ORDER_CREATED",
      entityType: "LabStudy",
      entityId: study.id,
      detail: { name: study.name },
    });

    await notifyPatient(data.patientId, {
      type: "LAB_ORDER_CREATED",
      title: "Nueva orden de laboratorio",
      body: `${study.name} · agenda tu toma de muestra`,
      link: "/app/laboratorio",
      channels: ["INAPP", "PUSH"],
    });

    revalidateRecord(data.patientId);
    revalidatePath("/admin/laboratorio");

    return { ok: true, message: "Orden creada · pendiente de toma de muestra" };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

// ------------------------------------------------------ Rutina de ejercicios

const programSchema = z.object({
  patientId: z.string().min(1),
  name: z.string().min(3, "Ponle nombre al programa."),
  weekCurrent: z.number().int().min(1).max(52),
  weekTotal: z.number().int().min(1).max(52),
  estimatedMinutes: z.number().int().min(5).max(180),
  exercises: z
    .array(
      z.object({
        exerciseId: z.string().min(1),
        sets: z.number().int().min(1).max(10),
        repsOrTime: z.string().min(1, "Indica repeticiones o tiempo."),
        /*
         * El descanso es opcional: de 875 prescripciones reales de la clínica
         * solo 8 lo anotaban. Exigirlo obligaba a inventar un valor.
         */
        rest: z.string().optional(),
        rhythm: z.string().optional(),
        side: z.string().optional(),
        notes: z.string().max(300).optional(),
      }),
    )
    .min(1, "Agrega al menos un ejercicio."),
});

export type SaveProgramInput = z.input<typeof programSchema>;

/** Guarda la rutina y la envía a la app del paciente (spec §8.2). */
export async function saveExerciseProgram(
  input: SaveProgramInput,
): Promise<ActionResult<{ message: string }>> {
  const parsed = programSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa la rutina.");
  }
  const data = parsed.data;

  try {
    const user = await requireUser();
    if (!user.professional) return fail("Esta acción es para profesionales.");
    if (user.professional.specialty !== "FISIO") {
      return fail("Solo Fisioterapia administra rutinas de ejercicio.");
    }

    const { recordId } = await ownRecord(data.patientId);

    const existing = await prisma.exerciseProgram.findFirst({
      where: { recordId, active: true },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });

    const program = existing
      ? await prisma.exerciseProgram.update({
          where: { id: existing.id },
          data: {
            name: data.name,
            weekCurrent: data.weekCurrent,
            weekTotal: data.weekTotal,
            estimatedMinutes: data.estimatedMinutes,
          },
        })
      : await prisma.exerciseProgram.create({
          data: {
            recordId,
            name: data.name,
            weekCurrent: data.weekCurrent,
            weekTotal: data.weekTotal,
            estimatedMinutes: data.estimatedMinutes,
          },
        });

    // Reescribimos la lista completa; los registros de adherencia se conservan
    // porque `ExerciseLog` apunta al ejercicio, no a la fila del programa.
    await prisma.programExercise.deleteMany({ where: { programId: program.id } });
    for (const [index, row] of data.exercises.entries()) {
      await prisma.programExercise.create({
        data: {
          programId: program.id,
          exerciseId: row.exerciseId,
          sets: row.sets,
          repsOrTime: row.repsOrTime,
          rest: row.rest?.trim() || null,
          rhythm: row.rhythm?.trim() || null,
          side: row.side?.trim() || null,
          notes: row.notes?.trim() || null,
          order: index,
        },
      });
    }

    await audit({
      actorId: user.id,
      action: "EXERCISE_PROGRAM_SAVED",
      entityType: "ExerciseProgram",
      entityId: program.id,
      detail: { exercises: data.exercises.length, week: data.weekCurrent },
    });

    await notifyPatient(data.patientId, {
      type: "ROUTINE_UPDATED",
      title: "Rutina actualizada",
      body: `${data.name} · semana ${data.weekCurrent} de ${data.weekTotal}`,
      link: "/app/salud/fisioterapia",
      channels: ["INAPP", "PUSH"],
    });

    publishAll([`patient:${data.patientId}`], {
      type: "ops:activity",
      label: "Rutina actualizada",
      detail: data.name,
      tone: "blue",
    });

    revalidateRecord(data.patientId);
    revalidatePath("/app");
    revalidatePath("/app/salud");

    return { ok: true, message: "Rutina actualizada · notificación enviada" };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

// ------------------------------------------------- Lectura de hoy (ayuda)

/**
 * Comprueba en el servidor si el profesional puede leer un área concreta.
 * Lo usa la tarjeta de expediente antes de abrir contenido compartido.
 */
export async function canReadSpecialty(
  patientId: string,
  specialty: Specialty,
): Promise<ActionResult<{ allowed: boolean; reason: string | null }>> {
  try {
    const user = await requireUser();
    const decision = await checkClinicalAccess(user, "clinical:read", {
      patientId,
      specialty,
      log: false,
    });
    return {
      ok: true,
      allowed: decision.allowed,
      reason: decision.reason ?? null,
    };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

/** Día de hoy en la zona de la clínica; útil para la rutina del paciente. */
export async function todayKey(): Promise<string> {
  return dayKey(new Date());
}

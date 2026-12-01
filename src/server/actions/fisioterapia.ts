"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { prisma } from "@/lib/db";
import { requirePatient } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { publishAll } from "@/lib/events";
import { notifyProfessional } from "@/lib/notify";
import { dayKey, startOfDay } from "@/lib/format";
import { getFisioProfessional } from "@/server/queries/fisioterapia";
import { fail, type ActionResult } from "@/server/types";

/**
 * Rutina diaria de Fisioterapia (spec §7.5, §11).
 *
 * El paciente solo puede marcar ejercicios de **su** programa activo: cada
 * acción resuelve el `patientId` de la sesión y comprueba que el ejercicio
 * pertenezca a ese programa antes de escribir en `ExerciseLog`.
 */

const toggleSchema = z.object({
  exerciseId: z.string().min(1),
  done: z.boolean(),
});

export type ToggleExerciseInput = z.infer<typeof toggleSchema>;

export type ToggleExerciseResult = ActionResult<{
  doneCount: number;
  total: number;
  /** La rutina de hoy quedó completa con este cambio. */
  justCompleted: boolean;
}>;

export async function toggleExerciseDone(
  input: ToggleExerciseInput,
): Promise<ToggleExerciseResult> {
  const parsed = toggleSchema.safeParse(input);
  if (!parsed.success) return fail("No pudimos registrar el ejercicio.");
  const { exerciseId, done } = parsed.data;

  const { user, patientId } = await requirePatient();
  const now = new Date();
  const day = dayKey(now);

  const record = await prisma.clinicalRecord.findFirst({
    where: { patientId, specialty: "FISIO" },
    select: { id: true },
  });
  if (!record) return fail("Todavía no tienes un expediente de Fisioterapia.");

  const program = await prisma.exerciseProgram.findFirst({
    where: { recordId: record.id, active: true },
    orderBy: { updatedAt: "desc" },
    include: { exercises: { select: { exerciseId: true } } },
  });
  if (!program) return fail("Todavía no tienes una rutina activa.");

  const exerciseIds = program.exercises.map((item) => item.exerciseId);
  if (!exerciseIds.includes(exerciseId)) {
    return fail("Ese ejercicio no es parte de tu rutina de hoy.");
  }

  const wasComplete = await isRoutineComplete(
    patientId,
    program.id,
    exerciseIds,
    day,
  );

  await prisma.exerciseLog.upsert({
    where: { patientId_exerciseId_day: { patientId, exerciseId, day } },
    create: { patientId, programId: program.id, exerciseId, day, done },
    update: { done },
  });

  const doneCount = await prisma.exerciseLog.count({
    where: {
      patientId,
      programId: program.id,
      day,
      done: true,
      exerciseId: { in: exerciseIds },
    },
  });

  const total = exerciseIds.length;
  const isComplete = total > 0 && doneCount === total;
  const justCompleted = isComplete && !wasComplete;

  if (justCompleted) {
    await announceCompletion({
      patientId,
      patientName: user.name,
      programName: program.name,
      now,
    });
  }

  await audit({
    actorId: user.id,
    action: done ? "EXERCISE_DONE" : "EXERCISE_UNDONE",
    entityType: "ExerciseLog",
    entityId: exerciseId,
    detail: { day, doneCount, total },
  });

  // La tarjeta de Fisioterapia de Mi salud y el resumen del inicio muestran
  // el avance de hoy, así que también se quedan al día.
  revalidatePath("/app/salud/fisioterapia");
  revalidatePath("/app/salud");
  revalidatePath("/app");

  return { ok: true, doneCount, total, justCompleted };
}

async function isRoutineComplete(
  patientId: string,
  programId: string,
  exerciseIds: string[],
  day: string,
): Promise<boolean> {
  if (exerciseIds.length === 0) return false;
  const done = await prisma.exerciseLog.count({
    where: {
      patientId,
      programId,
      day,
      done: true,
      exerciseId: { in: exerciseIds },
    },
  });
  return done === exerciseIds.length;
}

/**
 * Avisa al fisioterapeuta de que la rutina quedó completa (spec §11).
 *
 * Solo una vez al día: si el paciente desmarca y vuelve a marcar el último
 * ejercicio, no queremos repetirle la notificación.
 */
async function announceCompletion({
  patientId,
  patientName,
  programName,
  now,
}: {
  patientId: string;
  patientName: string;
  programName: string;
  now: Date;
}) {
  const professional = await getFisioProfessional(patientId);
  if (!professional) return;

  const link = `/pro/pacientes/${patientId}`;
  const already = await prisma.notification.findFirst({
    where: {
      userId: professional.userId,
      type: "ROUTINE_COMPLETED",
      link,
      createdAt: { gte: startOfDay(now) },
    },
    select: { id: true },
  });
  if (already) return;

  await notifyProfessional(professional.id, {
    type: "ROUTINE_COMPLETED",
    title: "Rutina completada",
    body: `${patientName} terminó su rutina de hoy · ${programName}`,
    link,
    channels: ["INAPP"],
  });

  publishAll([`professional:${professional.id}`], {
    type: "ops:activity",
    label: "Rutina completada",
    detail: `${patientName} · ${programName}`,
    tone: "green",
  });
}

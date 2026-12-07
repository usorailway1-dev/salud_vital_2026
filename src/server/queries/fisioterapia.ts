import "server-only";

import { prisma } from "@/lib/db";
import { signedUrl } from "@/lib/storage";
import {
  dayKey,
  dayNumber,
  monthAbbr,
  relativeDay,
  time,
} from "@/lib/format";
import {
  APPOINTMENT_STATUS_LABEL,
  PAYMENT_MODE_LABEL,
  type AppointmentStatus,
  type PaymentMode,
} from "@/lib/enums";

/**
 * Cargadores de la pantalla de Fisioterapia del paciente (spec §7.5).
 *
 * Todas las funciones reciben el `patientId` de la sesión y filtran por él:
 * la autorización se resuelve en el servidor. Devuelven DTO planos (sin
 * instancias de `Date`) para poder pasarlos a componentes de cliente.
 */

const UPCOMING_STATUSES = [
  "PENDING_CONFIRMATION",
  "CONFIRMED",
  "CHECKED_IN",
  "IN_CONSULTATION",
];

// ------------------------------------------------------------ Fisioterapeuta

export type FisioProfessional = {
  id: string;
  userId: string;
  /** "Lic. Andrés Rivas" */
  fullName: string;
  /** "Andrés" — cabe en los botones estrechos de la app móvil. */
  firstName: string;
  initials: string;
  avatarColor: string;
};

/**
 * Fisioterapeuta a cargo del paciente.
 *
 * El programa de ejercicios no guarda quién lo asignó, así que lo deducimos
 * de la cita de Fisioterapia más reciente (incluidas las futuras) y, si no
 * hay citas, del hilo de chat del área.
 */
export async function getFisioProfessional(
  patientId: string,
): Promise<FisioProfessional | null> {
  const appointment = await prisma.appointment.findFirst({
    where: {
      patientId,
      service: { specialty: "FISIO" },
      status: { not: "CANCELLED" },
    },
    orderBy: { startsAt: "desc" },
    include: { professional: { include: { user: true } } },
  });

  const professional =
    appointment?.professional ??
    (
      await prisma.chatThread.findFirst({
        where: { patientId, specialty: "FISIO" },
        include: { professional: { include: { user: true } } },
      })
    )?.professional ??
    null;

  if (!professional) return null;

  return {
    id: professional.id,
    userId: professional.userId,
    fullName: `${professional.title} ${professional.user.name}`,
    firstName: professional.user.name.split(" ")[0],
    initials: professional.user.initials,
    avatarColor: professional.user.avatarColor,
  };
}

// ---------------------------------------------------------- Rutina de hoy

export type RoutineFact = { label: string; value: string };

export type RoutineExercise = {
  exerciseId: string;
  name: string;
  /** "0:45" */
  durationLabel: string;
  instructions: string;
  /** URL firmada del MP4; `null` si el ejercicio no trae video. */
  videoUrl: string | null;
  /** Ilustración fija; carga antes que el video y sirve sin conexión buena. */
  imageUrl: string | null;
  /**
   * La ilustración viene del catálogo importado y nadie la ha validado.
   * El paciente tiene que saberlo: algunos dibujos no representan el
   * movimiento, y copiar el dibujo equivocado puede hacerle daño.
   */
  mediaProvisional: boolean;
  /** Matiz que escribió el fisioterapeuta para este paciente. */
  notes: string | null;
  /** Chips de dosis: "3 series", "12 reps", "Descanso 45 s". */
  chips: string[];
  /** Los 3 datos del bottom sheet. */
  facts: RoutineFact[];
  done: boolean;
};

export type TodayRoutine = {
  programId: string;
  programName: string;
  /** "Semana 4 de 8 · Lic. Andrés Rivas" */
  weekLabel: string;
  /** "Rutina de hoy · aprox. 20 min" */
  todayLabel: string;
  exercises: RoutineExercise[];
  doneCount: number;
  total: number;
  professional: FisioProfessional | null;
};

/**
 * Los descansos pueden venir como duración ("45 s") o como nota
 * ("Ritmo lento", "Sin descanso"); solo anteponemos "Descanso" a las
 * primeras para no leer "Descanso Ritmo lento".
 */
function isDuration(text: string): boolean {
  return /^\d/.test(text.trim());
}

function restChipOf(rest: string | null): string | null {
  const value = rest?.trim();
  if (!value) return null;
  return isDuration(value) ? `Descanso ${value}` : value;
}

/**
 * Segundo dato del sheet: repeticiones o tiempo, según lo que traiga la
 * dosis. La etiqueta ya dice "Reps", así que la quitamos del valor para que
 * en la columna solo se lea "12" o "10 por lado".
 */
function doseFact(repsOrTime: string): RoutineFact {
  const value = repsOrTime.trim();
  if (!/\breps?\b/i.test(value)) return { label: "Tiempo", value };
  return {
    label: "Reps",
    value: value.replace(/\s*\breps?\b/i, "").trim() || value,
  };
}

/**
 * Tercer dato del sheet: el descanso cuando es una duración real; si no, lo
 * que distinga al ejercicio (ritmo o lado), como pide la spec §7.5.
 *
 * El descanso casi nunca viene —de 875 prescripciones reales de la clínica
 * solo 8 lo anotaban—, así que lo normal es caer en el ritmo o el lado.
 */
function thirdFact(item: {
  rest: string | null;
  rhythm: string | null;
  side: string | null;
}): RoutineFact {
  const rest = item.rest?.trim() ?? "";
  if (isDuration(rest)) return { label: "Descanso", value: rest };
  if (item.rhythm) return { label: "Ritmo", value: item.rhythm };
  if (item.side) return { label: "Lado", value: item.side };
  return { label: "Descanso", value: rest || "Libre" };
}

export async function getTodayRoutine(
  patientId: string,
  now = new Date(),
): Promise<TodayRoutine | null> {
  const record = await prisma.clinicalRecord.findFirst({
    where: { patientId, specialty: "FISIO" },
    select: { id: true },
  });
  if (!record) return null;

  const program = await prisma.exerciseProgram.findFirst({
    where: { recordId: record.id, active: true },
    orderBy: { updatedAt: "desc" },
    include: {
      exercises: { orderBy: { order: "asc" }, include: { exercise: true } },
    },
  });
  if (!program) return null;

  const [logs, professional] = await Promise.all([
    prisma.exerciseLog.findMany({
      where: { patientId, programId: program.id, day: dayKey(now) },
      select: { exerciseId: true, done: true },
    }),
    getFisioProfessional(patientId),
  ]);

  const doneIds = new Set(
    logs.filter((log) => log.done).map((log) => log.exerciseId),
  );

  const exercises: RoutineExercise[] = program.exercises.map((item) => ({
    exerciseId: item.exerciseId,
    name: item.exercise.name,
    durationLabel: item.exercise.durationLabel,
    instructions: item.exercise.instructions,
    videoUrl: item.exercise.videoKey ? signedUrl(item.exercise.videoKey) : null,
    imageUrl: item.exercise.imageKey ? signedUrl(item.exercise.imageKey) : null,
    mediaProvisional: item.exercise.mediaStatus === "PROVISIONAL",
    notes: item.notes,
    chips: [
      `${item.sets} ${item.sets === 1 ? "serie" : "series"}`,
      item.repsOrTime.trim(),
      restChipOf(item.rest),
    ].filter((chip): chip is string => Boolean(chip)),
    facts: [
      { label: "Series", value: String(item.sets) },
      doseFact(item.repsOrTime),
      thirdFact(item),
    ],
    done: doneIds.has(item.exerciseId),
  }));

  return {
    programId: program.id,
    programName: program.name,
    weekLabel: `Semana ${program.weekCurrent} de ${program.weekTotal}${
      professional ? ` · ${professional.fullName}` : ""
    }`,
    todayLabel: `Rutina de hoy · aprox. ${program.estimatedMinutes} min`,
    exercises,
    doneCount: exercises.filter((exercise) => exercise.done).length,
    total: exercises.length,
    professional,
  };
}

// ------------------------------------------------------------------- Chat

export type FisioChat = {
  threadId: string;
  unread: number;
  professionalName: string;
  professionalFirstName: string;
};

/**
 * Hilo de chat con el fisioterapeuta, si existe.
 *
 * La pantalla solo enlaza a `/app/chat/{threadId}`; cuando el paciente aún no
 * tiene conversación abierta devolvemos `null` y el botón no se muestra.
 */
export async function getFisioChat(
  patientId: string,
  userId: string,
): Promise<FisioChat | null> {
  const thread = await prisma.chatThread.findFirst({
    where: { patientId, specialty: "FISIO" },
    orderBy: { updatedAt: "desc" },
    include: { professional: { include: { user: true } } },
  });
  if (!thread) return null;

  const unread = await prisma.chatMessage.count({
    where: {
      threadId: thread.id,
      senderId: { not: userId },
      readAt: null,
    },
  });

  const name = `${thread.professional.title} ${thread.professional.user.name}`;

  return {
    threadId: thread.id,
    unread,
    professionalName: name,
    professionalFirstName: thread.professional.user.name.split(" ")[0],
  };
}

// -------------------------------------------------------- Próxima sesión

export type NextFisioSession = {
  id: string;
  monthLabel: string;
  dayLabel: string;
  /** "Mañana · 10:30" */
  whenLabel: string;
  serviceName: string;
  professionalName: string;
  roomName: string | null;
  statusLabel: string;
  statusTone: "green" | "orange" | "blue";
  paymentLabel: string;
  /** "Sesión 6 de 12" */
  sessionLabel: string | null;
};

const STATUS_TONE: Record<string, NextFisioSession["statusTone"]> = {
  PENDING_CONFIRMATION: "orange",
  CONFIRMED: "green",
  CHECKED_IN: "blue",
  IN_CONSULTATION: "blue",
};

export async function getNextFisioSession(
  patientId: string,
  now = new Date(),
): Promise<NextFisioSession | null> {
  const appointment = await prisma.appointment.findFirst({
    where: {
      patientId,
      service: { specialty: "FISIO" },
      status: { in: UPCOMING_STATUSES },
      startsAt: { gte: now },
    },
    orderBy: { startsAt: "asc" },
    include: {
      professional: { include: { user: true } },
      service: true,
      room: true,
    },
  });
  if (!appointment) return null;

  const startsAt = appointment.startsAt;
  const when = relativeDay(startsAt, now);
  const status = appointment.status as AppointmentStatus;

  return {
    id: appointment.id,
    monthLabel: monthAbbr(startsAt),
    dayLabel: dayNumber(startsAt),
    whenLabel: `${when.charAt(0).toUpperCase()}${when.slice(1)} · ${time(startsAt)}`,
    serviceName: appointment.service.name,
    professionalName: `${appointment.professional.title} ${appointment.professional.user.name}`,
    roomName: appointment.room?.name ?? null,
    statusLabel: APPOINTMENT_STATUS_LABEL[status],
    statusTone: STATUS_TONE[status] ?? "blue",
    paymentLabel: PAYMENT_MODE_LABEL[appointment.paymentMode as PaymentMode],
    sessionLabel:
      appointment.sessionNumber && appointment.sessionTotal
        ? `Sesión ${appointment.sessionNumber} de ${appointment.sessionTotal}`
        : null,
  };
}

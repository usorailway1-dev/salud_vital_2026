import "server-only";

import { prisma } from "@/lib/db";
import { signedUrl } from "@/lib/storage";
import {
  dayKey,
  dayMonth,
  dayNumber,
  monthAbbr,
  relativeDay,
  time,
  weekdayLetter,
  weekdayShort,
} from "@/lib/format";
import {
  APPOINTMENT_STATUS_LABEL,
  MOOD_LABELS,
  THERAPY_RESOURCE_LABEL,
  type AppointmentStatus,
  type TherapyResourceType,
} from "@/lib/enums";

/**
 * Cargadores de Psicología: pantalla del paciente (spec §7.7) y pestaña Buzón
 * del expediente (spec §8.2).
 *
 * Privacidad (spec §4.2 regla 4): los recursos del buzón, las respuestas del
 * paciente y los registros de ánimo **nunca** salen de esta área. Por eso este
 * módulo vive aparte de `queries/salud.ts` y solo lo consumen la pantalla de
 * Psicología y las acciones de `actions/psicologia.ts`, que a su vez exigen
 * `assertClinicalAccess(..., { specialty: "PSICO" })` para el profesional.
 *
 * Como en el resto del proyecto, se devuelven DTO planos (sin instancias de
 * `Date`) para poder pasarlos a componentes de cliente.
 */

const UPCOMING_STATUSES = [
  "PENDING_CONFIRMATION",
  "CONFIRMED",
  "CHECKED_IN",
  "IN_CONSULTATION",
];

/** Cuántos días de ánimo mira el paciente en su tira, y la psicóloga en su gráfica. */
const PATIENT_MOOD_DAYS = 7;
const PRO_MOOD_DAYS = 14;

// ------------------------------------------------------------- Recursos

export type TherapyResourceDTO = {
  id: string;
  type: TherapyResourceType;
  /** "Reflexión", "Ejercicio", "Actividad", "Recurso PDF". */
  typeLabel: string;
  title: string;
  body: string;
  /** Clave del componente interactivo, p. ej. BREATHING_478. */
  interactive: string | null;
  /** URL firmada del PDF adjunto, si lo hay. */
  downloadUrl: string | null;
  downloadName: string | null;
  dueLabel: string | null;
  sentLabel: string;
  /** Metadatos de la fila en la lista (spec §7.7). */
  meta: string;
  read: boolean;
  completed: boolean;
  favorite: boolean;
  /** Respuesta del paciente: solo la ven él y su psicóloga. */
  response: string | null;
};

type ResourceRow = {
  id: string;
  type: string;
  title: string;
  body: string;
  fileKey: string | null;
  dueAt: Date | null;
  sentAt: Date;
  readAt: Date | null;
  completedAt: Date | null;
  favorite: boolean;
  interactive: string | null;
  patientResponse: string | null;
};

/** "Enviado hoy" / "Enviado ayer" / "Enviado el 19 nov". */
function sentLabelOf(sentAt: Date, now: Date): string {
  const relative = relativeDay(sentAt, now);
  return relative === "hoy" || relative === "ayer"
    ? `Enviado ${relative}`
    : `Enviado el ${dayMonth(sentAt)}`;
}

function toResourceDTO(row: ResourceRow, now: Date): TherapyResourceDTO {
  const type = row.type as TherapyResourceType;
  const sentLabel = sentLabelOf(row.sentAt, now);
  const dueLabel = row.dueAt ? `Entrega ${dayMonth(row.dueAt)}` : null;

  // Al completar un recurso sus metadatos pasan a "Completada" (spec §7.7).
  const meta = row.completedAt
    ? "Completada"
    : dueLabel
      ? `${sentLabel} · ${dueLabel.toLowerCase()}`
      : sentLabel;

  return {
    id: row.id,
    type,
    typeLabel: THERAPY_RESOURCE_LABEL[type],
    title: row.title,
    body: row.body,
    interactive: row.interactive,
    downloadUrl: row.fileKey ? signedUrl(row.fileKey) : null,
    downloadName: row.fileKey ? `${row.title}.pdf` : null,
    dueLabel,
    sentLabel,
    meta,
    read: row.readAt !== null,
    completed: row.completedAt !== null,
    favorite: row.favorite,
    response: row.patientResponse,
  };
}

// ------------------------------------------------------------ Psicóloga

/**
 * Nombre de la psicóloga que acompaña al paciente.
 *
 * `TherapyResource` cuelga del expediente, no de un profesional, así que la
 * referencia es la cita de Psicología más reciente (la próxima si existe).
 */
export async function getTherapistName(
  patientId: string,
): Promise<string | null> {
  const appointment = await prisma.appointment.findFirst({
    where: {
      patientId,
      service: { specialty: "PSICO" },
      status: { not: "CANCELLED" },
    },
    orderBy: { startsAt: "desc" },
    include: { professional: { include: { user: true } } },
  });
  if (!appointment) return null;
  return `${appointment.professional.title} ${appointment.professional.user.name}`;
}

// --------------------------------------------------------- Próxima sesión

export type NextSessionDTO = {
  monthLabel: string;
  dayLabel: string;
  /** "Próxima sesión · el próximo miércoles" se arma en la tarjeta. */
  relativeLabel: string;
  timeLabel: string;
  professionalName: string;
  roomName: string | null;
  statusLabel: string;
  statusTone: "green" | "orange";
  /** "Sesión 7", cuando la cita lo registra. */
  sessionLabel: string | null;
};

// ------------------------------------------------------------ Ánimo

export type MoodDay = {
  /** Letra del día ("L", "M"…) para la tira del paciente. */
  letter: string;
  dayLabel: string;
  level: number | null;
  levelLabel: string | null;
  isToday: boolean;
};

function moodDaysFrom(
  logs: { day: string; level: number }[],
  days: number,
  now: Date,
): MoodDay[] {
  const byDay = new Map(logs.map((l) => [l.day, l.level]));
  const todayKey = dayKey(now);
  const result: MoodDay[] = [];

  for (let back = days - 1; back >= 0; back--) {
    const date = new Date(now.getTime() - back * 86_400_000);
    const key = dayKey(date);
    const level = byDay.get(key) ?? null;
    result.push({
      letter: weekdayLetter(date),
      dayLabel: `${weekdayShort(date)} ${dayNumber(date)}`,
      level,
      levelLabel: level === null ? null : MOOD_LABELS[level],
      isToday: key === todayKey,
    });
  }

  return result;
}

// ------------------------------------------------- Pantalla del paciente

export type PsicoPatientPage = {
  therapistName: string | null;
  nextSession: NextSessionDTO | null;
  /** Nivel registrado hoy (0–4) o `null` si todavía no registra. */
  todayMood: number | null;
  moodDays: MoodDay[];
  resources: TherapyResourceDTO[];
  unreadCount: number;
};

export async function getPsicoPatientPage(
  patientId: string,
  now = new Date(),
): Promise<PsicoPatientPage> {
  const record = await prisma.clinicalRecord.findFirst({
    where: { patientId, specialty: "PSICO" },
    select: { id: true },
  });

  const since = dayKey(
    new Date(now.getTime() - (PATIENT_MOOD_DAYS - 1) * 86_400_000),
  );

  const [resources, appointment, moodLogs] = await Promise.all([
    record
      ? prisma.therapyResource.findMany({
          where: { recordId: record.id },
          orderBy: { sentAt: "desc" },
        })
      : Promise.resolve([]),
    prisma.appointment.findFirst({
      where: {
        patientId,
        service: { specialty: "PSICO" },
        status: { in: UPCOMING_STATUSES },
        startsAt: { gte: now },
      },
      orderBy: { startsAt: "asc" },
      include: { professional: { include: { user: true } }, room: true },
    }),
    prisma.moodLog.findMany({
      where: { patientId, day: { gte: since } },
      orderBy: { day: "asc" },
    }),
  ]);

  const therapistName = appointment
    ? `${appointment.professional.title} ${appointment.professional.user.name}`
    : await getTherapistName(patientId);

  const status = (appointment?.status ?? "CONFIRMED") as AppointmentStatus;
  const moodDays = moodDaysFrom(moodLogs, PATIENT_MOOD_DAYS, now);

  return {
    therapistName,
    nextSession: appointment
      ? {
          monthLabel: monthAbbr(appointment.startsAt),
          dayLabel: dayNumber(appointment.startsAt),
          relativeLabel: relativeDay(appointment.startsAt, now),
          timeLabel: time(appointment.startsAt),
          professionalName: `${appointment.professional.title} ${appointment.professional.user.name}`,
          roomName: appointment.room?.name ?? null,
          statusLabel: APPOINTMENT_STATUS_LABEL[status],
          statusTone: status === "PENDING_CONFIRMATION" ? "orange" : "green",
          sessionLabel: appointment.note?.trim() || null,
        }
      : null,
    todayMood: moodDays.find((d) => d.isToday)?.level ?? null,
    moodDays,
    resources: resources.map((row) => toResourceDTO(row, now)),
    unreadCount: resources.filter((r) => r.readAt === null).length,
  };
}

// ----------------------------------------------- Buzón del profesional

export type PsicoMoodTrend = {
  labels: string[];
  values: number[];
  /** Descripción textual de la gráfica (spec §3.6). */
  description: string;
  averageLabel: string | null;
  registeredDays: number;
  totalDays: number;
  /** Ánimo de hoy, o `null` si el paciente todavía no lo registra. */
  todayLevelLabel: string | null;
};

export type PsicoInbox = {
  resources: TherapyResourceDTO[];
  mood: PsicoMoodTrend;
  unreadCount: number;
  pendingCount: number;
};

/**
 * Buzón y tendencia de ánimo para la psicóloga.
 *
 * No comprueba permisos por sí misma: siempre se llama desde una server action
 * que ya ejecutó `assertClinicalAccess` sobre la especialidad PSICO.
 */
export async function getPsicoInbox(
  patientId: string,
  now = new Date(),
): Promise<PsicoInbox> {
  const record = await prisma.clinicalRecord.findFirst({
    where: { patientId, specialty: "PSICO" },
    select: { id: true },
  });

  const since = dayKey(
    new Date(now.getTime() - (PRO_MOOD_DAYS - 1) * 86_400_000),
  );

  const [resources, moodLogs] = await Promise.all([
    record
      ? prisma.therapyResource.findMany({
          where: { recordId: record.id },
          orderBy: { sentAt: "desc" },
        })
      : Promise.resolve([]),
    prisma.moodLog.findMany({
      where: { patientId, day: { gte: since } },
      orderBy: { day: "asc" },
    }),
  ]);

  const days = moodDaysFrom(moodLogs, PRO_MOOD_DAYS, now);
  const registered = days.filter((d) => d.level !== null);
  const average =
    registered.length > 0
      ? registered.reduce((sum, d) => sum + (d.level ?? 0), 0) /
        registered.length
      : null;
  const today = days.find((d) => d.isToday);

  const description =
    registered.length > 0
      ? `Ánimo de los últimos ${PRO_MOOD_DAYS} días. ${registered
          .map((d) => `${d.dayLabel}: ${d.levelLabel}`)
          .join("; ")}.`
      : `Sin registros de ánimo en los últimos ${PRO_MOOD_DAYS} días.`;

  return {
    resources: resources.map((row) => toResourceDTO(row, now)),
    mood: {
      labels: registered.map((d) => d.dayLabel.split(" ")[1]),
      values: registered.map((d) => d.level ?? 0),
      description,
      averageLabel:
        average === null ? null : MOOD_LABELS[Math.round(average)],
      registeredDays: registered.length,
      totalDays: PRO_MOOD_DAYS,
      todayLevelLabel: today?.levelLabel ?? null,
    },
    unreadCount: resources.filter((r) => r.readAt === null).length,
    pendingCount: resources.filter(
      (r) => r.type === "ACTIVITY" && r.completedAt === null,
    ).length,
  };
}

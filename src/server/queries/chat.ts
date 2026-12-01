import "server-only";

import { prisma } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { hasCareRelationship } from "@/lib/access";
import { signedUrl } from "@/lib/storage";
import {
  dayKey,
  relativeDay,
  shortDate,
  sinceLabel,
  time,
} from "@/lib/format";
import {
  CHAT_MESSAGE_KINDS,
  SPECIALTY_SHORT,
  type ChatMessageKind,
  type Specialty,
} from "@/lib/enums";

/**
 * Cargadores del chat paciente ↔ profesional (spec §7.11, §8.1).
 *
 * Toda función que reciba un `threadId` del cliente pasa primero por
 * `loadThreadContext`, que comprueba en el servidor que quien pregunta es el
 * paciente dueño del hilo o el profesional tratante, y que ese profesional
 * tiene el chat habilitado (`chatEnabled`, apagado en Psicología).
 * Devuelven DTO planos (fechas ya formateadas o en ISO) para poder pasarlos
 * a componentes de cliente.
 */

/** Tamaño de página del historial (spec §14: paginación por cursor). */
export const CHAT_PAGE_SIZE = 25;

/** Respuestas rápidas por área (spec §7.11). */
const QUICK_REPLIES: Partial<Record<Specialty, string[]>> = {
  FISIO: ["Completé la rutina", "Tengo dolor", "¿Puedo correr?"],
  NUTRI: ["Subí mi comida", "¿Puedo sustituir?", "Tengo hambre por la tarde"],
};

// ------------------------------------------------------------- Presencia

/**
 * Presencia "en línea" en memoria del proceso.
 *
 * No hay tabla para esto: cada pantalla de chat abierta manda un latido y el
 * servidor anota la hora. Es el mismo criterio del bus de eventos (ver
 * `src/lib/events.ts`): con varias instancias habría que mudarlo a Redis.
 */
const ONLINE_WINDOW_MS = 75_000;

const globalForPresence = globalThis as unknown as {
  svChatPresence?: Map<string, number>;
};
const presenceStore =
  globalForPresence.svChatPresence ??
  (globalForPresence.svChatPresence = new Map<string, number>());

/** Anota que este usuario sigue frente a una conversación. */
export function touchPresence(userId: string): void {
  presenceStore.set(userId, Date.now());
}

export type Presence = { online: boolean; label: string };

/**
 * "en línea" o "última vez {…}". Si el usuario nunca ha dado un latido en
 * este proceso, usamos su última actividad conocida (su último mensaje).
 */
export function presenceOf(userId: string, fallback: Date | null): Presence {
  const seenAt = presenceStore.get(userId) ?? null;
  if (seenAt !== null && Date.now() - seenAt < ONLINE_WINDOW_MS) {
    return { online: true, label: "en línea" };
  }

  const last =
    seenAt !== null
      ? new Date(Math.max(seenAt, fallback?.getTime() ?? 0))
      : fallback;

  if (!last) return { online: false, label: "sin conexión reciente" };
  return { online: false, label: `última vez ${sinceLabel(last)}` };
}

// ------------------------------------------------------------------- DTO

export type ChatAttachmentDTO = {
  url: string;
  mime: string;
  isImage: boolean;
  /** "Foto", "Documento PDF" o "Archivo": la clave no es un nombre legible. */
  label: string;
};

export type ChatExerciseDTO = {
  id: string;
  name: string;
  durationLabel: string;
  instructions: string;
};

export type ChatMessageDTO = {
  id: string;
  kind: ChatMessageKind;
  /** `true` si lo escribió quien está viendo la conversación. */
  mine: boolean;
  authorName: string;
  text: string | null;
  sentAtIso: string;
  timeLabel: string;
  dayKey: string;
  /** "Hoy", "Ayer" o "Jue 19 nov". */
  dayLabel: string;
  readAtIso: string | null;
  attachment: ChatAttachmentDTO | null;
  exercise: ChatExerciseDTO | null;
};

export type ChatHeaderDTO = {
  threadId: string;
  /** Nombre del interlocutor, con título si es profesional. */
  name: string;
  /** Nombre de pila, para frases como "Laura está escribiendo…". */
  shortName: string;
  initials: string;
  avatarColor: string;
  /** "Fisioterapia" para el paciente; folio del expediente para el profesional. */
  contextLabel: string;
  online: boolean;
  presenceLabel: string;
  patientId: string;
  patientName: string;
  specialty: Specialty;
};

export type ChatScreenData = {
  header: ChatHeaderDTO;
  viewer: ThreadViewer;
  counterpartUserId: string;
  messages: ChatMessageDTO[];
  /** Id del mensaje más antiguo cargado; `null` si ya no hay más historial. */
  nextCursor: string | null;
  quickReplies: string[];
  nowIso: string;
};

export type ChatThreadChip = {
  id: string;
  label: string;
  unread: number;
};

export type ChatInboxItem = {
  id: string;
  patientId: string;
  patientName: string;
  folio: string;
  initials: string;
  avatarColor: string;
  lastMessage: string;
  lastAtLabel: string | null;
  unread: number;
};

export type StartableProfessional = {
  id: string;
  name: string;
  initials: string;
  avatarColor: string;
  specialtyLabel: string;
};

// --------------------------------------------------------- Autorización

export type ThreadViewer = "PATIENT" | "PROFESSIONAL";

export type ThreadContext = {
  threadId: string;
  patientId: string;
  professionalId: string;
  specialty: Specialty;
  viewer: ThreadViewer;
  viewerUserId: string;
  patientUserId: string;
  professionalUserId: string;
  patientName: string;
  patientFolio: string;
  patientInitials: string;
  patientColor: string;
  /** Nombre del profesional con su título: "Lic. Paula Medina". */
  professionalName: string;
  /** Nombre de pila, sin título. */
  professionalFirstName: string;
  professionalInitials: string;
  professionalColor: string;
  counterpartUserId: string;
};

/**
 * Carga el hilo y comprueba que el usuario forma parte de él.
 * Devuelve `null` —no lanza— para que las pantallas respondan 404 y no
 * filtren si el hilo existe.
 */
export async function loadThreadContext(
  user: SessionUser,
  threadId: string,
): Promise<ThreadContext | null> {
  if (!threadId) return null;

  const thread = await prisma.chatThread.findUnique({
    where: { id: threadId },
    select: {
      id: true,
      patientId: true,
      professionalId: true,
      specialty: true,
      patient: {
        select: {
          folio: true,
          user: {
            select: { id: true, name: true, initials: true, avatarColor: true },
          },
        },
      },
      professional: {
        select: {
          chatEnabled: true,
          title: true,
          user: {
            select: { id: true, name: true, initials: true, avatarColor: true },
          },
        },
      },
    },
  });

  if (!thread) return null;

  const isPatient =
    user.patientId !== null && user.patientId === thread.patientId;
  const isProfessional =
    user.professional !== null &&
    user.professional.id === thread.professionalId;

  if (!isPatient && !isProfessional) return null;

  // Chat apagado por profesional (Psicología por defecto, spec §7.11):
  // el hilo no se abre ni para el paciente ni para el profesional.
  if (!thread.professional.chatEnabled) return null;

  const viewer: ThreadViewer = isPatient ? "PATIENT" : "PROFESSIONAL";

  return {
    threadId: thread.id,
    patientId: thread.patientId,
    professionalId: thread.professionalId,
    specialty: thread.specialty as Specialty,
    viewer,
    viewerUserId: user.id,
    patientUserId: thread.patient.user.id,
    professionalUserId: thread.professional.user.id,
    patientName: thread.patient.user.name,
    patientFolio: thread.patient.folio,
    patientInitials: thread.patient.user.initials,
    patientColor: thread.patient.user.avatarColor,
    // Con el título, como en el resto de la app ("Lic. Paula Medina").
    professionalName: `${thread.professional.title} ${thread.professional.user.name}`,
    professionalFirstName: thread.professional.user.name.split(" ")[0],
    professionalInitials: thread.professional.user.initials,
    professionalColor: thread.professional.user.avatarColor,
    counterpartUserId: isPatient
      ? thread.professional.user.id
      : thread.patient.user.id,
  };
}

// ------------------------------------------------------------- Mensajes

type MessageRow = {
  id: string;
  senderId: string;
  kind: string;
  text: string | null;
  attachmentKey: string | null;
  attachmentMime: string | null;
  exerciseId: string | null;
  sentAt: Date;
  readAt: Date | null;
};

const MESSAGE_SELECT = {
  id: true,
  senderId: true,
  kind: true,
  text: true,
  attachmentKey: true,
  attachmentMime: true,
  exerciseId: true,
  sentAt: true,
  readAt: true,
} as const;

function attachmentLabel(mime: string): string {
  if (mime.startsWith("image/")) return "Foto";
  if (mime === "application/pdf") return "Documento PDF";
  return "Archivo adjunto";
}

function cap(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function toKind(raw: string): ChatMessageKind {
  return (CHAT_MESSAGE_KINDS as readonly string[]).includes(raw)
    ? (raw as ChatMessageKind)
    : "TEXT";
}

function mapMessage(
  row: MessageRow,
  ctx: ThreadContext,
  exercises: Map<string, ChatExerciseDTO>,
  now: Date,
): ChatMessageDTO {
  const mine = row.senderId === ctx.viewerUserId;
  const authorName =
    row.senderId === ctx.patientUserId ? ctx.patientName : ctx.professionalName;

  const attachment: ChatAttachmentDTO | null = row.attachmentKey
    ? {
        url: signedUrl(row.attachmentKey),
        mime: row.attachmentMime ?? "application/octet-stream",
        isImage: (row.attachmentMime ?? "").startsWith("image/"),
        label: attachmentLabel(row.attachmentMime ?? ""),
      }
    : null;

  return {
    id: row.id,
    kind: toKind(row.kind),
    mine,
    authorName,
    text: row.text,
    sentAtIso: row.sentAt.toISOString(),
    timeLabel: time(row.sentAt),
    dayKey: dayKey(row.sentAt),
    dayLabel: cap(relativeDay(row.sentAt, now)),
    readAtIso: row.readAt?.toISOString() ?? null,
    attachment,
    exercise: row.exerciseId ? (exercises.get(row.exerciseId) ?? null) : null,
  };
}

/** Ejercicios citados por las tarjetas `EXERCISE_CARD` de esta página. */
async function loadExercises(
  rows: MessageRow[],
): Promise<Map<string, ChatExerciseDTO>> {
  const ids = [...new Set(rows.map((r) => r.exerciseId).filter(Boolean))] as string[];
  if (ids.length === 0) return new Map();

  const exercises = await prisma.exercise.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, durationLabel: true, instructions: true },
  });

  return new Map(exercises.map((e) => [e.id, e]));
}

/**
 * Una página del historial, de la más reciente hacia atrás (spec §14).
 * El cursor es el id del mensaje más antiguo ya cargado.
 */
export async function getMessagesPage(
  ctx: ThreadContext,
  cursorId: string | null = null,
  take: number = CHAT_PAGE_SIZE,
): Promise<{ messages: ChatMessageDTO[]; nextCursor: string | null }> {
  const rows = await prisma.chatMessage.findMany({
    where: { threadId: ctx.threadId },
    select: MESSAGE_SELECT,
    orderBy: [{ sentAt: "desc" }, { id: "desc" }],
    take: take + 1,
    ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
  });

  const hasMore = rows.length > take;
  const page = hasMore ? rows.slice(0, take) : rows;
  const exercises = await loadExercises(page);
  const now = new Date();

  return {
    // En pantalla el historial va del más antiguo al más reciente.
    messages: page
      .slice()
      .reverse()
      .map((row) => mapMessage(row, ctx, exercises, now)),
    nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
  };
}

/**
 * Novedades desde `sinceIso`: mensajes nuevos y confirmaciones de lectura
 * de los míos. Es lo que pide el cliente cuando llega un evento SSE.
 */
export async function getThreadUpdates(
  ctx: ThreadContext,
  sinceIso: string,
): Promise<{
  messages: ChatMessageDTO[];
  readIds: string[];
  nowIso: string;
}> {
  const since = new Date(sinceIso);
  const safeSince = Number.isNaN(since.getTime())
    ? new Date(Date.now() - 60_000)
    : since;

  const [rows, read] = await Promise.all([
    prisma.chatMessage.findMany({
      where: { threadId: ctx.threadId, sentAt: { gt: safeSince } },
      select: MESSAGE_SELECT,
      orderBy: [{ sentAt: "asc" }, { id: "asc" }],
      take: 100,
    }),
    // Confirmación de lectura: mis últimos mensajes que ya abrió el otro.
    prisma.chatMessage.findMany({
      where: {
        threadId: ctx.threadId,
        senderId: ctx.viewerUserId,
        readAt: { not: null },
      },
      select: { id: true },
      orderBy: { sentAt: "desc" },
      take: 50,
    }),
  ]);

  const exercises = await loadExercises(rows);
  const now = new Date();

  return {
    messages: rows.map((row) => mapMessage(row, ctx, exercises, now)),
    readIds: read.map((r) => r.id),
    nowIso: now.toISOString(),
  };
}

/** Última actividad del interlocutor, para la línea de "última vez". */
async function lastActivityOf(
  threadId: string,
  userId: string,
): Promise<Date | null> {
  const last = await prisma.chatMessage.findFirst({
    where: { threadId, senderId: userId },
    select: { sentAt: true },
    orderBy: { sentAt: "desc" },
  });
  return last?.sentAt ?? null;
}

export async function getThreadPresence(
  ctx: ThreadContext,
): Promise<Presence> {
  const fallback = await lastActivityOf(ctx.threadId, ctx.counterpartUserId);
  return presenceOf(ctx.counterpartUserId, fallback);
}

// ----------------------------------------------------------- Pantallas

/** Todo lo que necesita la pantalla de chat en su primera carga. */
export async function getChatScreen(
  user: SessionUser,
  threadId: string,
): Promise<ChatScreenData | null> {
  const ctx = await loadThreadContext(user, threadId);
  if (!ctx) return null;

  const [page, presence] = await Promise.all([
    getMessagesPage(ctx),
    getThreadPresence(ctx),
  ]);

  const isPatientView = ctx.viewer === "PATIENT";

  const header: ChatHeaderDTO = {
    threadId: ctx.threadId,
    name: isPatientView ? ctx.professionalName : ctx.patientName,
    shortName: isPatientView
      ? ctx.professionalFirstName
      : ctx.patientName.split(" ")[0],
    initials: isPatientView ? ctx.professionalInitials : ctx.patientInitials,
    avatarColor: isPatientView ? ctx.professionalColor : ctx.patientColor,
    contextLabel: isPatientView
      ? SPECIALTY_SHORT[ctx.specialty]
      : `Expediente ${ctx.patientFolio}`,
    online: presence.online,
    presenceLabel: presence.label,
    patientId: ctx.patientId,
    patientName: ctx.patientName,
    specialty: ctx.specialty,
  };

  return {
    header,
    viewer: ctx.viewer,
    counterpartUserId: ctx.counterpartUserId,
    messages: page.messages,
    nextCursor: page.nextCursor,
    // Las respuestas rápidas están redactadas desde la voz del paciente.
    quickReplies: isPatientView ? (QUICK_REPLIES[ctx.specialty] ?? []) : [],
    nowIso: new Date().toISOString(),
  };
}

/** Chips del paciente: una conversación por profesional tratante. */
export async function getPatientThreadChips(
  patientId: string,
  viewerUserId: string,
): Promise<ChatThreadChip[]> {
  const threads = await prisma.chatThread.findMany({
    where: { patientId, professional: { chatEnabled: true } },
    select: {
      id: true,
      specialty: true,
      updatedAt: true,
      _count: {
        select: {
          messages: { where: { readAt: null, senderId: { not: viewerUserId } } },
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  return threads.map((t) => ({
    id: t.id,
    label: SPECIALTY_SHORT[t.specialty as Specialty],
    unread: t._count.messages,
  }));
}

/** Hilo más reciente del paciente (para `/app/chat` sin identificador). */
export async function getLatestThreadId(
  patientId: string,
): Promise<string | null> {
  const thread = await prisma.chatThread.findFirst({
    where: { patientId, professional: { chatEnabled: true } },
    select: { id: true },
    orderBy: { updatedAt: "desc" },
  });
  return thread?.id ?? null;
}

/**
 * Profesionales con los que el paciente **puede** abrir conversación:
 * lo atienden (cita o referencia aceptada), tienen el chat habilitado y
 * todavía no tienen hilo.
 */
export async function getStartableProfessionals(
  patientId: string,
): Promise<StartableProfessional[]> {
  const [appointments, referrals, threads] = await Promise.all([
    prisma.appointment.findMany({
      where: { patientId },
      select: { professionalId: true },
      distinct: ["professionalId"],
    }),
    prisma.referral.findMany({
      where: {
        patientId,
        status: { in: ["AUTHORIZED", "ACCEPTED", "SCHEDULED"] },
        toProfessionalId: { not: null },
      },
      select: { toProfessionalId: true },
    }),
    prisma.chatThread.findMany({
      where: { patientId },
      select: { professionalId: true },
    }),
  ]);

  const withThread = new Set(threads.map((t) => t.professionalId));
  const candidates = [
    ...new Set([
      ...appointments.map((a) => a.professionalId),
      ...referrals.map((r) => r.toProfessionalId as string),
    ]),
  ].filter((id) => !withThread.has(id));

  if (candidates.length === 0) return [];

  const professionals = await prisma.professional.findMany({
    where: { id: { in: candidates }, chatEnabled: true },
    select: {
      id: true,
      specialty: true,
      user: { select: { name: true, initials: true, avatarColor: true } },
    },
  });

  return professionals.map((p) => ({
    id: p.id,
    name: p.user.name,
    initials: p.user.initials,
    avatarColor: p.user.avatarColor,
    specialtyLabel: SPECIALTY_SHORT[p.specialty as Specialty],
  }));
}

/** ¿Puede este paciente abrir chat con este profesional? (spec §7.11) */
export async function canStartThread(
  patientId: string,
  professionalId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const professional = await prisma.professional.findUnique({
    where: { id: professionalId },
    select: { chatEnabled: true },
  });

  if (!professional) {
    return { ok: false, error: "No encontramos a ese profesional." };
  }
  if (!professional.chatEnabled) {
    return {
      ok: false,
      error: "Este profesional no recibe mensajes por chat.",
    };
  }
  if (!(await hasCareRelationship(professionalId, patientId))) {
    return {
      ok: false,
      error: "Solo puedes escribir a profesionales que te atienden.",
    };
  }
  return { ok: true };
}

/** Bandeja del profesional (spec §8.1). */
export async function getChatInbox(
  user: SessionUser,
): Promise<ChatInboxItem[]> {
  const pro = user.professional;
  if (!pro) return [];

  const threads = await prisma.chatThread.findMany({
    where: { professionalId: pro.id, professional: { chatEnabled: true } },
    select: {
      id: true,
      patient: {
        select: {
          id: true,
          folio: true,
          user: { select: { name: true, initials: true, avatarColor: true } },
        },
      },
      messages: {
        select: MESSAGE_SELECT,
        orderBy: [{ sentAt: "desc" }, { id: "desc" }],
        take: 1,
      },
      _count: {
        select: {
          messages: { where: { readAt: null, senderId: { not: user.id } } },
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  const now = new Date();

  return threads.map((t) => {
    const last = t.messages[0];
    return {
      id: t.id,
      patientId: t.patient.id,
      patientName: t.patient.user.name,
      folio: t.patient.folio,
      initials: t.patient.user.initials,
      avatarColor: t.patient.user.avatarColor,
      lastMessage: last ? previewOf(last, last.senderId === user.id) : "Conversación sin mensajes",
      lastAtLabel: last ? stampLabel(last.sentAt, now) : null,
      unread: t._count.messages,
    };
  });
}

/** ¿El profesional de la sesión tiene el chat habilitado? */
export async function isChatEnabledFor(user: SessionUser): Promise<boolean> {
  if (!user.professional) return false;
  const pro = await prisma.professional.findUnique({
    where: { id: user.professional.id },
    select: { chatEnabled: true },
  });
  return pro?.chatEnabled ?? false;
}

function previewOf(row: MessageRow, mine: boolean): string {
  const body =
    row.kind === "EXERCISE_CARD"
      ? `Ejercicio asignado: ${row.text ?? "rutina"}`
      : row.attachmentKey
        ? attachmentLabel(row.attachmentMime ?? "")
        : (row.text ?? "Mensaje");
  return mine ? `Tú: ${body}` : body;
}

/** "14:35" si es de hoy; "Jue 19 nov" si no. */
function stampLabel(date: Date, now: Date): string {
  return dayKey(date) === dayKey(now) ? time(date) : shortDate(date);
}

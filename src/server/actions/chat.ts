"use server";

import { z } from "zod";

import { prisma } from "@/lib/db";
import { requirePatient, requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { publishAll } from "@/lib/events";
import { notify } from "@/lib/notify";
import { SPECIALTY_SHORT } from "@/lib/enums";
import { fail, type ActionResult } from "@/server/types";
import {
  canStartThread,
  getMessagesPage,
  getThreadPresence,
  getThreadUpdates,
  loadThreadContext,
  presenceOf,
  touchPresence,
  type ChatMessageDTO,
  type ThreadContext,
} from "@/server/queries/chat";

/**
 * Acciones del chat paciente ↔ profesional (spec §7.11, §8.1, §12.3 "chat").
 *
 * Todas resuelven el hilo con `loadThreadContext`, que comprueba en el
 * servidor que quien llama forma parte de la conversación y que el chat está
 * habilitado para ese profesional. Un `threadId` ajeno responde "no
 * encontramos esa conversación" en lugar de un error de permiso, para no
 * revelar si el hilo existe.
 */

const MAX_TEXT = 1200;

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "No pudimos completar la acción. Intenta de nuevo.";
}

const NOT_FOUND = "No encontramos esa conversación.";

/** Resuelve el hilo o devuelve el error listo para regresar al cliente. */
async function withThread(
  threadId: string,
): Promise<
  { ok: true; ctx: ThreadContext } | { ok: false; error: string }
> {
  const user = await requireUser();
  const ctx = await loadThreadContext(user, threadId);
  if (!ctx) return fail(NOT_FOUND);
  return { ok: true, ctx };
}

/** Canales SSE de las dos personas del hilo. */
function channelsOf(ctx: ThreadContext) {
  return [
    `user:${ctx.patientUserId}`,
    `user:${ctx.professionalUserId}`,
  ] as const;
}

// --------------------------------------------------------------- Enviar

const sendSchema = z
  .object({
    threadId: z.string().min(1),
    text: z.string().trim().max(MAX_TEXT, "El mensaje es demasiado largo.").default(""),
    attachmentKey: z.string().max(300).nullable().default(null),
    attachmentMime: z.string().max(120).nullable().default(null),
  })
  .refine(
    (value) => value.text.length > 0 || value.attachmentKey !== null,
    { message: "Escribe un mensaje o adjunta un archivo." },
  );

export type SendChatMessageInput = z.input<typeof sendSchema>;

/**
 * Envía un mensaje y avisa al otro lado.
 *
 * Devuelve el mensaje ya mapeado para que el cliente sustituya la burbuja
 * optimista por la definitiva (spec §7.11: "envío optimista, reintento si
 * falla, confirmación de lectura").
 */
export async function sendChatMessage(
  input: SendChatMessageInput,
): Promise<ActionResult<{ message: ChatMessageDTO }>> {
  const parsed = sendSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa tu mensaje.");
  }
  const data = parsed.data;

  try {
    const resolved = await withThread(data.threadId);
    if (!resolved.ok) return resolved;
    const { ctx } = resolved;

    // El adjunto debe venir de una subida propia: la clave lleva el id de
    // quien la subió, así que nadie puede colgar el archivo de otra persona.
    if (
      data.attachmentKey !== null &&
      !data.attachmentKey.startsWith(`chat/${ctx.viewerUserId}/`)
    ) {
      return fail("Ese archivo no corresponde a tu cuenta.");
    }

    const created = await prisma.chatMessage.create({
      data: {
        threadId: ctx.threadId,
        senderId: ctx.viewerUserId,
        kind: data.attachmentKey ? "ATTACHMENT" : "TEXT",
        text: data.text.length > 0 ? data.text : null,
        attachmentKey: data.attachmentKey,
        attachmentMime: data.attachmentKey ? data.attachmentMime : null,
      },
      select: { id: true },
    });

    // `updatedAt` del hilo ordena la bandeja y los chips.
    await prisma.chatThread.update({
      where: { id: ctx.threadId },
      data: { updatedAt: new Date() },
    });

    publishAll([...channelsOf(ctx)], {
      type: "chat:message",
      threadId: ctx.threadId,
      messageId: created.id,
    });

    await notifyCounterpart(ctx, data.text, data.attachmentKey !== null);

    await audit({
      actorId: ctx.viewerUserId,
      action: "CHAT_MESSAGE_SENT",
      entityType: "ChatMessage",
      entityId: created.id,
      detail: { threadId: ctx.threadId, withAttachment: data.attachmentKey !== null },
    });

    // Lo releemos por el mismo camino que el historial para que la burbuja
    // definitiva salga idéntica a las demás.
    const page = await getMessagesPage(ctx, null, 1);
    const message = page.messages[0];
    if (!message) return fail("El mensaje se guardó pero no pudimos leerlo.");

    return { ok: true, message };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

/**
 * Aviso al destinatario (spec §11: "push si no está en línea, in-app").
 *
 * El cuerpo in-app lleva un extracto; el externo nunca, porque puede
 * contener información clínica.
 */
async function notifyCounterpart(
  ctx: ThreadContext,
  text: string,
  hasAttachment: boolean,
) {
  const fromPatient = ctx.viewer === "PATIENT";
  const senderName = fromPatient ? ctx.patientName : ctx.professionalName;
  const presence = presenceOf(ctx.counterpartUserId, null);

  const extract = text.length > 0 ? text : "Te envió un archivo adjunto.";
  const body = hasAttachment && text.length > 0 ? `${text} (con adjunto)` : extract;

  await notify({
    userId: ctx.counterpartUserId,
    type: "CHAT_MESSAGE",
    title: fromPatient
      ? `Mensaje de ${senderName}`
      : `${senderName} · ${SPECIALTY_SHORT[ctx.specialty]}`,
    body,
    link: fromPatient
      ? `/pro/mensajes/${ctx.threadId}`
      : `/app/chat/${ctx.threadId}`,
    // Si está frente a la conversación, el SSE ya le avisó: nada de push.
    channels: presence.online ? ["INAPP"] : ["INAPP", "PUSH"],
  });
}

// ------------------------------------------------------- Lectura y pulso

/** Marca como leídos los mensajes recibidos y avisa a quien los mandó. */
export async function markThreadRead(
  threadId: string,
): Promise<ActionResult<{ marked: number }>> {
  try {
    const resolved = await withThread(threadId);
    if (!resolved.ok) return resolved;
    const { ctx } = resolved;

    const result = await prisma.chatMessage.updateMany({
      where: {
        threadId: ctx.threadId,
        senderId: { not: ctx.viewerUserId },
        readAt: null,
      },
      data: { readAt: new Date() },
    });

    if (result.count > 0) {
      // Solo quien escribió necesita enterarse de la confirmación.
      publishAll([`user:${ctx.counterpartUserId}`], {
        type: "chat:message",
        threadId: ctx.threadId,
        messageId: "read",
      });
    }

    return { ok: true, marked: result.count };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

/** Avisa "escribiendo…" al otro lado (spec §7.11). */
export async function notifyTyping(
  threadId: string,
): Promise<ActionResult<object>> {
  try {
    const resolved = await withThread(threadId);
    if (!resolved.ok) return resolved;
    const { ctx } = resolved;

    touchPresence(ctx.viewerUserId);
    publishAll([`user:${ctx.counterpartUserId}`], {
      type: "chat:typing",
      threadId: ctx.threadId,
      senderId: ctx.viewerUserId,
    });

    return { ok: true };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

// ------------------------------------------------------------ Historial

/** Página anterior del historial (spec §14: paginación por cursor). */
export async function loadOlderMessages(
  threadId: string,
  cursor: string,
): Promise<ActionResult<{ messages: ChatMessageDTO[]; nextCursor: string | null }>> {
  try {
    const resolved = await withThread(threadId);
    if (!resolved.ok) return resolved;

    const page = await getMessagesPage(resolved.ctx, cursor);
    return { ok: true, ...page };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

/**
 * Novedades desde `sinceIso`. La pide el cliente cuando llega un evento SSE
 * del hilo, y de vez en cuando como red de seguridad.
 *
 * De paso anota el latido de presencia: estar pidiendo novedades es la señal
 * de que la persona sigue frente a la conversación.
 */
export async function pullThreadUpdates(
  threadId: string,
  sinceIso: string,
): Promise<
  ActionResult<{
    messages: ChatMessageDTO[];
    readIds: string[];
    nowIso: string;
    online: boolean;
    presenceLabel: string;
  }>
> {
  try {
    const resolved = await withThread(threadId);
    if (!resolved.ok) return resolved;
    const { ctx } = resolved;

    touchPresence(ctx.viewerUserId);

    const [updates, presence] = await Promise.all([
      getThreadUpdates(ctx, sinceIso),
      getThreadPresence(ctx),
    ]);

    return {
      ok: true,
      ...updates,
      online: presence.online,
      presenceLabel: presence.label,
    };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

// -------------------------------------------------- Abrir una conversación

/**
 * Abre (o recupera) el hilo del paciente con un profesional que lo atiende.
 * Es idempotente: `ChatThread` tiene única `[patientId, professionalId]`.
 */
export async function startThread(
  professionalId: string,
): Promise<ActionResult<{ threadId: string }>> {
  try {
    const { user, patientId } = await requirePatient();

    const allowed = await canStartThread(patientId, professionalId);
    if (!allowed.ok) return fail(allowed.error);

    const existing = await prisma.chatThread.findUnique({
      where: { patientId_professionalId: { patientId, professionalId } },
      select: { id: true },
    });
    if (existing) return { ok: true, threadId: existing.id };

    const professional = await prisma.professional.findUniqueOrThrow({
      where: { id: professionalId },
      select: { specialty: true },
    });

    const thread = await prisma.chatThread.create({
      data: { patientId, professionalId, specialty: professional.specialty },
      select: { id: true },
    });

    await audit({
      actorId: user.id,
      action: "CHAT_THREAD_STARTED",
      entityType: "ChatThread",
      entityId: thread.id,
      detail: { professionalId },
    });

    return { ok: true, threadId: thread.id };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

import "server-only";

import { prisma } from "@/lib/db";
import { publish } from "@/lib/events";
import { serializeList, type NotificationChannel } from "@/lib/enums";

/**
 * Notificador multicanal (spec §11).
 *
 * El canal in-app siempre persiste en `Notification` y empuja por SSE.
 * Correo y WhatsApp pasan por adaptadores; por defecto escriben en consola.
 *
 * Regla de privacidad: los mensajes de correo y WhatsApp **nunca** llevan
 * datos clínicos, solo un aviso genérico con enlace a la app.
 */

export type NotifyInput = {
  userId: string;
  type: string;
  title: string;
  body: string;
  link?: string;
  channels?: NotificationChannel[];
  /** Texto neutro para correo/WhatsApp. Si falta, se usa uno genérico. */
  externalBody?: string;
  email?: string | null;
  phone?: string | null;
};

const GENERIC_EXTERNAL =
  "Tienes una actualización en tu app de Salud Vital. Entra para verla.";

export interface MailAdapter {
  send(input: { to: string; subject: string; text: string }): Promise<void>;
}

export interface WhatsAppAdapter {
  send(input: { to: string; text: string }): Promise<void>;
}

export interface PushAdapter {
  send(input: { userId: string; title: string; body: string; link?: string }): Promise<void>;
}

class ConsoleMailAdapter implements MailAdapter {
  async send({ to, subject, text }: { to: string; subject: string; text: string }) {
    console.info(`[correo → ${to}] ${subject}\n${text}`);
  }
}

class MockWhatsAppAdapter implements WhatsAppAdapter {
  async send({ to, text }: { to: string; text: string }) {
    console.info(`[whatsapp → ${to}] ${text}`);
  }
}

class MockPushAdapter implements PushAdapter {
  async send({ userId, title }: { userId: string; title: string }) {
    // Sin llaves VAPID configuradas, el push solo se registra.
    console.info(`[push → ${userId}] ${title}`);
  }
}

export const mailer: MailAdapter = new ConsoleMailAdapter();
export const whatsapp: WhatsAppAdapter = new MockWhatsAppAdapter();
export const pusher: PushAdapter = new MockPushAdapter();

export async function notify(input: NotifyInput) {
  const channels = input.channels ?? ["INAPP"];

  const notification = await prisma.notification.create({
    data: {
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      link: input.link ?? null,
      channels: serializeList(channels),
    },
  });

  publish(`user:${input.userId}`, {
    type: "notification",
    notificationId: notification.id,
    title: input.title,
    body: input.body,
    link: input.link ?? null,
  });

  const external = input.externalBody ?? GENERIC_EXTERNAL;

  if (channels.includes("EMAIL") && input.email) {
    await mailer.send({
      to: input.email,
      subject: input.title,
      text: external,
    });
  }

  if (channels.includes("WHATSAPP") && input.phone) {
    await whatsapp.send({ to: input.phone, text: external });
  }

  if (channels.includes("PUSH")) {
    await pusher.send({
      userId: input.userId,
      title: input.title,
      body: input.body,
      link: input.link,
    });
  }

  return notification;
}

/** Notifica a un paciente resolviendo su correo y teléfono. */
export async function notifyPatient(
  patientId: string,
  input: Omit<NotifyInput, "userId" | "email" | "phone">,
) {
  const patient = await prisma.patient.findUnique({
    where: { id: patientId },
    select: { user: { select: { id: true, email: true, phone: true } } },
  });
  if (!patient) return null;
  return notify({
    ...input,
    userId: patient.user.id,
    email: patient.user.email,
    phone: patient.user.phone,
  });
}

/** Notifica a un profesional por su id de `Professional`. */
export async function notifyProfessional(
  professionalId: string,
  input: Omit<NotifyInput, "userId" | "email" | "phone">,
) {
  const pro = await prisma.professional.findUnique({
    where: { id: professionalId },
    select: { user: { select: { id: true, email: true, phone: true } } },
  });
  if (!pro) return null;
  return notify({
    ...input,
    userId: pro.user.id,
    email: pro.user.email,
    phone: pro.user.phone,
  });
}

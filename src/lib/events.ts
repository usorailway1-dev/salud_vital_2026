import "server-only";

import { EventEmitter } from "node:events";

/**
 * Bus de eventos para tiempo real (spec §2, §11).
 *
 * La spec pide Postgres LISTEN/NOTIFY; con SQLite usamos un EventEmitter en
 * proceso, que cubre el mismo contrato (`publish` / `subscribe`). Para varias
 * instancias basta sustituir este módulo por una implementación con Redis o
 * LISTEN/NOTIFY sin tocar a quien lo consume. Ver DECISIONES.md.
 */

export type EventChannel =
  | `user:${string}`
  | `patient:${string}`
  | `professional:${string}`
  | `branch:${string}`
  | "ops";

export type AppEvent =
  | { type: "checkin"; appointmentId: string; patientId: string; roomName: string | null }
  | { type: "appointment:changed"; appointmentId: string; status: string }
  | { type: "notification"; notificationId: string; title: string; body: string; link: string | null }
  | { type: "chat:message"; threadId: string; messageId: string }
  | { type: "chat:typing"; threadId: string; senderId: string }
  | { type: "lab:ready"; studyId: string }
  | { type: "order:status"; orderId: string; status: string }
  | { type: "ops:activity"; label: string; detail: string; tone: string }
  | { type: "ping" };

type Envelope = { channel: EventChannel; event: AppEvent; at: string };

const globalForBus = globalThis as unknown as { svBus?: EventEmitter };

const bus =
  globalForBus.svBus ??
  (() => {
    const e = new EventEmitter();
    // Muchas pestañas abiertas = muchos suscriptores; evitamos el aviso de fuga.
    e.setMaxListeners(0);
    globalForBus.svBus = e;
    return e;
  })();

export function publish(channel: EventChannel, event: AppEvent): void {
  const envelope: Envelope = { channel, event, at: new Date().toISOString() };
  bus.emit(channel, envelope);
}

/** Publica el mismo evento en varios canales (p. ej. paciente + profesional + ops). */
export function publishAll(channels: EventChannel[], event: AppEvent): void {
  for (const channel of new Set(channels)) publish(channel, event);
}

export function subscribe(
  channels: EventChannel[],
  listener: (envelope: Envelope) => void,
): () => void {
  const unique = [...new Set(channels)];
  for (const channel of unique) bus.on(channel, listener);
  return () => {
    for (const channel of unique) bus.off(channel, listener);
  };
}

import "server-only";

import { createSignedToken, verifySignedToken } from "@/lib/crypto";

/**
 * QR de llegada (spec §7.1).
 *
 * El token va firmado, está ligado a la cita y a un `nonce` que se rota al
 * consumirse (uso único). Es válido desde 2 h antes hasta el fin de la cita.
 */

const SCOPE = "qr-checkin";

export function buildCheckInToken(input: {
  appointmentId: string;
  nonce: string;
  endsAt: Date;
}): string {
  const ttlMs = Math.max(60_000, input.endsAt.getTime() - Date.now());
  return createSignedToken(
    `${input.appointmentId}:${input.nonce}`,
    ttlMs,
    SCOPE,
  );
}

export type ParsedCheckInToken =
  | { ok: true; appointmentId: string; nonce: string }
  | { ok: false; error: string };

export function parseCheckInToken(token: string): ParsedCheckInToken {
  const result = verifySignedToken(token, SCOPE);
  if (!result.ok) {
    const messages = {
      EXPIRED: "El código QR ya venció. Pide uno nuevo en la app.",
      BAD_SIGNATURE: "El código QR no es válido.",
      MALFORMED: "El código QR no es válido.",
    } as const;
    return { ok: false, error: messages[result.reason] };
  }
  const [appointmentId, nonce] = result.payload.split(":");
  if (!appointmentId || !nonce) {
    return { ok: false, error: "El código QR no es válido." };
  }
  return { ok: true, appointmentId, nonce };
}

/** El QR se puede mostrar desde 2 h antes del inicio. */
export const QR_WINDOW_BEFORE_MS = 2 * 60 * 60 * 1000;

export function qrIsOpen(startsAt: Date, endsAt: Date, now = new Date()): boolean {
  return (
    now.getTime() >= startsAt.getTime() - QR_WINDOW_BEFORE_MS &&
    now.getTime() <= endsAt.getTime()
  );
}

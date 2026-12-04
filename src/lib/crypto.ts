import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

function secret(): string {
  const value = process.env.APP_SECRET;
  if (!value) {
    throw new Error("Falta APP_SECRET en el entorno.");
  }
  return value;
}

/** Token aleatorio seguro, en base64url. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/**
 * Alfabeto sin caracteres que se confunden al dictar: no hay O ni 0, ni I ni
 * 1. Son exactamente 32 símbolos, así que tomar un byte módulo 32 reparte
 * parejo —256 es múltiplo de 32— y ninguna letra sale favorecida.
 */
const SIN_AMBIGUOS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Contraseña temporal para una cuenta que abrió otra persona en mostrador.
 *
 * Se dicta en voz alta o se anota en un papel, de ahí el prefijo legible y el
 * guion: "Vital-K7M3PQ". Cumple el mínimo de ocho caracteres con letra y
 * número que exige el cambio de contraseña del perfil, para que el paciente
 * pueda sustituirla sin tropezar con la validación.
 */
export function temporaryPassword(): string {
  let suffix = "";
  for (const byte of randomBytes(6)) {
    suffix += SIN_AMBIGUOS[byte % SIN_AMBIGUOS.length];
  }
  return `Vital-${suffix}`;
}

/** Firma HMAC-SHA256 en base64url. */
export function sign(payload: string, scope = "default"): string {
  return createHmac("sha256", secret()).update(`${scope}:${payload}`).digest("base64url");
}

/** Comparación en tiempo constante. */
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Crea un token firmado con caducidad: `payload.expMs.firma`.
 * Se usa para el QR de llegada y para las URLs de descarga de archivos.
 */
export function createSignedToken(
  payload: string,
  ttlMs: number,
  scope = "default",
): string {
  const exp = Date.now() + ttlMs;
  const body = `${payload}.${exp}`;
  return `${body}.${sign(body, scope)}`;
}

export type VerifiedToken =
  | { ok: true; payload: string }
  | { ok: false; reason: "MALFORMED" | "EXPIRED" | "BAD_SIGNATURE" };

export function verifySignedToken(token: string, scope = "default"): VerifiedToken {
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "MALFORMED" };
  const [payload, expRaw, signature] = parts;
  const exp = Number(expRaw);
  if (!Number.isFinite(exp)) return { ok: false, reason: "MALFORMED" };
  const expected = sign(`${payload}.${expRaw}`, scope);
  if (!safeEqual(signature, expected)) return { ok: false, reason: "BAD_SIGNATURE" };
  if (Date.now() > exp) return { ok: false, reason: "EXPIRED" };
  return { ok: true, payload };
}

/**
 * Firma electrónica interna de una nota o receta (spec §13):
 * hash SHA-256 del contenido + autor + sello de tiempo.
 * No es e.firma del SAT; es verificable dentro del sistema.
 */
export function clinicalSignature(input: {
  content: string;
  authorId: string;
  signedAt: Date;
}): string {
  return createHash("sha256")
    .update(`${input.content}|${input.authorId}|${input.signedAt.toISOString()}|${secret()}`)
    .digest("hex");
}

/**
 * Reglas del alta de pacientes: folio y correo.
 *
 * Módulo puro —sin base de datos y sin `server-only`— para que el diálogo de
 * alta pueda usar las mismas etiquetas que el servidor y para poder probarlo
 * sin levantar nada (`tests/unit/patients.test.ts`).
 */

/** Primer folio de la clínica. El prototipo arranca en PAC-00500 (spec §5). */
export const FIRST_FOLIO_NUMBER = 500;

const FOLIO_PREFIX = "PAC-";
const FOLIO_DIGITS = 5;

export function formatFolio(n: number): string {
  return `${FOLIO_PREFIX}${String(n).padStart(FOLIO_DIGITS, "0")}`;
}

/**
 * Folio siguiente al más alto que exista.
 *
 * Antes se calculaba como `500 + total de pacientes`, que da el folio correcto
 * solo mientras nadie se dé de baja: al borrar un expediente, el total baja y
 * el siguiente alta reclama un folio ya usado. Partir del máximo nunca
 * retrocede. Aun así el llamador reintenta ante un choque de unicidad, porque
 * dos recepcionistas guardando a la vez leen el mismo máximo.
 */
export function nextFolio(lastFolio: string | null | undefined): string {
  const n = folioNumber(lastFolio);
  return formatFolio(n === null ? FIRST_FOLIO_NUMBER : n + 1);
}

/** Parte numérica del folio, o `null` si no tiene el formato esperado. */
export function folioNumber(folio: string | null | undefined): number | null {
  if (!folio) return null;
  const match = /^PAC-(\d+)$/.exec(folio.trim().toUpperCase());
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isSafeInteger(n) ? n : null;
}

/**
 * Texto comparable: sin acentos, en minúsculas y con los espacios colapsados.
 * "  Mariana  LÓPEZ " y "mariana lopez" tienen que verse iguales al buscar un
 * expediente repetido.
 *
 * Quita los diacríticos por código de carácter en vez de con una clase de
 * expresión regular: el rango combinante son caracteres invisibles en el
 * archivo fuente y ya nos costó una vez que una herramienta los destrozara.
 */
export function normalizeForSearch(value: string): string {
  const descompuesto = value.normalize("NFD");
  let limpio = "";
  for (const ch of descompuesto) {
    const code = ch.charCodeAt(0);
    const esDiacritico = code >= 0x300 && code <= 0x36f;
    if (!esDiacritico) limpio += ch;
  }
  return limpio.toLowerCase().split(/\s+/).join(" ").trim();
}

// ------------------------------------------------------------------ Correo

/**
 * Dominio de los expedientes abiertos sin correo.
 *
 * `User.email` es único y obligatorio, pero en mostrador llega gente sin
 * correo a la mano. En lugar de obligar al recepcionista a inventar una
 * dirección —que es lo que acaba pasando, y entonces la basura es
 * indistinguible de un correo real— guardamos una derivada del folio.
 *
 * El TLD `.local` está reservado (RFC 6762) y jamás resuelve: ni se le puede
 * escribir por accidente, ni colisiona con el correo verdadero de nadie.
 */
export const NO_EMAIL_DOMAIN = "sin-correo.saludvital.local";

export function placeholderEmail(folio: string): string {
  return `${folio.trim().toLowerCase()}@${NO_EMAIL_DOMAIN}`;
}

export function isPlaceholderEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(`@${NO_EMAIL_DOMAIN}`);
}

/**
 * El correo que se le enseña a una persona, o `null` si el expediente se abrió
 * sin uno. Toda pantalla que muestre el correo del paciente debe pasar por
 * aquí: el relleno es un detalle de implementación y enseñarlo haría que
 * alguien intente escribirle ahí.
 */
export function displayEmail(email: string): string | null {
  return isPlaceholderEmail(email) ? null : email;
}

// -------------------------------------------------------------- Duplicados

/** Por qué un expediente existente se parece al que se está dando de alta. */
export type DuplicateReason = "EMAIL" | "PHONE" | "NAME";

export const DUPLICATE_REASON_LABEL: Record<DuplicateReason, string> = {
  EMAIL: "Mismo correo",
  PHONE: "Mismo teléfono",
  NAME: "Nombre parecido",
};

/** Cómo está el acceso del paciente a la app, para la interfaz. */
export type AppAccess = "ACTIVE" | "NO_EMAIL" | "DISABLED";

export function appAccessOf(account: {
  email: string;
  active: boolean;
}): AppAccess {
  if (isPlaceholderEmail(account.email)) return "NO_EMAIL";
  return account.active ? "ACTIVE" : "DISABLED";
}

export const APP_ACCESS_LABEL: Record<AppAccess, string> = {
  ACTIVE: "Puede entrar a la app",
  NO_EMAIL: "Sin acceso a la app",
  DISABLED: "Cuenta desactivada",
};

/**
 * Formatos en español de México (spec §14).
 * Todo se renderiza en la zona horaria de la clínica para que servidor y
 * cliente coincidan (evita el desfase de hidratación).
 */

export const CLINIC_TZ =
  process.env.NEXT_PUBLIC_CLINIC_TIMEZONE ??
  process.env.CLINIC_TIMEZONE ??
  "America/Mexico_City";

const cache = new Map<string, Intl.DateTimeFormat>();

function fmt(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = JSON.stringify(options);
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("es-MX", { timeZone: CLINIC_TZ, ...options });
    cache.set(key, f);
  }
  return f;
}

function cap(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// ------------------------------------------------------------------ Moneda

/** "$650" — para listas y tarjetas. */
export function money(amount: number): string {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

/** "$1,100 MXN" — para el paso de pago. */
export function moneyMXN(amount: number): string {
  return `${money(amount)} MXN`;
}

export function number(value: number, decimals = 0): string {
  return new Intl.NumberFormat("es-MX", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

/**
 * Tamaño de archivo en la unidad que se lee de un vistazo: "840 KB", "2.4 MB".
 *
 * Usamos múltiplos de 1024 porque es lo que reporta el sistema operativo al
 * lado del archivo que el usuario acaba de elegir, y que no cuadren confunde.
 */
export function fileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024) return "1 KB";
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${number(kb / 1024, 1)} MB`;
}

// ------------------------------------------------------------------ Fechas

/** "Miércoles 18 de noviembre" (es-MX intercala una coma; la spec no la lleva). */
export function longDate(date: Date): string {
  return cap(
    fmt({ weekday: "long", day: "numeric", month: "long" })
      .format(date)
      .replace(",", ""),
  );
}

/**
 * "Jue 19 nov". es-MX devuelve "jue, 19 de nov."; quitamos puntos, coma y el
 * "de" para que coincida con el formato del prototipo.
 */
export function shortDate(date: Date): string {
  return cap(tidy(fmt({ weekday: "short", day: "numeric", month: "short" }).format(date)));
}

function tidy(text: string): string {
  return text
    .replace(/\./g, "")
    .replace(/,/g, "")
    .replace(/ de /g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** "Jue 19 nov · 10:30" */
export function shortDateTime(date: Date): string {
  return `${shortDate(date)} · ${time(date)}`;
}

/** "10:30" */
export function time(date: Date): string {
  return fmt({ hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
}

/** "19 nov" */
export function dayMonth(date: Date): string {
  return tidy(fmt({ day: "numeric", month: "short" }).format(date));
}

/** "NOV" — para el bloque de fecha de la tarjeta de cita. */
export function monthAbbr(date: Date): string {
  return fmt({ month: "short" }).format(date).replace(/\./g, "").toUpperCase();
}

/** "19" */
export function dayNumber(date: Date): string {
  return fmt({ day: "numeric" }).format(date);
}

/** "L" "M" "M" "J" "V" "S" "D" — tira semanal. */
export function weekdayLetter(date: Date): string {
  const letters = ["D", "L", "M", "M", "J", "V", "S"];
  return letters[weekdayInTz(date)];
}

/** "Jue" */
export function weekdayShort(date: Date): string {
  return cap(tidy(fmt({ weekday: "short" }).format(date)));
}

/** "hoy" / "mañana" / "Jue 19 nov" */
export function relativeDay(date: Date, now = new Date()): string {
  const a = dayKey(date);
  const b = dayKey(now);
  if (a === b) return "hoy";
  const tomorrow = new Date(now.getTime() + 86_400_000);
  if (a === dayKey(tomorrow)) return "mañana";
  const yesterday = new Date(now.getTime() - 86_400_000);
  if (a === dayKey(yesterday)) return "ayer";
  return shortDate(date);
}

/** "hace 12 s" / "hace 3 min" */
export function sinceLabel(date: Date, now = new Date()): string {
  const secs = Math.round((now.getTime() - date.getTime()) / 1000);
  if (secs < 10) return "hace un momento";
  if (secs < 60) return `hace ${secs} s`;
  const mins = Math.round(secs / 60);
  if (mins < 60) return `hace ${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `hace ${hours} h`;
  return shortDate(date);
}

// -------------------------------------------------------- Claves de día/TZ

/** Clave YYYY-MM-DD en la zona de la clínica (para logs diarios). */
export function dayKey(date: Date): string {
  const parts = fmt({ year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(date)
    .reduce<Record<string, string>>((acc, p) => {
      acc[p.type] = p.value;
      return acc;
    }, {});
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** Día de la semana (0 = domingo) en la zona de la clínica. */
export function weekdayInTz(date: Date): number {
  const name = new Intl.DateTimeFormat("en-US", {
    timeZone: CLINIC_TZ,
    weekday: "short",
  }).format(date);
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(name);
}

/** Minutos desde medianoche en la zona de la clínica. */
export function minutesInDay(date: Date): number {
  const parts = fmt({ hour: "2-digit", minute: "2-digit", hour12: false })
    .formatToParts(date)
    .reduce<Record<string, string>>((acc, p) => {
      acc[p.type] = p.value;
      return acc;
    }, {});
  return Number(parts.hour) * 60 + Number(parts.minute);
}

/** "08:30" → 510 */
export function parseHHMM(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** 510 → "08:30" */
export function toHHMM(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

// ------------------------------------------- Horas de pared de la clínica

/**
 * Desfase (ms) entre la zona de la clínica y UTC en un instante dado.
 * Se calcula con `Intl` para respetar el horario de verano.
 */
function tzOffsetMs(instant: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: CLINIC_TZ,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })
    .formatToParts(instant)
    .reduce<Record<string, string>>((acc, p) => {
      acc[p.type] = p.value;
      return acc;
    }, {});

  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour) % 24,
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - instant.getTime();
}

/**
 * Instante real que corresponde a una hora de pared de la clínica.
 *
 * Hace falta porque el servidor puede estar en otra zona (por ejemplo
 * America/Mazatlan) y `new Date().setHours(10, 30)` daría las 11:30 en la
 * zona de la clínica. Se refina dos veces para caer bien en los días de
 * cambio de horario.
 */
export function clinicWallTime(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  let ts = guess - tzOffsetMs(new Date(guess));
  ts = guess - tzOffsetMs(new Date(ts));
  return new Date(ts);
}

/** Año, mes y día de un instante, en la zona de la clínica. */
export function clinicDateParts(date: Date): {
  year: number;
  month: number;
  day: number;
} {
  const [year, month, day] = dayKey(date).split("-").map(Number);
  return { year, month, day };
}

/** Medianoche de la clínica del día al que pertenece `date`. */
export function startOfDay(date: Date): Date {
  const { year, month, day } = clinicDateParts(date);
  return clinicWallTime(year, month, day, 0, 0);
}

/** Último milisegundo del día de la clínica. */
export function endOfDay(date: Date): Date {
  return new Date(startOfDay(date).getTime() + 86_400_000 - 1);
}

/** Hora de pared de la clínica (`"HH:MM"`) dentro del día de `date`. */
export function clinicTimeOnDay(date: Date, hhmm: string): Date {
  const { year, month, day } = clinicDateParts(date);
  const [hour, minute] = hhmm.split(":").map(Number);
  return clinicWallTime(year, month, day, hour, minute);
}

// ------------------------------------------------------------- Aritmética

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

export function sameDay(a: Date, b: Date): boolean {
  return dayKey(a) === dayKey(b);
}

/** Lunes de la semana de `date`, a medianoche de la clínica. */
export function startOfWeek(date: Date): Date {
  const weekday = weekdayInTz(date);
  const diff = weekday === 0 ? -6 : 1 - weekday;
  return startOfDay(addDays(date, diff));
}

/** Edad en años cumplidos. */
export function age(birthDate: Date, now = new Date()): number {
  let years = now.getFullYear() - birthDate.getFullYear();
  const m = now.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birthDate.getDate())) years--;
  return years;
}

/** Iniciales a partir del nombre ("Mariana López Herrera" → "ML"). */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

/** Paleta de avatares de la marca (spec §3.1). */
export const AVATAR_COLORS = [
  "#0E3B52",
  "#2F5BA8",
  "#1C5470",
  "#0F7A5E",
  "#B4540A",
  "#55677A",
] as const;

/** Color para un avatar nuevo, repartiendo la paleta por turnos. */
export function avatarColorFor(index: number): string {
  return AVATAR_COLORS[Math.abs(Math.trunc(index)) % AVATAR_COLORS.length];
}

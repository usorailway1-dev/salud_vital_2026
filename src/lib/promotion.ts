import {
  PROMOTION_COLORS,
  type PromotionAudience,
  type PromotionStatus,
} from "@/lib/enums";

/**
 * Reglas de una promoción (spec §9.4).
 *
 * Vive en `lib/` porque las comparten tres sitios que no pueden importarse
 * entre sí: el trabajo programado que mueve los estados, la acción que guarda
 * el formulario y el editor de marketing, que es un componente de cliente y
 * por tanto no puede tocar nada marcado como `server-only`.
 */

// ------------------------------------------------------------------ Límites

/** Lo que cabe en el banner sin romper el diseño (spec §9.4). */
export const PROMO_LIMITS = {
  title: 48,
  subtitle: 60,
  ctaText: 20,
} as const;

/** Las áreas que marketing puede etiquetar en el banner (spec §9.4). */
export const PROMOTION_TAGS = [
  "Psicología",
  "Nutrición",
  "Fisioterapia",
  "Laboratorio",
  "Farmacia",
  "Nuevo servicio",
] as const;

/**
 * Destinos permitidos para el botón.
 *
 * Es una lista cerrada y no un campo libre a propósito: el destino se pinta
 * como enlace en el Inicio de todos los pacientes, así que un error de dedo
 * sería un banner que lleva a una pantalla que no existe, y un campo abierto
 * sería una redirección a donde sea desde dentro de la app.
 */
export const PROMOTION_TARGETS = [
  { value: "/app/agendar", label: "Agendar · cualquier servicio" },
  { value: "/app/agendar?servicio=fisioterapia", label: "Agendar · Fisioterapia" },
  { value: "/app/agendar?servicio=nutricion", label: "Agendar · Nutrición" },
  { value: "/app/agendar?servicio=psicologia", label: "Agendar · Psicología" },
  { value: "/app/agendar?servicio=medicina", label: "Agendar · Medicina general" },
  { value: "/app/agendar?servicio=laboratorio", label: "Agendar · Laboratorio" },
  { value: "/app/farmacia", label: "Farmacia" },
  { value: "/app/laboratorio", label: "Laboratorio · mis estudios" },
  { value: "/app/salud", label: "Mi salud" },
] as const;

export function isPromotionTarget(value: string): boolean {
  return PROMOTION_TARGETS.some((target) => target.value === value);
}

export function isPromotionColor(value: string): boolean {
  return (PROMOTION_COLORS as readonly string[]).includes(value);
}

// ------------------------------------------------------------------ Estados

export type PromotionWindow = {
  startsAt: Date;
  endsAt: Date;
  enabled: boolean;
};

/**
 * Estado que le toca a una promoción ya publicada, según su vigencia y su
 * switch. El orden importa: una promoción que ya terminó se lee "Finalizada"
 * aunque además tenga el switch apagado.
 */
export function promotionStatusFor(
  window: PromotionWindow,
  now = new Date(),
): Exclude<PromotionStatus, "DRAFT"> {
  if (window.endsAt < now) return "ENDED";
  if (!window.enabled) return "PAUSED";
  if (window.startsAt > now) return "SCHEDULED";
  return "PUBLISHED";
}

/**
 * Estado que le toca a una promoción cualquiera.
 *
 * Un borrador nunca se publica solo: mientras marketing no apriete "Publicar
 * en la app", las fechas no lo mueven de ahí. Todo lo demás sí se recalcula,
 * incluida una promoción finalizada a la que le extendieron la vigencia.
 */
export function rolledPromotionStatus(
  current: PromotionStatus,
  window: PromotionWindow,
  now = new Date(),
): PromotionStatus {
  if (current === "DRAFT") return "DRAFT";
  return promotionStatusFor(window, now);
}

/** Solo lo que está `PUBLISHED` llega al carrusel del paciente. */
export function isLivePromotion(status: PromotionStatus): boolean {
  return status === "PUBLISHED";
}

// ------------------------------------------------------------------ Métricas

/** Clics entre vistas, en porcentaje. Sin vistas no hay tasa que mostrar. */
export function clickThroughRate(views: number, clicks: number): number | null {
  if (views <= 0) return null;
  return (clicks / views) * 100;
}

export const AUDIENCE_HINT: Record<PromotionAudience, string> = {
  ALL: "Llega a todos los pacientes con cuenta.",
  ACTIVE_FISIO: "Solo a quienes tuvieron una cita de Fisioterapia en los últimos 90 días.",
  NO_APPOINTMENT_60D: "Solo a quienes llevan más de 60 días sin pisar la clínica.",
};

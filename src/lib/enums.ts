/**
 * Enumerados del dominio (spec §4, §5, §6).
 *
 * SQLite no soporta `enum` en Prisma, así que viven aquí como uniones de
 * TypeScript. Cada uno trae su lista de valores (para Zod) y sus etiquetas en
 * español de México (para la interfaz).
 */

// ------------------------------------------------------------------ Roles

export const ROLES = [
  "PATIENT",
  "PROFESSIONAL",
  "RECEPTION",
  "DIRECTOR",
  "MARKETING",
  "PHARMACY",
  "LAB",
  "SUPERADMIN",
] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  PATIENT: "Paciente",
  PROFESSIONAL: "Profesional",
  RECEPTION: "Recepción",
  DIRECTOR: "Dirección",
  MARKETING: "Marketing",
  PHARMACY: "Farmacia",
  LAB: "Laboratorio",
  SUPERADMIN: "Superadministración",
};

/** Roles que nunca pueden ver contenido clínico (spec §4.2 regla 7). */
export const ADMIN_ONLY_ROLES: Role[] = [
  "RECEPTION",
  "DIRECTOR",
  "MARKETING",
  "PHARMACY",
  "LAB",
];

// -------------------------------------------------------------------- Sexo

export const SEXES = ["F", "M", "X"] as const;
export type Sex = (typeof SEXES)[number];

export const SEX_LABEL: Record<Sex, string> = {
  F: "Femenino",
  M: "Masculino",
  X: "Prefiero no decirlo",
};

/**
 * Etiqueta a prueba de registros viejos: el campo es un `String` en la base,
 * no un enum, así que un valor fuera de catálogo se muestra tal cual en vez de
 * salir como "undefined" en medio del expediente.
 */
export function sexLabel(sex: string): string {
  return SEX_LABEL[sex as Sex] ?? sex;
}

// ------------------------------------------------------------- Especialidad

export const SPECIALTIES = [
  "FISIO",
  "NUTRI",
  "PSICO",
  "MEDICINA",
  "ESPECIALIDADES",
  "LABORATORIO",
] as const;
export type Specialty = (typeof SPECIALTIES)[number];

export const SPECIALTY_LABEL: Record<Specialty, string> = {
  FISIO: "Fisioterapia",
  NUTRI: "Nutrición",
  PSICO: "Psicología",
  MEDICINA: "Medicina general",
  ESPECIALIDADES: "Especialidades",
  LABORATORIO: "Laboratorio",
};

/** Etiqueta corta para tarjetas y badges. */
export const SPECIALTY_SHORT: Record<Specialty, string> = {
  FISIO: "Fisioterapia",
  NUTRI: "Nutrición",
  PSICO: "Psicología",
  MEDICINA: "Medicina",
  ESPECIALIDADES: "Especialidades",
  LABORATORIO: "Laboratorio",
};

/** Tinte por especialidad (spec §3.1). */
export const SPECIALTY_TINT: Record<
  Specialty,
  { bg: string; fg: string; className: string }
> = {
  FISIO: { bg: "#EAF1FB", fg: "#2F5BA8", className: "bg-ice text-blue" },
  NUTRI: { bg: "#E3F4EE", fg: "#0F7A5E", className: "bg-green-bg text-green" },
  PSICO: {
    bg: "#FDF0E3",
    fg: "#B4540A",
    className: "bg-orange-bg text-orange",
  },
  MEDICINA: { bg: "#EAF1FB", fg: "#2F5BA8", className: "bg-ice text-blue" },
  ESPECIALIDADES: {
    bg: "#EAF1FB",
    fg: "#2F5BA8",
    className: "bg-ice text-blue",
  },
  LABORATORIO: {
    bg: "#E3F4EE",
    fg: "#0F7A5E",
    className: "bg-green-bg text-green",
  },
};

/**
 * Psicología nunca forma parte de una referencia interna
 * (spec §4.2 regla 4). Se valida en el modelo y en la interfaz.
 */
export const NEVER_SHAREABLE_SPECIALTIES: Specialty[] = ["PSICO"];

// -------------------------------------------------------------------- Citas

export const APPOINTMENT_STATUSES = [
  "PENDING_CONFIRMATION",
  "CONFIRMED",
  "CHECKED_IN",
  "IN_CONSULTATION",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const APPOINTMENT_STATUS_LABEL: Record<AppointmentStatus, string> = {
  PENDING_CONFIRMATION: "Por confirmar",
  CONFIRMED: "Confirmada",
  CHECKED_IN: "Llegó · QR",
  IN_CONSULTATION: "En consulta",
  COMPLETED: "Atendido",
  CANCELLED: "Cancelada",
  NO_SHOW: "No asistió",
};

/** Transiciones válidas de la máquina de estados (spec §6.1). */
export const APPOINTMENT_TRANSITIONS: Record<
  AppointmentStatus,
  AppointmentStatus[]
> = {
  PENDING_CONFIRMATION: ["CONFIRMED", "CANCELLED", "NO_SHOW"],
  CONFIRMED: ["CHECKED_IN", "CANCELLED", "NO_SHOW"],
  CHECKED_IN: ["IN_CONSULTATION", "COMPLETED"],
  IN_CONSULTATION: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

export const PAYMENT_MODES = ["ONLINE", "AT_DESK"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const PAYMENT_MODE_LABEL: Record<PaymentMode, string> = {
  ONLINE: "Pagada",
  AT_DESK: "Pago en recepción",
};

export const CHECKIN_METHODS = ["QR", "MANUAL"] as const;
export type CheckInMethod = (typeof CHECKIN_METHODS)[number];

// ------------------------------------------------------------------- Pagos

export const PAYMENT_METHOD_KINDS = [
  "CARD_ONLINE",
  "CASH",
  "TERMINAL",
  "CREDIT",
] as const;
export type PaymentMethodKind = (typeof PAYMENT_METHOD_KINDS)[number];

export const PAYMENT_METHOD_LABEL: Record<PaymentMethodKind, string> = {
  CARD_ONLINE: "Tarjeta en línea",
  CASH: "Efectivo",
  TERMINAL: "Terminal",
  CREDIT: "Saldo a favor",
};

export const PAYMENT_STATUSES = [
  "PENDING",
  "PAID",
  "FAILED",
  "REFUNDED",
  "CREDITED",
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  PENDING: "Pendiente",
  PAID: "Pagado",
  FAILED: "Fallido",
  REFUNDED: "Reembolsado",
  CREDITED: "Convertido en saldo",
};

export const RECONCILIATION_STATUSES = [
  "RECONCILED",
  "COLLECTED",
  "TO_RECONCILE",
] as const;
export type ReconciliationStatus = (typeof RECONCILIATION_STATUSES)[number];

export const RECONCILIATION_LABEL: Record<ReconciliationStatus, string> = {
  RECONCILED: "Conciliado",
  COLLECTED: "Cobrado",
  TO_RECONCILE: "Por conciliar",
};

// --------------------------------------------------------------- Espacios

export const ROOM_KINDS = [
  "MEDICINA",
  "FISIOTERAPIA",
  "NUTRICION",
  "ESPECIALIDADES",
  "PSICOLOGIA",
  "LABORATORIO",
  "MOSTRADOR",
  "RESERVA",
] as const;
export type RoomKind = (typeof ROOM_KINDS)[number];

export const ROOM_KIND_LABEL: Record<RoomKind, string> = {
  MEDICINA: "Medicina",
  FISIOTERAPIA: "Fisioterapia",
  NUTRICION: "Nutrición",
  ESPECIALIDADES: "Especialidades",
  PSICOLOGIA: "Psicología",
  LABORATORIO: "Laboratorio",
  MOSTRADOR: "Mostrador",
  RESERVA: "Reserva",
};

export const ROOM_MANUAL_STATUSES = ["AVAILABLE", "MAINTENANCE"] as const;
export type RoomManualStatus = (typeof ROOM_MANUAL_STATUSES)[number];

// ------------------------------------------------------------- Documentos

export const DOCUMENT_KINDS = [
  "PRESCRIPTION",
  "INSTRUCTIONS",
  "CLINICAL_DOC",
  "PHOTO",
  "CONSENT",
  "LAB_REPORT",
  "IMAGING",
] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export const DOCUMENT_KIND_LABEL: Record<DocumentKind, string> = {
  PRESCRIPTION: "Receta",
  INSTRUCTIONS: "Indicaciones",
  CLINICAL_DOC: "Documento clínico",
  PHOTO: "Fotografía clínica",
  CONSENT: "Consentimiento",
  LAB_REPORT: "Resultado de laboratorio",
  IMAGING: "Estudio de imagen",
};

// ------------------------------------------------------------ Referencias

export const REFERRAL_STATUSES = [
  "AWAITING_PATIENT",
  "AUTHORIZED",
  "DECLINED",
  "ACCEPTED",
  "SCHEDULED",
  "EXPIRED",
  "REVOKED",
] as const;
export type ReferralStatus = (typeof REFERRAL_STATUSES)[number];

export const REFERRAL_STATUS_LABEL: Record<ReferralStatus, string> = {
  AWAITING_PATIENT: "Espera autorización",
  AUTHORIZED: "Autorizada",
  DECLINED: "En pausa",
  ACCEPTED: "Aceptada",
  SCHEDULED: "Agendada",
  EXPIRED: "Vencida",
  REVOKED: "Revocada",
};

/** Estados en los que el profesional destino puede leer lo compartido. */
export const REFERRAL_READABLE_STATUSES: ReferralStatus[] = [
  "AUTHORIZED",
  "ACCEPTED",
  "SCHEDULED",
];

export const REFERRAL_VALIDITIES = ["30D", "90D", "UNTIL_DISCHARGE"] as const;
export type ReferralValidity = (typeof REFERRAL_VALIDITIES)[number];

export const REFERRAL_VALIDITY_LABEL: Record<ReferralValidity, string> = {
  "30D": "30 días",
  "90D": "90 días",
  UNTIL_DISCHARGE: "Hasta el alta",
};

export const SHARED_ITEM_KINDS = [
  "DIAGNOSIS",
  "HISTORY",
  "PROGRESS_NOTES",
  "POSTURAL_ASSESSMENT",
  "PHOTOS",
  "LAB_RESULTS",
  "PRESCRIPTIONS",
] as const;
export type SharedItemKind = (typeof SHARED_ITEM_KINDS)[number];

export const SHARED_ITEM_LABEL: Record<SharedItemKind, string> = {
  DIAGNOSIS: "Diagnóstico",
  HISTORY: "Historia clínica",
  PROGRESS_NOTES: "Notas de evolución",
  POSTURAL_ASSESSMENT: "Valoración postural",
  PHOTOS: "Fotografías clínicas",
  LAB_RESULTS: "Estudios de laboratorio",
  PRESCRIPTIONS: "Recetas",
};

// ------------------------------------------------------------ Laboratorio

export const LAB_STAGES = [
  "SAMPLE",
  "ANALYSIS",
  "VALIDATION",
  "READY",
] as const;
export type LabStage = (typeof LAB_STAGES)[number];

export const LAB_STAGE_LABEL: Record<LabStage, string> = {
  SAMPLE: "Muestra",
  ANALYSIS: "En análisis",
  VALIDATION: "Validación",
  READY: "Listo",
};

export const LAB_FLAGS = ["NORMAL", "HIGH", "LOW"] as const;
export type LabFlag = (typeof LAB_FLAGS)[number];

export const LAB_FLAG_LABEL: Record<LabFlag, string> = {
  NORMAL: "Normal",
  HIGH: "Alto",
  LOW: "Bajo",
};

// --------------------------------------------------------------- Farmacia

export const PRODUCT_CATEGORIES = [
  "DOLOR",
  "DIGESTIVO",
  "VITAMINAS",
  "OTROS",
] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const PRODUCT_CATEGORY_LABEL: Record<ProductCategory, string> = {
  DOLOR: "Dolor e inflamación",
  DIGESTIVO: "Digestivo",
  VITAMINAS: "Vitaminas",
  OTROS: "Otros",
};

export const FULFILLMENTS = ["PICKUP", "HOME"] as const;
export type Fulfillment = (typeof FULFILLMENTS)[number];

export const PHARMACY_ORDER_STATUSES = [
  "PLACED",
  "PAID",
  "PREPARING",
  "READY_FOR_PICKUP",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "PICKED_UP",
  "CANCELLED",
] as const;
export type PharmacyOrderStatus = (typeof PHARMACY_ORDER_STATUSES)[number];

export const PHARMACY_ORDER_STATUS_LABEL: Record<PharmacyOrderStatus, string> =
  {
    PLACED: "Registrado",
    PAID: "Pagado",
    PREPARING: "En preparación",
    READY_FOR_PICKUP: "Listo para recoger",
    OUT_FOR_DELIVERY: "En camino",
    DELIVERED: "Entregado",
    PICKED_UP: "Recogido",
    CANCELLED: "Cancelado",
  };

export const URGENCIES = ["SAME_DAY", "NEXT_DAY", "NO_RUSH"] as const;
export type Urgency = (typeof URGENCIES)[number];

export const URGENCY_LABEL: Record<Urgency, string> = {
  SAME_DAY: "Mismo día",
  NEXT_DAY: "Día siguiente",
  NO_RUSH: "Sin prisa",
};

export const SPECIAL_REQUEST_STATUSES = [
  "SENT",
  "QUOTED",
  "ACCEPTED",
  "REJECTED",
  "EXPIRED",
] as const;
export type SpecialRequestStatus = (typeof SPECIAL_REQUEST_STATUSES)[number];

// -------------------------------------------------------------- Nutrición

export const MEAL_TYPES = [
  "DESAYUNO",
  "COLACION_AM",
  "COMIDA",
  "COLACION_PM",
  "CENA",
] as const;
export type MealType = (typeof MEAL_TYPES)[number];

export const MEAL_TYPE_LABEL: Record<MealType, string> = {
  DESAYUNO: "Desayuno",
  COLACION_AM: "Colación",
  COMIDA: "Comida",
  COLACION_PM: "Colación",
  CENA: "Cena",
};

// -------------------------------------------------------------- Psicología

export const THERAPY_RESOURCE_TYPES = [
  "REFLECTION",
  "EXERCISE",
  "ACTIVITY",
  "PDF",
] as const;
export type TherapyResourceType = (typeof THERAPY_RESOURCE_TYPES)[number];

export const THERAPY_RESOURCE_LABEL: Record<TherapyResourceType, string> = {
  REFLECTION: "Reflexión",
  EXERCISE: "Ejercicio",
  ACTIVITY: "Actividad",
  PDF: "Recurso PDF",
};

export const MOOD_LABELS = ["Mal", "Bajo", "Normal", "Bien", "Muy bien"];

// -------------------------------------------------------------- Marketing

export const PROMOTION_AUDIENCES = [
  "ALL",
  "ACTIVE_FISIO",
  "NO_APPOINTMENT_60D",
] as const;
export type PromotionAudience = (typeof PROMOTION_AUDIENCES)[number];

export const PROMOTION_AUDIENCE_LABEL: Record<PromotionAudience, string> = {
  ALL: "Todos los pacientes",
  ACTIVE_FISIO: "Pacientes activos de Fisioterapia",
  NO_APPOINTMENT_60D: "Pacientes sin cita en 60 días",
};

export const PROMOTION_STATUSES = [
  "DRAFT",
  "SCHEDULED",
  "PUBLISHED",
  "PAUSED",
  "ENDED",
] as const;
export type PromotionStatus = (typeof PROMOTION_STATUSES)[number];

export const PROMOTION_STATUS_LABEL: Record<PromotionStatus, string> = {
  DRAFT: "Borrador",
  SCHEDULED: "Programada",
  PUBLISHED: "Publicada",
  PAUSED: "Pausada",
  ENDED: "Finalizada",
};

/** Los 4 colores de banner permitidos (spec §9.4). */
export const PROMOTION_COLORS = [
  "#0E3B52",
  "#2F5BA8",
  "#1C5470",
  "#0F7A5E",
] as const;

// ------------------------------------------------------------------- Otros

export const CONSENT_KINDS = [
  "PRIVACY_NOTICE",
  "INFORMED_CONSENT",
  "REFERRAL",
] as const;
export type ConsentKind = (typeof CONSENT_KINDS)[number];

export const WELLBEING_METRICS = ["PAIN_EVA", "WEIGHT", "WELLBEING"] as const;
export type WellbeingMetric = (typeof WELLBEING_METRICS)[number];

export const WELLBEING_METRIC_LABEL: Record<
  WellbeingMetric,
  { tab: string; title: string; unit: string; betterIsLower: boolean }
> = {
  PAIN_EVA: {
    tab: "Dolor",
    title: "Dolor (EVA)",
    unit: "/10",
    betterIsLower: true,
  },
  WEIGHT: { tab: "Peso", title: "Peso", unit: "kg", betterIsLower: true },
  WELLBEING: {
    tab: "Bienestar",
    title: "Bienestar",
    unit: "/10",
    betterIsLower: false,
  },
};

export const CHAT_MESSAGE_KINDS = [
  "TEXT",
  "ATTACHMENT",
  "EXERCISE_CARD",
  "SYSTEM",
] as const;
export type ChatMessageKind = (typeof CHAT_MESSAGE_KINDS)[number];

export const NOTIFICATION_CHANNELS = [
  "INAPP",
  "PUSH",
  "EMAIL",
  "WHATSAPP",
] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

// ------------------------------------------------------------- Utilidades

/** Convierte una columna CSV en una lista tipada. */
export function parseList<T extends string>(csv: string | null | undefined): T[] {
  if (!csv) return [];
  return csv
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean) as T[];
}

/** Serializa una lista tipada a columna CSV. */
export function serializeList(values: readonly string[]): string {
  return values.join(",");
}

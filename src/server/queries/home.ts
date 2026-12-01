import "server-only";

import { prisma } from "@/lib/db";
import { signedUrl } from "@/lib/storage";
import { segmentsForPatient } from "@/server/queries/segments";
import {
  WELLBEING_METRIC_LABEL,
  type PromotionAudience,
  type Specialty,
  type WellbeingMetric,
} from "@/lib/enums";

/**
 * Cargadores de datos de Inicio (spec §7.1).
 * Todo devuelve objetos planos y serializables para poder pasarlos a los
 * componentes de cliente sin instancias de `Date`.
 */

// --------------------------------------------------------- Promociones

export type PromotionCard = {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  ctaText: string;
  ctaTarget: string;
  bgColor: string;
  imageUrl: string | null;
};

/**
 * Promociones visibles para un paciente (spec §6.6, §7.1).
 * Solo `PUBLISHED`, habilitadas, dentro de vigencia y que cumplan la audiencia.
 *
 * Quién entra en cada audiencia no se decide aquí: lo dice `segments.ts`, el
 * mismo módulo con el que marketing estima el alcance antes de publicar.
 */
export async function getPromotionsForPatient(
  patientId: string,
  now = new Date(),
): Promise<PromotionCard[]> {
  const published = await prisma.promotion.findMany({
    where: {
      status: "PUBLISHED",
      enabled: true,
      startsAt: { lte: now },
      endsAt: { gte: now },
    },
    orderBy: { startsAt: "desc" },
  });
  if (published.length === 0) return [];

  // Solo se consultan los segmentos que alguna promoción vigente necesita.
  const mine = await segmentsForPatient(
    patientId,
    published.map((p) => p.audience as PromotionAudience),
    now,
  );

  return published.filter((p) => mine.has(p.audience as PromotionAudience)).map((p) => ({
    id: p.id,
    title: p.title,
    subtitle: p.subtitle,
    tag: p.tag,
    ctaText: p.ctaText,
    ctaTarget: p.ctaTarget,
    bgColor: p.bgColor,
    imageUrl: p.imageKey ? signedUrl(p.imageKey) : null,
  }));
}

// -------------------------------------------------------- Próxima cita

export type NextAppointment = {
  id: string;
  folio: string;
  patientFolio: string;
  serviceName: string;
  specialty: Specialty;
  startsAt: string;
  endsAt: string;
  professionalName: string;
  roomName: string | null;
  paymentMode: "ONLINE" | "AT_DESK";
  status: string;
  /** El QR solo se puede mostrar desde 2 h antes del inicio. */
  qrToken: string | null;
};

const UPCOMING_STATUSES = [
  "PENDING_CONFIRMATION",
  "CONFIRMED",
  "CHECKED_IN",
  "IN_CONSULTATION",
];

export async function getNextAppointment(
  patientId: string,
  now = new Date(),
): Promise<
  | (Omit<NextAppointment, "qrToken"> & { qrNonce: string })
  | null
> {
  const appointment = await prisma.appointment.findFirst({
    where: {
      patientId,
      status: { in: UPCOMING_STATUSES },
      endsAt: { gte: now },
    },
    orderBy: { startsAt: "asc" },
    include: {
      service: true,
      professional: { include: { user: true } },
      room: true,
      patient: true,
    },
  });
  if (!appointment) return null;

  return {
    id: appointment.id,
    folio: appointment.folio,
    patientFolio: appointment.patient.folio,
    serviceName: appointment.service.name,
    specialty: appointment.service.specialty as Specialty,
    startsAt: appointment.startsAt.toISOString(),
    endsAt: appointment.endsAt.toISOString(),
    professionalName: `${appointment.professional.title} ${appointment.professional.user.name}`,
    roomName: appointment.room?.name ?? null,
    paymentMode: appointment.paymentMode as "ONLINE" | "AT_DESK",
    status: appointment.status,
    qrNonce: appointment.qrNonce,
  };
}

// ----------------------------------------------------------- Evolución

export type EvolutionMetric = {
  metric: WellbeingMetric;
  tab: string;
  title: string;
  unit: string;
  /** Último valor registrado. */
  current: number;
  /** Diferencia contra la primera semana de la serie. */
  change: number;
  improved: boolean;
  points: number[];
  labels: string[];
};

/**
 * Últimas 6 semanas por métrica (spec §7.1).
 * Solo devolvemos las métricas con al menos dos registros: equivale a "las
 * áreas en las que el paciente está activo" sin inventar otra señal.
 */
export async function getEvolution(
  patientId: string,
): Promise<EvolutionMetric[]> {
  const logs = await prisma.wellbeingLog.findMany({
    where: { patientId },
    orderBy: { date: "asc" },
    select: { metric: true, value: true },
  });

  const order: WellbeingMetric[] = ["PAIN_EVA", "WEIGHT", "WELLBEING"];

  return order.flatMap((metric) => {
    const values = logs.filter((l) => l.metric === metric).map((l) => l.value);
    if (values.length < 2) return [];

    const points = values.slice(-6);
    const meta = WELLBEING_METRIC_LABEL[metric];
    const current = points[points.length - 1];
    const change = Number((current - points[0]).toFixed(1));
    const improved = meta.betterIsLower ? change < 0 : change > 0;

    const labels = points.map((_, index) =>
      index === points.length - 1 ? "Hoy" : `Sem ${index + 1}`,
    );

    return [
      {
        metric,
        tab: meta.tab,
        title: meta.title,
        unit: meta.unit,
        current,
        change,
        improved,
        points,
        labels,
      },
    ];
  });
}

// ------------------------------------------------------ Actualizaciones

export type UpdateItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  createdAt: string;
  unread: boolean;
};

export async function getRecentUpdates(
  userId: string,
  take = 4,
): Promise<UpdateItem[]> {
  const items = await prisma.notification.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take,
  });
  return items.map(toUpdateItem);
}

export async function getAllNotifications(userId: string): Promise<UpdateItem[]> {
  const items = await prisma.notification.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 60,
  });
  return items.map(toUpdateItem);
}

function toUpdateItem(n: {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  createdAt: Date;
  readAt: Date | null;
}): UpdateItem {
  return {
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body,
    link: n.link,
    createdAt: n.createdAt.toISOString(),
    unread: n.readAt === null,
  };
}

export async function getUnreadCount(userId: string): Promise<number> {
  return prisma.notification.count({ where: { userId, readAt: null } });
}

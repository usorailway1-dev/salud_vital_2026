import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { PROMOTION_AUDIENCES, type PromotionAudience } from "@/lib/enums";

/**
 * Las audiencias de marketing (spec §9.4), definidas **una sola vez**.
 *
 * Cada audiencia es un filtro de pacientes, no un conteo a mano. Así la
 * cifra que marketing ve al elegir la audiencia ("llega a 23 pacientes") y la
 * decisión de enseñarle o no el banner a alguien salen de la misma condición:
 * si mañana "activo de Fisioterapia" cambia de 90 a 60 días, cambia aquí y
 * las dos cosas se mueven juntas. Antes vivían en dos sitios y nada impedía
 * que una prometiera lo que la otra no cumplía.
 */

/** Estados de cita que cuentan como atención real para segmentar. */
const LIVE_STATUSES = [
  "PENDING_CONFIRMATION",
  "CONFIRMED",
  "CHECKED_IN",
  "IN_CONSULTATION",
  "COMPLETED",
];

const DAY_MS = 86_400_000;

/** Ventana en la que una cita de Fisioterapia te mantiene "activo". */
export const ACTIVE_FISIO_DAYS = 90;
/** Días sin pisar la clínica para entrar en la audiencia de reactivación. */
export const DORMANT_DAYS = 60;

/**
 * Filtro de `Patient` por audiencia. `null` significa "sin filtro": todos los
 * pacientes entran, que es justo lo que quiere decir `ALL`.
 */
export function audienceWhere(
  audience: PromotionAudience,
  now = new Date(),
): Prisma.PatientWhereInput | null {
  switch (audience) {
    case "ACTIVE_FISIO":
      return {
        appointments: {
          some: {
            status: { in: LIVE_STATUSES },
            service: { specialty: "FISIO" },
            startsAt: { gte: new Date(now.getTime() - ACTIVE_FISIO_DAYS * DAY_MS) },
          },
        },
      };
    case "NO_APPOINTMENT_60D":
      return {
        appointments: {
          none: {
            status: { in: LIVE_STATUSES },
            startsAt: { gte: new Date(now.getTime() - DORMANT_DAYS * DAY_MS) },
          },
        },
      };
    case "ALL":
      return null;
  }
}

/**
 * De las audiencias que se preguntan, las que incluyen a este paciente.
 *
 * Se consulta solo lo que hace falta: el carrusel pregunta por las audiencias
 * de las promociones vigentes, que casi siempre son una o dos.
 */
export async function segmentsForPatient(
  patientId: string,
  audiences: Iterable<PromotionAudience>,
  now = new Date(),
): Promise<Set<PromotionAudience>> {
  const wanted = [...new Set(audiences)];

  const checks = await Promise.all(
    wanted.map(async (audience) => {
      const where = audienceWhere(audience, now);
      if (!where) return [audience, true] as const;
      const found = await prisma.patient.count({
        where: { id: patientId, ...where },
      });
      return [audience, found > 0] as const;
    }),
  );

  return new Set(checks.filter(([, member]) => member).map(([audience]) => audience));
}

/** Cuántos pacientes alcanza hoy cada audiencia (estimación del editor). */
export async function audienceSizes(
  now = new Date(),
): Promise<Record<PromotionAudience, number>> {
  const counts = await Promise.all(
    PROMOTION_AUDIENCES.map(async (audience) => {
      const where = audienceWhere(audience, now);
      const total = await prisma.patient.count({ where: where ?? undefined });
      return [audience, total] as const;
    }),
  );

  return Object.fromEntries(counts) as Record<PromotionAudience, number>;
}

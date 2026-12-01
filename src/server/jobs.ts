import "server-only";

import { prisma } from "@/lib/db";
import type { PromotionStatus } from "@/lib/enums";
import { rolledPromotionStatus } from "@/lib/promotion";
import {
  sendDayBeforeReminders,
  sweepNoShows,
} from "@/server/actions/appointments";
import { expireReferrals } from "@/server/actions/referrals";

/**
 * Tareas programadas (spec §2, §6.1, §6.6).
 *
 * La spec propone `pg-boss`, que necesita PostgreSQL. Con SQLite corremos un
 * planificador en proceso: suficiente para una instancia y con el mismo
 * contrato (`runScheduledJobs`), así que cambiar a una cola real más adelante
 * no toca a quien lo consume. Ver DECISIONES.md.
 */

const INTERVAL_MS = 5 * 60_000;

/**
 * Mueve las promociones entre SCHEDULED / PUBLISHED / PAUSED / ENDED.
 *
 * Los borradores se quedan quietos y las finalizadas sí entran: si marketing
 * le extiende la vigencia a una promoción terminada, vuelve sola.
 */
export async function rollPromotionStatus(now = new Date()): Promise<number> {
  const promotions = await prisma.promotion.findMany({
    where: { status: { not: "DRAFT" } },
  });

  let changed = 0;
  for (const promotion of promotions) {
    const next = rolledPromotionStatus(
      promotion.status as PromotionStatus,
      promotion,
      now,
    );

    if (next !== promotion.status) {
      await prisma.promotion.update({
        where: { id: promotion.id },
        data: { status: next },
      });
      changed++;
    }
  }
  return changed;
}

/** Borra sesiones vencidas para que la tabla no crezca sin límite. */
export async function purgeExpiredSessions(now = new Date()): Promise<number> {
  const result = await prisma.session.deleteMany({
    where: { expiresAt: { lt: now } },
  });
  return result.count;
}

export type JobReport = {
  noShows: number;
  reminders: number;
  expiredReferrals: number;
  promotions: number;
  sessions: number;
};

export async function runScheduledJobs(now = new Date()): Promise<JobReport> {
  const [noShows, reminders, expiredReferrals, promotions, sessions] =
    await Promise.all([
      sweepNoShows(now),
      sendDayBeforeReminders(now),
      expireReferrals(now),
      rollPromotionStatus(now),
      purgeExpiredSessions(now),
    ]);

  return { noShows, reminders, expiredReferrals, promotions, sessions };
}

const globalForJobs = globalThis as unknown as { svJobTimer?: NodeJS.Timeout };

export function startScheduler() {
  if (globalForJobs.svJobTimer) return;

  const tick = async () => {
    try {
      const report = await runScheduledJobs();
      const total = Object.values(report).reduce((a, b) => a + b, 0);
      if (total > 0) {
        console.info("[tareas]", report);
      }
    } catch (error) {
      console.error("[tareas] fallo en la corrida programada", error);
    }
  };

  globalForJobs.svJobTimer = setInterval(tick, INTERVAL_MS);
  // Una corrida inicial para que el estado quede al día al arrancar.
  void tick();
}

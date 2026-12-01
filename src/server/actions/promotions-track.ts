"use server";

import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

/**
 * Métricas del carrusel de promociones (spec §6.6, §9.4).
 *
 * Son contadores agregados: no guardamos qué paciente vio qué promoción, así
 * que marketing obtiene vistas y clics sin un registro por persona.
 * Fallan en silencio a propósito: una métrica no debe romper la pantalla.
 */

async function bump(promotionId: string, field: "views" | "clicks") {
  const user = await getCurrentUser();
  if (!user?.patientId) return;

  try {
    await prisma.promotion.update({
      where: { id: promotionId },
      data: { [field]: { increment: 1 } },
    });
  } catch {
    // La promoción pudo borrarse entre el render y el evento.
  }
}

/** Impresión del banner: se registra una vez por promoción y visita. */
export async function trackPromotionView(promotionId: string): Promise<void> {
  await bump(promotionId, "views");
}

/** Clic en el botón de la promoción. */
export async function trackPromotionClick(promotionId: string): Promise<void> {
  await bump(promotionId, "clicks");
}

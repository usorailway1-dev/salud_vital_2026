"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fail, type ActionResult } from "@/server/types";

/**
 * Centro de notificaciones (spec §7.12).
 * La sesión se verifica siempre en el servidor: nadie puede marcar como leída
 * la notificación de otra persona.
 */

export async function markNotificationRead(
  notificationId: string,
): Promise<ActionResult> {
  const user = await requireUser();

  const result = await prisma.notification.updateMany({
    where: { id: notificationId, userId: user.id, readAt: null },
    data: { readAt: new Date() },
  });
  if (result.count === 0) {
    const exists = await prisma.notification.count({
      where: { id: notificationId, userId: user.id },
    });
    if (exists === 0) return fail("No encontramos esa notificación.");
  }

  revalidatePath("/app");
  revalidatePath("/app/notificaciones");
  return { ok: true };
}

export async function markAllRead(): Promise<ActionResult<{ count: number }>> {
  const user = await requireUser();

  const result = await prisma.notification.updateMany({
    where: { userId: user.id, readAt: null },
    data: { readAt: new Date() },
  });

  revalidatePath("/app");
  revalidatePath("/app/notificaciones");
  return { ok: true, count: result.count };
}

import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getCurrentUser, homePathFor, SIN_ACCESO } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { BottomNav } from "@/components/app/bottom-nav";

/**
 * Shell de la app del paciente (spec §3.3, §7).
 * Móvil primero: 390 px de diseño, centrada en escritorio con ancho máximo
 * de 480 px y barra inferior fija de 84 px.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.patientId) redirect(homePathFor(user) ?? SIN_ACCESO);

  const unread = await prisma.notification.count({
    where: { userId: user.id, readAt: null },
  });

  return (
    <div className="min-h-dvh bg-bg">
      <div className="relative mx-auto flex min-h-dvh w-full max-w-[480px] flex-col bg-bg shadow-[0_0_0_1px_rgba(226,233,242,.9)] md:min-h-dvh">
        <main className="flex-1 pb-[84px]">{children}</main>
        <BottomNav unreadCount={unread} />
      </div>
    </div>
  );
}

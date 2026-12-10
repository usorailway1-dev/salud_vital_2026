import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { getCurrentUser } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/enums";
import { AdminSidebar, type AdminNavItem } from "@/components/admin/sidebar";
import {
  ADMIN_AREA_LABEL,
  adminFallback,
  allowedAdminAreas,
  getActiveBranch,
} from "@/server/queries/admin";

export const dynamic = "force-dynamic";

/**
 * Shell del panel administrativo (spec §9).
 * Sidebar blanco de ~240 px con el logotipo horizontal y el menú filtrado por
 * rol; en pantallas angostas colapsa a navegación superior.
 */
export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const areas = allowedAdminAreas(user);
  if (areas.length === 0) redirect(adminFallback(user));

  const { branches, active } = await getActiveBranch(user);

  const items: AdminNavItem[] = areas.map((area) => ({
    area,
    label: ADMIN_AREA_LABEL[area],
    href: `/admin/${area}`,
  }));

  // Rol principal para la tarjeta del pie: el primero que no sea PATIENT.
  const staffRoles = user.roles.filter((role) => role !== "PATIENT");
  const roleLabel = staffRoles.map((role) => ROLE_LABEL[role]).join(" · ");

  return (
    <div className="min-h-dvh bg-bg lg:flex">
      <AdminSidebar
        items={items}
        user={{
          name: user.name,
          initials: user.initials,
          avatarColor: user.avatarColor,
          roleLabel: roleLabel || "Personal",
        }}
        branches={branches}
        activeBranchId={active?.id ?? null}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <main className="min-w-0 flex-1 px-5 py-6 lg:px-8 lg:py-8">
          {children}
        </main>
        <footer className="border-t border-line px-5 py-4 text-[11.5px] text-muted lg:px-8">
          <p>Consideraciones normativas a validar con asesoría legal</p>
          <p className="mt-0.5">
            Salud Vital · Unidad de atención médica
            {active ? ` · ${active.name}` : ""}
          </p>
        </footer>
      </div>
    </div>
  );
}

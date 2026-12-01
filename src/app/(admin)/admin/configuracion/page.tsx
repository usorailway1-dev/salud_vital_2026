import { AdminHeader, KpiCard } from "@/components/admin/page-header";
import { ConfigView } from "@/components/admin/configuracion/config-view";
import { requireAdminArea } from "@/server/queries/admin";
import { getConfigBoard } from "@/server/queries/configuracion";

export const dynamic = "force-dynamic";

/**
 * Usuarios y catálogos (spec §9.8).
 *
 * Toda el área es de superadministración: `can()` no concede lectura a ningún
 * otro rol, así que `requireAdminArea` ya hace de puerta y no hace falta un
 * modo de solo lectura como en las demás pantallas del panel.
 */
export default async function ConfiguracionPage() {
  await requireAdminArea("configuracion");
  const board = await getConfigBoard();

  return (
    <div className="space-y-6">
      <AdminHeader
        eyebrow="Panel administrativo"
        title="Usuarios y catálogos"
        description="Personal y permisos, profesionales y su agenda, servicios, espacios, ejercicios y las políticas de la clínica."
      />

      <section
        aria-label="Resumen de catálogos"
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <KpiCard
          label="Personal con acceso"
          value={String(board.kpis.staff)}
          tone="navy"
          hint="Cuentas que entran al panel o a la app profesional"
        />
        <KpiCard
          label="Profesionales"
          value={String(board.kpis.professionals)}
          tone="blue"
          hint="Con ficha clínica y agenda"
        />
        <KpiCard
          label="Servicios activos"
          value={String(board.kpis.services)}
          tone="green"
          hint="Visibles al agendar"
        />
        <KpiCard
          label="Espacios"
          value={String(board.kpis.rooms)}
          tone="navy"
          hint="Consultorios, salas y mostradores"
        />
      </section>

      <ConfigView board={board} />
    </div>
  );
}

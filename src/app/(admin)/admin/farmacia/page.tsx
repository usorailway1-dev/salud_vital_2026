import { Notice } from "@/components/ui/primitives";
import { IconInfo } from "@/components/ui/icons";
import { AdminHeader, KpiCard } from "@/components/admin/page-header";
import { PharmacyDeskView } from "@/components/admin/farmacia/pharmacy-desk-view";
import { canAdmin, requireAdminArea } from "@/server/queries/admin";
import { getPharmacyDesk } from "@/server/queries/farmacia";

export const dynamic = "force-dynamic";

/** Farmacia (spec §9.6): cola de pedidos, solicitudes especiales e inventario. */
export default async function FarmaciaPage() {
  const user = await requireAdminArea("farmacia");
  const canWrite = canAdmin(user, "admin:write", "farmacia");
  const desk = await getPharmacyDesk();

  return (
    <div className="space-y-6">
      <AdminHeader
        eyebrow="Panel administrativo"
        title="Farmacia"
        description="Pedidos del paciente, solicitudes especiales y catálogo con existencias. De lo clínico aquí solo se ve la receta que el propio paciente adjuntó a su solicitud."
      />

      {!canWrite && (
        <Notice tone="info" icon={<IconInfo size={17} />}>
          Tienes acceso de solo lectura. Mover pedidos, cotizar solicitudes y
          editar el catálogo lo hace el personal de farmacia.
        </Notice>
      )}

      <section
        aria-label="Resumen de farmacia"
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <KpiCard
          label="Por preparar"
          value={String(desk.kpis.toPrepare)}
          tone="orange"
          hint="Pagados que todavía nadie toma"
        />
        <KpiCard
          label="Listos o en camino"
          value={String(desk.kpis.ready)}
          tone="blue"
          hint="Esperan al paciente o al repartidor"
        />
        <KpiCard
          label="Cotizaciones pendientes"
          value={String(desk.kpis.pendingQuotes)}
          tone="navy"
          hint="Solicitudes especiales sin responder"
        />
        <KpiCard
          label="Sin existencia"
          value={String(desk.kpis.outOfStock)}
          tone={desk.kpis.outOfStock > 0 ? "orange" : "green"}
          hint="Productos activos con cero piezas"
        />
      </section>

      <PharmacyDeskView desk={desk} canWrite={canWrite} />
    </div>
  );
}

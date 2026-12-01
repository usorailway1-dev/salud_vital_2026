import { Notice } from "@/components/ui/primitives";
import { IconInfo } from "@/components/ui/icons";
import { number } from "@/lib/format";
import { AdminHeader, KpiCard } from "@/components/admin/page-header";
import { MarketingView } from "@/components/admin/marketing/marketing-view";
import { canAdmin, requireAdminArea } from "@/server/queries/admin";
import { getMarketingBoard } from "@/server/queries/marketing";

export const dynamic = "force-dynamic";

/** Marketing (spec §9.4): promociones segmentadas, vista previa y métricas. */
export default async function MarketingPage() {
  const user = await requireAdminArea("marketing");
  const canWrite = canAdmin(user, "admin:write", "marketing");
  const board = await getMarketingBoard();

  return (
    <div className="space-y-6">
      <AdminHeader
        eyebrow="Panel administrativo"
        title="Marketing"
        description="Lo que publiques aquí aparece en el banner de Inicio de la app del paciente."
      />

      {!canWrite && (
        <Notice tone="info" icon={<IconInfo size={17} />}>
          Tienes acceso de solo lectura. Crear, publicar y pausar promociones lo
          hace el equipo de marketing.
        </Notice>
      )}

      <section
        aria-label="Resumen de marketing"
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <KpiCard
          label="En el carrusel"
          value={String(board.kpis.live)}
          tone="green"
          hint="Publicadas y dentro de vigencia"
        />
        <KpiCard
          label="Programadas"
          value={String(board.kpis.scheduled)}
          tone="blue"
          hint="Se publican solas al llegar la fecha"
        />
        <KpiCard
          label="Vistas acumuladas"
          value={number(board.kpis.views)}
          tone="navy"
          hint={`${number(board.kpis.clicks)} clics en total`}
        />
        <KpiCard
          label="Clics por vista"
          value={
            board.kpis.liveCtr === null
              ? "—"
              : `${board.kpis.liveCtr.toFixed(1)}%`
          }
          tone="navy"
          hint="De lo que está publicado ahora"
        />
      </section>

      <MarketingView board={board} canWrite={canWrite} />
    </div>
  );
}

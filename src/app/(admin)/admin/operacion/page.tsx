import { Card } from "@/components/ui/primitives";
import { GroupedBarChart } from "@/components/ui/charts";
import { number } from "@/lib/format";
import {
  IconActivity,
  IconCalendar,
  IconCheck,
  IconUsers,
  IconX,
} from "@/components/ui/icons";
import { AdminHeader, KpiCard } from "@/components/admin/page-header";
import { PeriodTabs } from "@/components/admin/period-tabs";
import { LiveIndicator } from "@/components/admin/live-indicator";
import { AdminLiveProvider } from "@/components/admin/live-provider";
import { ActivityFeed } from "@/components/admin/operacion/activity-feed";
import {
  getActivityFeed,
  getOpsKpis,
  parsePeriod,
  requireAdminArea,
} from "@/server/queries/admin";

export const dynamic = "force-dynamic";

/** Operación (spec §9.1). Sin ningún dato clínico. */
export default async function OperacionPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string }>;
}) {
  await requireAdminArea("operacion");

  const params = await searchParams;
  const period = parsePeriod(params.periodo);

  const [kpis, activity] = await Promise.all([
    getOpsKpis(period),
    getActivityFeed(),
  ]);

  const chartTitle =
    period === "hoy"
      ? "Confirmadas y canceladas por hora"
      : period === "semana"
        ? "Confirmadas y canceladas por día"
        : "Confirmadas y canceladas por semana";

  return (
    <AdminLiveProvider>
      <div className="space-y-6">
        <AdminHeader
          eyebrow="Panel administrativo"
          title="Operación"
          description={`${kpis.range.label} · la información se actualiza sola conforme ocurre.`}
          actions={<LiveIndicator />}
        />

        <PeriodTabs period={period} basePath="/admin/operacion" />

        <section
          aria-label="Indicadores del periodo"
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
        >
          <KpiCard
            label="Pacientes activos"
            value={number(kpis.activePatients)}
            hint="Con tratamiento en curso"
            icon={<IconUsers size={18} />}
          />
          <KpiCard
            label="Citas agendadas"
            value={number(kpis.scheduled)}
            hint={`En ${kpis.range.label.toLowerCase()}`}
            icon={<IconCalendar size={18} />}
          />
          <KpiCard
            label="Confirmadas"
            value={number(kpis.confirmed)}
            tone="green"
            hint={`${number(kpis.confirmedByQr)} por QR en recepción`}
            icon={<IconCheck size={18} />}
          />
          <KpiCard
            label="Cancelaciones"
            value={number(kpis.cancelled)}
            tone="orange"
            hint={`Tasa de cancelación ${kpis.cancelRate.toFixed(1)} %`}
            icon={<IconX size={18} />}
          />
        </section>

        <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
          <Card className="p-5">
            <h2 className="font-display text-[17px] font-bold text-navy">
              {chartTitle}
            </h2>
            <p className="mb-3 text-[12.5px] text-muted">{kpis.range.label}</p>
            <GroupedBarChart
              groups={kpis.chart.groups}
              seriesA={kpis.chart.confirmed}
              seriesB={kpis.chart.cancelled}
              labelA="Confirmadas"
              labelB="Canceladas"
            />
          </Card>

          <Card className="flex flex-col p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 font-display text-[17px] font-bold text-navy">
                <IconActivity size={18} />
                Actividad reciente
              </h2>
            </div>
            <p className="mb-3 text-[12.5px] text-muted">
              Llegadas, cobros, cancelaciones y avisos de farmacia y
              laboratorio. No se muestra información clínica.
            </p>
            <div className="min-h-0 flex-1">
              <ActivityFeed initial={activity} />
            </div>
          </Card>
        </div>
      </div>
    </AdminLiveProvider>
  );
}

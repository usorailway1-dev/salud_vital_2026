import Link from "next/link";

import { money, number } from "@/lib/format";
import { PAYMENT_METHOD_LABEL, type PaymentMethodKind } from "@/lib/enums";
import { Badge, Card, EmptyState } from "@/components/ui/primitives";
import { SplitBar } from "@/components/ui/charts";
import { IconDownload, IconWallet } from "@/components/ui/icons";
import {
  AdminHeader,
  AdminSectionTitle,
  KpiCard,
} from "@/components/admin/page-header";
import { PeriodTabs } from "@/components/admin/period-tabs";
import { MovementsTable } from "@/components/admin/finanzas/movements-table";
import { ReconcilePeriodButton } from "@/components/admin/finanzas/reconcile-period-button";
import {
  canAdmin,
  getCreditsAndRefunds,
  getFinanceSummary,
  MOVEMENT_METHODS,
  MOVEMENT_STATES,
  MOVEMENT_STATE_LABEL,
  parseFinanceFilters,
  parsePeriod,
  PERIOD_LABEL,
  requireAdminArea,
  type MovementMethod,
  type MovementState,
} from "@/server/queries/admin";

export const dynamic = "force-dynamic";

type Params = {
  periodo?: string;
  metodo?: string;
  estado?: string;
  pagina?: string;
};

/** Finanzas (spec §9.2). Solo Dirección y superadministración. */
export default async function FinanzasPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const user = await requireAdminArea("finanzas");
  const params = await searchParams;

  const period = parsePeriod(params.periodo);
  const filters = parseFinanceFilters(params);
  const canWrite = canAdmin(user, "admin:write", "finanzas");

  const [summary, creditsAndRefunds] = await Promise.all([
    getFinanceSummary(period, filters),
    getCreditsAndRefunds(),
  ]);

  const href = (next: Partial<Params>) => {
    const query = new URLSearchParams();
    query.set("periodo", next.periodo ?? period);
    const method = next.metodo ?? filters.method;
    const state = next.estado ?? filters.state;
    if (method !== "todos") query.set("metodo", method);
    if (state !== "todos") query.set("estado", state);
    const page = next.pagina ?? "1";
    if (page !== "1") query.set("pagina", page);
    return `/admin/finanzas?${query.toString()}`;
  };

  const methodLabel = (value: MovementMethod) =>
    value === "todos"
      ? "Todos"
      : (PAYMENT_METHOD_LABEL[value as PaymentMethodKind] ?? value);

  return (
    <div className="space-y-6">
      <AdminHeader
        eyebrow="Panel administrativo"
        title={`Control financiero · ${PERIOD_LABEL[period]}`}
        description={summary.range.label}
        actions={
          <>
            {canWrite && (
              <ReconcilePeriodButton
                period={period}
                pendingCount={summary.toReconcile}
              />
            )}
            <a
              href={`/api/admin/corte?periodo=${period}`}
              download
              className="sv-btn sv-btn-primary h-11 min-h-11 text-[13px]"
            >
              <IconDownload size={17} />
              Exportar corte de caja
            </a>
          </>
        }
      />

      <PeriodTabs
        period={period}
        basePath="/admin/finanzas"
        ariaLabel="Periodo del control financiero"
      />

      <section
        aria-label="Resumen financiero del periodo"
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <KpiCard
          label="Pagos en línea"
          value={money(summary.online.amount)}
          tone="blue"
          hint={`${number(summary.online.count)} ${summary.online.count === 1 ? "transacción" : "transacciones"}`}
        />
        <KpiCard
          label="Pagos en recepción"
          value={money(summary.desk.amount)}
          hint={
            <>
              {number(summary.desk.count)}{" "}
              {summary.desk.count === 1 ? "cobro" : "cobros"} ·{" "}
              {money(summary.desk.cash.amount)} en efectivo ·{" "}
              {money(summary.desk.terminal.amount)} en terminal
            </>
          }
        />
        <KpiCard
          label="Pendiente de cobro"
          value={money(summary.pending.amount)}
          tone="orange"
          hint={`${number(summary.pending.count)} citas con pago en recepción`}
        />
        <KpiCard
          label="Saldo a favor aplicado"
          value={money(summary.credits.amount)}
          tone="green"
          hint={`${number(creditsAndRefunds.credits.filter((c) => !c.usedAtLabel).length)} saldos vigentes por ${money(creditsAndRefunds.openTotal)}`}
        />
      </section>

      <Card className="p-5">
        <AdminSectionTitle
          title="Proporción de ingresos"
          description="Cuánto se cobra en línea y cuánto en el mostrador."
        />
        <div className="mt-4">
          <SplitBar
            left={summary.online.amount}
            right={summary.desk.amount}
            leftLabel="En línea"
            rightLabel="En recepción"
          />
        </div>
      </Card>

      <Card className="p-5">
        <AdminSectionTitle
          title="Movimientos"
          description={`${number(summary.total)} movimientos en ${PERIOD_LABEL[period].toLowerCase()}.`}
        />

        <div className="mt-4 space-y-2">
          <div className="sv-scroll-x flex gap-2" role="group" aria-label="Filtrar por método de pago">
            {MOVEMENT_METHODS.map((value) => (
              <Link
                key={value}
                href={href({ metodo: value, pagina: "1" })}
                scroll={false}
                data-active={filters.method === value}
                className="sv-chip sv-press"
              >
                {methodLabel(value)}
              </Link>
            ))}
          </div>
          <div className="sv-scroll-x flex gap-2" role="group" aria-label="Filtrar por estado">
            {MOVEMENT_STATES.map((value) => (
              <Link
                key={value}
                href={href({ estado: value, pagina: "1" })}
                scroll={false}
                data-active={filters.state === value}
                className="sv-chip sv-press"
              >
                {MOVEMENT_STATE_LABEL[value as MovementState]}
              </Link>
            ))}
          </div>
        </div>

        <div className="mt-4">
          <MovementsTable rows={summary.rows} canWrite={canWrite} />
        </div>

        {summary.pageCount > 1 && (
          <nav
            className="mt-4 flex items-center justify-between gap-3"
            aria-label="Paginación de movimientos"
          >
            <p className="text-[12.5px] text-muted">
              Página {summary.page} de {summary.pageCount}
            </p>
            <div className="flex gap-2">
              {summary.page > 1 && (
                <Link
                  href={href({ pagina: String(summary.page - 1) })}
                  scroll={false}
                  className="sv-btn sv-btn-secondary h-10 min-h-10 px-4 text-[13px]"
                >
                  Anterior
                </Link>
              )}
              {summary.page < summary.pageCount && (
                <Link
                  href={href({ pagina: String(summary.page + 1) })}
                  scroll={false}
                  className="sv-btn sv-btn-secondary h-10 min-h-10 px-4 text-[13px]"
                >
                  Siguiente
                </Link>
              )}
            </div>
          </nav>
        )}
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card className="p-5">
          <AdminSectionTitle
            title="Saldos a favor"
            description="Generados por cancelaciones con más de 24 horas de anticipación."
          />
          {creditsAndRefunds.credits.length === 0 ? (
            <EmptyState
              icon={<IconWallet size={22} />}
              title="Sin saldos a favor"
              description="Aquí aparecerán los montos que queden disponibles para la siguiente cita del paciente."
            />
          ) : (
            <div className="sv-scroll-x mt-4">
              <table className="sv-table min-w-[520px]">
                <caption className="sr-only">
                  Saldos a favor por paciente, con su origen y si ya se usaron.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Paciente</th>
                    <th scope="col">Origen</th>
                    <th scope="col" className="text-right">
                      Monto
                    </th>
                    <th scope="col">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {creditsAndRefunds.credits.map((credit) => (
                    <tr key={credit.id}>
                      <th scope="row" className="text-left font-semibold text-navy">
                        <span className="block">{credit.patientName}</span>
                        <span className="text-[11.5px] font-normal text-muted">
                          {credit.patientFolio}
                        </span>
                      </th>
                      <td className="text-ink-2">
                        {credit.reason}
                        <span className="block text-[11.5px] text-muted">
                          {credit.createdAtLabel}
                        </span>
                      </td>
                      <td className="text-right font-bold tabular-nums text-navy">
                        {money(credit.amount)}
                      </td>
                      <td>
                        {credit.usedAtLabel ? (
                          <Badge tone="neutral">
                            Usado {credit.usedAtLabel}
                          </Badge>
                        ) : (
                          <Badge tone="green">Vigente</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="p-5">
          <AdminSectionTitle
            title="Reembolsos"
            description="Devoluciones aplicadas a través de la pasarela de pago."
          />
          {creditsAndRefunds.refunds.length === 0 ? (
            <EmptyState
              icon={<IconWallet size={22} />}
              title="Sin reembolsos registrados"
              description="Cuando apliques un reembolso desde la tabla de movimientos aparecerá aquí."
            />
          ) : (
            <ul className="mt-4 divide-y divide-line">
              {creditsAndRefunds.refunds.map((refund) => (
                <li
                  key={refund.id}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-navy">
                      {refund.patientName}
                    </p>
                    <p className="truncate text-[12px] text-muted">
                      {refund.serviceName} · {refund.atLabel}
                    </p>
                  </div>
                  <span className="shrink-0 font-bold tabular-nums text-red">
                    −{money(refund.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

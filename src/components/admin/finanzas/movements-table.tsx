"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { cn } from "@/lib/cn";
import { money } from "@/lib/format";
import { Badge, EmptyState, Notice, Spinner } from "@/components/ui/primitives";
import { ConfirmSheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { IconBanknote } from "@/components/ui/icons";
import { refundPayment, reconcilePayment } from "@/server/actions/admin";
import type { MovementRow } from "@/server/queries/admin";

/**
 * Tabla de movimientos de Finanzas (spec §9.2).
 * Permite conciliar y reembolsar; ambas acciones se verifican en el servidor.
 */
export function MovementsTable({
  rows,
  canWrite,
}: {
  rows: MovementRow[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refundTarget, setRefundTarget] = useState<MovementRow | null>(null);
  const [pending, startTransition] = useTransition();

  const onReconcile = (row: MovementRow) => {
    setError(null);
    setBusyId(row.id);
    startTransition(async () => {
      const result = await reconcilePayment(row.id);
      setBusyId(null);
      if (result.ok) {
        toast.success("Movimiento conciliado");
        router.refresh();
      } else {
        setError(result.error);
        toast.error(result.error);
      }
    });
  };

  const onRefund = () => {
    if (!refundTarget) return;
    const row = refundTarget;
    setError(null);
    setBusyId(row.id);
    startTransition(async () => {
      const result = await refundPayment(row.id);
      setBusyId(null);
      setRefundTarget(null);
      if (result.ok) {
        toast.success(`Reembolso de ${money(result.amount)} aplicado`);
        router.refresh();
      } else {
        setError(result.error);
        toast.error(result.error);
      }
    });
  };

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<IconBanknote size={22} />}
        title="Sin movimientos con esos filtros"
        description="Prueba con otro método de pago, otro estado u otro periodo."
      />
    );
  }

  return (
    <>
      {error && (
        <Notice tone="danger" className="mb-3">
          <span role="alert">{error}</span>
        </Notice>
      )}

      <div className="sv-scroll-x">
        <table className="sv-table min-w-[760px]">
          <caption className="sr-only">
            Movimientos del periodo con hora, paciente, servicio, método de
            pago, monto y estado de conciliación.
          </caption>
          <thead>
            <tr>
              <th scope="col">Hora</th>
              <th scope="col">Paciente</th>
              <th scope="col">Servicio</th>
              <th scope="col">Método</th>
              <th scope="col" className="text-right">
                Monto
              </th>
              <th scope="col">Estado</th>
              {canWrite && (
                <th scope="col">
                  <span className="sr-only">Acciones</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="whitespace-nowrap tabular-nums text-muted">
                  <span className="block font-semibold text-navy">
                    {row.timeLabel}
                  </span>
                  <span className="text-[11.5px]">{row.dateLabel}</span>
                </td>
                <th scope="row" className="text-left font-semibold text-navy">
                  <span className="block">{row.patientName}</span>
                  <span className="text-[11.5px] font-normal text-muted">
                    {row.patientFolio}
                  </span>
                </th>
                <td className="text-ink-2">{row.serviceName}</td>
                <td className="text-ink-2">
                  {row.methodLabel}
                  {row.cashierName && (
                    <span className="block text-[11.5px] text-muted">
                      Cobró {row.cashierName}
                    </span>
                  )}
                </td>
                <td
                  className={cn(
                    "whitespace-nowrap text-right font-bold tabular-nums",
                    row.paid ? "text-navy" : "text-orange",
                  )}
                >
                  {money(row.amount)}
                </td>
                <td>
                  <Badge tone={stateTone(row.state)}>{row.stateLabel}</Badge>
                </td>
                {canWrite && (
                  <td className="whitespace-nowrap text-right">
                    <div className="flex justify-end gap-1.5">
                      {row.paid && row.state !== "RECONCILED" && (
                        <button
                          type="button"
                          onClick={() => onReconcile(row)}
                          disabled={pending && busyId === row.id}
                          className="sv-btn sv-btn-secondary h-9 min-h-9 px-3 text-[12.5px]"
                        >
                          {pending && busyId === row.id && <Spinner size={13} />}
                          Conciliar
                        </button>
                      )}
                      {row.paid && (
                        <button
                          type="button"
                          onClick={() => setRefundTarget(row)}
                          className="sv-btn sv-btn-danger h-9 min-h-9 px-3 text-[12.5px]"
                        >
                          Reembolsar
                        </button>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ConfirmSheet
        open={refundTarget !== null}
        onClose={() => setRefundTarget(null)}
        title="¿Aplicar el reembolso?"
        body={
          refundTarget ? (
            <>
              Se devolverán <strong>{money(refundTarget.amount)}</strong> del
              pago de {refundTarget.patientName} por{" "}
              {refundTarget.serviceName}. El movimiento quedará como
              reembolsado y el paciente recibirá un aviso en su app.
            </>
          ) : (
            ""
          )
        }
        confirmLabel="Sí, reembolsar"
        cancelLabel="Mantener el cobro"
        onConfirm={onRefund}
        pending={pending}
      />
    </>
  );
}

function stateTone(state: MovementRow["state"]) {
  if (state === "RECONCILED") return "green" as const;
  if (state === "COLLECTED") return "blue" as const;
  if (state === "PENDIENTE") return "orange" as const;
  return "neutral" as const;
}

"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";

import { cn } from "@/lib/cn";
import { money } from "@/lib/format";
import { Avatar, Badge, EmptyState, Notice, Spinner } from "@/components/ui/primitives";
import { ConfirmSheet } from "@/components/ui/sheet";
import { FilterChips } from "@/components/ui/controls";
import { useToast } from "@/components/ui/toast";
import {
  IconBanknote,
  IconCalendar,
  IconCreditCard,
  IconDownload,
} from "@/components/ui/icons";
import {
  cancelAppointment,
  checkInByFolio,
  markNoShow,
  recordDeskPayment,
} from "@/server/actions/appointments";
import { RescheduleDialog } from "@/components/admin/recepcion/desk-booking";
import type { ArrivalRow } from "@/server/queries/admin";
import type { AppointmentStatus } from "@/lib/enums";

/**
 * Llegadas del día con check-in manual, cobro y gestión de la cita
 * (spec §9.5). No muestra ningún dato clínico.
 */

type Filter = "todas" | "pendientes" | "llegaron" | "adeudo";

const STATUS_TONE: Partial<Record<AppointmentStatus, "green" | "orange" | "blue" | "red" | "neutral" | "navy">> = {
  PENDING_CONFIRMATION: "orange",
  CONFIRMED: "green",
  CHECKED_IN: "navy",
  IN_CONSULTATION: "blue",
  COMPLETED: "neutral",
  CANCELLED: "red",
  NO_SHOW: "red",
};

export function ArrivalsList({
  rows,
  canWrite,
}: {
  rows: ArrivalRow[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>("todas");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<ArrivalRow | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<ArrivalRow | null>(null);
  const [pending, startTransition] = useTransition();

  const counts = useMemo(
    () => ({
      todas: rows.length,
      pendientes: rows.filter((r) => r.canCheckIn).length,
      llegaron: rows.filter(
        (r) =>
          r.status === "CHECKED_IN" ||
          r.status === "IN_CONSULTATION" ||
          r.status === "COMPLETED",
      ).length,
      adeudo: rows.filter((r) => r.amountDue > 0 && r.status !== "CANCELLED")
        .length,
    }),
    [rows],
  );

  const visible = rows.filter((row) => {
    if (filter === "pendientes") return row.canCheckIn;
    if (filter === "llegaron")
      return (
        row.status === "CHECKED_IN" ||
        row.status === "IN_CONSULTATION" ||
        row.status === "COMPLETED"
      );
    if (filter === "adeudo")
      return row.amountDue > 0 && row.status !== "CANCELLED";
    return true;
  });

  const run = (
    id: string,
    action: () => Promise<{ ok: true } | { ok: false; error: string } | { ok: boolean; error?: string }>,
    successMessage: string,
  ) => {
    setError(null);
    setBusyId(id);
    startTransition(async () => {
      const result = await action();
      setBusyId(null);
      if (result.ok) {
        toast.success(successMessage);
        router.refresh();
      } else {
        const message = "error" in result ? (result.error ?? "") : "";
        setError(message);
        toast.error(message);
      }
    });
  };

  return (
    <>
      <FilterChips<Filter>
        ariaLabel="Filtrar las llegadas del día"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "todas", label: "Todas", count: counts.todas },
          { value: "pendientes", label: "Por llegar", count: counts.pendientes },
          { value: "llegaron", label: "Ya llegaron", count: counts.llegaron },
          { value: "adeudo", label: "Con adeudo", count: counts.adeudo },
        ]}
      />

      {error && (
        <Notice tone="danger" className="mt-3">
          <span role="alert">{error}</span>
        </Notice>
      )}

      {visible.length === 0 ? (
        <EmptyState
          icon={<IconCalendar size={22} />}
          title="Sin citas con ese filtro"
          description="Cambia el filtro o agenda una cita nueva desde el mostrador."
        />
      ) : (
        <div className="sv-scroll-x mt-4">
          <table className="sv-table min-w-[900px]">
            <caption className="sr-only">
              Citas de hoy con su hora, paciente, servicio, consultorio, estado
              y acciones de recepción.
            </caption>
            <thead>
              <tr>
                <th scope="col">Hora</th>
                <th scope="col">Paciente</th>
                <th scope="col">Servicio</th>
                <th scope="col">Consultorio</th>
                <th scope="col">Estado</th>
                <th scope="col">Pago</th>
                <th scope="col">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const busy = pending && busyId === row.id;
                return (
                  <tr
                    key={row.id}
                    className={cn(row.status === "CANCELLED" && "opacity-60")}
                  >
                    <td className="whitespace-nowrap font-bold tabular-nums text-navy">
                      {row.timeLabel}
                    </td>
                    <th scope="row" className="text-left">
                      <span className="flex items-center gap-2.5">
                        <Avatar
                          initials={row.patientInitials}
                          color={row.avatarColor}
                          size={32}
                        />
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-navy">
                            {row.patientName}
                          </span>
                          <span className="block text-[11.5px] font-normal text-muted">
                            {row.patientFolio} · {row.folio}
                          </span>
                        </span>
                      </span>
                    </th>
                    <td className="text-ink-2">
                      <span className="block">{row.serviceName}</span>
                      <span className="block text-[11.5px] text-muted">
                        {row.professionalName}
                      </span>
                    </td>
                    <td className="text-ink-2">
                      {row.roomName ?? "Por asignar"}
                    </td>
                    <td>
                      <Badge
                        tone={STATUS_TONE[row.status] ?? "neutral"}
                        dot={row.status === "CHECKED_IN"}
                      >
                        {row.statusLabel}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap">
                      {row.amountDue > 0 ? (
                        <span className="font-bold tabular-nums text-orange">
                          {money(row.amountDue)}
                        </span>
                      ) : row.paid ? (
                        <Badge tone="green">Pagada</Badge>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td>
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {canWrite && row.canCheckIn && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              run(
                                row.id,
                                () => checkInByFolio(row.folio),
                                `Llegada de ${row.patientName} registrada`,
                              )
                            }
                            className="sv-btn sv-btn-primary h-9 min-h-9 px-3 text-[12.5px]"
                          >
                            {busy && <Spinner size={13} />}
                            Registrar llegada
                          </button>
                        )}
                        {canWrite && row.amountDue > 0 && row.status !== "CANCELLED" && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                run(
                                  row.id,
                                  () =>
                                    recordDeskPayment({
                                      appointmentId: row.id,
                                      method: "CASH",
                                    }),
                                  `Cobro en efectivo de ${money(row.amountDue)} registrado`,
                                )
                              }
                              className="sv-btn sv-btn-secondary h-9 min-h-9 px-3 text-[12.5px]"
                            >
                              <IconBanknote size={15} />
                              Efectivo
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                run(
                                  row.id,
                                  () =>
                                    recordDeskPayment({
                                      appointmentId: row.id,
                                      method: "TERMINAL",
                                    }),
                                  `Cobro con terminal de ${money(row.amountDue)} registrado`,
                                )
                              }
                              className="sv-btn sv-btn-secondary h-9 min-h-9 px-3 text-[12.5px]"
                            >
                              <IconCreditCard size={15} />
                              Terminal
                            </button>
                          </>
                        )}
                        {row.hasReceipt && (
                          <a
                            href={`/api/documentos?tipo=comprobante&id=${row.id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="sv-btn sv-btn-secondary h-9 min-h-9 px-3 text-[12.5px]"
                          >
                            <IconDownload size={15} />
                            Comprobante
                          </a>
                        )}
                        {canWrite && row.canChange && (
                          <>
                            <button
                              type="button"
                              onClick={() => setRescheduleTarget(row)}
                              className="sv-btn sv-btn-secondary h-9 min-h-9 px-3 text-[12.5px]"
                            >
                              Reagendar
                            </button>
                            <button
                              type="button"
                              onClick={() => setCancelTarget(row)}
                              className="sv-btn sv-btn-danger h-9 min-h-9 px-3 text-[12.5px]"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                run(
                                  row.id,
                                  () => markNoShow(row.id),
                                  "Cita marcada como no asistió",
                                )
                              }
                              className="sv-btn sv-btn-secondary h-9 min-h-9 px-3 text-[12.5px]"
                            >
                              No asistió
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmSheet
        open={cancelTarget !== null}
        onClose={() => setCancelTarget(null)}
        title={
          cancelTarget
            ? `¿Cancelar la cita de ${cancelTarget.patientName}?`
            : "¿Cancelar la cita?"
        }
        body={
          <>
            Si se cancela con más de 24 horas de anticipación y la cita se pagó
            en línea, el monto queda como saldo a favor del paciente. Queda
            registrado que la cancelación se hizo desde recepción.
          </>
        }
        confirmLabel="Sí, cancelar cita"
        cancelLabel="Mantener cita"
        pending={pending}
        onConfirm={() => {
          if (!cancelTarget) return;
          const target = cancelTarget;
          setCancelTarget(null);
          run(
            target.id,
            () => cancelAppointment(target.id, "Cancelada en recepción"),
            "Cita cancelada",
          );
        }}
      />

      {rescheduleTarget && (
        <RescheduleDialog
          open
          onClose={() => setRescheduleTarget(null)}
          appointment={{
            id: rescheduleTarget.id,
            serviceId: rescheduleTarget.serviceId,
            professionalId: rescheduleTarget.professionalId,
            patientName: rescheduleTarget.patientName,
            serviceName: rescheduleTarget.serviceName,
          }}
        />
      )}
    </>
  );
}

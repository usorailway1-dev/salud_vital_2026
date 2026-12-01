"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Avatar, Badge, EmptyState, Spinner } from "@/components/ui/primitives";
import type { BadgeTone } from "@/components/ui/primitives";
import { ConfirmSheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { IconCalendar } from "@/components/ui/icons";
import { useLiveEvents } from "@/components/use-live-events";
import {
  completeAppointment,
  markNoShow,
  startConsultation,
} from "@/server/actions/appointments";
import type { AgendaRow } from "@/server/queries/pro";

/**
 * Agenda de hoy del profesional (spec §8.1).
 *
 * Se actualiza en tiempo real: cuando recepción registra una llegada por QR
 * llega el evento `checkin` por SSE y recargamos los datos del servidor.
 */
export function AgendaToday({ rows }: { rows: AgendaRow[] }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [acting, setActing] = useState<string | null>(null);
  const [noShow, setNoShow] = useState<AgendaRow | null>(null);

  useLiveEvents((event) => {
    if (
      event.event.type === "checkin" ||
      event.event.type === "appointment:changed"
    ) {
      router.refresh();
    }
  });

  const run = (
    id: string,
    action: () => Promise<{ ok: true } | { ok: false; error: string }>,
    message: string,
  ) => {
    setActing(id);
    startTransition(async () => {
      const result = await action();
      setActing(null);
      if (result.ok) {
        setNoShow(null);
        toast.success(message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<IconCalendar size={22} />}
        title="No tienes citas hoy"
        description="Cuando recepción agende o un paciente reserve en la app, su cita aparecerá aquí al instante."
      />
    );
  }

  return (
    <>
      <ul className="divide-y divide-line" role="list">
        {rows.map((row) => {
          const status = statusOf(row);
          const busy = pending && acting === row.id;

          return (
            <li
              key={row.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-2.5 px-4 py-3.5"
            >
              <span className="w-[46px] shrink-0 font-display text-[16px] font-bold tabular-nums text-navy">
                {row.timeLabel}
              </span>

              <Avatar
                initials={row.initials}
                color={row.avatarColor}
                size={38}
              />

              <div className="min-w-[180px] flex-1">
                <p className="text-[14px] font-bold text-navy">
                  {row.patientName}
                </p>
                <p className="text-[12px] text-muted">
                  {row.tag}
                  {row.reason ? ` · ${row.reason}` : ""}
                  {row.roomName ? ` · ${row.roomName}` : ""}
                </p>
              </div>

              <Badge tone={status.tone} dot={status.live}>
                {status.label}
              </Badge>

              <div className="ml-auto flex flex-wrap items-center gap-2">
                {/* La consulta solo puede iniciar tras el check-in (spec §6.1). */}
                {(row.status === "CONFIRMED" ||
                  row.status === "CHECKED_IN" ||
                  row.status === "PENDING_CONFIRMATION") && (
                  <button
                    type="button"
                    disabled={pending || row.status !== "CHECKED_IN"}
                    title={
                      row.status === "CHECKED_IN"
                        ? undefined
                        : "El paciente todavía no registra su llegada."
                    }
                    onClick={() =>
                      run(
                        row.id,
                        () => startConsultation(row.id),
                        `Consulta iniciada con ${firstName(row.patientName)}`,
                      )
                    }
                    className="sv-btn sv-btn-primary h-10 min-h-10 px-3.5 text-[12.5px]"
                  >
                    {busy && <Spinner size={14} />}
                    Iniciar consulta
                  </button>
                )}

                {row.status === "IN_CONSULTATION" && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      run(
                        row.id,
                        () => completeAppointment(row.id),
                        "Consulta cerrada · la cita queda como atendida",
                      )
                    }
                    className="sv-btn sv-btn-primary h-10 min-h-10 px-3.5 text-[12.5px]"
                  >
                    {busy && <Spinner size={14} />}
                    Cerrar consulta
                  </button>
                )}

                <Link
                  href={`/pro/pacientes/${row.patientId}`}
                  className="sv-btn sv-btn-secondary h-10 min-h-10 px-3.5 text-[12.5px]"
                  aria-label={`Abrir expediente de ${row.patientName}`}
                >
                  Abrir expediente
                </Link>

                {(row.status === "CONFIRMED" ||
                  row.status === "PENDING_CONFIRMATION") && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => setNoShow(row)}
                    className="sv-btn sv-btn-danger h-10 min-h-10 px-3.5 text-[12.5px]"
                  >
                    Marcar no asistió
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <ConfirmSheet
        open={noShow !== null}
        onClose={() => setNoShow(null)}
        title="¿Marcar como no asistió?"
        body={
          <p>
            La cita de {noShow?.patientName} de las {noShow?.timeLabel} quedará
            registrada como inasistencia. Esta acción no se puede deshacer desde
            el portal.
          </p>
        }
        confirmLabel="Sí, marcar no asistió"
        cancelLabel="Mantener la cita"
        onConfirm={() =>
          noShow &&
          run(
            noShow.id,
            () => markNoShow(noShow.id),
            `${firstName(noShow.patientName)} quedó registrado como no asistió`,
          )
        }
        pending={pending}
      />
    </>
  );
}

function firstName(name: string): string {
  return name.split(" ")[0];
}

/** Estado visible de la fila (spec §8.1: Confirmada, Llegó · QR, En consulta, Atendido). */
function statusOf(row: AgendaRow): {
  label: string;
  tone: BadgeTone;
  live?: boolean;
} {
  switch (row.status) {
    case "PENDING_CONFIRMATION":
      return { label: "Por confirmar", tone: "orange" };
    case "CONFIRMED":
      return { label: "Confirmada", tone: "green" };
    case "CHECKED_IN":
      return {
        label: row.checkInMethod === "QR" ? "Llegó · QR" : "Llegó · recepción",
        tone: "blue",
        live: true,
      };
    case "IN_CONSULTATION":
      return { label: "En consulta", tone: "navy" };
    case "COMPLETED":
      return { label: "Atendido", tone: "neutral" };
    case "NO_SHOW":
      return { label: "No asistió", tone: "red" };
    default:
      return { label: "Agendada", tone: "neutral" };
  }
}

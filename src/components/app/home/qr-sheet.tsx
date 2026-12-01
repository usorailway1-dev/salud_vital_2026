"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { BottomSheet } from "@/components/ui/sheet";
import { Notice, Spinner } from "@/components/ui/primitives";
import { IconCheck, IconQr } from "@/components/ui/icons";
import { useLiveEvents } from "@/components/use-live-events";
import type { ActionResult } from "@/server/types";

/**
 * Bottom sheet del QR de llegada (spec §7.1).
 * Escucha el canal SSE del paciente: cuando recepción escanea el código, el
 * contenido cambia a "¡Asistencia confirmada!" sin recargar la pantalla.
 */

export function QrSheet({
  appointmentId,
  qrDataUrl,
  folioLine,
  serviceName,
  roomName,
  startsAtLabel,
  windowOpen,
  opensAtLabel,
  alreadyCheckedIn,
  simulateAction,
}: {
  appointmentId: string;
  qrDataUrl: string;
  folioLine: string;
  serviceName: string;
  roomName: string | null;
  startsAtLabel: string;
  windowOpen: boolean;
  opensAtLabel: string;
  alreadyCheckedIn: boolean;
  simulateAction?: (appointmentId: string) => Promise<ActionResult>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [arrived, setArrived] = useState(alreadyCheckedIn);
  const [room, setRoom] = useState(roomName);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useLiveEvents(
    (envelope) => {
      if (envelope.event.type !== "checkin") return;
      if (envelope.event.appointmentId !== appointmentId) return;
      const name = envelope.event.roomName;
      if (typeof name === "string") setRoom(name);
      setArrived(true);
    },
    { enabled: open && !arrived },
  );

  const close = () => {
    setOpen(false);
    // Al cerrar tras la llegada, refrescamos para que la cita cambie de estado.
    if (arrived) router.refresh();
  };

  const simulate = () => {
    if (!simulateAction) return;
    setError(null);
    startTransition(async () => {
      const result = await simulateAction(appointmentId);
      if (!result.ok) setError(result.error);
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="sv-btn sv-btn-primary mt-4 w-full"
      >
        <IconQr size={18} />
        Mostrar mi QR de llegada
      </button>

      <BottomSheet
        open={open}
        onClose={close}
        title={arrived ? "¡Asistencia confirmada!" : "Tu QR de llegada"}
        subtitle={
          arrived ? undefined : `${serviceName} · ${startsAtLabel}`
        }
      >
        {arrived ? (
          <div className="flex flex-col items-center gap-3 pb-2 pt-2 text-center">
            <span
              className="flex h-16 w-16 animate-[var(--animate-pop)] items-center justify-center rounded-full bg-green-bg text-green"
              aria-hidden="true"
            >
              <IconCheck size={34} strokeWidth={2.6} />
            </span>
            <p className="text-[13.5px] leading-relaxed text-ink-2" role="status">
              Recepción ya sabe que llegaste. Toma asiento, te llamarán al{" "}
              {room ?? "consultorio asignado"}.
            </p>
            <button
              type="button"
              onClick={close}
              className="sv-btn sv-btn-primary mt-1 w-full"
            >
              Listo
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 pb-2">
            <div className="rounded-[18px] border border-line bg-white p-3">
              {/* El QR ya viene como data URL generado en el servidor. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl}
                alt="Código QR de llegada. Muéstralo en recepción."
                width={208}
                height={208}
                className="h-52 w-52"
              />
            </div>

            <p className="font-display text-[15px] font-bold tracking-wide text-navy">
              {folioLine}
            </p>
            <p className="text-center text-[13px] leading-relaxed text-muted">
              Muestra este código en recepción al llegar. Se registra tu
              asistencia al instante.
            </p>

            {!windowOpen && (
              <Notice tone="warn" className="w-full">
                <span role="status">
                  Tu código se activa dos horas antes de la cita:{" "}
                  {opensAtLabel}.
                </span>
              </Notice>
            )}

            {error && (
              <Notice tone="danger" className="w-full">
                <span role="alert">{error}</span>
              </Notice>
            )}

            {simulateAction && (
              <button
                type="button"
                onClick={simulate}
                disabled={pending}
                className="sv-btn sv-btn-special w-full"
              >
                {pending && <Spinner size={16} />}
                {pending ? "Registrando llegada…" : "Simular escaneo"}
              </button>
            )}
          </div>
        )}
      </BottomSheet>
    </>
  );
}

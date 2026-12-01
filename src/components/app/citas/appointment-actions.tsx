"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { SPECIALTY_SHORT } from "@/lib/enums";
import { BottomSheet } from "@/components/ui/sheet";
import { Notice, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import {
  cancelAppointment,
  confirmAppointment,
} from "@/server/actions/appointments";
import type { AppointmentDTO } from "@/server/queries/citas";

/**
 * Acciones de una cita próxima (spec §7.2): Confirmar, Reagendar y Cancelar.
 * La cancelación pasa por un bottom sheet que explica la política vigente.
 */
export function AppointmentActions({
  appointment,
  notice,
}: {
  appointment: AppointmentDTO;
  /** La política de cancelación, ya redactada por el servidor. */
  notice: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, startConfirm] = useTransition();
  const [cancelling, startCancel] = useTransition();

  const area = SPECIALTY_SHORT[appointment.specialty];
  const canConfirm = appointment.status === "PENDING_CONFIRMATION";
  const canChange =
    appointment.status === "PENDING_CONFIRMATION" ||
    appointment.status === "CONFIRMED";

  if (!canChange) return null;

  const onConfirm = () => {
    setError(null);
    startConfirm(async () => {
      const result = await confirmAppointment(appointment.id);
      if (result.ok) {
        toast.success(`Cita de ${area} confirmada`);
        router.refresh();
      } else {
        setError(result.error);
        toast.error(result.error);
      }
    });
  };

  const onCancel = () => {
    setError(null);
    startCancel(async () => {
      const result = await cancelAppointment(appointment.id);
      if (result.ok) {
        setSheetOpen(false);
        toast.success(result.message);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  };

  return (
    <>
      {error && !sheetOpen && (
        <Notice tone="danger" className="mt-3">
          <span role="alert">{error}</span>
        </Notice>
      )}

      <div className="mt-3 flex gap-2 border-t border-line pt-3">
        {canConfirm && (
          <button
            type="button"
            onClick={onConfirm}
            disabled={confirming}
            className="sv-btn sv-btn-primary h-11 min-h-11 flex-1 px-3 text-[13px]"
          >
            {confirming && <Spinner size={15} />}
            {confirming ? "Confirmando…" : "Confirmar"}
          </button>
        )}
        <Link
          href={`/app/agendar?reagendar=${appointment.id}`}
          className="sv-btn sv-btn-secondary h-11 min-h-11 flex-1 px-3 text-[13px]"
        >
          Reagendar
        </Link>
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className="sv-btn sv-btn-danger h-11 min-h-11 flex-1 px-3 text-[13px]"
        >
          Cancelar
        </button>
      </div>

      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={`¿Cancelar tu cita de ${area}?`}
      >
        <div className="space-y-4 pb-2">
          {/* El texto lo redacta el servidor con la política vigente: estaba
              escrito a mano y se quedaba en "24 horas" aunque
              superadministración moviera la ventana. */}
          <p className="text-[13.5px] leading-relaxed text-ink-2">{notice}</p>

          {error && (
            <Notice tone="danger">
              <span role="alert">{error}</span>
            </Notice>
          )}

          <div className="space-y-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={cancelling}
              className="sv-btn sv-btn-danger w-full"
            >
              {cancelling && <Spinner size={16} />}
              {cancelling ? "Cancelando…" : "Sí, cancelar cita"}
            </button>
            <button
              type="button"
              onClick={() => setSheetOpen(false)}
              className="sv-btn sv-btn-secondary w-full"
            >
              Mantener cita
            </button>
          </div>
        </div>
      </BottomSheet>
    </>
  );
}

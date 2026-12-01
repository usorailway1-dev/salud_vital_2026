"use client";

import { money } from "@/lib/format";
import { Card } from "@/components/ui/primitives";
import { IconCheck, IconSparkle, IconX } from "@/components/ui/icons";
import type { SpecialRequestDTO } from "@/server/queries/farmacia";

/**
 * Tarjeta de solicitud especial (spec §6.3, §7.9).
 *
 * Tiene tres caras: la invitación cuando no hay nada en curso, la espera con
 * los puntos animados y la cotización en tarjeta navy con sus dos botones.
 */
export function SpecialRequestCard({
  request,
  pending,
  onOpen,
  onRespond,
}: {
  /** La solicitud viva: la enviada o la cotizada. `null` si no hay ninguna. */
  request: SpecialRequestDTO | null;
  pending: boolean;
  onOpen: () => void;
  onRespond: (accept: boolean) => void;
}) {
  if (request?.status === "QUOTED") {
    return (
      <section
        aria-label="Cotización de tu solicitud especial"
        className="rounded-[var(--radius-card)] bg-navy p-4 text-white"
      >
        <p className="sv-label text-sky">Farmacia te cotizó</p>
        <h2 className="mt-0.5 font-display text-[16px] font-bold leading-tight">
          {request.description}
        </h2>

        <dl className="mt-3 space-y-1.5 text-[13px]">
          <Row label="Precio" value={money(request.quotePrice ?? 0)} strong />
          <Row label="Disponibilidad" value={request.quoteAvailability ?? "—"} />
          <Row label="Entrega" value={request.quoteDelivery ?? "—"} />
        </dl>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={() => onRespond(true)}
            className="sv-press flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[12px] bg-white text-[13px] font-bold text-navy disabled:opacity-60"
          >
            <IconCheck size={16} strokeWidth={2.4} />
            Aceptar y agregar
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => onRespond(false)}
            className="sv-press flex min-h-11 items-center justify-center gap-1.5 rounded-[12px] border border-white/35 px-4 text-[13px] font-semibold text-white disabled:opacity-60"
          >
            <IconX size={16} />
            Rechazar
          </button>
        </div>
      </section>
    );
  }

  if (request?.status === "SENT") {
    return (
      <Card className="p-4">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-navy">
          <span className="flex gap-1" aria-hidden="true">
            <Dot delay="0ms" />
            <Dot delay="150ms" />
            <Dot delay="300ms" />
          </span>
          Farmacia está revisando disponibilidad de {request.description}
        </p>
        <p className="mt-1 text-[12px] text-muted">
          Enviada {request.createdAtLabel} · {request.urgencyLabel.toLowerCase()}.
          Te avisamos en cuanto tengamos precio y fecha de entrega.
        </p>
      </Card>
    );
  }

  return (
    <Card className="flex items-center gap-3 p-4">
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-ice text-blue"
        aria-hidden="true"
      >
        <IconSparkle size={19} />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-[14px] font-bold leading-tight text-navy">
          Solicitud especial
        </h2>
        <p className="mt-0.5 text-[12px] leading-snug text-muted">
          ¿No está en el catálogo? Te cotizamos disponibilidad y entrega.
        </p>
      </div>
      <button
        type="button"
        onClick={onOpen}
        className="sv-btn sv-btn-secondary h-11 min-h-11 shrink-0 px-3.5 text-[12.5px]"
      >
        Pedir
      </button>
    </Card>
  );
}

function Row({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-sky">{label}</dt>
      <dd
        className={
          strong
            ? "font-display text-[17px] font-bold tabular-nums"
            : "text-right font-semibold"
        }
      >
        {value}
      </dd>
    </div>
  );
}

function Dot({ delay }: { delay: string }) {
  return (
    <span
      className="inline-block h-1.5 w-1.5 rounded-full bg-blue animate-[var(--animate-typing)]"
      style={{ animationDelay: delay }}
    />
  );
}

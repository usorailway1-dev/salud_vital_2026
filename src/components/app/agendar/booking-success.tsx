"use client";

import Link from "next/link";
import { longDate, moneyMXN, time } from "@/lib/format";
import { Card } from "@/components/ui/primitives";
import { IconCheck } from "@/components/ui/icons";

/** Pantalla de éxito del asistente (spec §7.3). */
export function BookingSuccess({
  title,
  serviceName,
  professionalName,
  startsAt,
  paymentLabel,
  message,
  total,
}: {
  title: string;
  serviceName: string;
  professionalName: string;
  startsAt: string;
  paymentLabel: string;
  message: string;
  total: number | null;
}) {
  const date = new Date(startsAt);

  // Cuando el saldo a favor cubre toda la cita no se cobra nada, así que
  // "Pagada en línea · $0 MXN" sería confuso.
  const pagoTexto =
    total === null
      ? paymentLabel
      : total === 0
        ? "Cubierta con tu saldo a favor"
        : `${paymentLabel} · ${moneyMXN(total)}`;

  return (
    <div className="flex flex-col items-center gap-4 px-5 py-10 text-center">
      <span
        className="flex h-20 w-20 animate-[var(--animate-pop)] items-center justify-center rounded-full bg-green-bg text-green"
        aria-hidden="true"
      >
        <IconCheck size={44} strokeWidth={2.6} />
      </span>

      <h1 className="font-display text-[24px] font-bold text-navy">{title}</h1>
      <p className="max-w-[34ch] text-[13.5px] leading-relaxed text-muted" role="status">
        {message}
      </p>

      <Card className="w-full divide-y divide-line text-left">
        <Row label="Servicio" value={serviceName} />
        <Row label="Profesional" value={professionalName} />
        <Row label="Cuándo" value={`${longDate(date)} · ${time(date)}`} />
        <Row label="Pago" value={pagoTexto} />
      </Card>

      <div className="mt-2 w-full space-y-2">
        <Link href="/app/citas" className="sv-btn sv-btn-primary w-full">
          Ver mis citas
        </Link>
        <Link href="/app" className="sv-btn sv-btn-secondary w-full">
          Volver al inicio
        </Link>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-4 py-3">
      <span className="text-[12.5px] text-muted">{label}</span>
      <span className="text-right text-[13.5px] font-semibold text-navy">
        {value}
      </span>
    </div>
  );
}

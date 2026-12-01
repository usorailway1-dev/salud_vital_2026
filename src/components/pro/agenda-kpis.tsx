import type { ReactNode } from "react";

import { cn } from "@/lib/cn";
import { Card } from "@/components/ui/primitives";
import {
  IconActivity,
  IconArrowRightLeft,
  IconCalendar,
  IconQr,
} from "@/components/ui/icons";
import type { ProKpis } from "@/server/queries/pro";

/** Tarjeta de indicador del portal profesional (spec §8.1). */
function Kpi({
  icon,
  label,
  value,
  detail,
  live,
  tint,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  detail: string;
  live?: boolean;
  tint: string;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <span
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-[11px]",
            tint,
          )}
          aria-hidden="true"
        >
          {icon}
        </span>
        {live && (
          <span className="sv-badge bg-green-bg text-green">
            <span
              className="inline-block h-1.5 w-1.5 rounded-full bg-current animate-[var(--animate-live-pulse)]"
              aria-hidden="true"
            />
            En vivo
          </span>
        )}
      </div>
      <p className="mt-3 font-display text-[30px] font-bold leading-none text-navy">
        {value}
      </p>
      <p className="mt-1.5 text-[13px] font-semibold text-navy">{label}</p>
      <p className="text-[12px] text-muted">{detail}</p>
    </Card>
  );
}

export function AgendaKpis({ kpis }: { kpis: ProKpis }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi
        icon={<IconCalendar size={18} />}
        tint="bg-ice text-blue"
        label="Citas hoy"
        value={String(kpis.todayCount)}
        detail={
          kpis.firstTime && kpis.lastTime
            ? `De ${kpis.firstTime} a ${kpis.lastTime}`
            : "Sin citas programadas"
        }
      />

      <Kpi
        icon={<IconQr size={18} />}
        tint="bg-green-bg text-green"
        label="Llegadas por QR"
        value={String(kpis.qrArrivals)}
        detail="Registradas hoy en recepción"
        live
      />

      <Kpi
        icon={<IconArrowRightLeft size={18} />}
        tint="bg-orange-bg text-orange"
        label="Interconsultas por aceptar"
        value={String(kpis.pendingReferrals)}
        detail={
          kpis.pendingReferrals > 0
            ? "El paciente ya autorizó"
            : "Nada pendiente por ahora"
        }
      />

      {kpis.adherence ? (
        <Kpi
          icon={<IconActivity size={18} />}
          tint="bg-ice text-blue"
          label="Adherencia a rutinas"
          value={`${kpis.adherence.value}%`}
          detail={`Últimos 7 días · ${kpis.adherence.patients} ${
            kpis.adherence.patients === 1 ? "paciente" : "pacientes"
          }`}
        />
      ) : kpis.altIndicator ? (
        <Kpi
          icon={<IconActivity size={18} />}
          tint="bg-ice text-blue"
          label={kpis.altIndicator.label}
          value={kpis.altIndicator.value}
          detail={kpis.altIndicator.detail}
        />
      ) : null}
    </div>
  );
}

import type { ReactNode } from "react";

import { cn } from "@/lib/cn";
import { Card } from "@/components/ui/primitives";

/** Encabezado común de las pantallas del panel (spec §9). */
export function AdminHeader({
  eyebrow,
  title,
  description,
  actions,
  aside,
}: {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="sv-label text-muted">{eyebrow}</p>}
        <h1 className="font-display text-[26px] font-bold leading-tight text-navy">
          {title}
        </h1>
        {description && (
          <div className="mt-1 max-w-[70ch] text-[13.5px] text-muted">
            {description}
          </div>
        )}
        {aside}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** Tarjeta de KPI con cifra grande (spec §3.2: KPIs 28–32 px). */
export function KpiCard({
  label,
  value,
  hint,
  tone = "navy",
  icon,
}: {
  label: string;
  value: string;
  hint?: ReactNode;
  tone?: "navy" | "blue" | "green" | "orange";
  icon?: ReactNode;
}) {
  const tones = {
    navy: "text-navy",
    blue: "text-blue",
    green: "text-green",
    orange: "text-orange",
  } as const;

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="sv-label text-muted">{label}</p>
        {icon && (
          <span className="shrink-0 text-muted" aria-hidden="true">
            {icon}
          </span>
        )}
      </div>
      <p
        className={cn(
          "mt-1.5 font-display text-[30px] font-bold leading-none tabular-nums",
          tones[tone],
        )}
      >
        {value}
      </p>
      {hint && <div className="mt-1.5 text-[12.5px] text-muted">{hint}</div>}
    </Card>
  );
}

/** Franja de texto para separar bloques dentro de una tarjeta. */
export function AdminSectionTitle({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h2 className="font-display text-[17px] font-bold text-navy">{title}</h2>
        {description && (
          <p className="text-[12.5px] text-muted">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}

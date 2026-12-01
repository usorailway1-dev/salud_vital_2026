import Link from "next/link";

import { cn } from "@/lib/cn";
import { PERIODS, PERIOD_LABEL, type Period } from "@/server/queries/admin";

/**
 * Selector de periodo Hoy / Semana / Mes (spec §9.1, §9.2).
 * Son enlaces reales para que funcione sin JavaScript y se pueda compartir
 * la vista; el estilo es el del *segmented control* del sistema de diseño.
 */
export function PeriodTabs({
  period,
  basePath,
  extraParams = {},
  ariaLabel = "Periodo",
}: {
  period: Period;
  basePath: string;
  extraParams?: Record<string, string | undefined>;
  ariaLabel?: string;
}) {
  const buildHref = (value: Period) => {
    const params = new URLSearchParams();
    params.set("periodo", value);
    for (const [key, raw] of Object.entries(extraParams)) {
      if (raw) params.set(key, raw);
    }
    return `${basePath}?${params.toString()}`;
  };

  return (
    <div
      className="sv-segmented w-full max-w-[320px]"
      role="tablist"
      aria-label={ariaLabel}
    >
      {PERIODS.map((value) => (
        <Link
          key={value}
          href={buildHref(value)}
          role="tab"
          aria-selected={value === period}
          scroll={false}
          className={cn(
            "sv-press flex min-h-[38px] flex-1 items-center justify-center rounded-[10px] text-[13px] font-semibold transition-colors",
            value === period
              ? "bg-white text-navy shadow-[0_1px_3px_rgba(14,59,82,.1)]"
              : "text-muted hover:text-navy",
          )}
        >
          {PERIOD_LABEL[value]}
        </Link>
      ))}
    </div>
  );
}

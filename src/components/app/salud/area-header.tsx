import Link from "next/link";
import type { ReactNode } from "react";

import { IconChevronLeft } from "@/components/ui/icons";

/**
 * Encabezado de las pantallas de detalle de Mi salud (spec §7.5–§7.10):
 * botón atrás, título y acción opcional a la derecha.
 */
export function AreaHeader({
  title,
  subtitle,
  backHref = "/app/salud",
  backLabel = "Volver a Mi salud",
  action,
}: {
  title: string;
  subtitle?: string;
  backHref?: string;
  backLabel?: string;
  action?: ReactNode;
}) {
  return (
    <header className="flex items-start gap-2 px-5 pt-4">
      <Link
        href={backHref}
        aria-label={backLabel}
        className="sv-tap sv-press -ml-2.5 flex shrink-0 items-center justify-center rounded-full text-navy"
      >
        <IconChevronLeft size={22} />
      </Link>
      <div className="min-w-0 flex-1 pt-2.5">
        <h1 className="font-display text-[22px] font-bold leading-tight text-navy">
          {title}
        </h1>
        {subtitle && <p className="mt-0.5 text-[12.5px] text-muted">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0 pt-1.5">{action}</div>}
    </header>
  );
}

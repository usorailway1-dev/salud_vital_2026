import Link from "next/link";

import { cn } from "@/lib/cn";

/**
 * Selector superior Farmacia | Laboratorio: ambas pantallas comparten la
 * pestaña inferior (spec §7.9, §7.10). Son enlaces, no pestañas de cliente,
 * porque cada una es una ruta propia.
 */
export function FarmaciaLabSwitch({ active }: { active: "FARMACIA" | "LAB" }) {
  const options = [
    { key: "FARMACIA" as const, href: "/app/farmacia", label: "Farmacia" },
    { key: "LAB" as const, href: "/app/laboratorio", label: "Laboratorio" },
  ];

  return (
    <nav aria-label="Farmacia y Laboratorio">
      <ul className="sv-segmented">
        {options.map((option) => {
          const current = option.key === active;
          return (
            <li key={option.key} className="flex flex-1">
              <Link
                href={option.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "sv-press flex min-h-11 flex-1 items-center justify-center rounded-[11px] text-[13.5px] font-semibold transition-colors",
                  current
                    ? "bg-white text-navy shadow-[0_1px_3px_rgba(14,59,82,.12)]"
                    : "text-muted",
                )}
              >
                {option.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

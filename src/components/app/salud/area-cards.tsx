import Link from "next/link";

import { Badge, ProgressBar } from "@/components/ui/primitives";
import {
  IconApple,
  IconBrain,
  IconChevronRight,
  IconDumbbell,
  IconFlask,
  IconStethoscope,
} from "@/components/ui/icons";
import type { AreaCard } from "@/server/queries/salud";

const ICONS = {
  fisio: IconDumbbell,
  nutri: IconApple,
  psico: IconBrain,
  medicina: IconStethoscope,
  lab: IconFlask,
} as const;

const BAR_COLOR: Record<AreaCard["icon"], string> = {
  fisio: "bg-blue",
  nutri: "bg-green",
  psico: "bg-orange",
  medicina: "bg-blue",
  lab: "bg-green",
};

/** Tarjetas por área activa del paciente (spec §7.4). */
export function AreaCards({ areas }: { areas: AreaCard[] }) {
  return (
    <ul className="space-y-3">
      {areas.map((area) => {
        const Icon = ICONS[area.icon];
        return (
          <li key={area.key}>
            <Link
              href={area.href}
              className="sv-card sv-press block p-4 transition-colors hover:bg-bg"
            >
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${area.tintClassName}`}
                >
                  <Icon size={21} />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate font-display text-[15.5px] font-bold text-navy">
                      {area.title}
                    </h3>
                    {area.badge && (
                      <Badge tone={area.badge.tone}>{area.badge.text}</Badge>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-[12.5px] text-muted">
                    {area.summary}
                  </p>
                </div>

                <IconChevronRight
                  size={18}
                  className="shrink-0 text-line-2"
                />
              </div>

              {area.progress && (
                <ProgressBar
                  className="mt-3"
                  value={area.progress.value}
                  max={area.progress.max}
                  barClassName={BAR_COLOR[area.icon]}
                  label={area.progress.label}
                />
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

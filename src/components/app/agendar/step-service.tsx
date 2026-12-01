"use client";

import { cn } from "@/lib/cn";
import { money } from "@/lib/format";
import { SPECIALTY_TINT } from "@/lib/enums";
import { IconCheck } from "@/components/ui/icons";
import type { ServiceOption } from "@/server/queries/citas";

/** Paso 1: cuadrícula de 2 columnas con los servicios y su precio (§7.3). */
export function StepService({
  services,
  value,
  onChange,
  locked,
  lockedNote,
}: {
  services: ServiceOption[];
  value: string | null;
  onChange: (serviceId: string) => void;
  locked?: boolean;
  lockedNote?: string;
}) {
  return (
    <div className="space-y-3">
      {locked && lockedNote && (
        <p className="rounded-[14px] bg-ice p-3 text-[13px] text-navy" role="status">
          {lockedNote}
        </p>
      )}

      <fieldset>
        <legend className="sr-only">Elige el servicio</legend>
        <div className="grid grid-cols-2 gap-2.5">
          {services.map((service) => {
            const selected = service.id === value;
            const tint = SPECIALTY_TINT[service.specialty];
            return (
              <button
                key={service.id}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={locked && !selected}
                onClick={() => onChange(service.id)}
                className={cn(
                  "sv-press relative flex min-h-[132px] flex-col rounded-[16px] border p-3.5 text-left transition-colors",
                  selected ? "border-blue bg-ice" : "border-line bg-white",
                  locked && !selected && "opacity-40",
                )}
              >
                <span
                  className="mb-2 h-1.5 w-8 rounded-full"
                  style={{ background: tint.fg }}
                  aria-hidden="true"
                />
                <span className="font-display text-[14.5px] font-bold leading-tight text-navy">
                  {service.name}
                </span>
                <span className="mt-1 text-[11.5px] leading-snug text-muted">
                  {service.description}
                </span>
                <span className="mt-auto pt-2 font-display text-[15px] font-bold text-navy">
                  {money(service.priceMXN)}
                </span>
                {selected && (
                  <span
                    className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-blue text-white"
                    aria-hidden="true"
                  >
                    <IconCheck size={13} strokeWidth={3} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}

"use client";

import { cn } from "@/lib/cn";
import { dayNumber, weekdayShort } from "@/lib/format";
import { Avatar, EmptyState, Skeleton } from "@/components/ui/primitives";
import { IconCalendar, IconCheck } from "@/components/ui/icons";
import type {
  ProfessionalOption,
  ScheduleResult,
} from "@/server/queries/citas";

/**
 * Paso 2: profesional, fecha con disponibilidad real y cuadrícula de horarios
 * de 3 columnas (spec §7.3). Los horarios no disponibles van tachados y
 * deshabilitados.
 */
export function StepSchedule({
  professionals,
  professionalId,
  onProfessional,
  schedule,
  loading,
  dateISO,
  onDate,
  slotLabel,
  onSlot,
  lockedProfessional,
}: {
  professionals: ProfessionalOption[];
  professionalId: string | null;
  onProfessional: (id: string) => void;
  schedule: ScheduleResult | null;
  loading: boolean;
  dateISO: string | null;
  onDate: (dateISO: string) => void;
  slotLabel: string | null;
  onSlot: (label: string, startsAt: string) => void;
  lockedProfessional?: boolean;
}) {
  return (
    <div className="space-y-5">
      <section>
        <h2 className="sv-label mb-2 text-muted">Profesional</h2>
        <ul className="space-y-2" role="radiogroup" aria-label="Profesional">
          {professionals.map((pro) => {
            const selected = pro.id === professionalId;
            return (
              <li key={pro.id}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={lockedProfessional && !selected}
                  onClick={() => onProfessional(pro.id)}
                  className={cn(
                    "sv-press flex w-full items-center gap-3 rounded-[16px] border p-3 text-left transition-colors",
                    selected ? "border-blue bg-ice" : "border-line bg-white",
                    lockedProfessional && !selected && "opacity-40",
                  )}
                >
                  <Avatar
                    initials={pro.initials}
                    color={pro.avatarColor}
                    size={42}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-semibold text-navy">
                      {pro.title} {pro.name}
                    </span>
                    {pro.focus && (
                      <span className="block truncate text-[12px] text-muted">
                        {pro.focus}
                      </span>
                    )}
                  </span>
                  {selected && (
                    <span
                      className="flex h-5 w-5 items-center justify-center rounded-full bg-blue text-white"
                      aria-hidden="true"
                    >
                      <IconCheck size={13} strokeWidth={3} />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h2 className="sv-label mb-2 text-muted">Fecha</h2>
        {loading && !schedule ? (
          <div className="flex gap-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-[62px] w-[58px] rounded-[14px]" />
            ))}
          </div>
        ) : !schedule || schedule.days.length === 0 ? (
          <EmptyState
            icon={<IconCalendar size={22} />}
            title="Sin fechas disponibles"
            description="Este profesional no tiene horarios libres en los próximos días. Elige otro profesional."
          />
        ) : (
          <div
            className="sv-scroll-x flex gap-2 pb-1"
            role="radiogroup"
            aria-label="Fecha de la cita"
          >
            {schedule.days.map((day) => {
              const date = new Date(day.dateISO);
              const selected = day.dateISO === dateISO;
              return (
                <button
                  key={day.dateISO}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onDate(day.dateISO)}
                  className={cn(
                    "sv-press flex h-[62px] w-[58px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-[14px] border transition-colors",
                    selected
                      ? "border-navy bg-navy text-white"
                      : "border-line bg-white text-navy",
                  )}
                >
                  <span
                    className={cn(
                      "text-[11px] font-semibold uppercase",
                      selected ? "text-white/70" : "text-muted",
                    )}
                  >
                    {weekdayShort(date)}
                  </span>
                  <span className="font-display text-[17px] font-bold leading-none">
                    {dayNumber(date)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <h2 className="sv-label mb-2 text-muted">Horario</h2>
        {loading ? (
          <div className="grid grid-cols-3 gap-2">
            {Array.from({ length: 9 }).map((_, i) => (
              <Skeleton key={i} className="h-12 rounded-[14px]" />
            ))}
          </div>
        ) : !schedule || schedule.slots.length === 0 ? (
          <p className="text-[13px] text-muted">
            Elige un profesional y una fecha para ver los horarios.
          </p>
        ) : (
          <div
            className="grid grid-cols-3 gap-2"
            role="radiogroup"
            aria-label="Horario disponible"
          >
            {schedule.slots.map((slot) => {
              const selected = slot.label === slotLabel;
              return (
                <button
                  key={slot.label}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={!slot.available}
                  title={slot.available ? undefined : "Horario no disponible"}
                  onClick={() => onSlot(slot.label, slot.startsAt)}
                  className={cn(
                    "sv-press flex h-12 items-center justify-center rounded-[14px] border text-[14px] font-semibold transition-colors",
                    !slot.available &&
                      "cursor-not-allowed border-line bg-disabled text-disabled-ink line-through",
                    slot.available && selected && "border-navy bg-navy text-white",
                    slot.available &&
                      !selected &&
                      "border-line-2 bg-white text-navy",
                  )}
                >
                  {slot.label}
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

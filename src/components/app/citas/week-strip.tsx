"use client";

import { cn } from "@/lib/cn";
import { addDays, dayKey, dayNumber, weekdayLetter } from "@/lib/format";
import { IconChevronLeft, IconChevronRight } from "@/components/ui/icons";

/**
 * Tira semanal de lunes a domingo (spec §7.2).
 * Punto azul en los días con cita; al tocar un día la lista se filtra.
 */
export function WeekStrip({
  weekStart,
  markedDays,
  selectedKey,
  onSelect,
  onPrevWeek,
  onNextWeek,
  rangeLabel,
}: {
  weekStart: Date;
  markedDays: Set<string>;
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  rangeLabel: string;
}) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const todayKey = dayKey(new Date());

  return (
    <section className="sv-card p-3" aria-label="Calendario semanal">
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={onPrevWeek}
          aria-label="Semana anterior"
          className="sv-tap sv-press flex items-center justify-center rounded-full text-navy"
        >
          <IconChevronLeft size={20} />
        </button>
        <p className="text-[12.5px] font-semibold text-ink-2">{rangeLabel}</p>
        <button
          type="button"
          onClick={onNextWeek}
          aria-label="Semana siguiente"
          className="sv-tap sv-press flex items-center justify-center rounded-full text-navy"
        >
          <IconChevronRight size={20} />
        </button>
      </div>

      <ul className="grid grid-cols-7 gap-1">
        {days.map((day) => {
          const key = dayKey(day);
          const selected = key === selectedKey;
          const marked = markedDays.has(key);
          return (
            <li key={key} className="flex justify-center">
              <button
                type="button"
                aria-pressed={selected}
                aria-label={`${weekdayLetter(day)} ${dayNumber(day)}${marked ? ", con cita" : ""}`}
                onClick={() => onSelect(selected ? null : key)}
                className={cn(
                  "sv-press flex h-[52px] w-full min-w-[40px] flex-col items-center justify-center gap-0.5 rounded-[12px] transition-colors",
                  selected
                    ? "bg-navy text-white"
                    : key === todayKey
                      ? "bg-ice text-navy"
                      : "text-ink-2",
                )}
              >
                <span
                  className={cn(
                    "text-[10.5px] font-bold uppercase",
                    selected ? "text-white/70" : "text-muted",
                  )}
                >
                  {weekdayLetter(day)}
                </span>
                <span className="font-display text-[15px] font-bold leading-none">
                  {dayNumber(day)}
                </span>
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    marked
                      ? selected
                        ? "bg-sky"
                        : "bg-blue"
                      : "bg-transparent",
                  )}
                  aria-hidden="true"
                />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

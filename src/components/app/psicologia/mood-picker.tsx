"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { cn } from "@/lib/cn";
import { MOOD_LABELS } from "@/lib/enums";
import { Card } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconFace } from "@/components/ui/icons";
import { logMood } from "@/server/actions/psicologia";
import type { MoodDay } from "@/server/queries/psicologia";

/**
 * "¿Cómo te sientes hoy?" y la tira de los últimos siete días (spec §7.7).
 *
 * Hay un registro por día y es editable: volver a tocar una cara sustituye el
 * valor, no acumula. La cara elegida se pinta de inmediato y la tira la toma
 * prestada antes de que el servidor conteste, para que la respuesta se vea
 * en el mismo gesto.
 */

/** Boca de cada cara, de la más apagada a la más contenta. */
const MOUTHS = [
  "M9 15.4a3.4 3.4 0 0 1 6 0",
  "M9 15a9 9 0 0 1 6 0",
  "M9 14.6h6",
  "M9 14a9 9 0 0 0 6 0",
  "M8.8 13.6a6.4 6.4 0 0 0 6.4 0",
];

/** Un color por nivel: rojo abajo, verde arriba. */
const TONES = [
  { idle: "text-red", active: "border-red bg-red-bg text-red", dot: "bg-red" },
  {
    idle: "text-orange",
    active: "border-orange bg-orange-bg text-orange",
    dot: "bg-orange",
  },
  {
    idle: "text-blue",
    active: "border-blue bg-ice text-blue",
    dot: "bg-sky",
  },
  {
    idle: "text-green",
    active: "border-green bg-green-bg text-green",
    dot: "bg-green/60",
  },
  {
    idle: "text-green",
    active: "border-green bg-green-bg text-green",
    dot: "bg-green",
  },
];

export function MoodPicker({
  todayMood,
  moodDays,
  therapistName,
}: {
  todayMood: number | null;
  moodDays: MoodDay[];
  therapistName: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [level, setLevel] = useState(todayMood);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const choose = (value: number) => {
    setLevel(value);
    startTransition(async () => {
      const result = await logMood({ level: value });
      if (result.ok) {
        setMessage(result.message);
        router.refresh();
      } else {
        setLevel(todayMood);
        setMessage(null);
        toast.error(result.error);
      }
    });
  };

  // La tira muestra lo recién elegido sin esperar a que el servidor conteste.
  const days = moodDays.map((day) =>
    day.isToday
      ? {
          ...day,
          level,
          levelLabel: level === null ? null : MOOD_LABELS[level],
        }
      : day,
  );

  return (
    <Card as="section" className="p-4">
      <h2 className="font-display text-[16px] font-bold text-navy">
        ¿Cómo te sientes hoy?
      </h2>

      <div
        role="group"
        aria-label="Cómo te sientes hoy"
        className="mt-3 grid grid-cols-5 gap-1.5"
      >
        {MOOD_LABELS.map((label, value) => {
          const selected = level === value;
          const tone = TONES[value];
          return (
            <button
              key={label}
              type="button"
              aria-pressed={selected}
              disabled={pending}
              onClick={() => choose(value)}
              className={cn(
                "sv-press flex min-h-11 flex-col items-center gap-1 rounded-[14px] border px-1 py-2.5 transition-colors disabled:opacity-60",
                selected
                  ? tone.active
                  : cn("border-line bg-white", tone.idle, "opacity-70"),
              )}
            >
              <IconFace size={26} mouth={MOUTHS[value]} />
              <span
                className={cn(
                  "text-[10.5px] leading-tight",
                  selected ? "font-bold" : "font-semibold text-muted",
                )}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>

      {/* El mensaje de confirmación nombra a la psicóloga (spec §7.7). */}
      <p
        role="status"
        className={cn(
          "mt-3 text-[12.5px] leading-relaxed",
          message ? "font-semibold text-green" : "text-muted",
        )}
      >
        {message ??
          (level === null
            ? `Elige una cara. ${therapistName ?? "Tu psicóloga"} verá tu tendencia antes de la sesión, nunca otra área.`
            : "Ya registraste tu ánimo de hoy. Puedes cambiarlo si lo necesitas.")}
      </p>

      {/* ------------------------------------------ Tira de siete días */}
      <p className="mt-4 border-t border-line pt-3 text-[11.5px] font-semibold text-muted">
        Tus últimos siete días
      </p>
      <ul
        role="list"
        aria-label="Tu ánimo de los últimos siete días"
        className="mt-2 flex justify-between gap-1"
      >
        {days.map((day) => (
          <li
            key={day.dayLabel}
            className="flex flex-1 flex-col items-center gap-1.5"
          >
            <span
              className={cn(
                "text-[11px] font-bold",
                day.isToday ? "text-navy" : "text-muted",
              )}
            >
              {day.letter}
            </span>
            <span
              className={cn(
                "h-2.5 w-2.5 rounded-full",
                day.level === null ? "bg-line-2" : TONES[day.level].dot,
              )}
              aria-hidden="true"
            />
            <span className="sr-only">
              {day.dayLabel}: {day.levelLabel ?? "sin registro"}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { cn } from "@/lib/cn";
import { dayKey, toHHMM } from "@/lib/format";
import { Spinner } from "@/components/ui/primitives";
import { IconClock } from "@/components/ui/icons";

/**
 * Línea de tiempo del día completo con la marca de "ahora" (spec §9.3).
 * Navega por la URL para que el estado de los espacios se calcule siempre en
 * el servidor a partir de las citas reales.
 */

const DAY_START = 7 * 60;
const DAY_END = 21 * 60;
const STEP = 15;

/** Horarios del prototipo, como accesos rápidos. */
const QUICK_TIMES = ["09:00", "10:30", "12:00", "16:00", "18:00"];

export function TimeTimeline({
  dateKey,
  minute,
  nowMinute,
  roomId,
}: {
  dateKey: string;
  minute: number;
  nowMinute: number | null;
  roomId?: string;
}) {
  const router = useRouter();
  // El componente se remonta cuando cambia la hora de la URL (ver `key` en la
  // página), así que el estado local siempre arranca sincronizado.
  const [value, setValue] = useState(minute);
  const [pending, startTransition] = useTransition();

  const go = (nextMinute: number, nextDate = dateKey) => {
    const params = new URLSearchParams();
    params.set("fecha", nextDate);
    params.set("hora", toHHMM(nextMinute));
    if (roomId) params.set("espacio", roomId);
    startTransition(() => {
      router.replace(`/admin/consultorios?${params.toString()}`, {
        scroll: false,
      });
    });
  };

  const clamp = (m: number) => Math.min(DAY_END, Math.max(DAY_START, m));
  const nowPct =
    nowMinute !== null
      ? ((clamp(nowMinute) - DAY_START) / (DAY_END - DAY_START)) * 100
      : null;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex items-center gap-2 font-display text-[22px] font-bold tabular-nums text-navy">
          <IconClock size={19} />
          {toHHMM(value)}
          {pending && <Spinner size={15} className="text-muted" />}
        </p>
        <div className="flex flex-wrap gap-2">
          {QUICK_TIMES.map((hhmm) => {
            const m = Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
            return (
              <button
                key={hhmm}
                type="button"
                aria-pressed={m === minute}
                onClick={() => {
                  setValue(m);
                  go(m);
                }}
                className="sv-chip sv-press"
              >
                {hhmm}
              </button>
            );
          })}
          {nowMinute !== null && (
            <button
              type="button"
              onClick={() => {
                const m = clamp(Math.floor(nowMinute / STEP) * STEP);
                setValue(m);
                go(m);
              }}
              className="sv-chip sv-press"
            >
              Ahora
            </button>
          )}
        </div>
      </div>

      <div className="relative mt-4 pb-1">
        <input
          type="range"
          min={DAY_START}
          max={DAY_END}
          step={STEP}
          value={value}
          onChange={(event) => setValue(Number(event.target.value))}
          onMouseUp={() => go(value)}
          onTouchEnd={() => go(value)}
          onKeyUp={() => go(value)}
          aria-label="Hora del día"
          aria-valuetext={toHHMM(value)}
          className="h-11 w-full cursor-pointer accent-[var(--color-navy)]"
        />
        {nowPct !== null && (
          <span
            className="pointer-events-none absolute top-0 h-full w-px bg-red"
            style={{ left: `${nowPct}%` }}
            aria-hidden="true"
          />
        )}
        <div
          className="mt-1 flex justify-between text-[11px] text-muted"
          aria-hidden="true"
        >
          {["07:00", "10:00", "13:00", "16:00", "19:00", "21:00"].map((hhmm) => (
            <span key={hhmm}>{hhmm}</span>
          ))}
        </div>
      </div>

      <div className={cn("flex flex-wrap gap-2", pending && "opacity-70")}>
        <DayLink dateKey={dateKey} offset={-1} minute={minute} roomId={roomId} label="Día anterior" />
        <DayLink dateKey={dateKey} offset={0} minute={minute} roomId={roomId} label="Hoy" today />
        <DayLink dateKey={dateKey} offset={1} minute={minute} roomId={roomId} label="Día siguiente" />
      </div>
    </div>
  );
}

function DayLink({
  dateKey,
  offset,
  minute,
  roomId,
  label,
  today,
}: {
  dateKey: string;
  offset: number;
  minute: number;
  roomId?: string;
  label: string;
  today?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const onClick = () => {
    const [year, month, day] = dateKey.split("-").map(Number);
    // Mediodía evita que el cambio de horario mueva el día al sumar 24 h.
    const base = new Date(Date.UTC(year, month - 1, day, 12));
    const next = new Date(base.getTime() + offset * 86_400_000);
    const nextKey = today
      ? dayKey(new Date())
      : `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;

    const params = new URLSearchParams();
    params.set("fecha", nextKey);
    params.set("hora", toHHMM(minute));
    if (roomId) params.set("espacio", roomId);
    startTransition(() => {
      router.replace(`/admin/consultorios?${params.toString()}`, {
        scroll: false,
      });
    });
  };

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending}
      className="sv-btn sv-btn-secondary h-10 min-h-10 px-3 text-[12.5px]"
    >
      {label}
    </button>
  );
}

"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { cn } from "@/lib/cn";
import { sinceLabel, time } from "@/lib/format";
import { EmptyState } from "@/components/ui/primitives";
import { IconActivity } from "@/components/ui/icons";
import { useAdminLive } from "@/components/admin/live-provider";
import type { ActivityItem } from "@/server/queries/admin";

/**
 * Actividad reciente en tiempo real (spec §9.1).
 *
 * Se alimenta de la bitácora operativa del servidor y de los eventos SSE
 * `ops:activity` y `checkin`. Nunca muestra datos clínicos: solo llegadas,
 * cobros, cancelaciones, respuestas de farmacia y resultados publicados.
 */

const TONE_DOT: Record<string, string> = {
  green: "bg-green",
  navy: "bg-navy",
  red: "bg-red",
  blue: "bg-blue",
  orange: "bg-chart-cancel",
};

const MAX_ITEMS = 14;

/** `useSyncExternalStore` da `false` en el servidor y `true` ya montado. */
const neverChanges = () => () => {};

export function ActivityFeed({ initial }: { initial: ActivityItem[] }) {
  // Solo guardamos lo que llega en vivo; lo del servidor se mezcla al vuelo.
  const [live, setLive] = useState<ActivityItem[]>([]);
  const [, setTick] = useState(0);

  const mounted = useSyncExternalStore(
    neverChanges,
    () => true,
    () => false,
  );

  // Las etiquetas "hace n s" se refrescan solas.
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 15_000);
    return () => clearInterval(timer);
  }, []);

  const serverIds = new Set(initial.map((item) => item.id));
  const items = [
    ...live.filter((item) => !serverIds.has(item.id)),
    ...initial,
  ].slice(0, MAX_ITEMS);

  const push = useCallback((item: ActivityItem) => {
    setLive((current) =>
      [item, ...current.filter((i) => i.id !== item.id)].slice(0, MAX_ITEMS),
    );
  }, []);

  useAdminLive((envelope) => {
    const event = envelope.event;

    if (event.type === "ops:activity") {
      push({
        id: `live-${envelope.at}-${String(event.label ?? "")}`,
        at: envelope.at,
        label: String(event.label ?? "Actividad"),
        detail: String(event.detail ?? ""),
        tone: String(event.tone ?? "navy") as ActivityItem["tone"],
      });
      return;
    }

    if (event.type === "checkin") {
      push({
        id: `live-checkin-${String(event.appointmentId)}`,
        at: envelope.at,
        label: "Llegada registrada",
        detail: event.roomName
          ? `Pase a ${String(event.roomName)}`
          : "El paciente está en sala de espera",
        tone: "green",
      });
    }
  });

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<IconActivity size={22} />}
        title="Sin actividad reciente"
        description="Aquí aparecerán las llegadas, los cobros en recepción y las cancelaciones conforme ocurran."
      />
    );
  }

  return (
    <ul className="divide-y divide-line" role="log" aria-live="polite">
      {items.map((item) => {
        const at = new Date(item.at);
        return (
          <li
            key={item.id}
            className="flex animate-[var(--animate-enter)] items-start gap-3 py-2.5 first:pt-0 last:pb-0"
          >
            <span
              className={cn(
                "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                TONE_DOT[item.tone] ?? "bg-navy",
              )}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-semibold text-navy">
                {item.label}
              </p>
              <p className="truncate text-[12.5px] text-muted">{item.detail}</p>
            </div>
            <time dateTime={item.at} className="shrink-0 text-[11.5px] text-muted">
              {mounted ? sinceLabel(at) : time(at)}
            </time>
          </li>
        );
      })}
    </ul>
  );
}

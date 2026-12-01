"use client";

import { useEffect, useRef } from "react";

/**
 * Suscripción al canal SSE del usuario (spec §11).
 *
 * `onEvent` recibe cada evento ya parseado. El `EventSource` se abre una sola
 * vez por montaje y se reconecta solo si el navegador lo decide.
 */

export type LiveEvent = {
  channel: string;
  at: string;
  event: { type: string } & Record<string, unknown>;
};

export function useLiveEvents(
  onEvent: (event: LiveEvent) => void,
  options: { enabled?: boolean } = {},
) {
  const enabled = options.enabled ?? true;

  // El callback se guarda en una ref para que reabrir el EventSource no
  // dependa de su identidad; se sincroniza después de cada render.
  const handler = useRef(onEvent);
  useEffect(() => {
    handler.current = onEvent;
  });

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    const source = new EventSource("/api/events");

    const listener = (event: MessageEvent) => {
      try {
        handler.current(JSON.parse(event.data) as LiveEvent);
      } catch {
        /* evento sin cuerpo útil */
      }
    };

    // Un listener por tipo de evento que nos interesa, más el genérico.
    const types = [
      "message",
      "checkin",
      "appointment:changed",
      "notification",
      "chat:message",
      "chat:typing",
      "lab:ready",
      "order:status",
      "ops:activity",
    ];
    for (const type of types) source.addEventListener(type, listener);

    return () => {
      for (const type of types) source.removeEventListener(type, listener);
      source.close();
    };
  }, [enabled]);
}

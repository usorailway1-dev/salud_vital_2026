"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { useLiveEvents, type LiveEvent } from "@/components/use-live-events";

/**
 * Una sola conexión SSE para todo el panel (spec §11).
 *
 * El proveedor abre `/api/events` una vez y reparte los eventos entre los
 * componentes que los necesiten (indicador "En vivo", actividad reciente,
 * llegadas de recepción), además de refrescar los datos del servidor.
 */

type Listener = (event: LiveEvent) => void;

type LiveApi = {
  /** Instante (ms) de la última actualización recibida. */
  updatedAt: number;
  subscribe: (listener: Listener) => () => void;
};

const LiveContext = createContext<LiveApi | null>(null);

/** No refrescamos el servidor más de una vez cada 4 s. */
const REFRESH_THROTTLE_MS = 4000;

export function AdminLiveProvider({
  children,
  refresh = true,
}: {
  children: ReactNode;
  /** Pon `false` si la pantalla no necesita volver a consultar el servidor. */
  refresh?: boolean;
}) {
  const router = useRouter();
  const listeners = useRef<Set<Listener>>(new Set());
  const lastRefresh = useRef(0);
  // El valor inicial solo alimenta el contador de segundos, que arranca en 0
  // tanto en el servidor como en el navegador: la hidratación coincide.
  const [updatedAt, setUpdatedAt] = useState(() => Date.now());

  useLiveEvents((event) => {
    setUpdatedAt(Date.now());
    for (const listener of listeners.current) listener(event);

    if (!refresh) return;
    const now = Date.now();
    if (now - lastRefresh.current < REFRESH_THROTTLE_MS) return;
    lastRefresh.current = now;
    router.refresh();
  });

  const subscribe = useCallback((listener: Listener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  const api = useMemo<LiveApi>(
    () => ({ updatedAt, subscribe }),
    [updatedAt, subscribe],
  );

  return <LiveContext.Provider value={api}>{children}</LiveContext.Provider>;
}

export function useAdminLive(onEvent?: Listener): { updatedAt: number } {
  const context = useContext(LiveContext);
  if (!context) {
    throw new Error("useAdminLive debe usarse dentro de <AdminLiveProvider>.");
  }

  const { subscribe } = context;
  useEffect(() => {
    if (!onEvent) return;
    return subscribe(onEvent);
  }, [subscribe, onEvent]);

  return { updatedAt: context.updatedAt };
}

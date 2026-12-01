"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Carga los datos de una pestaña del expediente desde una acción de servidor.
 *
 * Las pestañas viven dentro de `RecordWorkspace`, que es un componente de
 * cliente, así que no pueden recibir los datos como propiedad desde la página.
 * Cada una los pide con su propio cargador, que vuelve a comprobar el permiso
 * en el servidor: el cliente nunca decide qué puede ver.
 *
 * `load` debe venir envuelto en `useCallback` para que el efecto no se dispare
 * en cada render.
 *
 * El estado de carga se *deriva* en vez de escribirse: guardamos junto al
 * resultado la petición que lo produjo (el propio `load` y el contador de
 * recargas), y mientras no coincida con la petición vigente la pestaña está
 * cargando. Así el efecto no llama a `setState` de forma síncrona, que
 * dispararía renders en cascada.
 *
 * Al **recargar** se siguen mostrando los datos anteriores en vez de volver
 * al esqueleto: si la pestaña se desmontara entre guardar y recibir los datos
 * nuevos, el formulario perdería su estado, incluido el mensaje de "enviado"
 * que acaba de aparecer.
 */

export type Remote<T> = {
  data: T | null;
  error: string | null;
  /** Solo la primera carga, cuando todavía no hay nada que enseñar. */
  loading: boolean;
  /** Vuelve a pedir los datos; útil después de guardar. */
  reload: () => void;
};

export type RemoteResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

type Entry<T> = {
  source: () => Promise<RemoteResult<T>>;
  nonce: number;
  data: T | null;
  error: string | null;
};

export function useRemote<T>(load: () => Promise<RemoteResult<T>>): Remote<T> {
  const [entry, setEntry] = useState<Entry<T> | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let active = true;

    load().then((result) => {
      if (!active) return;
      setEntry(
        result.ok
          ? { source: load, nonce, data: result.value, error: null }
          : { source: load, nonce, data: null, error: result.error },
      );
    });

    return () => {
      active = false;
    };
  }, [load, nonce]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);

  // Lo que ya llegó de este mismo cargador, aunque sea de una vuelta previa.
  const shown = entry && entry.source === load ? entry : null;
  // Y lo que corresponde a la petición vigente, que es lo único que puede
  // declarar un error: el de una recarga anterior ya no aplica.
  const fresh = shown && shown.nonce === nonce ? shown : null;

  return {
    data: shown?.data ?? null,
    error: fresh?.error ?? null,
    loading: shown === null,
    reload,
  };
}

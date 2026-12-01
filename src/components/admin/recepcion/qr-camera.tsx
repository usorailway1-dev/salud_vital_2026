"use client";

import { useEffect, useRef } from "react";

/**
 * Lector de QR con la cámara del navegador (spec §9.5, §12.2).
 *
 * `html5-qrcode` se carga de forma diferida para que el paquete no pese en la
 * primera carga del panel y para que nunca se ejecute en el servidor.
 */
export function QrCamera({
  active,
  onDecode,
  onError,
}: {
  active: boolean;
  onDecode: (text: string) => void;
  onError: (message: string) => void;
}) {
  const onDecodeRef = useRef(onDecode);
  const onErrorRef = useRef(onError);

  // Guardamos las últimas funciones sin reiniciar la cámara en cada render.
  useEffect(() => {
    onDecodeRef.current = onDecode;
    onErrorRef.current = onError;
  }, [onDecode, onError]);

  useEffect(() => {
    if (!active) return;

    let scanner: import("html5-qrcode").Html5Qrcode | null = null;
    let cancelled = false;

    const start = async () => {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        onErrorRef.current(
          "Este navegador no permite usar la cámara. Captura el folio a mano.",
        );
        return;
      }

      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (cancelled) return;

        scanner = new Html5Qrcode("sv-qr-reader", false);
        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 232, height: 232 } },
          (decoded) => onDecodeRef.current(decoded),
          () => {
            // Cada cuadro sin código llama a este callback: se ignora.
          },
        );
      } catch {
        if (cancelled) return;
        onErrorRef.current(
          "No pudimos abrir la cámara. Revisa el permiso del navegador o captura el folio a mano.",
        );
      }
    };

    void start();

    return () => {
      cancelled = true;
      const instance = scanner;
      if (!instance) return;
      instance
        .stop()
        .then(() => instance.clear())
        .catch(() => {
          /* la cámara ya estaba detenida */
        });
    };
  }, [active]);

  return (
    <div
      id="sv-qr-reader"
      role="img"
      aria-label="Visor de la cámara para leer el código QR de llegada"
      className="mx-auto w-full max-w-[320px] overflow-hidden rounded-[18px] border border-line bg-navy/5 [&_video]:w-full [&_video]:rounded-[18px]"
    />
  );
}

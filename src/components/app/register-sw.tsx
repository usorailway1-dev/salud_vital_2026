"use client";

import { useEffect } from "react";

/** Registra el service worker de la PWA (spec §14). Solo en producción. */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (
      process.env.NODE_ENV !== "production" ||
      typeof navigator === "undefined" ||
      !("serviceWorker" in navigator)
    ) {
      return;
    }
    navigator.serviceWorker.register("/sw.js").catch((error) => {
      console.warn("[pwa] no se pudo registrar el service worker", error);
    });
  }, []);

  return null;
}

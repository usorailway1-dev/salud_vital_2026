"use client";

import { useRef, useState } from "react";

import { cn } from "@/lib/cn";
import { IconCheck, IconDownload } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

type State = "idle" | "loading" | "done";

/**
 * Botón de descarga con tres estados: descargar → spinner → palomita
 * (spec §7.8). Pide el PDF al servidor, que vuelve a verificar permisos.
 */
export function DownloadButton({
  url,
  filename,
  label,
  variant = "icon",
  className,
  onDownloaded,
}: {
  url: string;
  filename: string;
  label: string;
  variant?: "icon" | "button";
  className?: string;
  /** Se llama cuando la descarga terminó bien (p. ej. para apagar un badge). */
  onDownloaded?: () => void;
}) {
  const toast = useToast();
  const [state, setState] = useState<State>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const download = async () => {
    if (state === "loading") return;
    setState("loading");
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(String(response.status));
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);

      setState("done");
      onDownloaded?.();
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setState("idle"), 2400);
    } catch {
      setState("idle");
      toast.error("No pudimos descargar el documento. Inténtalo de nuevo.");
    }
  };

  const ariaLabel =
    state === "done" ? `${label}: descargado` : `Descargar ${label}`;

  if (variant === "button") {
    return (
      <button
        type="button"
        onClick={download}
        disabled={state === "loading"}
        aria-label={ariaLabel}
        className={cn("sv-btn sv-btn-primary", className)}
      >
        {state === "loading" && <Spinner size={16} />}
        {state === "done" && <IconCheck size={17} strokeWidth={2.4} />}
        {state === "idle" && <IconDownload size={17} />}
        {state === "loading"
          ? "Preparando PDF…"
          : state === "done"
            ? "Descargado"
            : "Descargar PDF"}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={download}
      disabled={state === "loading"}
      aria-label={ariaLabel}
      className={cn(
        "sv-tap sv-press flex shrink-0 items-center justify-center rounded-full border transition-colors",
        state === "done"
          ? "border-green bg-green-bg text-green"
          : "border-line-2 bg-white text-navy",
        className,
      )}
    >
      {state === "loading" && <Spinner size={17} />}
      {state === "done" && <IconCheck size={19} strokeWidth={2.4} />}
      {state === "idle" && <IconDownload size={19} />}
    </button>
  );
}

"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/cn";
import { IconAlert, IconCheck, IconInfo } from "@/components/ui/icons";

/**
 * Toast superior que entra y se desvanece en 2.4 s (spec §3.5),
 * con `role="status"` para lectores de pantalla (spec §3.6).
 */

type ToastTone = "success" | "info" | "error";

type Toast = {
  id: number;
  message: string;
  tone: ToastTone;
};

type ToastApi = {
  show: (message: string, tone?: ToastTone) => void;
  success: (message: string) => void;
  error: (message: string) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

const DURATION_MS = 2400;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const show = useCallback((message: string, tone: ToastTone = "success") => {
    const id = Date.now() + Math.random();
    setToasts((current) => [...current, { id, message, tone }]);
    setTimeout(() => {
      setToasts((current) => current.filter((t) => t.id !== id));
    }, DURATION_MS);
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      show,
      success: (message: string) => show(message, "success"),
      error: (message: string) => show(message, "error"),
    }),
    [show],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        className="pointer-events-none fixed left-1/2 top-3 z-[100] flex w-[min(92vw,420px)] -translate-x-1/2 flex-col gap-2"
        role="status"
        aria-live="polite"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={cn(
              "pointer-events-auto flex animate-[var(--animate-toast)] items-center gap-2.5 rounded-[14px] px-4 py-3 text-[13px] font-semibold shadow-[0_8px_28px_rgba(14,59,82,.22)]",
              toast.tone === "success" && "bg-navy text-white",
              toast.tone === "info" && "bg-white text-navy",
              toast.tone === "error" && "bg-red text-white",
            )}
          >
            {toast.tone === "success" && <IconCheck size={17} strokeWidth={2.4} />}
            {toast.tone === "info" && <IconInfo size={17} />}
            {toast.tone === "error" && <IconAlert size={17} />}
            <span className="min-w-0">{toast.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast debe usarse dentro de <ToastProvider>.");
  }
  return context;
}

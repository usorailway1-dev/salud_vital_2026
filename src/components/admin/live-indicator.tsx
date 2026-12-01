"use client";

import { useEffect, useState } from "react";

import { useAdminLive } from "@/components/admin/live-provider";

/**
 * "En vivo · actualizado hace {n} s" (spec §9.1).
 * El contador avanza cada segundo y se reinicia con cada evento SSE.
 */
export function LiveIndicator({ className }: { className?: string }) {
  const { updatedAt } = useAdminLive();
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setSeconds(Math.max(0, Math.round((Date.now() - updatedAt) / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, [updatedAt]);

  const label = `En vivo · actualizado hace ${seconds} s`;

  return (
    <p
      role="status"
      aria-live="polite"
      className={`sv-badge bg-green-bg text-green ${className ?? ""}`}
    >
      <span
        className="inline-block h-1.5 w-1.5 rounded-full bg-green animate-[var(--animate-live-pulse)]"
        aria-hidden="true"
      />
      {label}
    </p>
  );
}

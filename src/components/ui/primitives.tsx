import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/* ------------------------------------------------------------------ Tarjeta */

export function Card({
  className,
  children,
  as: Tag = "div",
}: {
  className?: string;
  children: ReactNode;
  as?: "div" | "section" | "article" | "li";
}) {
  return <Tag className={cn("sv-card", className)}>{children}</Tag>;
}

export function CardTitle({
  children,
  className,
  action,
}: {
  children: ReactNode;
  className?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className={cn("text-[17px] font-bold text-navy", className)}>{children}</h2>
      {action}
    </div>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <p className="sv-label text-muted">{children}</p>;
}

/* -------------------------------------------------------------------- Badge */

export type BadgeTone =
  | "navy"
  | "green"
  | "orange"
  | "red"
  | "blue"
  | "neutral";

const BADGE_TONES: Record<BadgeTone, string> = {
  navy: "bg-navy text-white",
  green: "bg-green-bg text-green",
  orange: "bg-orange-bg text-orange-dark",
  red: "bg-red-bg text-red",
  blue: "bg-ice text-blue",
  neutral: "bg-bg-2 text-muted",
};

export function Badge({
  tone = "neutral",
  children,
  className,
  dot,
}: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
  dot?: boolean;
}) {
  return (
    <span className={cn("sv-badge", BADGE_TONES[tone], className)}>
      {dot && (
        <span
          className="inline-block h-1.5 w-1.5 rounded-full bg-current animate-[var(--animate-live-pulse)]"
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------- Avatar */

export function Avatar({
  initials,
  color = "#2F5BA8",
  size = 40,
  className,
  presence,
}: {
  initials: string;
  color?: string;
  size?: number;
  className?: string;
  presence?: "online" | "offline";
}) {
  return (
    <span className={cn("relative inline-flex shrink-0", className)}>
      <span
        className="inline-flex items-center justify-center rounded-full font-bold text-white"
        style={{
          width: size,
          height: size,
          background: color,
          fontSize: Math.round(size * 0.36),
        }}
        aria-hidden="true"
      >
        {initials}
      </span>
      {presence && (
        <span
          className={cn(
            "absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white",
            presence === "online" ? "bg-green" : "bg-line-2",
          )}
          aria-hidden="true"
        />
      )}
    </span>
  );
}

/* ------------------------------------------------------------------ Progreso */

export function ProgressBar({
  value,
  max = 100,
  className,
  barClassName,
  label,
}: {
  value: number;
  max?: number;
  className?: string;
  barClassName?: string;
  label?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div
      className={cn("h-2 w-full overflow-hidden rounded-full bg-bg-2", className)}
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <div
        className={cn("h-full rounded-full bg-blue transition-[width] duration-500", barClassName)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export function ProgressRing({
  value,
  total,
  size = 64,
  stroke = 6,
  trackColor = "rgba(255,255,255,.22)",
  barColor = "#A9C6EE",
  textClassName,
}: {
  value: number;
  total: number;
  size?: number;
  stroke?: number;
  trackColor?: string;
  barColor?: string;
  textClassName?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = total > 0 ? Math.min(1, value / total) : 0;

  return (
    <div
      className="relative inline-flex items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${value} de ${total} completados`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={trackColor} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={barColor}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          style={{ transition: "stroke-dashoffset .6s cubic-bezier(.22,1,.36,1)" }}
        />
      </svg>
      <span
        className={cn(
          "absolute font-display text-[15px] font-bold leading-none",
          textClassName,
        )}
      >
        {value}/{total}
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ Spinner */

export function Spinner({
  size = 18,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-block animate-[var(--animate-spin-slow)] rounded-full border-2 border-current border-r-transparent align-[-2px]",
        className,
      )}
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  );
}

/* ------------------------------------------------------------- Estado vacío */

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-2 px-6 py-10 text-center", className)}>
      {icon && (
        <span className="mb-1 flex h-12 w-12 items-center justify-center rounded-full bg-bg-2 text-muted">
          {icon}
        </span>
      )}
      <p className="font-display text-[15px] font-bold text-navy">{title}</p>
      {description && <p className="max-w-[46ch] text-[13px] text-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/* -------------------------------------------------------------- Esqueletos */

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn("animate-pulse rounded-lg bg-bg-2", className)}
      aria-hidden="true"
    />
  );
}

export function CardSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <Card className="space-y-3 p-4">
      <Skeleton className="h-4 w-1/3" />
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} className="h-3 w-full" />
      ))}
    </Card>
  );
}

/* ------------------------------------------------------------------ Avisos */

export function Notice({
  tone = "info",
  title,
  children,
  icon,
  className,
}: {
  tone?: "info" | "warn" | "success" | "danger";
  title?: string;
  children: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  const tones = {
    info: "bg-ice text-navy",
    warn: "bg-orange-bg text-orange-dark",
    success: "bg-green-bg text-green",
    danger: "bg-red-bg text-red",
  } as const;

  return (
    <div className={cn("flex gap-2.5 rounded-[14px] p-3.5 text-[13px]", tones[tone], className)}>
      {icon && <span className="mt-px shrink-0">{icon}</span>}
      <div className="min-w-0">
        {title && <p className="mb-0.5 font-bold">{title}</p>}
        <div className="leading-relaxed">{children}</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- Chevron
   Motivo decorativo del banner: triple chevron en `sky` (spec §3.7). */

export function ChevronMotif({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 160"
      className={cn("pointer-events-none select-none", className)}
      aria-hidden="true"
      fill="none"
      stroke="#A9C6EE"
      strokeWidth="14"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 20 70 80 20 140" opacity=".35" />
      <path d="M55 20l50 60-50 60" opacity=".55" />
      <path d="M90 20l50 60-50 60" opacity=".8" />
    </svg>
  );
}

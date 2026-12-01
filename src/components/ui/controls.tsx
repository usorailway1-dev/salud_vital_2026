"use client";

import {
  cloneElement,
  isValidElement,
  useId,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { cn } from "@/lib/cn";
import { IconCheck } from "@/components/ui/icons";

/* --------------------------------------------------- Segmented control (§3.4) */

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  className,
  ariaLabel,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div className={cn("sv-segmented", className)} role="tablist" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={value === option.value}
          onClick={() => onChange(option.value)}
          className="sv-press"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/* -------------------------------------------------------- Chips de filtro */

export function FilterChips<T extends string>({
  options,
  value,
  onChange,
  className,
  ariaLabel,
}: {
  options: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div
      className={cn("sv-scroll-x flex gap-2", className)}
      role="group"
      aria-label={ariaLabel}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="sv-chip sv-press"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.count !== undefined && (
            <span className="opacity-70">({option.count})</span>
          )}
        </button>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------- Switch (§3.4) */

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
  className,
  labelHidden,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  className?: string;
  /**
   * Oculta el texto sin quitarlo del árbol de accesibilidad. Para switches
   * dentro de una fila de tabla, donde la fila ya dice de qué se trata y
   * repetirlo al lado del control solo estorba.
   */
  labelHidden?: boolean;
}) {
  return (
    <label
      className={cn(
        "flex min-h-11 cursor-pointer items-center justify-between gap-3",
        disabled && "cursor-not-allowed opacity-50",
        className,
      )}
    >
      <span className={cn("min-w-0", labelHidden && "sr-only")}>
        <span className="block text-[13px] font-semibold text-navy">{label}</span>
        {description && (
          <span className="block text-[12px] text-muted">{description}</span>
        )}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-[28px] w-[48px] shrink-0 rounded-full transition-colors duration-200",
          checked ? "bg-green" : "bg-line-2",
        )}
      >
        <span
          className="absolute top-[3px] h-[22px] w-[22px] rounded-full bg-white shadow-sm transition-[left] duration-200"
          style={{ left: checked ? 23 : 3 }}
        />
      </button>
    </label>
  );
}

/* ------------------------------------------------------- Checkbox grande */

export function Checkbox({
  checked,
  onChange,
  label,
  description,
  disabled,
  size = 26,
  className,
  labelClassName,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  size?: number;
  className?: string;
  labelClassName?: string;
}) {
  const id = useId();
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <button
        type="button"
        id={id}
        role="checkbox"
        aria-checked={checked}
        aria-label={typeof label === "string" ? label : "Marcar"}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "sv-press flex shrink-0 items-center justify-center rounded-[8px] border-2 transition-colors",
          checked ? "border-green bg-green text-white" : "border-line-2 bg-white",
          disabled && "opacity-50",
        )}
        style={{ width: size, height: size }}
      >
        {checked && <IconCheck size={Math.round(size * 0.7)} strokeWidth={2.6} />}
      </button>
      {(label || description) && (
        <label htmlFor={id} className={cn("min-w-0 cursor-pointer", labelClassName)}>
          {label && <span className="block text-[14px] text-navy">{label}</span>}
          {description && (
            <span className="block text-[12px] text-muted">{description}</span>
          )}
        </label>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------- Radio */

export function RadioCard({
  checked,
  onChange,
  title,
  subtitle,
  children,
  name,
}: {
  checked: boolean;
  onChange: () => void;
  title: string;
  subtitle?: string;
  children?: ReactNode;
  name: string;
}) {
  return (
    <div
      className={cn(
        "rounded-[16px] border p-4 transition-colors",
        checked ? "border-blue bg-ice" : "border-line bg-white",
      )}
    >
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="radio"
          name={name}
          checked={checked}
          onChange={onChange}
          className="sr-only"
        />
        <span
          className={cn(
            "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2",
            checked ? "border-blue" : "border-line-2",
          )}
          aria-hidden="true"
        >
          {checked && <span className="h-2.5 w-2.5 rounded-full bg-blue" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold text-navy">{title}</span>
          {subtitle && <span className="block text-[12.5px] text-muted">{subtitle}</span>}
        </span>
      </label>
      {checked && children && <div className="mt-3 pl-8">{children}</div>}
    </div>
  );
}

/* ----------------------------------------------------- Campo de formulario */

export function Field({
  label,
  hint,
  error,
  children,
  required,
  className,
  htmlFor,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  required?: boolean;
  className?: string;
  /** Úsalo cuando el control ya tenga su propio `id`. */
  htmlFor?: string;
}) {
  const generatedId = useId();
  const hintId = `${generatedId}-ayuda`;

  // Asociamos la etiqueta con el control aunque quien lo use no ponga `id`:
  // sin esto el campo queda sin nombre accesible.
  let controlId = htmlFor;
  let content = children;

  if (!controlId && isValidElement(children)) {
    const props = children.props as { id?: string };
    controlId = props.id ?? generatedId;
    if (!props.id) {
      content = cloneElement(children as ReactElement<{ id?: string }>, {
        id: controlId,
      });
    }
  }

  return (
    <div className={cn("space-y-1.5", className)}>
      <label
        htmlFor={controlId}
        className="block text-[12.5px] font-semibold text-ink-2"
      >
        {label}
        {required && (
          <span className="ml-0.5 text-red" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {content}
      {hint && !error && (
        <p id={hintId} className="text-[11.5px] text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p className="text-[11.5px] font-semibold text-red" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/* --------------------------------------------------- Contador −/n/+ (§7.9) */

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 99,
  ariaLabel,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  ariaLabel: string;
}) {
  return (
    <div
      className="flex items-center gap-1 rounded-full border border-line-2 bg-white p-1"
      role="group"
      aria-label={ariaLabel}
    >
      <button
        type="button"
        className="sv-press flex h-8 w-8 items-center justify-center rounded-full text-navy disabled:opacity-35"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label="Quitar uno"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M5 12h14" />
        </svg>
      </button>
      <span className="min-w-6 text-center text-[14px] font-bold tabular-nums text-navy">
        {value}
      </span>
      <button
        type="button"
        className="sv-press flex h-8 w-8 items-center justify-center rounded-full text-navy disabled:opacity-35"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label="Agregar uno"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    </div>
  );
}

/* ------------------------------------------------- Botón con estado de carga */

export function SubmitButton({
  children,
  pending,
  pendingLabel,
  className,
  variant = "primary",
  disabled,
  onClick,
  type = "submit",
}: {
  children: ReactNode;
  pending?: boolean;
  pendingLabel?: string;
  className?: string;
  variant?: "primary" | "secondary" | "danger" | "special";
  disabled?: boolean;
  onClick?: () => void;
  type?: "submit" | "button";
}) {
  const variants = {
    primary: "sv-btn-primary",
    secondary: "sv-btn-secondary",
    danger: "sv-btn-danger",
    special: "sv-btn-special",
  } as const;

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || pending}
      className={cn("sv-btn", variants[variant], className)}
    >
      {pending && (
        <span
          className="inline-block h-4 w-4 animate-[var(--animate-spin-slow)] rounded-full border-2 border-current border-r-transparent"
          aria-hidden="true"
        />
      )}
      {pending ? (pendingLabel ?? "Procesando…") : children}
    </button>
  );
}

/* ----------------------------------------------- Caja con sacudida de error */

export function useShake() {
  const [shaking, setShaking] = useState(false);
  const trigger = () => {
    setShaking(false);
    requestAnimationFrame(() => {
      setShaking(true);
      setTimeout(() => setShaking(false), 450);
    });
  };
  return {
    shaking,
    trigger,
    className: shaking ? "animate-[var(--animate-shake)]" : "",
  };
}

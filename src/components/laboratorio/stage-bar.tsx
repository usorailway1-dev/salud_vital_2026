import { cn } from "@/lib/cn";
import { IconCheck } from "@/components/ui/icons";
import type { LabStageStep } from "@/server/queries/laboratorio";

/**
 * Barra de las cuatro etapas del estudio —Muestra, En análisis, Validación,
 * Listo— con la actual pulsando (spec §7.10, §6.5).
 *
 * El pulso es decorativo: el estado real va en el texto bajo cada punto y en
 * el `aria-current`, para quien no vea la animación o la tenga desactivada.
 *
 * La comparten la app del paciente (§7.10) y el panel del área (§9.7), por
 * eso vive fuera de las carpetas de cada entrada.
 */
export function StageBar({
  steps,
  className,
}: {
  steps: LabStageStep[];
  className?: string;
}) {
  const current = steps.find((step) => step.state === "current");

  return (
    <ol
      className={cn("flex items-start", className)}
      aria-label={
        current
          ? `Avance del estudio. Etapa actual: ${current.label}`
          : "Avance del estudio"
      }
    >
      {steps.map((step, index) => {
        const done = step.state === "done";
        const isCurrent = step.state === "current";
        const last = index === steps.length - 1;

        return (
          <li
            key={step.stage}
            aria-current={isCurrent ? "step" : undefined}
            className="flex min-w-0 flex-1 flex-col items-center"
          >
            <div className="flex w-full items-center">
              {/* Media línea izquierda: no existe antes del primer punto. */}
              <span
                className={cn(
                  "h-[3px] flex-1 rounded-full",
                  index === 0
                    ? "bg-transparent"
                    : done || isCurrent
                      ? "bg-green"
                      : "bg-line-2",
                )}
                aria-hidden="true"
              />
              <span
                className={cn(
                  "relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
                  done
                    ? "bg-green text-white"
                    : isCurrent
                      ? "bg-green-bg text-green"
                      : "bg-bg-2 text-muted",
                )}
                aria-hidden="true"
              >
                {done ? (
                  <IconCheck size={12} strokeWidth={3} />
                ) : (
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full",
                      isCurrent
                        ? "animate-[var(--animate-live-pulse)] bg-green"
                        : "bg-line-2",
                    )}
                  />
                )}
              </span>
              <span
                className={cn(
                  "h-[3px] flex-1 rounded-full",
                  last ? "bg-transparent" : done ? "bg-green" : "bg-line-2",
                )}
                aria-hidden="true"
              />
            </div>

            <span
              className={cn(
                "mt-1.5 text-center text-[10.5px] leading-tight",
                isCurrent
                  ? "font-bold text-green"
                  : done
                    ? "font-semibold text-ink-2"
                    : "text-muted",
              )}
            >
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

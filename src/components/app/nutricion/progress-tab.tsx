"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { cn } from "@/lib/cn";
import { number } from "@/lib/format";
import { BarChart } from "@/components/ui/charts";
import { Field, SubmitButton } from "@/components/ui/controls";
import { Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconActivity, IconCalendar, IconScale } from "@/components/ui/icons";
import { logTodayWeight } from "@/server/actions/nutricion";
import type { PatientProgress } from "@/server/queries/nutricion";

/** Mismos límites que valida el servidor, para avisar antes de enviar. */
const MIN_WEIGHT_KG = 30;
const MAX_WEIGHT_KG = 300;
const MAX_WEIGHT_JUMP_KG = 10;

/** Avances: peso de 6 semanas, registro de hoy y medidas (spec §7.6). */
export function ProgressTab({ progress }: { progress: PatientProgress }) {
  const router = useRouter();
  const toast = useToast();
  const [weight, setWeight] = useState(
    progress.todayWeightKg !== null ? String(progress.todayWeightKg) : "",
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();

    const value = Number(weight.replace(",", "."));
    if (!Number.isFinite(value)) {
      setError("Escribe tu peso en kilogramos, por ejemplo 77.4.");
      return;
    }
    if (value < MIN_WEIGHT_KG || value > MAX_WEIGHT_KG) {
      setError(
        `El peso debe estar entre ${MIN_WEIGHT_KG} y ${MAX_WEIGHT_KG} kg.`,
      );
      return;
    }
    if (
      progress.lastWeightKg !== null &&
      Math.abs(value - progress.lastWeightKg) > MAX_WEIGHT_JUMP_KG
    ) {
      setError(
        `Ese peso se aleja mucho de tu último registro (${number(progress.lastWeightKg, 1)} kg). Revísalo antes de guardar.`,
      );
      return;
    }

    setError(null);
    startTransition(async () => {
      const result = await logTodayWeight({ weightKg: value });
      if (result.ok) {
        toast.success(result.message);
        router.refresh();
      } else {
        setError(result.error);
        toast.error(result.error);
      }
    });
  };

  return (
    <div className="space-y-4">
      {/* ---------------------------------------------- Gráfica de peso */}
      <Card as="section" className="p-4">
        <CardTitle>Tu peso</CardTitle>

        {progress.chart ? (
          <>
            <div className="mt-2 flex items-end justify-between gap-3">
              <p className="font-display text-[30px] font-bold leading-none text-navy">
                {progress.currentWeightLabel}
              </p>
              {progress.totalChangeLabel && (
                <span
                  className={cn(
                    "sv-badge",
                    progress.improved
                      ? "bg-green-bg text-green"
                      : "bg-bg-2 text-muted",
                  )}
                >
                  {progress.totalChangeLabel} en 6 semanas
                </span>
              )}
            </div>

            <BarChart
              className="mt-3"
              values={progress.chart.values}
              labels={progress.chart.labels}
              description={progress.chart.description}
              color="#A9C6EE"
              highlightColor="#0F7A5E"
              valueFormatter={(value) => number(value, 1)}
            />
          </>
        ) : (
          <EmptyState
            icon={<IconActivity size={22} />}
            title="Aún no hay suficientes registros"
            description="Con dos o más pesadas verás aquí tu avance semana a semana."
          />
        )}
      </Card>

      {/* --------------------------------------------- Registro de hoy */}
      <Card as="section" className="p-4">
        <form onSubmit={onSubmit} className="space-y-3">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-green-bg text-green"
              aria-hidden="true"
            >
              <IconScale size={19} />
            </span>
            <h2 className="font-display text-[16px] font-bold text-navy">
              Registrar peso de hoy
            </h2>
          </div>

          <Field
            label="Peso de hoy (kg)"
            error={error ?? undefined}
            hint={
              progress.todayWeightKg !== null
                ? "Ya registraste tu peso hoy; si lo corriges, se reemplaza."
                : undefined
            }
          >
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              min={MIN_WEIGHT_KG}
              max={MAX_WEIGHT_KG}
              className="sv-input"
              placeholder="77.4"
              value={weight}
              onChange={(event) => {
                setWeight(event.target.value);
                setError(null);
              }}
            />
          </Field>

          <SubmitButton
            pending={pending}
            pendingLabel="Guardando…"
            className="w-full"
          >
            Guardar
          </SubmitButton>
        </form>
      </Card>

      {/* -------------------------------------------- Medidas corporales */}
      {progress.cards.length > 0 && (
        <ul className="grid grid-cols-3 gap-2.5" role="list">
          {progress.cards.map((card) => (
            <li key={card.key} className="sv-card p-3 text-center">
              <p className="sv-label text-muted">{card.label}</p>
              <p className="mt-1 font-display text-[18px] font-bold leading-none text-navy">
                {card.valueLabel}
              </p>
              <p
                className={cn(
                  "mt-1.5 text-[11.5px] font-bold",
                  card.improved === null
                    ? "text-muted"
                    : card.improved
                      ? "text-green"
                      : "text-orange",
                )}
              >
                {card.changeLabel}
              </p>
            </li>
          ))}
        </ul>
      )}

      {progress.nextVisitLabel && (
        <p className="flex items-start gap-2 rounded-[14px] bg-ice p-3.5 text-[12.5px] leading-relaxed text-navy">
          <IconCalendar size={16} className="mt-px shrink-0" />
          Medición corporal completa en tu próxima cita:{" "}
          {progress.nextVisitLabel}
        </p>
      )}
    </div>
  );
}

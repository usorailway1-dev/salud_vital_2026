"use client";

import { useCallback, useState, useTransition } from "react";

import { cn } from "@/lib/cn";
import { number } from "@/lib/format";
import { type MealType } from "@/lib/enums";
import { Field, SubmitButton } from "@/components/ui/controls";
import { Card, CardSkeleton, Notice } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconApple, IconCheck } from "@/components/ui/icons";
import {
  loadPlanEditor,
  publishNutritionPlan,
} from "@/server/actions/nutricion";
import type { PlanEditorData, PlanMealRow } from "@/server/queries/nutricion";
import { useRemote } from "@/components/pro/record/use-remote";

/** Las dos colaciones comparten etiqueta; en el editor hay que distinguirlas. */
const MEAL_EDITOR_LABEL: Record<MealType, string> = {
  DESAYUNO: "Desayuno",
  COLACION_AM: "Colación de la mañana",
  COMIDA: "Comida",
  COLACION_PM: "Colación de la tarde",
  CENA: "Cena",
};

/**
 * Editor del plan alimenticio (spec §8.2): metas diarias y el menú de los
 * siete días, con una fila por tiempo de comida.
 *
 * El plan se arma día por día en vez de mostrar la cuadrícula completa de
 * 35 celdas: la nutrióloga captura un día a la vez y el total de kilocalorías
 * se recalcula mientras escribe, que es como se trabaja en consulta.
 */
export function PlanEditor({
  patientId,
  patientFirstName,
}: {
  patientId: string;
  patientFirstName: string;
}) {
  const load = useCallback(async () => {
    const result = await loadPlanEditor(patientId);
    return result.ok
      ? ({ ok: true, value: result.data } as const)
      : ({ ok: false, error: result.error } as const);
  }, [patientId]);

  const { data, error, loading } = useRemote<PlanEditorData>(load);

  if (loading) return <CardSkeleton lines={6} />;
  if (error) return <Notice tone="warn">{error}</Notice>;
  if (!data) return null;

  // `key` fuerza un montaje limpio cuando llegan datos nuevos del servidor,
  // para que el formulario no conserve ediciones de un plan anterior.
  return (
    <PlanForm
      key={data.planId ?? "nuevo"}
      patientId={patientId}
      patientFirstName={patientFirstName}
      initial={data}
    />
  );
}

function PlanForm({
  patientId,
  patientFirstName,
  initial,
}: {
  patientId: string;
  patientFirstName: string;
  initial: PlanEditorData;
}) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [published, setPublished] = useState<string | null>(null);

  const [week, setWeek] = useState(initial.week);
  const [dailyKcal, setDailyKcal] = useState(initial.dailyKcal);
  const [proteinG, setProteinG] = useState(initial.proteinG);
  const [waterL, setWaterL] = useState(initial.waterL);
  const [days, setDays] = useState(initial.days);
  const [position, setPosition] = useState(0);

  const day = days[position];
  const dayKcal = day.meals.reduce((sum, meal) => sum + meal.kcal, 0);
  const filledDays = days.filter((item) =>
    item.meals.some((meal) => meal.dish.trim().length > 0),
  ).length;

  const updateMeal = <K extends keyof PlanMealRow>(
    mealIndex: number,
    key: K,
    value: PlanMealRow[K],
  ) =>
    setDays((current) =>
      current.map((item, index) =>
        index !== position
          ? item
          : {
              ...item,
              meals: item.meals.map((meal, i) =>
                i === mealIndex ? { ...meal, [key]: value } : meal,
              ),
            },
      ),
    );

  /** Copia el menú del día visible al resto de la semana. */
  const copyToAll = () => {
    setDays((current) =>
      current.map((item) => ({ ...item, meals: day.meals.map((m) => ({ ...m })) })),
    );
    toast.success(`Menú de ${day.label.toLowerCase()} copiado a los siete días.`);
  };

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    startTransition(async () => {
      const result = await publishNutritionPlan({
        patientId,
        week,
        dailyKcal,
        proteinG,
        waterL,
        days: days.map((item) =>
          item.meals.map((meal) => ({
            mealType: meal.mealType,
            dish: meal.dish,
            portion: meal.portion,
            kcal: meal.kcal,
            imageKey: meal.imageKey,
          })),
        ),
      });

      if (result.ok) {
        setPublished(result.message);
        toast.success(result.message);
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {/* --------------------------------------------------- Metas diarias */}
      <Card className="space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-green-bg text-green"
            aria-hidden="true"
          >
            <IconApple size={18} />
          </span>
          <h3 className="text-[15px] font-bold text-navy">
            Metas diarias del plan
          </h3>
          {initial.publishedLabel && (
            <span className="text-[12px] text-muted">
              Última publicación · {initial.publishedLabel}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="Semana del plan">
            <input
              type="number"
              min={1}
              max={104}
              className="sv-input"
              value={week}
              onChange={(event) => setWeek(Number(event.target.value))}
            />
          </Field>
          <Field label="Kilocalorías al día">
            <input
              type="number"
              min={800}
              max={5000}
              step={10}
              className="sv-input"
              value={dailyKcal}
              onChange={(event) => setDailyKcal(Number(event.target.value))}
            />
          </Field>
          <Field label="Proteína (g)">
            <input
              type="number"
              min={20}
              max={400}
              className="sv-input"
              value={proteinG}
              onChange={(event) => setProteinG(Number(event.target.value))}
            />
          </Field>
          <Field label="Agua (L)">
            <input
              type="number"
              min={0.5}
              max={8}
              step={0.1}
              className="sv-input"
              value={waterL}
              onChange={(event) => setWaterL(Number(event.target.value))}
            />
          </Field>
        </div>
      </Card>

      {/* ------------------------------------------------- Menú por día */}
      <Card className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-[15px] font-bold text-navy">Menú de la semana</h3>
          <p className="text-[12px] text-muted">
            {filledDays} de 7 días con menú capturado
          </p>
        </div>

        <div
          className="sv-scroll-x flex gap-1.5"
          role="tablist"
          aria-label="Día del plan"
        >
          {days.map((item, index) => {
            const selected = index === position;
            const hasMenu = item.meals.some(
              (meal) => meal.dish.trim().length > 0,
            );
            return (
              <button
                key={item.label}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setPosition(index)}
                className={cn(
                  "sv-press flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[12px] border px-3 text-[13px] font-bold transition-colors",
                  selected
                    ? "border-green bg-green text-white"
                    : "border-line bg-white text-ink-2",
                )}
              >
                {item.label}
                {hasMenu && (
                  <IconCheck
                    size={14}
                    className={selected ? "text-white" : "text-green"}
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="overflow-x-auto">
          <table className="sv-table min-w-[620px]">
            <caption className="sr-only">
              Tiempos de comida de {day.label} con platillo, porción y
              kilocalorías
            </caption>
            <thead>
              <tr>
                <th scope="col">Tiempo</th>
                <th scope="col">Platillo</th>
                <th scope="col">Porción</th>
                <th scope="col">Kcal</th>
              </tr>
            </thead>
            <tbody>
              {day.meals.map((meal, mealIndex) => (
                <tr key={meal.mealType}>
                  <th scope="row" className="text-[13px] font-semibold text-ink-2">
                    {MEAL_EDITOR_LABEL[meal.mealType]}
                  </th>
                  <td>
                    <input
                      type="text"
                      maxLength={160}
                      aria-label={`Platillo de ${MEAL_EDITOR_LABEL[meal.mealType]} el ${day.label}`}
                      className="sv-input min-h-11 w-full min-w-[200px] py-2"
                      placeholder="Avena con fruta"
                      value={meal.dish}
                      onChange={(event) =>
                        updateMeal(mealIndex, "dish", event.target.value)
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="text"
                      maxLength={160}
                      aria-label={`Porción de ${MEAL_EDITOR_LABEL[meal.mealType]} el ${day.label}`}
                      className="sv-input min-h-11 w-[150px] py-2"
                      placeholder="1 taza"
                      value={meal.portion}
                      onChange={(event) =>
                        updateMeal(mealIndex, "portion", event.target.value)
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min={0}
                      max={3000}
                      step={10}
                      aria-label={`Kilocalorías de ${MEAL_EDITOR_LABEL[meal.mealType]} el ${day.label}`}
                      className="sv-input min-h-11 w-[92px] py-2"
                      value={meal.kcal}
                      onChange={(event) =>
                        updateMeal(
                          mealIndex,
                          "kcal",
                          Math.max(0, Number(event.target.value) || 0),
                        )
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={3} className="text-right text-[13px]">
                  Total de {day.label.toLowerCase()}
                </th>
                <td
                  className={cn(
                    "text-[13.5px] font-bold tabular-nums",
                    dayKcal > dailyKcal + 100 ? "text-orange" : "text-navy",
                  )}
                >
                  {number(dayKcal)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {dayKcal > dailyKcal + 100 && (
          <Notice tone="warn">
            {day.label} suma {number(dayKcal)} kcal, por encima de la meta de{" "}
            {number(dailyKcal)}. Ajusta las porciones o sube la meta.
          </Notice>
        )}

        <button
          type="button"
          onClick={copyToAll}
          className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
        >
          Copiar este día a toda la semana
        </button>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pending={pending} pendingLabel="Publicando…">
          Publicar en la app de {patientFirstName}
        </SubmitButton>
        {published && (
          <p
            role="status"
            className="animate-[var(--animate-pop)] rounded-[12px] bg-green-bg px-3.5 py-2.5 text-[13px] font-semibold text-green"
          >
            {published}
          </p>
        )}
      </div>
    </form>
  );
}

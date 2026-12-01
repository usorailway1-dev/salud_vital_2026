"use client";

import { useState } from "react";

import { cn } from "@/lib/cn";
import { number } from "@/lib/format";
import { Card, EmptyState } from "@/components/ui/primitives";
import { IconApple } from "@/components/ui/icons";
import type { PatientPlan } from "@/server/queries/nutricion";

/**
 * Plan del día: selector L–D, meta diaria y una tarjeta por tiempo de comida
 * con su imagen de referencia (spec §7.6).
 */
export function PlanTab({ plan }: { plan: PatientPlan | null }) {
  const [position, setPosition] = useState(plan?.todayPosition ?? 0);

  if (!plan) {
    return (
      <Card>
        <EmptyState
          icon={<IconApple size={22} />}
          title="Todavía no tienes un plan alimenticio"
          description="Tu nutrióloga lo publicará después de tu valoración. En cuanto esté, lo verás aquí día por día."
        />
      </Card>
    );
  }

  const day = plan.days[position] ?? plan.days[0];

  return (
    <div className="space-y-4">
      {/* ------------------------------------------- Selector de día L–D */}
      <div
        className="grid grid-cols-7 gap-1.5"
        role="tablist"
        aria-label="Día del plan"
      >
        {plan.days.map((item, index) => {
          const selected = index === position;
          return (
            <button
              key={item.index}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-label={item.label}
              onClick={() => setPosition(index)}
              className={cn(
                "sv-press flex h-11 min-h-11 flex-col items-center justify-center rounded-[12px] border text-[13px] font-bold transition-colors",
                selected
                  ? "border-green bg-green text-white"
                  : "border-line bg-white text-ink-2",
              )}
            >
              <span aria-hidden="true">{item.letter}</span>
              {index === plan.todayPosition && (
                <span
                  className={cn(
                    "mt-0.5 h-1 w-1 rounded-full",
                    selected ? "bg-white" : "bg-green",
                  )}
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* --------------------------------------------------- Meta diaria */}
      <Card className="bg-green-bg p-4" as="section">
        <p className="sv-label text-green">
          {day.label}
          {position === plan.todayPosition ? " · hoy" : ""}
        </p>
        <p className="mt-1 text-[14px] font-bold leading-snug text-navy">
          {plan.goalLabel}
        </p>
        <p className="mt-1 text-[12.5px] text-ink-2">
          Plan semana {plan.week} · {number(day.totalKcal)} kcal programadas
          para este día
        </p>
      </Card>

      {/* ------------------------------------------ Tiempos de comida */}
      {day.meals.length === 0 ? (
        <Card>
          <EmptyState
            icon={<IconApple size={22} />}
            title={`Sin menú para ${day.label.toLowerCase()}`}
            description="Tu nutrióloga todavía no captura los tiempos de comida de este día."
          />
        </Card>
      ) : (
        <ul className="space-y-3" role="list">
          {day.meals.map((meal, index) => (
            <li key={`${meal.mealType}-${index}`} className="sv-card overflow-hidden">
              <div className="flex gap-3 p-3">
                {meal.imageUrl ? (
                  // Imagen de referencia del platillo servida por `/api/archivos`.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={meal.imageUrl}
                    alt={`Platillo de referencia: ${meal.dish}`}
                    className="h-[76px] w-[76px] shrink-0 rounded-[13px] border border-line object-cover"
                  />
                ) : (
                  <span
                    className="flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-[13px] bg-green-bg text-green"
                    aria-hidden="true"
                  >
                    <IconApple size={26} />
                  </span>
                )}

                <div className="min-w-0 flex-1">
                  <p className="sv-label text-green">{meal.mealLabel}</p>
                  <h3 className="mt-0.5 text-[14.5px] font-bold leading-snug text-navy">
                    {meal.dish}
                  </h3>
                  {meal.portion && (
                    <p className="mt-0.5 text-[12.5px] text-muted">
                      {meal.portion}
                    </p>
                  )}
                  <p className="mt-1.5 text-[12px] font-bold text-ink-2">
                    {number(meal.kcal)} kcal
                  </p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

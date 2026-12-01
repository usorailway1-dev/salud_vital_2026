"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { number } from "@/lib/format";
import { LineAreaChart } from "@/components/ui/charts";
import { SegmentedControl } from "@/components/ui/controls";
import type { EvolutionMetric } from "@/server/queries/home";

/**
 * Pestañas Dolor / Peso / Bienestar con el valor actual, el cambio contra la
 * primera semana y la gráfica de 6 semanas (spec §7.1).
 * Para dolor y peso, mejorar es bajar.
 */
export function EvolutionTabs({ metrics }: { metrics: EvolutionMetric[] }) {
  const [active, setActive] = useState(metrics[0].metric);
  const metric = metrics.find((m) => m.metric === active) ?? metrics[0];

  const changeUnit = metric.unit === "kg" ? "kg" : "puntos";
  const sign = metric.change > 0 ? "+" : metric.change < 0 ? "−" : "";
  const changeLabel = `${sign}${number(Math.abs(metric.change), 1)} ${changeUnit} en 6 semanas`;

  return (
    <div className="mt-3 space-y-3">
      {metrics.length > 1 && (
        <SegmentedControl
          ariaLabel="Métrica de evolución"
          options={metrics.map((m) => ({ value: m.metric, label: m.tab }))}
          value={active}
          onChange={setActive}
        />
      )}

      <div className="flex items-end justify-between gap-3">
        <p className="font-display text-[30px] font-bold leading-none text-navy">
          {number(metric.current, 1)}
          <span className="ml-1 text-[15px] font-semibold text-muted">
            {metric.unit}
          </span>
        </p>
        <span
          className={cn(
            "sv-badge",
            metric.improved
              ? "bg-green-bg text-green"
              : metric.change === 0
                ? "bg-bg-2 text-muted"
                : "bg-orange-bg text-orange-dark",
          )}
        >
          {changeLabel}
        </span>
      </div>

      <LineAreaChart
        key={metric.metric}
        points={metric.points}
        labels={metric.labels}
        color={metric.improved ? "#0F7A5E" : "#2F5BA8"}
        fillFrom={
          metric.improved ? "rgba(15,122,94,.20)" : "rgba(47,91,168,.22)"
        }
        fillTo={metric.improved ? "rgba(15,122,94,0)" : "rgba(47,91,168,0)"}
        description={`${metric.title} de las últimas 6 semanas: ${metric.points
          .map((p, i) => `${metric.labels[i]} ${number(p, 1)}`)
          .join(", ")}.`}
      />
    </div>
  );
}

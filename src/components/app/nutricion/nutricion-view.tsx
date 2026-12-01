"use client";

import { useState } from "react";

import { SegmentedControl } from "@/components/ui/controls";
import { PlanTab } from "@/components/app/nutricion/plan-tab";
import { DiaryTab } from "@/components/app/nutricion/diary-tab";
import { ProgressTab } from "@/components/app/nutricion/progress-tab";
import type { NutricionArea } from "@/server/queries/nutricion";

type TabKey = "plan" | "diario" | "avances";

const TABS: { value: TabKey; label: string }[] = [
  { value: "plan", label: "Plan" },
  { value: "diario", label: "Mi diario" },
  { value: "avances", label: "Avances" },
];

/** Pestañas Plan / Mi diario / Avances de Nutrición (spec §7.6). */
export function NutricionView({ data }: { data: NutricionArea }) {
  const [tab, setTab] = useState<TabKey>("plan");

  return (
    <div className="space-y-4 px-5 pb-8 pt-4">
      <SegmentedControl
        ariaLabel="Secciones de Nutrición"
        options={TABS}
        value={tab}
        onChange={setTab}
      />

      <div
        role="tabpanel"
        aria-label={TABS.find((item) => item.value === tab)?.label}
        className="animate-[var(--animate-enter)] space-y-4"
      >
        {tab === "plan" && <PlanTab plan={data.plan} />}
        {tab === "diario" && (
          <DiaryTab
            photos={data.photos}
            nutritionistName={data.nutritionistName}
          />
        )}
        {tab === "avances" && <ProgressTab progress={data.progress} />}
      </div>
    </div>
  );
}

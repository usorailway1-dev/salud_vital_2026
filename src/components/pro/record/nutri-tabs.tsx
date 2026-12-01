"use client";

import { PlanEditor } from "@/components/pro/record/nutri/plan-editor";
import { DiaryReview } from "@/components/pro/record/nutri/diary-review";
import { Measurements } from "@/components/pro/record/nutri/measurements";

/**
 * Pestañas propias del expediente de Nutrición: Plan alimenticio, Diario y
 * Mediciones (spec §8.2).
 *
 * Cada una pide sus datos a su propia acción de servidor, que revalida el
 * permiso de escritura sobre el expediente de NUTRI: el cliente nunca decide
 * qué puede ver.
 */
export function NutriTabs({
  tab,
  patientId,
  patientFirstName,
}: {
  tab: "plan" | "diario" | "mediciones";
  patientId: string;
  patientFirstName: string;
}) {
  if (tab === "plan") {
    return (
      <PlanEditor patientId={patientId} patientFirstName={patientFirstName} />
    );
  }

  if (tab === "diario") {
    return (
      <DiaryReview patientId={patientId} patientFirstName={patientFirstName} />
    );
  }

  return (
    <Measurements patientId={patientId} patientFirstName={patientFirstName} />
  );
}

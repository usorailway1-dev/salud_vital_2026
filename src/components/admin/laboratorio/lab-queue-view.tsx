"use client";

import { useState } from "react";

import { LAB_STAGES, LAB_STAGE_LABEL, type LabStage } from "@/lib/enums";
import { Card, EmptyState } from "@/components/ui/primitives";
import { FilterChips } from "@/components/ui/controls";
import { IconFlask } from "@/components/ui/icons";
import { StudyCard } from "@/components/admin/laboratorio/study-card";
import type { LabQueue } from "@/server/queries/laboratorio";

/** Cola de estudios con filtro por etapa (spec §9.7). */
export function LabQueueView({
  queue,
  canWrite,
}: {
  queue: LabQueue;
  canWrite: boolean;
}) {
  const [stage, setStage] = useState<"todas" | LabStage>("todas");

  const rows =
    stage === "todas"
      ? queue.rows
      : queue.rows.filter((row) => row.stage === stage);

  return (
    <div className="space-y-4">
      <FilterChips
        ariaLabel="Filtrar estudios por etapa"
        value={stage}
        onChange={setStage}
        options={[
          { value: "todas" as const, label: "Todas", count: queue.total },
          ...LAB_STAGES.map((value) => ({
            value,
            label: LAB_STAGE_LABEL[value],
            count: queue.counts[value],
          })),
        ]}
      />

      {rows.length === 0 ? (
        <Card className="p-5">
          <EmptyState
            icon={<IconFlask size={22} />}
            title="Nada en esta etapa"
            description="Cambia el filtro para ver los estudios en otra etapa."
          />
        </Card>
      ) : (
        <ul
          role="list"
          aria-label="Estudios en la cola"
          className="space-y-3"
        >
          {rows.map((row) => (
            <li key={row.id}>
              <StudyCard row={row} canWrite={canWrite} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

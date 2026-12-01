"use client";

import { useState, useTransition } from "react";

import { Card } from "@/components/ui/primitives";
import { Switch } from "@/components/ui/controls";
import { useToast } from "@/components/ui/toast";
import { IconFlask } from "@/components/ui/icons";
import { StageBar } from "@/components/laboratorio/stage-bar";
import { setLabNotify } from "@/server/actions/laboratorio";
import type { LabInProgressStudy } from "@/server/queries/laboratorio";

/** Estudio en proceso con su barra de etapas y el aviso (spec §7.10). */
export function InProgressCard({ study }: { study: LabInProgressStudy }) {
  const toast = useToast();
  const [notify, setNotify] = useState(study.notifyPatient);
  const [, startTransition] = useTransition();

  const change = (value: boolean) => {
    setNotify(value);
    startTransition(async () => {
      const result = await setLabNotify({ studyId: study.id, notify: value });
      if (result.ok) {
        toast.success(
          value
            ? "Te avisaremos en cuanto el resultado esté listo."
            : "Ya no te avisaremos de este estudio.",
        );
      } else {
        setNotify(!value);
        toast.error(result.error);
      }
    });
  };

  return (
    <Card as="article" className="p-4">
      <div className="flex items-start gap-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-green-bg text-green"
          aria-hidden="true"
        >
          <IconFlask size={19} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[14.5px] font-bold leading-tight text-navy">
            {study.name}
          </h3>
          <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
            {study.timelineLabel}
          </p>
        </div>
      </div>

      <StageBar steps={study.steps} className="mt-4" />

      <div className="mt-3 border-t border-line pt-2">
        <Switch
          checked={notify}
          onChange={change}
          label="Avisarme cuando esté listo"
        />
      </div>
    </Card>
  );
}

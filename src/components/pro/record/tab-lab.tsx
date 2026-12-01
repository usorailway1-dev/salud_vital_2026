"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { shortDate } from "@/lib/format";
import { LAB_STAGE_LABEL, type LabStage } from "@/lib/enums";
import { Field, SubmitButton, Switch } from "@/components/ui/controls";
import { Card, EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconFlask } from "@/components/ui/icons";
import { createLabOrder } from "@/server/actions/clinical";
import type { LabStudyDTO } from "@/server/queries/pro";

const STAGE_CLASS: Record<LabStage, string> = {
  SAMPLE: "sv-badge bg-orange-bg text-orange-dark",
  ANALYSIS: "sv-badge bg-ice text-blue",
  VALIDATION: "sv-badge bg-ice text-blue",
  READY: "sv-badge bg-green-bg text-green",
};

/** Órdenes de laboratorio: crea el estudio en etapa "Muestra" (spec §6.5, §8.2). */
export function TabLab({
  patientId,
  studies,
}: {
  patientId: string;
  studies: LabStudyDTO[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [notify, setNotify] = useState(true);

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    startTransition(async () => {
      const result = await createLabOrder({
        patientId,
        name,
        notifyPatient: notify,
      });
      if (result.ok) {
        setName("");
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <div className="space-y-5">
      <Card as="section" className="p-4">
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-green-bg text-green"
              aria-hidden="true"
            >
              <IconFlask size={18} />
            </span>
            <div>
              <h3 className="text-[15px] font-bold text-navy">
                Nueva orden de laboratorio
              </h3>
              <p className="text-[12.5px] text-muted">
                El estudio se crea en etapa Muestra y el paciente podrá agendar
                su toma desde la app.
              </p>
            </div>
          </div>

          <Field label="Estudio solicitado" required>
            <input
              type="text"
              required
              className="sv-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Química sanguínea 24 elementos"
            />
          </Field>

          <Switch
            checked={notify}
            onChange={setNotify}
            label="Avisar al paciente cuando el resultado esté listo"
            description="Se envía notificación en la app y por correo, sin datos clínicos."
          />

          <SubmitButton pending={pending} pendingLabel="Creando orden…">
            Crear orden de laboratorio
          </SubmitButton>
        </form>
      </Card>

      <section aria-labelledby="estudios-paciente" className="space-y-3">
        <h3 id="estudios-paciente" className="text-[15px] font-bold text-navy">
          Estudios del paciente
        </h3>

        {studies.length === 0 ? (
          <Card>
            <EmptyState
              icon={<IconFlask size={22} />}
              title="Sin estudios registrados"
              description="Las órdenes que crees aparecerán aquí con su etapa actual."
            />
          </Card>
        ) : (
          <ul className="sv-card divide-y divide-line overflow-hidden" role="list">
            {studies.map((study) => (
              <li
                key={study.id}
                className="flex flex-wrap items-center gap-3 px-4 py-3.5"
              >
                <div className="min-w-[200px] flex-1">
                  <p className="text-[13.5px] font-bold text-navy">
                    {study.name}
                  </p>
                  <p className="text-[12px] text-muted">
                    {study.sampleTakenAt
                      ? `Muestra tomada el ${shortDate(new Date(study.sampleTakenAt))}`
                      : "Pendiente de toma de muestra"}
                    {study.validatedAt
                      ? ` · validada el ${shortDate(new Date(study.validatedAt))}`
                      : ""}
                    {study.valueCount > 0
                      ? ` · ${study.valueCount} analitos`
                      : ""}
                  </p>
                </div>
                <span className={STAGE_CLASS[study.stage as LabStage]}>
                  {LAB_STAGE_LABEL[study.stage as LabStage]}
                </span>
                {study.stage === "READY" && (
                  <a
                    href={`/api/documentos?tipo=laboratorio&id=${study.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="sv-btn sv-btn-secondary h-10 min-h-10 px-3.5 text-[12.5px]"
                  >
                    Ver PDF
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

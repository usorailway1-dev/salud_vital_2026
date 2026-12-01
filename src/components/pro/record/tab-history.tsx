"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { shortDateTime } from "@/lib/format";
import { Field, SubmitButton } from "@/components/ui/controls";
import { Card, SectionLabel } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { updateHistory } from "@/server/actions/clinical";
import type { HistoryDTO } from "@/server/queries/pro";

/**
 * Historia clínica del área propietaria (spec §8.2).
 * Cada guardado archiva la versión anterior en `RecordVersion`.
 */
export function TabHistory({
  patientId,
  history,
  specialtyLabel,
}: {
  patientId: string;
  history: HistoryDTO;
  specialtyLabel: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState({
    reason: history.reason,
    background: history.background,
    examination: history.examination,
    diagnosis: history.diagnosis,
    plan: history.plan,
    diagnosisCode: history.diagnosisCode,
  });

  const set = (key: keyof typeof form) => (value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    startTransition(async () => {
      const result = await updateHistory({ patientId, ...form });
      if (result.ok) {
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_280px]">
      <form onSubmit={onSubmit} className="space-y-4">
        <Card className="space-y-4 p-4">
          <p className="text-[12.5px] text-muted">
            Esta historia clínica pertenece al expediente de {specialtyLabel}.
            Solo tu área puede editarla; cada cambio queda versionado.
          </p>

          <Field label="Motivo de consulta">
            <textarea
              rows={3}
              className="sv-input resize-y"
              value={form.reason}
              onChange={(e) => set("reason")(e.target.value)}
              placeholder="¿Por qué acude el paciente?"
            />
          </Field>

          <Field label="Antecedentes relevantes">
            <textarea
              rows={3}
              className="sv-input resize-y"
              value={form.background}
              onChange={(e) => set("background")(e.target.value)}
              placeholder="Personales, familiares, laborales y hábitos"
            />
          </Field>

          <Field label="Exploración">
            <textarea
              rows={4}
              className="sv-input resize-y"
              value={form.examination}
              onChange={(e) => set("examination")(e.target.value)}
              placeholder="Hallazgos de la exploración física y pruebas aplicadas"
            />
          </Field>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_160px]">
            <Field label="Diagnóstico">
              <textarea
                rows={3}
                className="sv-input resize-y"
                value={form.diagnosis}
                onChange={(e) => set("diagnosis")(e.target.value)}
                placeholder="Diagnóstico clínico"
              />
            </Field>
            <Field label="CIE-10" hint="Opcional, por ejemplo M54.5">
              <input
                type="text"
                className="sv-input uppercase"
                maxLength={16}
                value={form.diagnosisCode}
                onChange={(e) => set("diagnosisCode")(e.target.value)}
                placeholder="M54.5"
              />
            </Field>
          </div>

          <Field label="Plan de tratamiento">
            <textarea
              rows={3}
              className="sv-input resize-y"
              value={form.plan}
              onChange={(e) => set("plan")(e.target.value)}
              placeholder="Objetivos, número de sesiones y seguimiento"
            />
          </Field>

          <div className="flex flex-wrap items-center gap-3">
            <SubmitButton pending={pending} pendingLabel="Guardando…">
              Guardar historia clínica
            </SubmitButton>
            <p className="text-[11.5px] text-muted">
              Última actualización: {shortDateTime(new Date(history.updatedAt))}
            </p>
          </div>
        </Card>
      </form>

      <Card as="section" className="h-fit p-4">
        <SectionLabel>Historial de versiones</SectionLabel>
        {history.versions.length === 0 ? (
          <p className="mt-2 text-[12.5px] text-muted">
            Todavía no hay versiones anteriores. La primera se archivará con tu
            próximo guardado.
          </p>
        ) : (
          <ol className="mt-2.5 space-y-2.5">
            {history.versions.map((version) => (
              <li
                key={version.id}
                className="border-l-2 border-line pl-3 text-[12.5px]"
              >
                <p className="font-semibold text-navy">
                  {shortDateTime(new Date(version.createdAt))}
                </p>
                <p className="text-muted">{version.authorName}</p>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}

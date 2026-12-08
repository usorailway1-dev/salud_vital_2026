"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Badge, Card } from "@/components/ui/primitives";
import { ConfirmSheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import {
  IconBell,
  IconCheck,
  IconEdit,
  IconFlask,
  IconPrinter,
} from "@/components/ui/icons";
import { StageBar } from "@/components/laboratorio/stage-bar";
import { ValuesEditor } from "@/components/admin/laboratorio/values-editor";
import { DocumentsPanel } from "@/components/admin/laboratorio/documents-panel";
import {
  advanceLabStage,
  publishLabStudy,
  registerLabSample,
} from "@/server/actions/laboratorio";
import type { LabQueueRow } from "@/server/queries/laboratorio";

/**
 * Un estudio de la cola con su etapa, sus datos y las acciones que admite
 * (spec §9.7).
 *
 * Los botones se dibujan según la etapa, pero quien manda es el servidor: las
 * acciones rechazan saltos y retrocesos aunque el cliente los pida.
 */
export function StudyCard({
  row,
  canWrite,
}: {
  row: LabQueueRow;
  canWrite: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  const run = (
    action: () => Promise<{ ok: true } | { ok: false; error: string }>,
    success: string,
  ) =>
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        toast.success(success);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });

  const publish = () =>
    startTransition(async () => {
      const result = await publishLabStudy(row.id);
      if (result.ok) {
        setConfirming(false);
        toast.success(
          result.notified
            ? `Publicado · ${row.patientName.split(" ")[0]} ya recibió el aviso`
            : "Publicado · este estudio tiene el aviso al paciente apagado",
        );
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });

  const meta = [
    row.sampleLabel ? `Muestra ${row.sampleLabel}` : "Muestra pendiente",
    row.estimatedLabel ? `entrega estimada ${row.estimatedLabel}` : null,
    row.validatedLabel ? `validado ${row.validatedLabel}` : null,
    row.orderedByName ? `solicitó ${row.orderedByName}` : null,
  ].filter(Boolean);

  return (
    <Card as="article" className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-green-bg text-green"
            aria-hidden="true"
          >
            <IconFlask size={19} />
          </span>
          <div className="min-w-0">
            <h3 className="text-[15px] font-bold leading-tight text-navy">
              {row.studyName}
            </h3>
            <p className="mt-0.5 text-[13px] text-ink-2">
              {row.patientName}{" "}
              <span className="text-muted">· {row.patientFolio}</span>
            </p>
            <p className="mt-0.5 text-[12px] text-muted">{meta.join(" · ")}</p>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <Badge tone={row.stage === "READY" ? "green" : "blue"}>
            {row.stageLabel}
          </Badge>
          {row.stage === "READY" ? (
            <span className="text-[11px] font-semibold text-muted">
              {row.seenByPatient ? "Abierto por el paciente" : "Sin abrir"}
            </span>
          ) : (
            <span className="flex items-center gap-1 text-[11px] font-semibold text-muted">
              <IconBell size={12} />
              {row.notifyPatient ? "Avisar al publicar" : "Sin aviso"}
            </span>
          )}
        </div>
      </div>

      <StageBar steps={row.steps} className="mt-4" />

      {row.values.length > 0 && !editing && (
        <p className="mt-3 text-[12.5px] text-muted">
          {row.values.length}{" "}
          {row.values.length === 1 ? "analito capturado" : "analitos capturados"}
          {" · "}
          {row.values
            .slice(0, 3)
            .map((v) => `${v.analyte} ${v.value}${v.unit ? ` ${v.unit}` : ""}`)
            .join(", ")}
          {row.values.length > 3 && "…"}
        </p>
      )}

      {canWrite && (
        <div className="mt-3.5 flex flex-wrap gap-2 border-t border-line pt-3">
          {row.stage === "SAMPLE" && (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run(
                  () => registerLabSample(row.id),
                  "Toma de muestra registrada · el estudio pasó a análisis",
                )
              }
              className="sv-btn sv-btn-primary h-11 min-h-11 px-4 text-[13px]"
            >
              Registrar toma de muestra
            </button>
          )}

          {(row.stage === "ANALYSIS" || row.stage === "VALIDATION") && (
            <button
              type="button"
              onClick={() => setEditing((value) => !value)}
              aria-expanded={editing}
              className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
            >
              <IconEdit size={16} />
              {editing
                ? "Cerrar captura"
                : row.values.length > 0
                  ? "Corregir valores"
                  : "Capturar valores"}
            </button>
          )}

          {row.stage === "ANALYSIS" && row.nextStage && (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run(
                  () =>
                    advanceLabStage({
                      studyId: row.id,
                      toStage: row.nextStage as "VALIDATION",
                    }),
                  "Estudio enviado a validación",
                )
              }
              className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
            >
              Pasar a {row.nextStageLabel}
            </button>
          )}

          {row.stage === "VALIDATION" && (
            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirming(true)}
              className="sv-btn sv-btn-primary h-11 min-h-11 px-4 text-[13px]"
            >
              <IconCheck size={16} />
              Validar y publicar
            </button>
          )}

          {row.stage === "READY" && (
            <>
              {/*
                El informe con membrete que genera Salud Vital a partir de los
                valores capturados. Es distinto del archivo que el laboratorio
                adjunta: este sale siempre, aunque nadie haya subido nada, y es
                el que se entrega en ventanilla a quien no usa la app.
              */}
              <a
                href={`/api/documentos?tipo=laboratorio&id=${row.id}`}
                target="_blank"
                rel="noreferrer"
                className="sv-btn sv-btn-secondary h-10 min-h-10 px-3.5 text-[12.5px]"
              >
                <IconPrinter size={15} />
                Imprimir resultado
              </a>
              <p className="text-[12.5px] text-muted">
                Publicado. Para corregirlo hay que emitir un estudio nuevo.
              </p>
            </>
          )}
        </div>
      )}

      {editing && (
        <div className="mt-3 animate-[var(--animate-enter)] border-t border-line pt-3">
          <ValuesEditor
            studyId={row.id}
            studyName={row.studyName}
            values={row.values}
            onSaved={() => setEditing(false)}
          />
        </div>
      )}

      <DocumentsPanel
        studyId={row.id}
        studyName={row.studyName}
        patientName={row.patientName}
        stage={row.stage}
        documents={row.documents}
        canWrite={canWrite}
      />

      <ConfirmSheet
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Validar y publicar"
        tone="primary"
        confirmLabel="Validar y publicar"
        cancelLabel="Revisar otra vez"
        pending={pending}
        onConfirm={publish}
        body={
          <>
            <p>
              {row.studyName} de {row.patientName} quedará disponible en su app
              y ya no podrá corregirse.
            </p>
            <p className="mt-2">
              {row.notifyPatient
                ? "Se le avisará por la app, notificación y correo."
                : "Este estudio tiene el aviso al paciente apagado, así que no recibirá notificación."}
              {row.orderedByName &&
                ` ${row.orderedByName} también se entera del resultado.`}
            </p>
          </>
        }
      />
    </Card>
  );
}

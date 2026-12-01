"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { shortDateTime } from "@/lib/format";
import { Field, SubmitButton } from "@/components/ui/controls";
import { Card, EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconDownload, IconFile, IconPlus, IconTrash } from "@/components/ui/icons";
import { issueInstructions } from "@/server/actions/clinical";
import type { InstructionDTO } from "@/server/queries/pro";

type Row = { indication: string; frequency: string };

const EMPTY_ROW: Row = { indication: "", frequency: "" };

/**
 * Indicaciones no farmacológicas (spec §8.2).
 * Al emitirlas se genera el PDF y se notifica al paciente, que las ve en
 * "Medicina y especialidades" de su app.
 */
export function TabInstructions({
  patientId,
  patientFirstName,
  instructions,
}: {
  patientId: string;
  patientFirstName: string;
  instructions: InstructionDTO[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [rows, setRows] = useState<Row[]>([{ ...EMPTY_ROW }]);
  const [observations, setObservations] = useState("");
  const [sent, setSent] = useState<string | null>(null);

  const update = (index: number, key: keyof Row, value: string) =>
    setRows((current) =>
      current.map((row, i) => (i === index ? { ...row, [key]: value } : row)),
    );

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    startTransition(async () => {
      const result = await issueInstructions({
        patientId,
        rows: rows.filter((r) => r.indication.trim() && r.frequency.trim()),
        observations,
      });
      if (result.ok) {
        setRows([{ ...EMPTY_ROW }]);
        setObservations("");
        setSent(result.message);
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
          <div>
            <h3 className="text-[15px] font-bold text-navy">
              Nuevas indicaciones
            </h3>
            <p className="text-[12.5px] text-muted">
              Cuidados en casa, pausas activas, restricciones de carga y todo lo
              que {patientFirstName} debe seguir entre sesiones.
            </p>
          </div>

          <ul className="space-y-2.5" role="list">
            {rows.map((row, index) => (
              <li
                key={index}
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_220px_auto] sm:items-end"
              >
                <Field label={`Indicación ${index + 1}`}>
                  <input
                    type="text"
                    className="sv-input"
                    value={row.indication}
                    onChange={(event) =>
                      update(index, "indication", event.target.value)
                    }
                    placeholder="Calor local en zona lumbar"
                  />
                </Field>
                <Field label="Frecuencia o duración">
                  <input
                    type="text"
                    className="sv-input"
                    value={row.frequency}
                    onChange={(event) =>
                      update(index, "frequency", event.target.value)
                    }
                    placeholder="15 min, 2 veces al día"
                  />
                </Field>
                <button
                  type="button"
                  onClick={() =>
                    setRows((current) =>
                      current.length === 1
                        ? [{ ...EMPTY_ROW }]
                        : current.filter((_, i) => i !== index),
                    )
                  }
                  aria-label={`Quitar la indicación ${index + 1}`}
                  className="sv-tap sv-press mb-0.5 flex items-center justify-center rounded-[12px] border border-line-2 text-red"
                >
                  <IconTrash size={17} />
                </button>
              </li>
            ))}
          </ul>

          <button
            type="button"
            onClick={() => setRows((current) => [...current, { ...EMPTY_ROW }])}
            className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
          >
            <IconPlus size={16} />
            Agregar indicación
          </button>

          <Field label="Observaciones">
            <textarea
              rows={3}
              className="sv-input resize-y"
              value={observations}
              onChange={(event) => setObservations(event.target.value)}
              placeholder="Notas adicionales para el paciente"
            />
          </Field>

          <SubmitButton pending={pending} pendingLabel="Generando PDF…">
            Emitir PDF y enviar a la app
          </SubmitButton>

          {sent && (
            <p
              role="status"
              className="animate-[var(--animate-pop)] rounded-[12px] bg-green-bg px-3.5 py-2.5 text-[13px] font-semibold text-green"
            >
              {sent}
            </p>
          )}
        </form>
      </Card>

      <section aria-labelledby="indicaciones-emitidas" className="space-y-3">
        <h3
          id="indicaciones-emitidas"
          className="text-[15px] font-bold text-navy"
        >
          Indicaciones emitidas
        </h3>

        {instructions.length === 0 ? (
          <Card>
            <EmptyState
              icon={<IconFile size={22} />}
              title="Sin indicaciones emitidas"
              description="Las indicaciones que envíes aparecerán aquí con su PDF."
            />
          </Card>
        ) : (
          <ul className="space-y-3" role="list">
            {instructions.map((instruction) => (
              <li key={instruction.id} className="sv-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[13px] font-bold text-navy">
                    {instruction.sentAt
                      ? `Enviadas el ${shortDateTime(new Date(instruction.sentAt))}`
                      : `Creadas el ${shortDateTime(new Date(instruction.createdAt))}`}
                  </p>
                  <a
                    href={`/api/documentos?tipo=indicaciones&id=${instruction.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="sv-btn sv-btn-secondary h-10 min-h-10 px-3.5 text-[12.5px]"
                  >
                    <IconDownload size={15} />
                    Ver PDF
                  </a>
                </div>
                <ul className="mt-2.5 space-y-1.5" role="list">
                  {instruction.rows.map((row, index) => (
                    <li
                      key={index}
                      className="flex flex-wrap gap-x-2 text-[13px] text-ink-2"
                    >
                      <span className="font-semibold text-navy">
                        {row.indication}
                      </span>
                      <span className="text-muted">· {row.frequency}</span>
                    </li>
                  ))}
                </ul>
                {instruction.observations && (
                  <p className="mt-2 text-[12.5px] italic text-muted">
                    {instruction.observations}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

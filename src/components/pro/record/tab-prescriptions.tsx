"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { shortDate } from "@/lib/format";
import { Field, SubmitButton } from "@/components/ui/controls";
import { Card, EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import {
  IconDownload,
  IconPill,
  IconPlus,
  IconShield,
  IconTrash,
} from "@/components/ui/icons";
import { issuePrescription } from "@/server/actions/clinical";
import type { PrescriptionDTO } from "@/server/queries/pro";

type Item = {
  drug: string;
  dose: string;
  frequency: string;
  duration: string;
  notes: string;
};

const EMPTY_ITEM: Item = {
  drug: "",
  dose: "",
  frequency: "",
  duration: "",
  notes: "",
};

/**
 * Recetas de Medicina y Especialidades (spec §8.2, §13).
 * Vigencia de 30 días y PDF con membrete y cédula profesional.
 */
export function TabPrescriptions({
  patientId,
  prescriptions,
}: {
  patientId: string;
  prescriptions: PrescriptionDTO[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [items, setItems] = useState<Item[]>([{ ...EMPTY_ITEM }]);
  const [indications, setIndications] = useState("");
  const [sent, setSent] = useState<string | null>(null);

  const update = (index: number, key: keyof Item, value: string) =>
    setItems((current) =>
      current.map((item, i) => (i === index ? { ...item, [key]: value } : item)),
    );

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    startTransition(async () => {
      const result = await issuePrescription({
        patientId,
        items: items.filter((item) => item.drug.trim()),
        indications,
      });
      if (result.ok) {
        setItems([{ ...EMPTY_ITEM }]);
        setIndications("");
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
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-ice text-blue"
              aria-hidden="true"
            >
              <IconPill size={18} />
            </span>
            <div>
              <h3 className="text-[15px] font-bold text-navy">Nueva receta</h3>
              <p className="text-[12.5px] text-muted">
                Vigencia de 30 días. Los medicamentos controlados quedan fuera
                de la receta digital.
              </p>
            </div>
          </div>

          <ul className="space-y-3" role="list">
            {items.map((item, index) => (
              <li
                key={index}
                className="rounded-[16px] border border-line bg-bg p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="sv-label text-muted">
                    Medicamento {index + 1}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setItems((current) =>
                        current.length === 1
                          ? [{ ...EMPTY_ITEM }]
                          : current.filter((_, i) => i !== index),
                      )
                    }
                    aria-label={`Quitar el medicamento ${index + 1}`}
                    className="sv-tap sv-press flex items-center justify-center rounded-[12px] text-red"
                  >
                    <IconTrash size={16} />
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <Field label="Medicamento">
                    <input
                      type="text"
                      className="sv-input"
                      value={item.drug}
                      onChange={(event) =>
                        update(index, "drug", event.target.value)
                      }
                      placeholder="Naproxeno"
                    />
                  </Field>
                  <Field label="Dosis">
                    <input
                      type="text"
                      className="sv-input"
                      value={item.dose}
                      onChange={(event) =>
                        update(index, "dose", event.target.value)
                      }
                      placeholder="250 mg"
                    />
                  </Field>
                  <Field label="Frecuencia">
                    <input
                      type="text"
                      className="sv-input"
                      value={item.frequency}
                      onChange={(event) =>
                        update(index, "frequency", event.target.value)
                      }
                      placeholder="Cada 12 horas"
                    />
                  </Field>
                  <Field label="Duración">
                    <input
                      type="text"
                      className="sv-input"
                      value={item.duration}
                      onChange={(event) =>
                        update(index, "duration", event.target.value)
                      }
                      placeholder="5 días"
                    />
                  </Field>
                </div>
                <Field label="Notas" className="mt-3">
                  <input
                    type="text"
                    className="sv-input"
                    value={item.notes}
                    onChange={(event) =>
                      update(index, "notes", event.target.value)
                    }
                    placeholder="Con alimentos"
                  />
                </Field>
              </li>
            ))}
          </ul>

          <button
            type="button"
            onClick={() => setItems((current) => [...current, { ...EMPTY_ITEM }])}
            className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
          >
            <IconPlus size={16} />
            Agregar medicamento
          </button>

          <Field label="Indicaciones de la receta">
            <textarea
              rows={3}
              className="sv-input resize-y"
              value={indications}
              onChange={(event) => setIndications(event.target.value)}
              placeholder="Continuar fisioterapia, evitar cargar peso"
            />
          </Field>

          <SubmitButton pending={pending} pendingLabel="Emitiendo…">
            Emitir receta y enviar a la app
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

      <section aria-labelledby="recetas-emitidas" className="space-y-3">
        <h3 id="recetas-emitidas" className="text-[15px] font-bold text-navy">
          Recetas emitidas
        </h3>

        {prescriptions.length === 0 ? (
          <Card>
            <EmptyState
              icon={<IconPill size={22} />}
              title="Sin recetas emitidas"
              description="Las recetas que emitas se guardan aquí y el paciente las ve en Medicina y especialidades."
            />
          </Card>
        ) : (
          <ul className="space-y-3" role="list">
            {prescriptions.map((prescription) => (
              <li key={prescription.id} className="sv-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[13.5px] font-bold text-navy">
                      {prescription.professionalName}
                    </p>
                    <p className="text-[12px] text-muted">
                      Emitida el {shortDate(new Date(prescription.issuedAt))} ·
                      válida hasta el{" "}
                      {shortDate(new Date(prescription.validUntil))}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={
                        prescription.expired
                          ? "sv-badge bg-bg-2 text-muted"
                          : "sv-badge bg-green-bg text-green"
                      }
                    >
                      {prescription.expired ? "Vencida" : "Vigente"}
                    </span>
                    <a
                      href={`/api/documentos?tipo=receta&id=${prescription.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="sv-btn sv-btn-secondary h-10 min-h-10 px-3.5 text-[12.5px]"
                    >
                      <IconDownload size={15} />
                      Ver PDF
                    </a>
                  </div>
                </div>

                <ol className="mt-2.5 space-y-1.5">
                  {prescription.items.map((item, index) => (
                    <li key={index} className="text-[13px] text-ink-2">
                      <span className="font-semibold text-navy">
                        {index + 1}. {item.drug} {item.dose}
                      </span>{" "}
                      · {item.frequency} · {item.duration}
                      {item.notes ? ` · ${item.notes}` : ""}
                    </li>
                  ))}
                </ol>

                {prescription.indications && (
                  <p className="mt-2 text-[12.5px] italic text-muted">
                    {prescription.indications}
                  </p>
                )}

                <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted">
                  <IconShield size={13} />
                  Firma electrónica verificada
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

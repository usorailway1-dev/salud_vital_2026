"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { cn } from "@/lib/cn";
import { shortDateTime } from "@/lib/format";
import { Field, SubmitButton } from "@/components/ui/controls";
import { Card, EmptyState, Notice, SectionLabel } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconEdit, IconFile, IconShield } from "@/components/ui/icons";
import { addNoteAddendum, createProgressNote } from "@/server/actions/clinical";
import type { NoteDTO } from "@/server/queries/pro";

const EMPTY = { subjective: "", objective: "", assessment: "", plan: "" };

/**
 * Notas de evolución en formato SOAP (spec §8.2, §13).
 * "Guardar y firmar" calcula la firma electrónica interna y deja la nota
 * inmutable: a partir de ahí solo admite adendas con autor y fecha (NOM-004).
 */
export function TabNotes({
  patientId,
  notes,
}: {
  patientId: string;
  notes: NoteDTO[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState(EMPTY);
  const [pain, setPain] = useState<number | null>(null);

  const set = (key: keyof typeof EMPTY) => (value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    startTransition(async () => {
      const result = await createProgressNote({
        patientId,
        ...form,
        painScore: pain,
      });
      if (result.ok) {
        setForm(EMPTY);
        setPain(null);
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
            <h3 className="text-[15px] font-bold text-navy">Nueva nota SOAP</h3>
            <p className="text-[12.5px] text-muted">
              Al firmar, la nota queda sellada con tu nombre, la fecha y un hash
              de integridad. Después solo podrás corregirla con una adenda.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Field label="S · Subjetivo" required>
              <textarea
                rows={4}
                required
                className="sv-input resize-y"
                value={form.subjective}
                onChange={(e) => set("subjective")(e.target.value)}
                placeholder="Lo que refiere el paciente"
              />
            </Field>
            <Field label="O · Objetivo" required>
              <textarea
                rows={4}
                required
                className="sv-input resize-y"
                value={form.objective}
                onChange={(e) => set("objective")(e.target.value)}
                placeholder="Hallazgos medibles y pruebas de hoy"
              />
            </Field>
            <Field label="A · Análisis" required>
              <textarea
                rows={4}
                required
                className="sv-input resize-y"
                value={form.assessment}
                onChange={(e) => set("assessment")(e.target.value)}
                placeholder="Interpretación clínica y evolución"
              />
            </Field>
            <Field label="P · Plan" required>
              <textarea
                rows={4}
                required
                className="sv-input resize-y"
                value={form.plan}
                onChange={(e) => set("plan")(e.target.value)}
                placeholder="Conducta para la siguiente sesión"
              />
            </Field>
          </div>

          <fieldset>
            <legend className="mb-1.5 block text-[12.5px] font-semibold text-ink-2">
              EVA de hoy (0 a 10)
            </legend>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Escala visual análoga del dolor">
              {Array.from({ length: 11 }, (_, value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={pain === value}
                  aria-label={`EVA ${value} de 10`}
                  onClick={() => setPain(pain === value ? null : value)}
                  className={cn(
                    "sv-press flex h-11 w-11 items-center justify-center rounded-[12px] border text-[14px] font-bold tabular-nums transition-colors",
                    pain === value
                      ? "border-navy bg-navy text-white"
                      : "border-line-2 bg-white text-navy hover:bg-bg",
                  )}
                >
                  {value}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11.5px] text-muted">
              Alimenta la gráfica de dolor que el paciente ve en su app. Déjalo
              sin marcar si hoy no aplica.
            </p>
          </fieldset>

          <SubmitButton pending={pending} pendingLabel="Firmando…">
            Guardar y firmar
          </SubmitButton>
        </form>
      </Card>

      <section aria-labelledby="notas-anteriores" className="space-y-3">
        <h3 id="notas-anteriores" className="text-[15px] font-bold text-navy">
          Notas anteriores
        </h3>

        {notes.length === 0 ? (
          <Card>
            <EmptyState
              icon={<IconFile size={22} />}
              title="Sin notas de evolución"
              description="La primera nota firmada aparecerá aquí en orden cronológico."
            />
          </Card>
        ) : (
          <ul className="space-y-3" role="list">
            {notes.map((note) => (
              <NoteItem key={note.id} note={note} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function NoteItem({ note }: { note: NoteDTO }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");

  const onAddendum = (event: React.FormEvent) => {
    event.preventDefault();
    startTransition(async () => {
      const result = await addNoteAddendum({ noteId: note.id, body });
      if (result.ok) {
        setBody("");
        setOpen(false);
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <li className="sv-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13.5px] font-bold text-navy">
          {shortDateTime(new Date(note.createdAt))} · {note.authorName}
        </p>
        <div className="flex items-center gap-2">
          {note.painScore !== null && (
            <span className="sv-badge bg-ice text-blue">
              EVA {note.painScore}/10
            </span>
          )}
          {note.signedAt ? (
            <span className="sv-badge bg-green-bg text-green">
              Firmada {shortDateTime(new Date(note.signedAt))}
            </span>
          ) : (
            <span className="sv-badge bg-orange-bg text-orange-dark">
              Sin firmar
            </span>
          )}
        </div>
      </div>

      <dl className="mt-3 space-y-2 text-[13px] leading-relaxed">
        <Soap label="S" value={note.subjective} />
        <Soap label="O" value={note.objective} />
        <Soap label="A" value={note.assessment} />
        <Soap label="P" value={note.plan} />
      </dl>

      {note.signatureHash && (
        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-muted">
          <IconShield size={13} />
          Firma electrónica verificada · {note.signatureHash.slice(0, 16)}…
        </p>
      )}

      {note.addenda.length > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <SectionLabel>Adendas</SectionLabel>
          <ul className="mt-2 space-y-2" role="list">
            {note.addenda.map((addendum) => (
              <li
                key={addendum.id}
                className="rounded-[12px] bg-bg px-3 py-2.5 text-[12.5px]"
              >
                <p className="leading-relaxed text-ink-2">{addendum.body}</p>
                <p className="mt-1 text-[11px] text-muted">
                  {addendum.authorName} ·{" "}
                  {shortDateTime(new Date(addendum.createdAt))}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {note.signedAt && (
        <div className="mt-3">
          {open ? (
            <form onSubmit={onAddendum} className="space-y-2">
              <Field label="Adenda a la nota firmada" required>
                <textarea
                  rows={3}
                  required
                  className="sv-input resize-y"
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  placeholder="Describe la corrección o el dato que se agrega"
                />
              </Field>
              <div className="flex gap-2">
                <SubmitButton
                  pending={pending}
                  pendingLabel="Guardando…"
                  className="h-11 min-h-11 px-4 text-[13px]"
                >
                  Agregar adenda
                </SubmitButton>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
                >
                  Cancelar
                </button>
              </div>
            </form>
          ) : (
            <>
              <Notice tone="info" className="mb-2">
                Esta nota está firmada y es inmutable. Las correcciones se
                registran como adenda con autor y fecha (NOM-004).
              </Notice>
              <button
                type="button"
                onClick={() => setOpen(true)}
                className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
              >
                <IconEdit size={16} />
                Agregar adenda
              </button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function Soap({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2">
      <dt className="w-5 shrink-0 font-display font-bold text-blue">{label}:</dt>
      <dd className="min-w-0 whitespace-pre-line text-ink-2">{value}</dd>
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";

import { THERAPY_RESOURCE_LABEL, type TherapyResourceType } from "@/lib/enums";
import { Card, Notice } from "@/components/ui/primitives";
import {
  Checkbox,
  Field,
  SegmentedControl,
  SubmitButton,
} from "@/components/ui/controls";
import { FileButton } from "@/components/ui/file-picker";
import { useToast } from "@/components/ui/toast";
import { IconCheck, IconFile, IconWind } from "@/components/ui/icons";
import { sendTherapyResource } from "@/server/actions/psicologia";

/**
 * Envío de recursos al buzón del paciente (spec §8.2): reflexión, ejercicio,
 * actividad con fecha de entrega o PDF.
 *
 * Los campos extra aparecen según el tipo, pero el formulario completo vive en
 * un solo estado: así cambiar de tipo no borra lo que ya se escribió.
 */

const TYPES = (
  Object.keys(THERAPY_RESOURCE_LABEL) as TherapyResourceType[]
).map((value) => ({ value, label: THERAPY_RESOURCE_LABEL[value] }));

const PLACEHOLDERS: Record<TherapyResourceType, { title: string; body: string }> =
  {
    REFLECTION: {
      title: "Avanzar no es lo mismo que hacerlo perfecto",
      body: "Una idea breve para llevarse de la sesión…",
    },
    EXERCISE: {
      title: "Respiración 4-7-8",
      body: "Cuándo practicarlo y qué esperar al hacerlo…",
    },
    ACTIVITY: {
      title: "Registro de pensamientos · 3 días",
      body: "Qué anotar cada día y con qué intención…",
    },
    PDF: {
      title: "Guía de higiene del sueño",
      body: "Qué contiene el material y cómo usarlo…",
    },
  };

export function ResourceComposer({
  patientId,
  patientFirstName,
  onSent,
}: {
  patientId: string;
  patientFirstName: string;
  /** Recarga el buzón para que el recurso recién enviado aparezca abajo. */
  onSent: () => void;
}) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  const [type, setType] = useState<TherapyResourceType>("REFLECTION");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [breathing, setBreathing] = useState(false);
  const [fileKey, setFileKey] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setSent(null);

    startTransition(async () => {
      const result = await sendTherapyResource({
        patientId,
        type,
        title,
        body,
        dueDate: type === "ACTIVITY" ? dueDate : "",
        fileKey: type === "PDF" ? (fileKey ?? "") : "",
        breathing: type === "EXERCISE" ? breathing : false,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      setSent(result.message);
      toast.success(result.message);
      setTitle("");
      setBody("");
      setDueDate("");
      setBreathing(false);
      setFileKey(null);
      onSent();
    });
  };

  return (
    <Card as="section" className="space-y-4 p-4">
      <h3 className="text-[15px] font-bold text-navy">
        Enviar al buzón de {patientFirstName}
      </h3>

      <form onSubmit={onSubmit} className="space-y-4">
        <SegmentedControl
          ariaLabel="Tipo de recurso"
          options={TYPES}
          value={type}
          onChange={setType}
        />

        <Field label="Título" required>
          <input
            type="text"
            maxLength={120}
            className="sv-input"
            placeholder={PLACEHOLDERS[type].title}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>

        <Field
          label="Contenido"
          required
          hint="Lo lee solo el paciente. No forma parte de ninguna referencia interna."
        >
          <textarea
            rows={4}
            maxLength={4000}
            className="sv-input"
            placeholder={PLACEHOLDERS[type].body}
            value={body}
            onChange={(event) => setBody(event.target.value)}
          />
        </Field>

        {type === "ACTIVITY" && (
          <Field
            label="Fecha de entrega"
            required
            hint="Aparece en el buzón como recordatorio."
          >
            <input
              type="date"
              className="sv-input"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
            />
          </Field>
        )}

        {type === "EXERCISE" && (
          <Checkbox
            checked={breathing}
            onChange={setBreathing}
            label="Adjuntar la guía de respiración 4-7-8"
            description="El paciente verá el círculo que marca el ritmo: inhala 4, sostén 7, exhala 8."
          />
        )}

        {type === "PDF" && (
          <div className="space-y-2">
            <FileButton
              scope="CLINICAL"
              accept="application/pdf"
              className="sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
              onUploaded={(files) => {
                const first = files[0];
                if (first) setFileKey(first.fileKey);
              }}
              onError={(message) => toast.error(message)}
            >
              <IconFile size={16} />
              {fileKey ? "Cambiar el PDF" : "Subir el PDF"}
            </FileButton>

            {fileKey && (
              <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-green">
                <IconCheck size={15} />
                PDF listo para enviar
              </p>
            )}
          </div>
        )}

        {type === "EXERCISE" && breathing && (
          <Notice tone="info" icon={<IconWind size={17} />}>
            El ejercicio llega con la guía interactiva y el botón «Lo
            practiqué», que te avisa cuando lo complete.
          </Notice>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton pending={pending} pendingLabel="Enviando…">
            Enviar a la app
          </SubmitButton>
          {sent && (
            <p
              role="status"
              className="animate-[var(--animate-pop)] rounded-[12px] bg-green-bg px-3.5 py-2.5 text-[13px] font-semibold text-green"
            >
              {sent}
            </p>
          )}
        </div>
      </form>
    </Card>
  );
}

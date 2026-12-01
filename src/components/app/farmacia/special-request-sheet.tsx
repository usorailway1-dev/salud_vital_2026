"use client";

import { useState, useTransition } from "react";

import { URGENCIES, URGENCY_LABEL, type Urgency } from "@/lib/enums";
import { Notice } from "@/components/ui/primitives";
import { BottomSheet } from "@/components/ui/sheet";
import {
  Checkbox,
  Field,
  SegmentedControl,
  Stepper,
  SubmitButton,
} from "@/components/ui/controls";
import { IconAlert } from "@/components/ui/icons";
import { sendSpecialRequest } from "@/server/actions/farmacia";
import type { PrescriptionOption } from "@/server/queries/farmacia";

/**
 * Formulario de solicitud especial (spec §7.9): medicamento, cantidad,
 * urgencia y la receta vigente que se quiera adjuntar.
 *
 * La receta es lo único clínico que farmacia llega a ver, y solo porque el
 * paciente la adjunta a propósito; por eso va como casilla y no marcada.
 */
export function SpecialRequestSheet({
  open,
  onClose,
  prescriptions,
  prefillDescription,
  onSent,
}: {
  open: boolean;
  onClose: () => void;
  prescriptions: PrescriptionOption[];
  /** Nombre precargado cuando se abre desde un producto sin existencia. */
  prefillDescription: string;
  onSent: () => void;
}) {
  const [description, setDescription] = useState(prefillDescription);
  const [qty, setQty] = useState(1);
  const [urgency, setUrgency] = useState<Urgency>("NEXT_DAY");
  const [prescriptionId, setPrescriptionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Abrir la hoja desde "Sin stock · Solicitar" debe traer el nombre ya
  // escrito; como el sheet se desmonta al cerrarse, basta con la llave de
  // montaje que le pone quien lo usa.

  const submit = () => {
    setError(null);
    startTransition(async () => {
      const result = await sendSpecialRequest({
        description,
        qty,
        urgency,
        prescriptionDocId: prescriptionId,
      });
      if (result.ok) {
        onSent();
      } else {
        setError(result.error);
      }
    });
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Solicitud especial"
      subtitle="Te cotizamos disponibilidad, precio y entrega."
      footer={
        <SubmitButton
          type="button"
          onClick={submit}
          pending={pending}
          pendingLabel="Enviando…"
          className="w-full"
        >
          Enviar solicitud
        </SubmitButton>
      }
    >
      <div className="space-y-4 pb-2">
        {error && (
          <Notice tone="danger" icon={<IconAlert size={16} />}>
            <span role="alert">{error}</span>
          </Notice>
        )}

        <Field
          label="Medicamento y presentación"
          hint="Por ejemplo: Pregabalina 75 mg · 28 cápsulas"
        >
          <input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={140}
            autoComplete="off"
            className="sv-input"
            placeholder="¿Qué necesitas?"
          />
        </Field>

        <div className="flex items-center justify-between gap-3">
          <span className="text-[12.5px] font-semibold text-ink-2">Cantidad</span>
          <Stepper
            value={qty}
            onChange={setQty}
            min={1}
            max={20}
            ariaLabel="Cantidad que necesitas"
          />
        </div>

        <div>
          <p className="mb-1.5 text-[12.5px] font-semibold text-ink-2">Urgencia</p>
          <SegmentedControl
            ariaLabel="Urgencia de la solicitud"
            value={urgency}
            onChange={setUrgency}
            options={URGENCIES.map((value) => ({
              value,
              label: URGENCY_LABEL[value],
            }))}
          />
        </div>

        {prescriptions.length > 0 && (
          <fieldset className="space-y-2.5 rounded-[14px] bg-bg-2 p-3.5">
            <legend className="sr-only">Receta adjunta</legend>
            <p className="text-[12.5px] font-semibold text-ink-2">
              Adjuntar una receta vigente
            </p>
            {prescriptions.map((prescription) => (
              <Checkbox
                key={prescription.id}
                size={22}
                checked={prescriptionId === prescription.id}
                onChange={(checked) =>
                  setPrescriptionId(checked ? prescription.id : null)
                }
                label={prescription.attachLabel}
                description={
                  prescription.drugs.length > 0
                    ? prescription.drugs.join(" · ")
                    : undefined
                }
                labelClassName="text-[13px]"
              />
            ))}
            <p className="text-[11.5px] text-muted">
              Farmacia verá únicamente la receta que marques aquí.
            </p>
          </fieldset>
        )}
      </div>
    </BottomSheet>
  );
}

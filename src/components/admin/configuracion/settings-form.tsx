"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { cancellationNotice, type LateCancellationPolicy } from "@/lib/policies";
import {
  SETTING_GROUPS,
  type ClinicSettings,
  type SettingField,
} from "@/lib/settings";
import { Card, Notice } from "@/components/ui/primitives";
import { Field, SubmitButton } from "@/components/ui/controls";
import { useToast } from "@/components/ui/toast";
import { IconInfo } from "@/components/ui/icons";
import { saveSettings } from "@/server/actions/configuracion";

/**
 * Políticas de la clínica (spec §9.8).
 *
 * El formulario se dibuja a partir de `SETTING_GROUPS`: añadir una política
 * nueva es añadirla a esa lista, no tocar este componente.
 *
 * Debajo se enseña el párrafo exacto que el paciente va a leer al cancelar,
 * compuesto con la misma función que usa la app. Es la forma de ver la
 * consecuencia de mover un número antes de guardarlo.
 */
export function SettingsForm({ settings }: { settings: ClinicSettings }) {
  const router = useRouter();
  const toast = useToast();

  const [values, setValues] = useState<ClinicSettings>(settings);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const sucio = (Object.keys(values) as (keyof ClinicSettings)[]).some(
    (key) => values[key] !== settings[key],
  );

  const set = (key: keyof ClinicSettings, value: number | string) =>
    setValues((current) => ({ ...current, [key]: value }));

  const guardar = () =>
    startTransition(async () => {
      setError(null);
      const result = await saveSettings(values);
      if (result.ok) {
        toast.success("Políticas guardadas");
        router.refresh();
      } else {
        setError(result.error);
      }
    });

  const vistaPrevia = cancellationNotice({
    windowHours: values.cancellationWindowHours,
    policy: values.lateCancellationPolicy,
    partialRate: values.partialCreditPercent / 100,
  });

  return (
    <div className="space-y-4">
      {error && (
        <Notice tone="danger">
          <span role="alert">{error}</span>
        </Notice>
      )}

      {SETTING_GROUPS.map((group) => (
        <Card key={group.title} className="p-5">
          <h2 className="text-[15px] font-bold text-navy">{group.title}</h2>
          <p className="mb-4 text-[12.5px] text-muted">{group.description}</p>

          <div className="grid gap-4 sm:grid-cols-2">
            {group.fields.map((field) => (
              <SettingInput
                key={field.key}
                field={field}
                value={values[field.key]}
                onChange={(value) => set(field.key, value)}
              />
            ))}
          </div>
        </Card>
      ))}

      <Card className="p-5">
        <h2 className="text-[15px] font-bold text-navy">
          Lo que leerá el paciente
        </h2>
        <p className="mb-3 text-[12.5px] text-muted">
          Este es el texto de la hoja de cancelación, con los valores de
          arriba.
        </p>
        <Notice tone="info" icon={<IconInfo size={17} />}>
          <span aria-live="polite">{vistaPrevia}</span>
        </Notice>
      </Card>

      <div className="flex items-center justify-end gap-3">
        {sucio && (
          <span className="text-[12.5px] font-semibold text-orange-dark">
            Hay cambios sin guardar
          </span>
        )}
        <SubmitButton
          type="button"
          onClick={guardar}
          pending={pending}
          disabled={!sucio}
          pendingLabel="Guardando…"
          className="px-5"
        >
          Guardar políticas
        </SubmitButton>
      </div>
    </div>
  );
}

function SettingInput({
  field,
  value,
  onChange,
}: {
  field: SettingField;
  value: number | LateCancellationPolicy;
  onChange: (value: number | string) => void;
}) {
  const inputId = useId();

  if (field.kind === "choice") {
    return (
      <Field label={field.label} hint={field.hint} className="sm:col-span-2">
        <select
          value={String(value)}
          onChange={(event) => onChange(event.target.value)}
          className="sv-input"
        >
          {field.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label} — {option.hint}
            </option>
          ))}
        </select>
      </Field>
    );
  }

  return (
    <Field
      label={field.label}
      hint={`${field.hint} Entre ${field.min} y ${field.max} ${field.unit}.`}
      // El campo va envuelto en un div para poner la unidad al lado, así que
      // `Field` no puede adivinar a qué control apunta su etiqueta: sin esto,
      // el `<label>` señalaba al div y el input se quedaba sin nombre.
      htmlFor={inputId}
    >
      <div className="flex items-center gap-2">
        <input
          id={inputId}
          inputMode="numeric"
          value={String(value)}
          onChange={(event) => {
            const limpio = event.target.value.replace(/\D/g, "").slice(0, 5);
            onChange(limpio === "" ? 0 : Number(limpio));
          }}
          className="sv-input tabular-nums"
        />
        <span className="shrink-0 text-[12.5px] text-muted">{field.unit}</span>
      </div>
    </Field>
  );
}

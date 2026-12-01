"use client";

import { useCallback, useState, useTransition } from "react";

import { number } from "@/lib/format";
import { BarChart } from "@/components/ui/charts";
import { Field, SubmitButton } from "@/components/ui/controls";
import { Card, CardSkeleton, EmptyState, Notice } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconScale } from "@/components/ui/icons";
import {
  loadMeasurements,
  saveBodyMeasurement,
} from "@/server/actions/nutricion";
import type { MeasurementsData } from "@/server/queries/nutricion";
import { useRemote } from "@/components/pro/record/use-remote";

/** Cuántas pesadas entran en la gráfica de la pestaña. */
const CHART_POINTS = 8;

type FormKey = "weightKg" | "waistCm" | "hipCm" | "bodyFatPct";

const FIELDS: {
  key: FormKey;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  placeholder: string;
}[] = [
  { key: "weightKg", label: "Peso", unit: "kg", min: 30, max: 300, step: 0.1, placeholder: "77.4" },
  { key: "waistCm", label: "Cintura", unit: "cm", min: 30, max: 250, step: 0.5, placeholder: "86" },
  { key: "hipCm", label: "Cadera", unit: "cm", min: 30, max: 250, step: 0.5, placeholder: "104" },
  { key: "bodyFatPct", label: "Grasa corporal", unit: "%", min: 2, max: 70, step: 0.1, placeholder: "33.5" },
];

/**
 * Mediciones corporales tomadas en consulta (spec §8.2): captura de la
 * medición completa, gráfica de peso e historial contra semanas anteriores.
 */
export function Measurements({
  patientId,
  patientFirstName,
}: {
  patientId: string;
  patientFirstName: string;
}) {
  const load = useCallback(async () => {
    const result = await loadMeasurements(patientId);
    return result.ok
      ? ({ ok: true, value: result.data } as const)
      : ({ ok: false, error: result.error } as const);
  }, [patientId]);

  const { data, error, loading, reload } = useRemote<MeasurementsData>(load);

  if (loading) return <CardSkeleton lines={6} />;
  if (error) return <Notice tone="warn">{error}</Notice>;
  if (!data) return null;

  // `rows` llega de la más reciente a la más antigua.
  const weighed = data.rows
    .filter((row) => row.weightKg !== null)
    .slice(0, CHART_POINTS)
    .reverse();

  return (
    <div className="space-y-4">
      <MeasurementForm
        patientId={patientId}
        patientFirstName={patientFirstName}
        latest={data.latest}
        onSaved={reload}
      />

      {weighed.length >= 2 && (
        <Card as="section" className="p-4">
          <h3 className="text-[15px] font-bold text-navy">Evolución del peso</h3>
          <BarChart
            className="mt-3"
            values={weighed.map((row) => row.weightKg as number)}
            labels={weighed.map((row) => row.dateLabel)}
            description={`Peso de las últimas ${weighed.length} mediciones: ${weighed
              .map((row) => `${row.dateLabel}, ${number(row.weightKg as number, 1)} kilogramos`)
              .join("; ")}.`}
            color="#A9C6EE"
            highlightColor="#0F7A5E"
            valueFormatter={(value) => number(value, 1)}
          />
        </Card>
      )}

      <Card className="overflow-hidden" as="section">
        <div className="border-b border-line p-4">
          <h3 className="text-[15px] font-bold text-navy">Historial</h3>
        </div>

        {data.rows.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={<IconScale size={22} />}
              title="Sin mediciones registradas"
              description={`Captura la primera medición de ${patientFirstName} para empezar a comparar su avance.`}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="sv-table min-w-[640px]">
              <caption className="sr-only">
                Mediciones corporales de la más reciente a la más antigua
              </caption>
              <thead>
                <tr>
                  <th scope="col">Fecha</th>
                  <th scope="col">Peso</th>
                  <th scope="col">Cambio</th>
                  <th scope="col">Cintura</th>
                  <th scope="col">Cadera</th>
                  <th scope="col">Grasa</th>
                  <th scope="col">Origen</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={row.id}>
                    <th scope="row" className="text-[13px] font-semibold text-ink-2">
                      {row.dateLabel}
                    </th>
                    <td className="tabular-nums">
                      {row.weightKg === null ? "—" : `${number(row.weightKg, 1)} kg`}
                    </td>
                    <td className="text-[12.5px] text-muted">
                      {row.weightDeltaLabel ?? "—"}
                    </td>
                    <td className="tabular-nums">
                      {row.waistCm === null ? "—" : `${number(row.waistCm, 1)} cm`}
                    </td>
                    <td className="tabular-nums">
                      {row.hipCm === null ? "—" : `${number(row.hipCm, 1)} cm`}
                    </td>
                    <td className="tabular-nums">
                      {row.bodyFatPct === null ? "—" : `${number(row.bodyFatPct, 1)} %`}
                    </td>
                    <td className="text-[12.5px] text-muted">{row.sourceLabel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function MeasurementForm({
  patientId,
  patientFirstName,
  latest,
  onSaved,
}: {
  patientId: string;
  patientFirstName: string;
  latest: MeasurementsData["latest"];
  onSaved: () => void;
}) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [values, setValues] = useState<Record<FormKey, string>>({
    weightKg: "",
    waistCm: "",
    hipCm: "",
    bodyFatPct: "",
  });

  const parse = (raw: string): number | null => {
    const text = raw.trim();
    if (text === "") return null;
    const value = Number(text.replace(",", "."));
    return Number.isFinite(value) ? value : NaN;
  };

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();

    const parsed: Record<FormKey, number | null> = {
      weightKg: parse(values.weightKg),
      waistCm: parse(values.waistCm),
      hipCm: parse(values.hipCm),
      bodyFatPct: parse(values.bodyFatPct),
    };

    for (const field of FIELDS) {
      const value = parsed[field.key];
      if (value === null) continue;
      if (Number.isNaN(value)) {
        setError(`${field.label}: escribe un número, por ejemplo ${field.placeholder}.`);
        return;
      }
      if (value < field.min || value > field.max) {
        setError(
          `${field.label} debe estar entre ${field.min} y ${field.max} ${field.unit}.`,
        );
        return;
      }
    }

    if (FIELDS.every((field) => parsed[field.key] === null)) {
      setError("Captura al menos una medida.");
      return;
    }

    setError(null);
    startTransition(async () => {
      const result = await saveBodyMeasurement({ patientId, ...parsed });
      if (result.ok) {
        toast.success(result.message);
        setValues({ weightKg: "", waistCm: "", hipCm: "", bodyFatPct: "" });
        onSaved();
      } else {
        setError(result.error);
        toast.error(result.error);
      }
    });
  };

  return (
    <Card as="section" className="space-y-4 p-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <span
          className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-green-bg text-green"
          aria-hidden="true"
        >
          <IconScale size={18} />
        </span>
        <h3 className="text-[15px] font-bold text-navy">
          Medición de la consulta
        </h3>
      </div>

      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {FIELDS.map((field) => (
            <Field
              key={field.key}
              label={`${field.label} (${field.unit})`}
              hint={
                latest?.[field.key] != null
                  ? `Anterior · ${number(latest[field.key] as number, 1)} ${field.unit}`
                  : undefined
              }
            >
              <input
                type="number"
                inputMode="decimal"
                min={field.min}
                max={field.max}
                step={field.step}
                className="sv-input"
                placeholder={field.placeholder}
                value={values[field.key]}
                onChange={(event) => {
                  const next = event.target.value;
                  setValues((current) => ({ ...current, [field.key]: next }));
                  setError(null);
                }}
              />
            </Field>
          ))}
        </div>

        {error && (
          <p className="text-[12.5px] font-semibold text-red" role="alert">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton pending={pending} pendingLabel="Guardando…">
            Guardar medición
          </SubmitButton>
          <p className="text-[12px] text-muted">
            Queda en el expediente de {patientFirstName} y actualiza su gráfica
            de Avances.
          </p>
        </div>
      </form>
    </Card>
  );
}

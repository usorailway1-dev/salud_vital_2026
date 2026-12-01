"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { LAB_FLAG_LABEL, type LabFlag } from "@/lib/enums";
import { inferLabFlag, LAB_FLAG_TONE } from "@/lib/lab-flag";
import { Badge } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/controls";
import { useToast } from "@/components/ui/toast";
import { IconPlus, IconTrash } from "@/components/ui/icons";
import { saveLabValues } from "@/server/actions/laboratorio";
import type { LabValueRow } from "@/server/queries/laboratorio";

/**
 * Captura de valores con rango de referencia y bandera automática
 * (spec §9.7).
 *
 * La bandera se deduce mientras se escribe, pero quien captura puede
 * corregirla: hay rangos que el texto libre no sabe leer ("negativo",
 * "ligeramente turbio"). El servidor vuelve a deducirla solo cuando no viene
 * elegida a mano.
 */

type Row = {
  analyte: string;
  value: string;
  unit: string;
  refRange: string;
  /** `null` = la decide el rango; un valor = la fijó quien captura. */
  flag: LabFlag | null;
};

const EMPTY: Row = {
  analyte: "",
  value: "",
  unit: "",
  refRange: "",
  flag: null,
};

/**
 * Las opciones dicen "Marcar…" y no solo "Alto": el desplegable es un
 * *override*, y al lado va la bandera que de verdad queda. Con las dos cosas
 * leyendo igual, no se distinguiría cuál es cuál.
 */
const FLAG_OPTIONS: { value: "" | LabFlag; label: string }[] = [
  { value: "", label: "Automática" },
  { value: "NORMAL", label: `Marcar ${LAB_FLAG_LABEL.NORMAL.toLowerCase()}` },
  { value: "HIGH", label: `Marcar ${LAB_FLAG_LABEL.HIGH.toLowerCase()}` },
  { value: "LOW", label: `Marcar ${LAB_FLAG_LABEL.LOW.toLowerCase()}` },
];

function toRows(values: LabValueRow[]): Row[] {
  if (values.length === 0) return [{ ...EMPTY }];
  return values.map((row) => ({
    analyte: row.analyte,
    value: row.value,
    unit: row.unit,
    refRange: row.refRange,
    flag: row.flag,
  }));
}

export function ValuesEditor({
  studyId,
  studyName,
  values,
  onSaved,
}: {
  studyId: string;
  studyName: string;
  values: LabValueRow[];
  onSaved: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [rows, setRows] = useState<Row[]>(() => toRows(values));
  const [pending, startTransition] = useTransition();

  const update = <K extends keyof Row>(index: number, key: K, value: Row[K]) =>
    setRows((current) =>
      current.map((row, i) => (i === index ? { ...row, [key]: value } : row)),
    );

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();

    const capturados = rows.filter(
      (row) => row.analyte.trim() !== "" || row.value.trim() !== "",
    );
    if (capturados.length === 0) {
      toast.error("Captura al menos un analito con su valor.");
      return;
    }

    startTransition(async () => {
      const result = await saveLabValues({
        studyId,
        values: capturados.map((row) => ({
          analyte: row.analyte,
          value: row.value,
          unit: row.unit,
          refRange: row.refRange,
          ...(row.flag ? { flag: row.flag } : {}),
        })),
      });

      if (result.ok) {
        toast.success(
          `${result.count} ${result.count === 1 ? "analito guardado" : "analitos guardados"}.`,
        );
        router.refresh();
        onSaved();
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="overflow-x-auto">
        <table className="sv-table min-w-[720px]">
          <caption className="sr-only">
            Valores capturados de {studyName}
          </caption>
          <thead>
            <tr>
              <th scope="col">Analito</th>
              <th scope="col">Valor</th>
              <th scope="col">Unidad</th>
              <th scope="col">Referencia</th>
              <th scope="col">Bandera</th>
              <th scope="col">
                <span className="sr-only">Quitar</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const auto = inferLabFlag(row.value, row.refRange);
              const efectiva = row.flag ?? auto;

              return (
                <tr key={index}>
                  <td>
                    <input
                      type="text"
                      maxLength={80}
                      aria-label={`Analito de la fila ${index + 1}`}
                      className="sv-input min-h-11 w-full min-w-[180px] py-2"
                      placeholder="Glucosa"
                      value={row.analyte}
                      onChange={(e) => update(index, "analyte", e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      type="text"
                      inputMode="decimal"
                      maxLength={40}
                      aria-label={`Valor de la fila ${index + 1}`}
                      className="sv-input min-h-11 w-[110px] py-2"
                      placeholder="92"
                      value={row.value}
                      onChange={(e) => update(index, "value", e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      type="text"
                      maxLength={24}
                      aria-label={`Unidad de la fila ${index + 1}`}
                      className="sv-input min-h-11 w-[110px] py-2"
                      placeholder="mg/dL"
                      value={row.unit}
                      onChange={(e) => update(index, "unit", e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      type="text"
                      maxLength={40}
                      aria-label={`Rango de referencia de la fila ${index + 1}`}
                      className="sv-input min-h-11 w-[140px] py-2"
                      placeholder="70 – 99"
                      value={row.refRange}
                      onChange={(e) => update(index, "refRange", e.target.value)}
                    />
                  </td>
                  <td>
                    <div className="flex items-center gap-2">
                      <select
                        aria-label={`Bandera de la fila ${index + 1}`}
                        className="sv-input min-h-11 w-[130px] py-2"
                        value={row.flag ?? ""}
                        onChange={(e) =>
                          update(
                            index,
                            "flag",
                            e.target.value === ""
                              ? null
                              : (e.target.value as LabFlag),
                          )
                        }
                      >
                        {FLAG_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                      {efectiva && (
                        <Badge tone={LAB_FLAG_TONE[efectiva]}>
                          {LAB_FLAG_LABEL[efectiva]}
                        </Badge>
                      )}
                    </div>
                  </td>
                  <td>
                    <button
                      type="button"
                      aria-label={`Quitar la fila ${index + 1}`}
                      disabled={rows.length === 1}
                      onClick={() =>
                        setRows((current) =>
                          current.filter((_, i) => i !== index),
                        )
                      }
                      className="sv-press flex h-10 w-10 items-center justify-center rounded-[11px] text-muted disabled:opacity-35"
                    >
                      <IconTrash size={17} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setRows((current) => [...current, { ...EMPTY }])}
          className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
        >
          <IconPlus size={16} />
          Agregar analito
        </button>
        <SubmitButton pending={pending} pendingLabel="Guardando…">
          Guardar valores
        </SubmitButton>
      </div>
    </form>
  );
}

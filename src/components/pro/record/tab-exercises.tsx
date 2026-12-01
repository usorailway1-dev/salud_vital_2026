"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";

import { Field, SubmitButton } from "@/components/ui/controls";
import { Card, Notice, ProgressBar } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconDumbbell, IconPlus, IconTrash } from "@/components/ui/icons";
import { saveExerciseProgram } from "@/server/actions/clinical";
import type { ProgramDTO } from "@/server/queries/pro";

type Row = {
  exerciseId: string;
  sets: number;
  repsOrTime: string;
  rest: string;
  rhythm: string;
  side: string;
};

type CatalogItem = { id: string; name: string; durationLabel: string };

/**
 * Ejercicios asignados de Fisioterapia (spec §8.2).
 * La adherencia por ejercicio es real: porcentaje de días activos en los que
 * el paciente lo marcó como hecho en su app.
 */
export function TabExercises({
  patientId,
  program,
  catalog,
}: {
  patientId: string;
  program: ProgramDTO | null;
  catalog: CatalogItem[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [sent, setSent] = useState<string | null>(null);

  const [name, setName] = useState(program?.name ?? "Rehabilitación lumbar");
  const [weekCurrent, setWeekCurrent] = useState(program?.weekCurrent ?? 1);
  const [weekTotal, setWeekTotal] = useState(program?.weekTotal ?? 8);
  const [minutes, setMinutes] = useState(program?.estimatedMinutes ?? 20);
  const [rows, setRows] = useState<Row[]>(
    program?.exercises.map((exercise) => ({
      exerciseId: exercise.exerciseId,
      sets: exercise.sets,
      repsOrTime: exercise.repsOrTime,
      rest: exercise.rest,
      rhythm: exercise.rhythm ?? "",
      side: exercise.side ?? "",
    })) ?? [],
  );

  const adherenceBy = useMemo(() => {
    const map = new Map<string, number | null>();
    for (const exercise of program?.exercises ?? []) {
      map.set(exercise.exerciseId, exercise.adherence);
    }
    return map;
  }, [program]);

  const update = <K extends keyof Row>(index: number, key: K, value: Row[K]) =>
    setRows((current) =>
      current.map((row, i) => (i === index ? { ...row, [key]: value } : row)),
    );

  const addRow = () => {
    const used = new Set(rows.map((row) => row.exerciseId));
    const next = catalog.find((item) => !used.has(item.id)) ?? catalog[0];
    if (!next) {
      toast.error("No hay ejercicios en el catálogo.");
      return;
    }
    setRows((current) => [
      ...current,
      {
        exerciseId: next.id,
        sets: 3,
        repsOrTime: "12 reps",
        rest: "45 s",
        rhythm: "",
        side: "",
      },
    ]);
  };

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    startTransition(async () => {
      const result = await saveExerciseProgram({
        patientId,
        name,
        weekCurrent,
        weekTotal,
        estimatedMinutes: minutes,
        exercises: rows.map((row) => ({
          exerciseId: row.exerciseId,
          sets: row.sets,
          repsOrTime: row.repsOrTime,
          rest: row.rest,
          rhythm: row.rhythm,
          side: row.side,
        })),
      });
      if (result.ok) {
        setSent(result.message);
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <Card className="space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-ice text-blue"
            aria-hidden="true"
          >
            <IconDumbbell size={18} />
          </span>
          <h3 className="text-[15px] font-bold text-navy">
            Programa de ejercicios
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="Nombre del programa" className="sm:col-span-2">
            <input
              type="text"
              className="sv-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Rehabilitación lumbar"
            />
          </Field>
          <Field label="Semana actual / total">
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={52}
                aria-label="Semana actual"
                className="sv-input"
                value={weekCurrent}
                onChange={(event) => setWeekCurrent(Number(event.target.value))}
              />
              <span className="text-[13px] text-muted">de</span>
              <input
                type="number"
                min={1}
                max={52}
                aria-label="Semanas totales"
                className="sv-input"
                value={weekTotal}
                onChange={(event) => setWeekTotal(Number(event.target.value))}
              />
            </div>
          </Field>
          <Field label="Duración estimada (min)">
            <input
              type="number"
              min={5}
              max={180}
              className="sv-input"
              value={minutes}
              onChange={(event) => setMinutes(Number(event.target.value))}
            />
          </Field>
        </div>

        {program && (
          <p className="text-[12px] text-muted">
            Adherencia calculada sobre {program.activeDays}{" "}
            {program.activeDays === 1 ? "día activo" : "días activos"} de
            registro en la app del paciente.
          </p>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="sv-table min-w-[760px]">
            <caption className="sr-only">
              Ejercicios asignados con series, repeticiones, descanso y
              adherencia
            </caption>
            <thead>
              <tr>
                <th scope="col">Ejercicio</th>
                <th scope="col">Series</th>
                <th scope="col">Reps o tiempo</th>
                <th scope="col">Descanso</th>
                <th scope="col">Ritmo o lado</th>
                <th scope="col">Adherencia</th>
                <th scope="col">
                  <span className="sr-only">Quitar</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center text-muted">
                    Todavía no hay ejercicios en la rutina.
                  </td>
                </tr>
              ) : (
                rows.map((row, index) => {
                  const adherence = adherenceBy.get(row.exerciseId) ?? null;
                  return (
                    <tr key={`${row.exerciseId}-${index}`}>
                      <td>
                        <label className="sr-only" htmlFor={`ejercicio-${index}`}>
                          Ejercicio {index + 1}
                        </label>
                        <select
                          id={`ejercicio-${index}`}
                          className="sv-input min-h-11 py-2"
                          value={row.exerciseId}
                          onChange={(event) =>
                            update(index, "exerciseId", event.target.value)
                          }
                        >
                          {catalog.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name} · {item.durationLabel}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          aria-label={`Series del ejercicio ${index + 1}`}
                          className="sv-input min-h-11 w-[74px] py-2"
                          value={row.sets}
                          onChange={(event) =>
                            update(index, "sets", Number(event.target.value))
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          aria-label={`Repeticiones o tiempo del ejercicio ${index + 1}`}
                          className="sv-input min-h-11 w-[120px] py-2"
                          value={row.repsOrTime}
                          onChange={(event) =>
                            update(index, "repsOrTime", event.target.value)
                          }
                          placeholder="12 reps"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          aria-label={`Descanso del ejercicio ${index + 1}`}
                          className="sv-input min-h-11 w-[104px] py-2"
                          value={row.rest}
                          onChange={(event) =>
                            update(index, "rest", event.target.value)
                          }
                          placeholder="45 s"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          aria-label={`Ritmo o lado del ejercicio ${index + 1}`}
                          className="sv-input min-h-11 w-[132px] py-2"
                          value={row.rhythm || row.side}
                          onChange={(event) =>
                            update(index, "rhythm", event.target.value)
                          }
                          placeholder="Lento · por lado"
                        />
                      </td>
                      <td>
                        {adherence === null ? (
                          <span className="text-[12px] text-muted">
                            Sin datos
                          </span>
                        ) : (
                          <div className="w-[108px]">
                            <p className="text-[13px] font-bold tabular-nums text-navy">
                              {adherence}%
                            </p>
                            <ProgressBar
                              value={adherence}
                              className="mt-1"
                              barClassName={
                                adherence >= 80
                                  ? "bg-green"
                                  : adherence >= 60
                                    ? "bg-blue"
                                    : "bg-orange"
                              }
                              label={`Adherencia ${adherence} por ciento`}
                            />
                          </div>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() =>
                            setRows((current) =>
                              current.filter((_, i) => i !== index),
                            )
                          }
                          aria-label={`Quitar el ejercicio ${index + 1}`}
                          className="sv-tap sv-press flex items-center justify-center rounded-[12px] text-red"
                        >
                          <IconTrash size={17} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="border-t border-line p-4">
          <button
            type="button"
            onClick={addRow}
            className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
          >
            <IconPlus size={16} />
            Agregar ejercicio
          </button>
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pending={pending} pendingLabel="Enviando…">
          Enviar rutina a la app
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

      {catalog.length === 0 && (
        <Notice tone="warn">
          El catálogo de ejercicios está vacío. Pide a configuración que lo dé
          de alta para poder asignar una rutina.
        </Notice>
      )}
    </form>
  );
}

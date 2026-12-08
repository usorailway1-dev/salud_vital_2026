"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";

import { Field, SubmitButton } from "@/components/ui/controls";
import { Badge, Card, Notice, ProgressBar } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import {
  IconAlert,
  IconDumbbell,
  IconLayers,
  IconPlus,
  IconPrinter,
  IconTrash,
} from "@/components/ui/icons";
import { saveExerciseProgram } from "@/server/actions/clinical";
import type { TemplateRow } from "@/server/actions/plantillas";
import type {
  ExerciseCatalogItem,
  ProgramDTO,
  RoutineTemplateOption,
} from "@/server/queries/pro";
import { ExercisePicker } from "./exercise-picker";
import { PickTemplateDialog, SaveTemplateDialog } from "./template-dialogs";

type Row = {
  exerciseId: string;
  sets: number;
  repsOrTime: string;
  rest: string;
  rhythm: string;
  side: string;
  notes: string;
};

/**
 * Ejercicios asignados de Fisioterapia (spec §8.2).
 *
 * El recorrido es: partir de una plantilla → quitar y añadir lo que haga falta
 * para este paciente → enviar la rutina. Guardar el resultado como plantilla
 * es un paso aparte y voluntario; si cada ajuste creara una, el listado
 * acabaría siendo una lista de nombres de pacientes.
 *
 * La adherencia por ejercicio es real: porcentaje de días activos en los que
 * el paciente lo marcó como hecho en su app.
 */
export function TabExercises({
  patientId,
  patientName,
  program,
  catalog,
  templates,
}: {
  patientId: string;
  patientName: string;
  program: ProgramDTO | null;
  catalog: ExerciseCatalogItem[];
  templates: RoutineTemplateOption[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [sent, setSent] = useState<string | null>(null);

  const [name, setName] = useState(program?.name ?? "");
  const [weekCurrent, setWeekCurrent] = useState(program?.weekCurrent ?? 1);
  const [weekTotal, setWeekTotal] = useState(program?.weekTotal ?? 8);
  const [minutes, setMinutes] = useState(program?.estimatedMinutes ?? 20);
  const [rows, setRows] = useState<Row[]>(
    program?.exercises.map((exercise) => ({
      exerciseId: exercise.exerciseId,
      sets: exercise.sets,
      repsOrTime: exercise.repsOrTime,
      rest: exercise.rest ?? "",
      rhythm: exercise.rhythm ?? "",
      side: exercise.side ?? "",
      notes: exercise.notes ?? "",
    })) ?? [],
  );

  const [eligiendoPlantilla, setEligiendoPlantilla] = useState(false);
  const [guardandoPlantilla, setGuardandoPlantilla] = useState(false);
  const [agregando, setAgregando] = useState(false);

  const catalogById = useMemo(
    () => new Map(catalog.map((item) => [item.id, item])),
    [catalog],
  );

  const adherenceBy = useMemo(() => {
    const map = new Map<string, number | null>();
    for (const exercise of program?.exercises ?? []) {
      map.set(exercise.exerciseId, exercise.adherence);
    }
    return map;
  }, [program]);

  const usados = useMemo(
    () => new Set(rows.map((row) => row.exerciseId)),
    [rows],
  );

  /** Cuántos de los ejercicios asignados llevan ilustración sin validar. */
  const sinValidar = useMemo(
    () =>
      rows.filter((row) => catalogById.get(row.exerciseId)?.mediaProvisional)
        .length,
    [rows, catalogById],
  );

  const update = <K extends keyof Row>(index: number, key: K, value: Row[K]) =>
    setRows((current) =>
      current.map((row, i) => (i === index ? { ...row, [key]: value } : row)),
    );

  const agregarEjercicios = (ids: string[]) => {
    setRows((current) => {
      const yaEstan = new Set(current.map((row) => row.exerciseId));
      const nuevos = ids
        .filter((id) => !yaEstan.has(id))
        .map((id) => ({
          exerciseId: id,
          sets: 3,
          repsOrTime: "12 reps",
          rest: "",
          rhythm: "",
          side: "",
          notes: "",
        }));
      return [...current, ...nuevos];
    });
  };

  const cargarPlantilla = (nombre: string, filas: TemplateRow[]) => {
    setRows(
      filas.map((fila) => ({
        exerciseId: fila.exerciseId,
        sets: fila.sets,
        repsOrTime: fila.repsOrTime,
        rest: fila.rest,
        rhythm: fila.rhythm,
        side: fila.side,
        notes: fila.notes,
      })),
    );
    // El nombre del programa solo se propone si no había uno escrito.
    setName((actual) => actual.trim() || nombre);
    toast.success(`Plantilla «${nombre}» cargada · ajústala y envíala`);
  };

  const paraGuardar = rows.map((row) => ({
    exerciseId: row.exerciseId,
    sets: row.sets,
    repsOrTime: row.repsOrTime,
    rest: row.rest,
    rhythm: row.rhythm,
    side: row.side,
    notes: row.notes,
  }));

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    startTransition(async () => {
      const result = await saveExerciseProgram({
        patientId,
        name,
        weekCurrent,
        weekTotal,
        estimatedMinutes: minutes,
        exercises: paraGuardar,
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
    <>
      <form onSubmit={onSubmit} className="space-y-4">
        <Card className="space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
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

            <button
              type="button"
              onClick={() => setEligiendoPlantilla(true)}
              className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
            >
              <IconLayers size={16} />
              Partir de una plantilla
            </button>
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

        {/*
          El aviso va aquí y no solo en el catálogo: quien decide si una
          ilustración sirve para este paciente es quien le arma la rutina.
        */}
        {sinValidar > 0 && (
          <Notice tone="warn" icon={<IconAlert size={16} />}>
            {sinValidar === 1
              ? "Un ejercicio de esta rutina lleva una ilustración sin validar."
              : `${sinValidar} ejercicios de esta rutina llevan ilustraciones sin validar.`}{" "}
            Son dibujos importados del catálogo anterior y algunos no
            representan el movimiento. Revísalos antes de enviársela al
            paciente; él los verá con la misma advertencia.
          </Notice>
        )}

        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="sv-table min-w-[880px]">
              <caption className="sr-only">
                Ejercicios asignados con series, repeticiones, descanso, nota y
                adherencia
              </caption>
              <thead>
                <tr>
                  <th scope="col">Ejercicio</th>
                  <th scope="col">Series</th>
                  <th scope="col">Reps o tiempo</th>
                  <th scope="col">Descanso</th>
                  <th scope="col">Ritmo o lado</th>
                  <th scope="col">Nota</th>
                  <th scope="col">Adherencia</th>
                  <th scope="col">
                    <span className="sr-only">Quitar</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center text-muted">
                      Todavía no hay ejercicios. Parte de una plantilla o
                      agrégalos del catálogo.
                    </td>
                  </tr>
                ) : (
                  rows.map((row, index) => {
                    const adherence = adherenceBy.get(row.exerciseId) ?? null;
                    const item = catalogById.get(row.exerciseId);
                    return (
                      <tr key={`${row.exerciseId}-${index}`}>
                        <td>
                          <p className="text-[13.5px] font-semibold text-navy">
                            {item?.name ?? "Ejercicio retirado del catálogo"}
                          </p>
                          <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            {item && (
                              <span className="text-[11.5px] text-muted">
                                {item.regionLabel}
                              </span>
                            )}
                            {item?.mediaProvisional && (
                              <Badge tone="orange">Sin validar</Badge>
                            )}
                          </span>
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
                            placeholder="Opcional"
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
                          <input
                            type="text"
                            aria-label={`Nota del ejercicio ${index + 1}`}
                            className="sv-input min-h-11 w-[170px] py-2"
                            value={row.notes}
                            onChange={(event) =>
                              update(index, "notes", event.target.value)
                            }
                            placeholder="Parar si duele"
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
                            aria-label={`Quitar ${item?.name ?? `el ejercicio ${index + 1}`}`}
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

          <div className="flex flex-wrap gap-2 border-t border-line p-4">
            <button
              type="button"
              onClick={() => setAgregando(true)}
              className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
            >
              <IconPlus size={16} />
              Agregar ejercicio
            </button>
            <button
              type="button"
              onClick={() => setGuardandoPlantilla(true)}
              disabled={rows.length === 0}
              className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px] disabled:opacity-50"
            >
              <IconLayers size={16} />
              Guardar como plantilla
            </button>

            {/*
              Imprime lo que está guardado, no lo que hay en pantalla: si el
              fisioterapeuta acaba de mover algo sin enviarlo, entregarle al
              paciente una hoja distinta de la que ve en su app sería peor que
              no imprimir nada. Por eso solo aparece con rutina enviada.
            */}
            {program && (
              <a
                href={`/api/documentos?tipo=rutina&id=${program.id}`}
                target="_blank"
                rel="noreferrer"
                className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
              >
                <IconPrinter size={16} />
                Imprimir rutina
              </a>
            )}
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

      {eligiendoPlantilla && (
        <PickTemplateDialog
          templates={templates}
          hayRutina={rows.length > 0}
          onClose={() => setEligiendoPlantilla(false)}
          onPick={cargarPlantilla}
        />
      )}

      {agregando && (
        <ExercisePicker
          catalog={catalog}
          usados={usados}
          onClose={() => setAgregando(false)}
          onAdd={agregarEjercicios}
        />
      )}

      {guardandoPlantilla && (
        <SaveTemplateDialog
          sugerencia={name.trim() || `Rutina de ${patientName}`}
          exercises={paraGuardar}
          onClose={() => setGuardandoPlantilla(false)}
        />
      )}
    </>
  );
}

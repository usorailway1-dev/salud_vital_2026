"use client";

import { DownloadButton } from "@/components/app/salud/download-button";
import { useState, useTransition } from "react";

import { IconTrophy } from "@/components/ui/icons";
import { SectionLabel } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { toggleExerciseDone } from "@/server/actions/fisioterapia";
import type { TodayRoutine } from "@/server/queries/fisioterapia";
import { ExerciseRow } from "@/components/app/fisioterapia/exercise-row";
import { ExerciseSheet } from "@/components/app/fisioterapia/exercise-sheet";
import { ProgramCard } from "@/components/app/fisioterapia/program-card";

/**
 * Rutina de hoy (spec §7.5): anillo de progreso, banner de rutina completada,
 * lista de ejercicios y bottom sheet del detalle.
 *
 * Marcar y desmarcar es optimista: la casilla responde al instante y, si el
 * servidor falla, se revierte y avisamos con un toast.
 */
export function RoutineBoard({ routine }: { routine: TodayRoutine }) {
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [openId, setOpenId] = useState<string | null>(null);

  // Cambios aún no confirmados, sobrepuestos a lo que dice el servidor: al
  // revalidar la ruta los valores coinciden y el override deja de notarse.
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});

  const isDone = (exerciseId: string, serverValue: boolean) =>
    overrides[exerciseId] ?? serverValue;

  const exercises = routine.exercises.map((exercise) => ({
    ...exercise,
    done: isDone(exercise.exerciseId, exercise.done),
  }));

  const doneCount = exercises.filter((exercise) => exercise.done).length;
  const completed = routine.total > 0 && doneCount === routine.total;
  const openExercise = exercises.find((e) => e.exerciseId === openId) ?? null;

  const toggle = (exerciseId: string, done: boolean) => {
    setOverrides((current) => ({ ...current, [exerciseId]: done }));

    startTransition(async () => {
      const result = await toggleExerciseDone({ exerciseId, done });
      if (result.ok) return;

      setOverrides((current) => {
        const next = { ...current };
        delete next[exerciseId];
        return next;
      });
      toast.error(result.error);
    });
  };

  return (
    <div className="space-y-4">
      <ProgramCard
        programName={routine.programName}
        weekLabel={routine.weekLabel}
        todayLabel={routine.todayLabel}
        doneCount={doneCount}
        total={routine.total}
      />

      {/*
        La hoja en papel no es un capricho: hay pacientes que hacen la rutina
        sin el teléfono a mano, y la hoja lleva las indicaciones completas de
        cada ejercicio además de las casillas para ir marcando los días.
      */}
      <div className="flex justify-end">
        <DownloadButton
          url={`/api/documentos?tipo=rutina&id=${routine.programId}`}
          filename={`rutina-${routine.programName.toLowerCase().replace(/\s+/g, "-")}.pdf`}
          label={`tu rutina ${routine.programName} en PDF`}
          variant="button"
          className="h-11 min-h-11 px-4 text-[13px]"
        />
      </div>

      {completed && (
        <div
          role="status"
          className="flex animate-[var(--animate-pop)] items-center gap-3 rounded-[18px] bg-green-bg p-4 text-green"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-green">
            <IconTrophy size={21} />
          </span>
          <p className="text-[13.5px] leading-snug">
            <span className="font-bold">¡Rutina completada!</span> Tu
            fisioterapeuta verá tu avance.
          </p>
        </div>
      )}

      <section aria-labelledby="ejercicios-de-hoy">
        <div id="ejercicios-de-hoy">
          <SectionLabel>Ejercicios de hoy</SectionLabel>
        </div>

        <ul className="mt-2.5 space-y-2.5">
          {exercises.map((exercise) => (
            <ExerciseRow
              key={exercise.exerciseId}
              exercise={exercise}
              done={exercise.done}
              onOpen={() => setOpenId(exercise.exerciseId)}
              onToggle={(done) => toggle(exercise.exerciseId, done)}
            />
          ))}
        </ul>
      </section>

      {openExercise && (
        <ExerciseSheet
          exercise={openExercise}
          done={openExercise.done}
          onClose={() => setOpenId(null)}
          onToggle={(done) => toggle(openExercise.exerciseId, done)}
        />
      )}
    </div>
  );
}

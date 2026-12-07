"use client";

import Image from "next/image";

import { cn } from "@/lib/cn";
import { Checkbox } from "@/components/ui/controls";
import { IconPlay } from "@/components/ui/icons";
import type { RoutineExercise } from "@/server/queries/fisioterapia";

/**
 * Fila de la lista "Ejercicios de hoy" (spec §7.5): miniatura con play y
 * duración, nombre, chips de dosis y casilla grande para marcar hecho.
 */
export function ExerciseRow({
  exercise,
  done,
  onOpen,
  onToggle,
}: {
  exercise: RoutineExercise;
  done: boolean;
  onOpen: () => void;
  onToggle: (done: boolean) => void;
}) {
  return (
    <li
      className={cn(
        "sv-card overflow-hidden transition-colors",
        done && "bg-green-bg",
      )}
    >
      <div className="flex items-center gap-2 p-3">
        <button
          type="button"
          onClick={onOpen}
          className="sv-press flex min-w-0 flex-1 items-center gap-3 rounded-[14px] text-left"
          aria-label={`Ver el ejercicio ${exercise.name}`}
        >
          <span className="relative flex h-[52px] w-[68px] shrink-0 items-center justify-center overflow-hidden rounded-[12px] bg-ice text-blue">
            {exercise.imageUrl ? (
              <Image
                src={exercise.imageUrl}
                alt=""
                width={68}
                height={52}
                unoptimized
                className="h-full w-full bg-white object-contain"
              />
            ) : (
              <IconPlay size={20} />
            )}
            <span className="absolute bottom-1 right-1 rounded-[6px] bg-navy/85 px-1.5 py-[1px] text-[10px] font-bold tabular-nums text-white">
              {exercise.durationLabel}
            </span>
          </span>

          <span className="min-w-0 flex-1">
            <span
              className={cn(
                "block truncate text-[14.5px] font-semibold text-navy transition-colors",
                done && "text-muted line-through",
              )}
            >
              {exercise.name}
            </span>
            <span className="mt-1.5 flex flex-wrap gap-1.5">
              {exercise.chips.map((chip) => (
                <span
                  key={chip}
                  className={cn(
                    "sv-badge font-semibold",
                    done ? "bg-white/70 text-green" : "bg-bg-2 text-ink-2",
                  )}
                >
                  {chip}
                </span>
              ))}
            </span>
          </span>
        </button>

        {/* Casilla grande: cumple también el objetivo táctil de 44 px (§3.3). */}
        <Checkbox
          checked={done}
          onChange={onToggle}
          size={44}
          label={`${exercise.name}: marcar como hecho`}
          labelClassName="sr-only"
          className="shrink-0"
        />
      </div>
    </li>
  );
}

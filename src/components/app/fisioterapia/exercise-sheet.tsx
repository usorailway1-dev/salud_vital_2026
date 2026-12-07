"use client";

import { useState } from "react";

import Image from "next/image";

import { cn } from "@/lib/cn";
import { Badge, Notice } from "@/components/ui/primitives";
import { BottomSheet } from "@/components/ui/sheet";
import { IconAlert, IconPlay } from "@/components/ui/icons";
import type { RoutineExercise } from "@/server/queries/fisioterapia";

/**
 * Detalle del ejercicio (spec §7.5): video real, los 3 datos de la dosis,
 * las indicaciones del fisioterapeuta y los botones Cerrar / Marcar.
 */
export function ExerciseSheet({
  exercise,
  done,
  onClose,
  onToggle,
}: {
  exercise: RoutineExercise;
  done: boolean;
  onClose: () => void;
  onToggle: (done: boolean) => void;
}) {
  const [videoFailed, setVideoFailed] = useState(false);

  const mark = () => {
    onToggle(!done);
    onClose();
  };

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={exercise.name}
      subtitle={`Duración del video ${exercise.durationLabel}`}
      footer={
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="sv-btn sv-btn-secondary flex-1"
          >
            Cerrar
          </button>
          <button
            type="button"
            onClick={mark}
            className={cn(
              "sv-btn flex-[1.4]",
              done ? "sv-btn-secondary" : "sv-btn-primary",
            )}
          >
            {done ? "Marcar como pendiente" : "Marcar como hecho"}
          </button>
        </div>
      }
    >
      <div className="space-y-4 pb-1">
        {exercise.videoUrl && !videoFailed ? (
          <video
            src={exercise.videoUrl}
            controls
            playsInline
            preload="metadata"
            onError={() => setVideoFailed(true)}
            className="aspect-video w-full rounded-[14px] bg-navy"
          />
        ) : exercise.imageUrl ? (
          <Image
            src={exercise.imageUrl}
            alt={`Ilustración de ${exercise.name}`}
            width={800}
            height={600}
            unoptimized
            className="aspect-video w-full rounded-[14px] bg-bg-2 object-contain"
          />
        ) : (
          <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-[14px] bg-bg-2 px-6 text-center text-muted">
            <IconPlay size={22} />
            <p className="text-[12.5px] leading-relaxed">
              {exercise.videoUrl
                ? "No pudimos cargar el video. Vuelve a entrar a la pantalla para intentarlo otra vez."
                : "Este ejercicio todavía no tiene video. Sigue las indicaciones de abajo."}
            </p>
          </div>
        )}

        {/*
          La advertencia va pegada a la ilustración, no al pie: el paciente
          tiene que leerla antes de imitar el dibujo, no después.
        */}
        {exercise.mediaProvisional && (exercise.imageUrl || exercise.videoUrl) && (
          <Notice tone="warn" icon={<IconAlert size={16} />}>
            Esta ilustración es orientativa y todavía no la revisa tu
            fisioterapeuta. Guíate por las indicaciones escritas y, si algo no
            te cuadra, pregúntale antes de hacerlo.
          </Notice>
        )}

        {done && (
          <Badge tone="green">
            Hecho hoy
          </Badge>
        )}

        <dl className="grid grid-cols-3 gap-2">
          {exercise.facts.map((fact) => (
            <div
              key={fact.label}
              className="rounded-[12px] bg-bg px-2 py-2.5 text-center"
            >
              <dt className="sv-label text-muted">{fact.label}</dt>
              <dd className="mt-1 font-display text-[14px] font-bold leading-snug text-navy">
                {fact.value}
              </dd>
            </div>
          ))}
        </dl>

        {exercise.notes && (
          <div className="rounded-[12px] bg-ice px-3.5 py-2.5">
            <h3 className="sv-label text-blue">De tu fisioterapeuta</h3>
            <p className="mt-1 text-[13px] leading-relaxed text-navy">
              {exercise.notes}
            </p>
          </div>
        )}

        <div>
          <h3 className="sv-label text-muted">Indicaciones</h3>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">
            {exercise.instructions}
          </p>
        </div>
      </div>
    </BottomSheet>
  );
}

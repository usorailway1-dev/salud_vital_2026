"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Badge, Card, Notice } from "@/components/ui/primitives";
import { Field, SubmitButton } from "@/components/ui/controls";
import { FileButton } from "@/components/ui/file-picker";
import { ConfirmSheet, Dialog } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { IconPlay, IconPlus } from "@/components/ui/icons";
import { deleteExercise, saveExercise } from "@/server/actions/configuracion";
import type { ExerciseRow } from "@/server/queries/configuracion";

/**
 * Catálogo de ejercicios (spec §9.8).
 *
 * De aquí salen las rutinas que el fisioterapeuta arma para cada paciente, y
 * el video es el que el paciente ve en su app, así que un ejercicio en uso no
 * se puede borrar: el servidor lo impide y la tabla lo dice antes.
 */
export function ExercisesTable({ exercises }: { exercises: ExerciseRow[] }) {
  const [editing, setEditing] = useState<ExerciseRow | "nuevo" | null>(null);
  const [deleting, setDeleting] = useState<ExerciseRow | null>(null);

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <div>
          <h2 className="text-[15px] font-bold text-navy">
            Catálogo de ejercicios
          </h2>
          <p className="text-[12.5px] text-muted">
            Lo que Fisioterapia puede asignar en una rutina, con su video.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing("nuevo")}
          className="sv-btn sv-btn-primary h-10 min-h-10 px-3.5 text-[12.5px]"
        >
          <IconPlus size={16} />
          Nuevo ejercicio
        </button>
      </div>

      <div className="sv-scroll-x">
        <table className="w-full min-w-[760px]">
          <caption className="sr-only">
            Ejercicios con su duración, video y uso en rutinas
          </caption>
          <thead>
            <tr className="bg-table-head">
              <th scope="col" className="sv-label px-5 py-2.5 text-left text-muted">
                Ejercicio
              </th>
              <th scope="col" className="sv-label px-3 py-2.5 text-left text-muted">
                Duración
              </th>
              <th scope="col" className="sv-label px-3 py-2.5 text-left text-muted">
                Video
              </th>
              <th scope="col" className="sv-label px-3 py-2.5 text-right text-muted">
                En rutinas
              </th>
              <th scope="col" className="sv-label px-5 py-2.5 text-right text-muted">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody>
            {exercises.map((row) => (
              <tr key={row.id} className="border-t border-line">
                <td className="px-5 py-2.5">
                  <p className="text-[13.5px] font-semibold text-navy">{row.name}</p>
                  <p className="line-clamp-1 text-[12px] text-muted">
                    {row.instructions}
                  </p>
                </td>
                <td className="px-3 py-2.5 text-[12.5px] text-ink-2">
                  {row.durationLabel}
                </td>
                <td className="px-3 py-2.5">
                  {row.videoUrl ? (
                    <Badge tone="green">
                      <IconPlay size={12} /> Con video
                    </Badge>
                  ) : (
                    <Badge tone="neutral">Sin video</Badge>
                  )}
                </td>
                <td className="px-3 py-2.5 text-right text-[13px] font-semibold tabular-nums text-navy">
                  {row.programs}
                </td>
                <td className="px-5 py-2.5">
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(row)}
                      className="sv-btn sv-btn-secondary h-9 min-h-9 px-3 text-[12px]"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleting(row)}
                      disabled={row.programs > 0}
                      title={
                        row.programs > 0
                          ? "Está en uso en alguna rutina"
                          : undefined
                      }
                      className="sv-btn sv-btn-danger h-9 min-h-9 px-3 text-[12px] disabled:opacity-40"
                    >
                      Borrar
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <ExerciseDialog
          key={editing === "nuevo" ? "nuevo" : editing.id}
          row={editing === "nuevo" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}

      {deleting && (
        <DeleteConfirm row={deleting} onClose={() => setDeleting(null)} />
      )}
    </Card>
  );
}

function ExerciseDialog({
  row,
  onClose,
}: {
  row: ExerciseRow | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();

  const [name, setName] = useState(row?.name ?? "");
  const [durationLabel, setDurationLabel] = useState(row?.durationLabel ?? "");
  const [instructions, setInstructions] = useState(row?.instructions ?? "");
  const [videoKey, setVideoKey] = useState<string | null>(row?.videoKey ?? null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const guardar = () =>
    startTransition(async () => {
      setError(null);
      const result = await saveExercise({
        id: row?.id,
        name,
        durationLabel,
        instructions,
        tint: row?.tint ?? "ice",
        videoKey,
      });
      if (result.ok) {
        toast.success(result.created ? "Ejercicio creado" : "Ejercicio actualizado");
        onClose();
        router.refresh();
      } else {
        setError(result.error);
      }
    });

  return (
    <Dialog
      open
      onClose={onClose}
      title={row ? row.name : "Nuevo ejercicio"}
      subtitle="Las instrucciones y el video son lo que el paciente ve en su rutina del día."
      width={620}
      footer={
        <>
          <button type="button" onClick={onClose} className="sv-btn sv-btn-secondary px-4">
            Cancelar
          </button>
          <SubmitButton
            type="button"
            onClick={guardar}
            pending={pending}
            pendingLabel="Guardando…"
            className="px-5"
          >
            Guardar
          </SubmitButton>
        </>
      }
    >
      <div className="space-y-4">
        {error && (
          <Notice tone="danger">
            <span role="alert">{error}</span>
          </Notice>
        )}

        <Field label="Nombre">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            className="sv-input"
            placeholder="Puente de glúteo"
          />
        </Field>

        <Field label="Duración o series" hint="«3 × 12», «30 segundos»…">
          <input
            value={durationLabel}
            onChange={(event) => setDurationLabel(event.target.value)}
            maxLength={40}
            className="sv-input"
          />
        </Field>

        <Field label="Instrucciones" hint="Cómo se hace, en segunda persona.">
          <textarea
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
            maxLength={600}
            rows={4}
            className="sv-input resize-none"
          />
        </Field>

        {/* Un grupo de botones, no un control: por eso `fieldset` y no
            `Field`, cuya etiqueta apuntaría al div que los envuelve. */}
        <fieldset>
          <legend className="mb-1.5 block text-[12.5px] font-semibold text-ink-2">
            Video
          </legend>
          <div className="flex flex-wrap items-center gap-2.5">
            <FileButton
              scope="EXERCISE"
              accept="video/mp4,video/webm"
              className="h-10 min-h-10 px-3.5 text-[12.5px]"
              onUploaded={([file]) => {
                if (file) setVideoKey(file.fileKey);
              }}
              onError={(message) => setError(message)}
            >
              <IconPlay size={16} />
              {videoKey ? "Cambiar video" : "Subir video"}
            </FileButton>
            {videoKey && (
              <button
                type="button"
                onClick={() => setVideoKey(null)}
                className="sv-btn sv-btn-secondary h-10 min-h-10 px-3.5 text-[12.5px]"
              >
                Quitar
              </button>
            )}
          </div>
          <p className="mt-1.5 text-[11.5px] text-muted">
            MP4 o WebM. Opcional, pero ayuda mucho.
          </p>
        </fieldset>
      </div>
    </Dialog>
  );
}

function DeleteConfirm({
  row,
  onClose,
}: {
  row: ExerciseRow;
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  return (
    <ConfirmSheet
      open
      onClose={onClose}
      title={`¿Borrar «${row.name}»?`}
      body="Desaparece del catálogo. No se puede deshacer."
      confirmLabel="Sí, borrar"
      pending={pending}
      onConfirm={() =>
        startTransition(async () => {
          const result = await deleteExercise(row.id);
          if (result.ok) {
            toast.success("Ejercicio borrado");
            onClose();
            router.refresh();
          } else {
            toast.error(result.error);
          }
        })
      }
    />
  );
}

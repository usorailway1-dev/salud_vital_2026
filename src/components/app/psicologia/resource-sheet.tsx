"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Badge } from "@/components/ui/primitives";
import { BottomSheet } from "@/components/ui/sheet";
import { Field, SubmitButton } from "@/components/ui/controls";
import { useToast } from "@/components/ui/toast";
import { IconDownload, IconStar } from "@/components/ui/icons";
import { BreathingGuide } from "@/components/app/psicologia/breathing-guide";
import {
  completeResource,
  setResourceFavorite,
} from "@/server/actions/psicologia";
import type { TherapyResourceDTO } from "@/server/queries/psicologia";

/**
 * Detalle del recurso del buzón (spec §7.7). El contenido es el mismo para
 * todos los tipos; lo que cambia es el pie:
 *
 * - **Ejercicio** con guía 4-7-8 → el círculo animado y "Lo practiqué".
 * - **Actividad** → campo de respuesta privada y "Marcar como completada".
 * - **Reflexión** → "Guardar en favoritos".
 * - **Recurso PDF** → "Descargar PDF".
 */
export function ResourceSheet({
  resource,
  therapistName,
  onClose,
}: {
  resource: TherapyResourceDTO;
  therapistName: string | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [response, setResponse] = useState(resource.response ?? "");
  const [favorite, setFavorite] = useState(resource.favorite);
  const [completed, setCompleted] = useState(resource.completed);
  const [pending, startTransition] = useTransition();

  const complete = () =>
    startTransition(async () => {
      const result = await completeResource({
        resourceId: resource.id,
        response: resource.type === "ACTIVITY" ? response : undefined,
      });
      if (result.ok) {
        setCompleted(true);
        toast.success(result.message);
        router.refresh();
        onClose();
      } else {
        toast.error(result.error);
      }
    });

  const toggleFavorite = () =>
    startTransition(async () => {
      const result = await setResourceFavorite({
        resourceId: resource.id,
        favorite: !favorite,
      });
      if (result.ok) {
        setFavorite(result.favorite);
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });

  // El pie se arma antes de pintar: es la única parte que cambia por tipo.
  let footer;
  if (resource.type === "REFLECTION") {
    footer = (
      <SubmitButton
        type="button"
        onClick={toggleFavorite}
        pending={pending}
        pendingLabel="Guardando…"
        variant={favorite ? "secondary" : "primary"}
        className="w-full"
      >
        <IconStar size={17} />
        {favorite ? "Quitar de favoritos" : "Guardar en favoritos"}
      </SubmitButton>
    );
  } else if (resource.type === "PDF") {
    footer = (
      <button
        type="button"
        onClick={onClose}
        className="sv-btn sv-btn-secondary w-full"
      >
        Cerrar
      </button>
    );
  } else {
    footer = (
      <SubmitButton
        type="button"
        onClick={complete}
        pending={pending}
        pendingLabel="Guardando…"
        disabled={completed && resource.type === "EXERCISE"}
        className="w-full"
      >
        {resource.type === "EXERCISE"
          ? completed
            ? "Ya lo practicaste"
            : "Lo practiqué"
          : completed
            ? "Guardar mi respuesta"
            : "Marcar como completada"}
      </SubmitButton>
    );
  }

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={resource.title}
      subtitle={`${resource.typeLabel} · enviado por ${therapistName ?? "tu psicóloga"}`}
      footer={footer}
    >
      <div className="space-y-4 pb-1">
        {completed && <Badge tone="green">Completada</Badge>}

        <p className="whitespace-pre-line text-[13.5px] leading-relaxed text-ink-2">
          {resource.body}
        </p>

        {resource.interactive === "BREATHING_478" && <BreathingGuide />}

        {resource.type === "ACTIVITY" && (
          <>
            {resource.dueLabel && (
              <p className="rounded-[12px] bg-orange-bg px-3.5 py-2.5 text-[12.5px] font-semibold text-orange-dark">
                {resource.dueLabel}
              </p>
            )}
            <Field
              label="Tu respuesta"
              hint="Solo la ve tu psicóloga. Ninguna otra área tiene acceso."
            >
              <textarea
                rows={5}
                maxLength={4000}
                className="sv-input"
                placeholder="Escribe lo que notaste estos días…"
                value={response}
                onChange={(event) => setResponse(event.target.value)}
              />
            </Field>
          </>
        )}

        {resource.type === "PDF" && resource.downloadUrl && (
          <a
            href={resource.downloadUrl}
            download={resource.downloadName ?? undefined}
            className="sv-btn sv-btn-secondary w-full"
          >
            <IconDownload size={17} />
            Descargar PDF
          </a>
        )}
      </div>
    </BottomSheet>
  );
}

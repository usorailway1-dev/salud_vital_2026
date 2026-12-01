"use client";

import { useCallback, useState, useTransition } from "react";

import { Badge, Card, CardSkeleton, EmptyState, Notice } from "@/components/ui/primitives";
import { Field, SubmitButton } from "@/components/ui/controls";
import { useToast } from "@/components/ui/toast";
import { IconCamera, IconCheck } from "@/components/ui/icons";
import {
  loadDiaryForReview,
  reviewMealPhoto,
} from "@/server/actions/nutricion";
import type { DiaryDay, DiaryPhotoForReview } from "@/server/queries/nutricion";
import { useRemote } from "@/components/pro/record/use-remote";

/**
 * Diario de comidas del paciente agrupado por día, con retroalimentación
 * corta por fotografía (spec §8.2).
 */
export function DiaryReview({
  patientId,
  patientFirstName,
}: {
  patientId: string;
  patientFirstName: string;
}) {
  const load = useCallback(async () => {
    const result = await loadDiaryForReview(patientId);
    return result.ok
      ? ({ ok: true, value: result.days } as const)
      : ({ ok: false, error: result.error } as const);
  }, [patientId]);

  const { data, error, loading, reload } = useRemote<DiaryDay[]>(load);

  if (loading) return <CardSkeleton lines={5} />;
  if (error) return <Notice tone="warn">{error}</Notice>;

  const days = data ?? [];
  const pending = days.reduce((sum, day) => sum + day.pending, 0);

  if (days.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<IconCamera size={22} />}
          title="Sin registros en las últimas dos semanas"
          description={`${patientFirstName} todavía no sube fotos de sus comidas. Puedes recordárselo en la consulta o por el chat.`}
        />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <h3 className="text-[15px] font-bold text-navy">Diario de comidas</h3>
        <Badge tone={pending > 0 ? "orange" : "green"}>
          {pending === 0
            ? "Todo revisado"
            : pending === 1
              ? "1 foto por revisar"
              : `${pending} fotos por revisar`}
        </Badge>
      </div>

      {days.map((day) => (
        <Card key={day.day} as="section" className="space-y-3 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h4 className="text-[14px] font-bold text-navy">{day.dayLabel}</h4>
            <p className="text-[12px] text-muted">
              {day.photos.length}{" "}
              {day.photos.length === 1 ? "registro" : "registros"}
              {day.pending > 0 && ` · ${day.pending} sin revisar`}
            </p>
          </div>

          <ul
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"
            role="list"
          >
            {day.photos.map((photo) => (
              <PhotoCard key={photo.id} photo={photo} onReviewed={reload} />
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}

function PhotoCard({
  photo,
  onReviewed,
}: {
  photo: DiaryPhotoForReview;
  onReviewed: () => void;
}) {
  const toast = useToast();
  const [feedback, setFeedback] = useState(photo.feedback ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const text = feedback.trim();
    if (text.length < 3) {
      setError("Escribe una retroalimentación corta.");
      return;
    }

    setError(null);
    startTransition(async () => {
      const result = await reviewMealPhoto({ photoId: photo.id, feedback: text });
      if (result.ok) {
        toast.success(result.message);
        onReviewed();
      } else {
        setError(result.error);
        toast.error(result.error);
      }
    });
  };

  return (
    <li className="overflow-hidden rounded-[16px] border border-line bg-white">
      {/* La foto se sirve por `/api/archivos` con URL firmada. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={photo.imageUrl}
        alt={`${photo.mealLabel} registrada a las ${photo.timeLabel}`}
        className="h-36 w-full object-cover"
      />

      <div className="space-y-2.5 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-[13.5px] font-bold text-navy">{photo.mealLabel}</p>
          <span className="shrink-0 text-[11.5px] text-muted">
            {photo.timeLabel}
          </span>
        </div>

        {photo.reviewed ? (
          <div className="rounded-[11px] bg-green-bg p-2.5">
            <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[.04em] text-green">
              <IconCheck size={13} />
              {photo.reviewedLabel ?? "Revisada"}
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-ink-2">
              {photo.feedback}
            </p>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-2">
            {/* La etiqueta lleva comida y hora: en un día hay dos colaciones
                y el nombre solo no distinguiría un campo de otro. */}
            <Field
              label={`Retroalimentación · ${photo.mealLabel} ${photo.timeLabel}`}
              error={error ?? undefined}
            >
              <textarea
                rows={2}
                maxLength={280}
                className="sv-input resize-y"
                placeholder="Buena porción de proteína; agrega una verdura."
                value={feedback}
                onChange={(event) => {
                  setFeedback(event.target.value);
                  setError(null);
                }}
              />
            </Field>
            <SubmitButton
              pending={pending}
              pendingLabel="Guardando…"
              className="w-full"
            >
              Marcar revisada
            </SubmitButton>
          </form>
        )}
      </div>
    </li>
  );
}

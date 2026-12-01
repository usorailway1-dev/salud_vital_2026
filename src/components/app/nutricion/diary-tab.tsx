"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Field } from "@/components/ui/controls";
import { FileButton, FileDropzone } from "@/components/ui/file-picker";
import { Badge, Card, EmptyState, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconCamera, IconChat } from "@/components/ui/icons";
import { MEAL_TYPES, type MealType } from "@/lib/enums";
import { uploadMealPhoto } from "@/server/actions/nutricion";
import type { DiaryPhoto } from "@/server/queries/nutricion";

/** Las dos colaciones comparten etiqueta; en el selector hay que distinguirlas. */
const MEAL_PICKER_LABEL: Record<MealType, string> = {
  DESAYUNO: "Desayuno",
  COLACION_AM: "Colación de la mañana",
  COMIDA: "Comida",
  COLACION_PM: "Colación de la tarde",
  CENA: "Cena",
};

const ACCEPTED_IMAGES = "image/jpeg,image/png,image/webp";

/** Mi diario: subida de la foto de comida y cuadrícula de hoy (spec §7.6). */
export function DiaryTab({
  photos,
  nutritionistName,
}: {
  photos: DiaryPhoto[];
  nutritionistName: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [mealType, setMealType] = useState<MealType>("DESAYUNO");
  const [saving, startTransition] = useTransition();

  const register = (fileKey: string) => {
    startTransition(async () => {
      const result = await uploadMealPhoto({ fileKey, mealType });
      if (result.ok) {
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  const onUploaded = (results: { fileKey: string }[]) => {
    const first = results[0];
    if (first) register(first.fileKey);
  };

  return (
    <div className="space-y-4">
      <Card as="section" className="space-y-3.5 p-4">
        <div>
          <h2 className="font-display text-[16px] font-bold text-navy">
            Registra tu comida
          </h2>
          <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">
            Toma la foto de tu platillo.{" "}
            {nutritionistName ?? "Tu nutrióloga"} la revisa y te deja un
            comentario.
          </p>
        </div>

        <Field label="Tipo de comida">
          <select
            className="sv-input"
            value={mealType}
            onChange={(event) => setMealType(event.target.value as MealType)}
            disabled={saving}
          >
            {MEAL_TYPES.map((option) => (
              <option key={option} value={option}>
                {MEAL_PICKER_LABEL[option]}
              </option>
            ))}
          </select>
        </Field>

        <FileDropzone
          scope="MEAL"
          accept={ACCEPTED_IMAGES}
          onUploaded={onUploaded}
          onError={(message) => toast.error(message)}
          disabled={saving}
          icon={<IconCamera size={24} />}
          title="Arrastra o elige tu foto"
          hint="JPG, PNG o WEBP de hasta 15 MB"
        />

        <FileButton
          scope="MEAL"
          accept={ACCEPTED_IMAGES}
          capture="environment"
          onUploaded={onUploaded}
          onError={(message) => toast.error(message)}
          disabled={saving}
          className="w-full"
        >
          <IconCamera size={18} />
          Tomar o subir foto
        </FileButton>

        {saving && (
          <p
            role="status"
            className="flex items-center gap-2 text-[12.5px] font-semibold text-blue"
          >
            <Spinner size={14} />
            Guardando tu registro…
          </p>
        )}
      </Card>

      <section aria-labelledby="diario-hoy" className="space-y-3">
        <h2 id="diario-hoy" className="font-display text-[16px] font-bold text-navy">
          Hoy
        </h2>

        {photos.length === 0 ? (
          <Card>
            <EmptyState
              icon={<IconCamera size={22} />}
              title="Todavía no registras comidas hoy"
              description="Sube la foto de tu próximo platillo para que tu nutrióloga lo revise."
            />
          </Card>
        ) : (
          <ul className="grid grid-cols-2 gap-3" role="list">
            {photos.map((photo) => (
              <li key={photo.id} className="sv-card overflow-hidden">
                {/* La foto se sirve por `/api/archivos` con URL firmada. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.imageUrl}
                  alt={`${photo.mealLabel} registrada a las ${photo.timeLabel}`}
                  className="h-28 w-full object-cover"
                />
                <div className="space-y-1.5 p-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate text-[13px] font-bold text-navy">
                      {photo.mealLabel}
                    </p>
                    <span className="shrink-0 text-[11.5px] text-muted">
                      {photo.timeLabel}
                    </span>
                  </div>

                  <Badge tone={photo.reviewed ? "green" : "orange"}>
                    {photo.statusLabel}
                  </Badge>

                  {photo.reviewed && photo.feedback && (
                    <div className="rounded-[11px] bg-green-bg p-2.5">
                      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[.04em] text-green">
                        <IconChat size={13} />
                        {photo.reviewerName ?? "Tu nutrióloga"}
                      </p>
                      <p className="mt-1 text-[12px] leading-relaxed text-ink-2">
                        {photo.feedback}
                      </p>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

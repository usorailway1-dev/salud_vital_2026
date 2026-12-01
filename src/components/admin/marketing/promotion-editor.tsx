"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { cn } from "@/lib/cn";
import { number, shortDate } from "@/lib/format";
import {
  PROMOTION_AUDIENCES,
  PROMOTION_AUDIENCE_LABEL,
  PROMOTION_COLORS,
  type PromotionAudience,
} from "@/lib/enums";
import {
  AUDIENCE_HINT,
  PROMO_LIMITS,
  PROMOTION_TAGS,
  PROMOTION_TARGETS,
} from "@/lib/promotion";
import { Notice } from "@/components/ui/primitives";
import { Checkbox, Field, SubmitButton } from "@/components/ui/controls";
import { FileButton } from "@/components/ui/file-picker";
import { Dialog } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { IconCamera, IconUsers } from "@/components/ui/icons";
import { PhonePreview } from "@/components/admin/marketing/phone-preview";
import { promoImageUrl, savePromotion } from "@/server/actions/marketing";
import type { MarketingBoard, PromotionRow } from "@/server/queries/marketing";

/**
 * Editor de promociones con vista previa en vivo (spec §9.4).
 *
 * El formulario y el teléfono comparten el mismo estado, así que la previa se
 * mueve con cada tecla sin pasar por el servidor. Los dos botones del pie son
 * la misma acción con distinto `publish`: guardar borrador deja la promoción
 * fuera del carrusel; publicar la manda al Inicio de la audiencia elegida.
 */

/** Hoy en la zona del navegador, en el formato que come `<input type="date">`. */
function todayDay(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function inDays(days: number): string {
  const date = new Date(Date.now() + days * 86_400_000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * "2026-12-01" → "Mar 1 dic". Se ancla al mediodía UTC para que el día no se
 * corra al formatearlo en la zona de la clínica.
 */
function diaLargo(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  if (!year || !month || !date) return "—";
  return shortDate(new Date(Date.UTC(year, month - 1, date, 12)));
}

export function PromotionEditor({
  promotion,
  board,
  onClose,
}: {
  /** `null` para una promoción nueva. */
  promotion: PromotionRow | null;
  board: MarketingBoard;
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();

  const [title, setTitle] = useState(promotion?.title ?? "");
  const [subtitle, setSubtitle] = useState(promotion?.subtitle ?? "");
  const [tag, setTag] = useState<string>(promotion?.tag ?? PROMOTION_TAGS[1]);
  const [ctaText, setCtaText] = useState(promotion?.ctaText ?? "Agendar ahora");
  const [ctaTarget, setCtaTarget] = useState(
    promotion?.ctaTarget ?? PROMOTION_TARGETS[0].value,
  );
  const [bgColor, setBgColor] = useState(promotion?.bgColor ?? PROMOTION_COLORS[0]);
  const [imageKey, setImageKey] = useState<string | null>(promotion?.imageKey ?? null);
  const [imageUrl, setImageUrl] = useState<string | null>(promotion?.imageUrl ?? null);
  const [startsAtDay, setStartsAtDay] = useState(promotion?.startsAtDay ?? todayDay());
  const [endsAtDay, setEndsAtDay] = useState(promotion?.endsAtDay ?? inDays(30));
  const [audience, setAudience] = useState<PromotionAudience>(
    promotion?.audience ?? "ALL",
  );
  const [branchIds, setBranchIds] = useState<string[]>(promotion?.branchIds ?? []);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const toggleBranch = (id: string) =>
    setBranchIds((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id],
    );

  const guardar = (publish: boolean) =>
    startTransition(async () => {
      setError(null);
      const result = await savePromotion({
        id: promotion?.id,
        title,
        subtitle,
        tag: tag as (typeof PROMOTION_TAGS)[number],
        ctaText,
        ctaTarget,
        bgColor,
        imageKey,
        startsAtDay,
        endsAtDay,
        audience,
        branchIds,
        publish,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      toast.success(
        !publish
          ? "Borrador guardado"
          : result.status === "SCHEDULED"
            ? "Programada · se publica sola al llegar la fecha"
            : "Publicada en la app",
      );
      onClose();
      router.refresh();
    });

  const alcance = board.reach[audience] ?? 0;

  return (
    <Dialog
      open
      onClose={onClose}
      title={promotion ? "Editar promoción" : "Nueva promoción"}
      subtitle="Lo que publiques aquí aparece en el banner de Inicio de la app del paciente."
      width={1060}
      footer={
        <>
          <button type="button" onClick={onClose} className="sv-btn sv-btn-secondary px-4">
            Cancelar
          </button>
          <SubmitButton
            type="button"
            variant="secondary"
            onClick={() => guardar(false)}
            pending={pending}
            pendingLabel="Guardando…"
            className="px-4"
          >
            Guardar borrador
          </SubmitButton>
          <SubmitButton
            type="button"
            onClick={() => guardar(true)}
            pending={pending}
            pendingLabel="Publicando…"
            className="px-5"
          >
            Publicar en la app
          </SubmitButton>
        </>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_410px]">
        <div className="space-y-4">
          {error && (
            <Notice tone="danger">
              <span role="alert">{error}</span>
            </Notice>
          )}

          <Field
            label="Título"
            hint={`${title.length} de ${PROMO_LIMITS.title} caracteres`}
          >
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value.slice(0, PROMO_LIMITS.title))}
              maxLength={PROMO_LIMITS.title}
              className="sv-input"
              placeholder="20% en tu primera valoración nutricional"
            />
          </Field>

          <Field
            label="Subtítulo"
            hint={`${subtitle.length} de ${PROMO_LIMITS.subtitle} caracteres`}
          >
            <input
              value={subtitle}
              onChange={(event) =>
                setSubtitle(event.target.value.slice(0, PROMO_LIMITS.subtitle))
              }
              maxLength={PROMO_LIMITS.subtitle}
              className="sv-input"
              placeholder="Plan personalizado y medición corporal incluida"
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Área o etiqueta">
              <select
                value={tag}
                onChange={(event) => setTag(event.target.value)}
                className="sv-input"
              >
                {PROMOTION_TAGS.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </Field>

            <Field
              label="Texto del botón"
              hint={`${ctaText.length} de ${PROMO_LIMITS.ctaText} caracteres`}
            >
              <input
                value={ctaText}
                onChange={(event) =>
                  setCtaText(event.target.value.slice(0, PROMO_LIMITS.ctaText))
                }
                maxLength={PROMO_LIMITS.ctaText}
                className="sv-input"
              />
            </Field>
          </div>

          <Field
            label="Destino del botón"
            hint="Solo pantallas que existen en la app: así el banner no lleva a ningún callejón."
          >
            <select
              value={ctaTarget}
              onChange={(event) => setCtaTarget(event.target.value)}
              className="sv-input"
            >
              {PROMOTION_TARGETS.map((target) => (
                <option key={target.value} value={target.value}>
                  {target.label}
                </option>
              ))}
            </select>
          </Field>

          <fieldset>
            <legend className="mb-1.5 block text-[12.5px] font-semibold text-ink-2">
              Color del banner
            </legend>
            <div className="flex gap-2.5">
              {PROMOTION_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setBgColor(color)}
                  aria-label={`Color ${color}`}
                  aria-pressed={bgColor === color}
                  className={cn(
                    "h-10 w-10 rounded-full transition-transform",
                    bgColor === color
                      ? "scale-110 ring-2 ring-navy ring-offset-2"
                      : "hover:scale-105",
                  )}
                  style={{ background: color }}
                />
              ))}
            </div>
          </fieldset>

          {/* Un grupo de botones, no un control: por eso `fieldset` y no
              `Field`, cuya etiqueta apuntaría al div que los envuelve. */}
          <fieldset>
            <legend className="mb-1.5 block text-[12.5px] font-semibold text-ink-2">
              Imagen de fondo
            </legend>
            <div className="flex flex-wrap items-center gap-2.5">
              <FileButton
                scope="PROMO"
                accept="image/jpeg,image/png"
                className="h-10 min-h-10 px-3.5 text-[12.5px]"
                onUploaded={async ([file]) => {
                  if (!file) return;
                  setImageKey(file.fileKey);
                  const url = await promoImageUrl(file.fileKey);
                  setImageUrl(url.ok ? url.url : null);
                }}
                onError={(message) => setError(message)}
              >
                <IconCamera size={16} />
                {imageKey ? "Cambiar imagen" : "Subir imagen"}
              </FileButton>

              {imageKey && (
                <button
                  type="button"
                  onClick={() => {
                    setImageKey(null);
                    setImageUrl(null);
                  }}
                  className="sv-btn sv-btn-secondary h-10 min-h-10 px-3.5 text-[12.5px]"
                >
                  Quitar
                </button>
              )}
            </div>
            <p className="mt-1.5 text-[11.5px] text-muted">
              Opcional · 1200 × 600 px, JPG o PNG.
            </p>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Inicio">
              <input
                type="date"
                value={startsAtDay}
                onChange={(event) => setStartsAtDay(event.target.value)}
                className="sv-input"
              />
            </Field>
            <Field label="Fin">
              <input
                type="date"
                value={endsAtDay}
                onChange={(event) => setEndsAtDay(event.target.value)}
                className="sv-input"
              />
            </Field>
          </div>

          {/* El `<input type="date">` se pinta en el idioma del navegador, que
              no siempre es el de la clínica. Esta línea repite la vigencia en
              el formato que usa el resto de la app, para que nadie tenga que
              adivinar si "12/01" es enero o diciembre. */}
          <p className="text-[12.5px] text-ink-2">
            Vigente del <strong>{diaLargo(startsAtDay)}</strong> al{" "}
            <strong>{diaLargo(endsAtDay)}</strong>, inclusive.
          </p>

          <Field label="Audiencia" hint={AUDIENCE_HINT[audience]}>
            <select
              value={audience}
              onChange={(event) =>
                setAudience(event.target.value as PromotionAudience)
              }
              className="sv-input"
            >
              {PROMOTION_AUDIENCES.map((value) => (
                <option key={value} value={value}>
                  {PROMOTION_AUDIENCE_LABEL[value]}
                </option>
              ))}
            </select>
          </Field>

          {/* El alcance se calcula con el mismo filtro que decide a quién se le
              enseña el banner, así que no es una estimación aparte. */}
          <p
            className="flex items-center gap-2 rounded-[14px] bg-ice px-3.5 py-2.5 text-[12.5px] font-semibold text-navy"
            role="status"
          >
            <IconUsers size={16} />
            Alcanza hoy a {number(alcance)}{" "}
            {alcance === 1 ? "paciente" : "pacientes"}
          </p>

          <fieldset>
            <legend className="mb-1.5 block text-[12.5px] font-semibold text-ink-2">
              Sucursales
            </legend>
            <div className="space-y-2 rounded-[14px] bg-bg-2 p-3.5">
              {board.branches.map((branch) => (
                <Checkbox
                  key={branch.id}
                  size={22}
                  checked={branchIds.includes(branch.id)}
                  onChange={() => toggleBranch(branch.id)}
                  label={branch.name}
                />
              ))}
              <p className="text-[11.5px] text-muted">
                Sin marcar ninguna, la promoción vale para todas las sucursales.
              </p>
            </div>
          </fieldset>
        </div>

        <div className="lg:sticky lg:top-0 lg:self-start">
          <PhonePreview
            promo={{
              title: title || "Título de la promoción",
              subtitle: subtitle || "Aquí va el subtítulo",
              tag,
              bgColor,
              imageUrl,
            }}
            ctaText={ctaText}
          />
        </div>
      </div>
    </Dialog>
  );
}

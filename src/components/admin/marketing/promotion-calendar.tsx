"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { number } from "@/lib/format";
import type { PromotionStatus } from "@/lib/enums";
import { Badge, Card, EmptyState, type BadgeTone } from "@/components/ui/primitives";
import { Switch } from "@/components/ui/controls";
import { useToast } from "@/components/ui/toast";
import { IconMegaphone, IconPlus } from "@/components/ui/icons";
import {
  duplicatePromotion,
  setPromotionEnabled,
} from "@/server/actions/marketing";
import type { PromotionRow } from "@/server/queries/marketing";

/**
 * Calendario de promociones (spec §9.4): muestra de color, título, área,
 * vigencia, vistas, clics, estado y switch de activa, con editar y duplicar.
 */

const STATUS_TONE: Record<PromotionStatus, BadgeTone> = {
  PUBLISHED: "green",
  SCHEDULED: "blue",
  DRAFT: "neutral",
  PAUSED: "orange",
  ENDED: "neutral",
};

export function PromotionCalendar({
  promotions,
  canWrite,
  onNew,
  onEdit,
}: {
  promotions: PromotionRow[];
  canWrite: boolean;
  onNew: () => void;
  onEdit: (promotion: PromotionRow) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  const togglePromotion = (promotion: PromotionRow, enabled: boolean) =>
    startTransition(async () => {
      const result = await setPromotionEnabled({ id: promotion.id, enabled });
      if (result.ok) {
        toast.success(
          enabled ? "Promoción reanudada" : "Promoción pausada · sale del carrusel",
        );
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });

  const duplicate = (promotion: PromotionRow) =>
    startTransition(async () => {
      const result = await duplicatePromotion(promotion.id);
      if (result.ok) {
        toast.success("Copia creada como borrador");
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <div>
          <h2 className="text-[15px] font-bold text-navy">
            Calendario de promociones
          </h2>
          <p className="text-[12.5px] text-muted">
            Vigencia, audiencia y cómo le está yendo a cada una.
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={onNew}
            className="sv-btn sv-btn-primary h-10 min-h-10 px-3.5 text-[12.5px]"
          >
            <IconPlus size={16} />
            Nueva promoción
          </button>
        )}
      </div>

      {promotions.length === 0 ? (
        <div className="p-5">
          <EmptyState
            icon={<IconMegaphone size={22} />}
            title="Sin promociones todavía"
            description="Crea la primera y aparecerá en el Inicio de los pacientes que elijas."
          />
        </div>
      ) : (
        <div className="sv-scroll-x">
          <table className="w-full min-w-[920px]">
            <caption className="sr-only">
              Promociones con vigencia, audiencia, métricas y estado
            </caption>
            <thead>
              <tr className="bg-table-head">
                <th scope="col" className="sv-label px-5 py-2.5 text-left text-muted">
                  Promoción
                </th>
                <th scope="col" className="sv-label px-3 py-2.5 text-left text-muted">
                  Audiencia
                </th>
                <th scope="col" className="sv-label px-3 py-2.5 text-left text-muted">
                  Vigencia
                </th>
                <th scope="col" className="sv-label px-3 py-2.5 text-right text-muted">
                  Vistas
                </th>
                <th scope="col" className="sv-label px-3 py-2.5 text-right text-muted">
                  Clics
                </th>
                <th scope="col" className="sv-label px-3 py-2.5 text-left text-muted">
                  Estado
                </th>
                <th scope="col" className="sv-label px-5 py-2.5 text-right text-muted">
                  {canWrite ? "Acciones" : "Activa"}
                </th>
              </tr>
            </thead>
            <tbody>
              {promotions.map((promotion) => (
                <tr key={promotion.id} className="border-t border-line align-top">
                  <td className="px-5 py-3">
                    <div className="flex items-start gap-2.5">
                      <span
                        aria-hidden="true"
                        className="mt-0.5 h-8 w-8 shrink-0 rounded-[10px]"
                        style={{ background: promotion.bgColor }}
                      />
                      <div>
                        <p className="text-[13.5px] font-semibold text-navy">
                          {promotion.title}
                        </p>
                        <p className="text-[12px] text-muted">
                          {promotion.tag} · {promotion.branchLabel}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-[12.5px] text-ink-2">
                    {promotion.audienceLabel}
                  </td>
                  <td className="px-3 py-3 text-[12.5px] text-ink-2">
                    {promotion.rangeLabel}
                  </td>
                  <td className="px-3 py-3 text-right text-[13px] font-semibold tabular-nums text-navy">
                    {number(promotion.views)}
                  </td>
                  <td className="px-3 py-3 text-right">
                    <span className="text-[13px] font-semibold tabular-nums text-navy">
                      {number(promotion.clicks)}
                    </span>
                    {promotion.ctr !== null && (
                      <span className="block text-[11.5px] tabular-nums text-muted">
                        {promotion.ctr.toFixed(1)}%
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <Badge tone={STATUS_TONE[promotion.status]}>
                      {promotion.statusLabel}
                    </Badge>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center justify-end gap-2">
                      {/* El switch solo aparece donde significa algo: un
                          borrador todavía no sale a ningún lado y una
                          finalizada ya no vuelve, así que pintarlo encendido
                          en cualquiera de los dos casos sería mentir. */}
                      {promotion.status !== "DRAFT" &&
                        promotion.status !== "ENDED" && (
                          <Switch
                            checked={promotion.enabled}
                            onChange={(value) => togglePromotion(promotion, value)}
                            disabled={!canWrite || pending}
                            labelHidden
                            label={`Activa: ${promotion.title}`}
                          />
                        )}
                      {canWrite && (
                        <>
                          <button
                            type="button"
                            onClick={() => onEdit(promotion)}
                            className="sv-btn sv-btn-secondary h-9 min-h-9 px-3 text-[12px]"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => duplicate(promotion)}
                            disabled={pending}
                            className="sv-btn sv-btn-secondary h-9 min-h-9 px-3 text-[12px]"
                          >
                            Duplicar
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

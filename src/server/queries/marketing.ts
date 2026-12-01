import "server-only";

import { prisma } from "@/lib/db";
import { dayKey, shortDate } from "@/lib/format";
import { signedUrl } from "@/lib/storage";
import { clickThroughRate } from "@/lib/promotion";
import {
  PROMOTION_AUDIENCE_LABEL,
  PROMOTION_STATUS_LABEL,
  type PromotionAudience,
  type PromotionStatus,
} from "@/lib/enums";
import { audienceSizes } from "@/server/queries/segments";

/**
 * Datos del panel de Marketing (spec §9.4).
 *
 * Las fechas salen en dos formatos a propósito: `startsAtDay` es lo que come
 * un `<input type="date">` y `rangeLabel` es lo que lee una persona. Hacerlo
 * aquí evita que el componente de cliente tenga que saber en qué zona horaria
 * vive la clínica.
 */

export type PromotionRow = {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  ctaText: string;
  ctaTarget: string;
  bgColor: string;
  imageKey: string | null;
  imageUrl: string | null;
  /** YYYY-MM-DD en la zona de la clínica. */
  startsAtDay: string;
  endsAtDay: string;
  rangeLabel: string;
  audience: PromotionAudience;
  audienceLabel: string;
  branchIds: string[];
  branchLabel: string;
  status: PromotionStatus;
  statusLabel: string;
  enabled: boolean;
  views: number;
  clicks: number;
  /** Clics entre vistas; `null` si todavía nadie la ha visto. */
  ctr: number | null;
};

export type MarketingBoard = {
  promotions: PromotionRow[];
  branches: { id: string; name: string }[];
  /** Pacientes que alcanza hoy cada audiencia. */
  reach: Record<PromotionAudience, number>;
  kpis: {
    live: number;
    scheduled: number;
    views: number;
    clicks: number;
    /** Tasa de clics de lo que está publicado ahora mismo. */
    liveCtr: number | null;
  };
};

export async function getMarketingBoard(
  now = new Date(),
): Promise<MarketingBoard> {
  const [promotions, branches, reach] = await Promise.all([
    prisma.promotion.findMany({ orderBy: [{ startsAt: "desc" }, { title: "asc" }] }),
    prisma.branch.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    audienceSizes(now),
  ]);

  const branchName = new Map(branches.map((b) => [b.id, b.name]));

  const rows: PromotionRow[] = promotions.map((promo) => {
    const ids = promo.branchIds.split(",").filter(Boolean);
    const named = ids.map((id) => branchName.get(id)).filter(Boolean) as string[];

    return {
      id: promo.id,
      title: promo.title,
      subtitle: promo.subtitle,
      tag: promo.tag,
      ctaText: promo.ctaText,
      ctaTarget: promo.ctaTarget,
      bgColor: promo.bgColor,
      imageKey: promo.imageKey,
      imageUrl: promo.imageKey ? signedUrl(promo.imageKey) : null,
      startsAtDay: dayKey(promo.startsAt),
      endsAtDay: dayKey(promo.endsAt),
      rangeLabel: `${shortDate(promo.startsAt)} a ${shortDate(promo.endsAt)}`,
      audience: promo.audience as PromotionAudience,
      audienceLabel:
        PROMOTION_AUDIENCE_LABEL[promo.audience as PromotionAudience] ??
        promo.audience,
      branchIds: ids,
      branchLabel:
        named.length === 0 || named.length === branches.length
          ? "Todas las sucursales"
          : named.join(" · "),
      status: promo.status as PromotionStatus,
      statusLabel:
        PROMOTION_STATUS_LABEL[promo.status as PromotionStatus] ?? promo.status,
      enabled: promo.enabled,
      views: promo.views,
      clicks: promo.clicks,
      ctr: clickThroughRate(promo.views, promo.clicks),
    };
  });

  const live = rows.filter((row) => row.status === "PUBLISHED");

  return {
    promotions: rows,
    branches,
    reach,
    kpis: {
      live: live.length,
      scheduled: rows.filter((row) => row.status === "SCHEDULED").length,
      views: rows.reduce((total, row) => total + row.views, 0),
      clicks: rows.reduce((total, row) => total + row.clicks, 0),
      liveCtr: clickThroughRate(
        live.reduce((total, row) => total + row.views, 0),
        live.reduce((total, row) => total + row.clicks, 0),
      ),
    },
  };
}

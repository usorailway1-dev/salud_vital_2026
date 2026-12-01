"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { prisma } from "@/lib/db";
import { requireUser, type SessionUser } from "@/lib/auth";
import { actorOf } from "@/lib/access";
import { audit } from "@/lib/audit";
import { can } from "@/lib/permissions";
import { clinicWallTime } from "@/lib/format";
import { signedUrl } from "@/lib/storage";
import { PROMOTION_AUDIENCES, type PromotionStatus } from "@/lib/enums";
import {
  PROMO_LIMITS,
  PROMOTION_TAGS,
  isPromotionColor,
  isPromotionTarget,
  promotionStatusFor,
} from "@/lib/promotion";
import { fail, type ActionResult } from "@/server/types";

/**
 * Acciones de Marketing (spec §9.4).
 *
 * Todo lo que se publica aquí termina en el Inicio de pacientes reales, así
 * que el servidor no se fía del formulario: recorta los textos al largo del
 * banner, exige que el color y el destino del botón salgan de las listas
 * cerradas de `lib/promotion.ts`, y recalcula el estado a partir de la
 * vigencia en vez de aceptar el que venga del cliente.
 */

// ------------------------------------------------------------ Autorización

async function requireMarketingWrite(): Promise<SessionUser | { error: string }> {
  const user = await requireUser();
  const allowed = can(actorOf(user), "admin:write", {
    type: "admin",
    area: "marketing",
  }).allowed;
  if (!allowed) {
    return {
      error: "Solo el equipo de marketing puede publicar o editar promociones.",
    };
  }
  return user;
}

function isDenied(value: SessionUser | { error: string }): value is { error: string } {
  return "error" in value;
}

// ------------------------------------------------------------- Validación

/**
 * Una promoción dura días completos: `2026-12-01` empieza a las 00:00 y
 * `2026-12-20` termina a las 23:59:59, siempre en la hora de la clínica.
 */
function dayStart(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return clinicWallTime(year, month, date, 0, 0);
}

function dayEnd(day: string): Date {
  return new Date(dayStart(day).getTime() + 86_400_000 - 1);
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const schema = z.object({
  id: z.string().min(1).optional(),
  title: z.string().trim().min(1, "Falta el título.").max(PROMO_LIMITS.title),
  subtitle: z.string().trim().min(1, "Falta el subtítulo.").max(PROMO_LIMITS.subtitle),
  tag: z.enum(PROMOTION_TAGS),
  ctaText: z.string().trim().min(1, "Falta el texto del botón.").max(PROMO_LIMITS.ctaText),
  ctaTarget: z.string().refine(isPromotionTarget, "Ese destino no existe en la app."),
  bgColor: z.string().refine(isPromotionColor, "Ese color no es de la paleta."),
  imageKey: z.string().min(1).nullable(),
  startsAtDay: z.string().regex(DAY, "Falta la fecha de inicio."),
  endsAtDay: z.string().regex(DAY, "Falta la fecha de fin."),
  audience: z.enum(PROMOTION_AUDIENCES),
  branchIds: z.array(z.string().min(1)),
  /** `false` guarda un borrador; `true` lo manda al carrusel. */
  publish: z.boolean(),
});

export type PromotionInput = z.input<typeof schema>;

// ---------------------------------------------------------------- Guardar

export async function savePromotion(
  input: PromotionInput,
): Promise<ActionResult<{ id: string; created: boolean; status: PromotionStatus }>> {
  const user = await requireMarketingWrite();
  if (isDenied(user)) return fail(user.error);

  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa los datos de la promoción.");
  }
  const data = parsed.data;

  const startsAt = dayStart(data.startsAtDay);
  const endsAt = dayEnd(data.endsAtDay);
  if (endsAt <= startsAt) {
    return fail("La promoción no puede terminar antes de empezar.");
  }

  // Las sucursales tienen que existir; una lista vacía significa "todas".
  const branches = await prisma.branch.findMany({
    where: { id: { in: data.branchIds } },
    select: { id: true },
  });
  if (branches.length !== data.branchIds.length) {
    return fail("Alguna de las sucursales elegidas ya no existe.");
  }

  const existing = data.id
    ? await prisma.promotion.findUnique({ where: { id: data.id } })
    : null;
  if (data.id && !existing) return fail("Esa promoción ya no existe.");

  /* El estado nunca llega del formulario: o es borrador, o lo dicta la
   * vigencia. Así no se puede marcar como "Publicada" algo cuya fecha de
   * inicio es la semana que viene. */
  const status: PromotionStatus = data.publish
    ? promotionStatusFor({ startsAt, endsAt, enabled: existing?.enabled ?? true })
    : "DRAFT";

  const fields = {
    title: data.title,
    subtitle: data.subtitle,
    tag: data.tag,
    ctaText: data.ctaText,
    ctaTarget: data.ctaTarget,
    bgColor: data.bgColor,
    imageKey: data.imageKey,
    startsAt,
    endsAt,
    audience: data.audience,
    branchIds: data.branchIds.join(","),
    status,
  };

  const promotion = existing
    ? await prisma.promotion.update({ where: { id: existing.id }, data: fields })
    : await prisma.promotion.create({ data: { ...fields, enabled: true } });

  await audit({
    actorId: user.id,
    action: existing ? "PROMOTION_UPDATED" : "PROMOTION_CREATED",
    entityType: "Promotion",
    entityId: promotion.id,
    detail: { title: promotion.title, status, audience: promotion.audience },
  });

  revalidatePath("/admin/marketing");
  revalidatePath("/app");

  return { ok: true, id: promotion.id, created: !existing, status };
}

// ------------------------------------------------------- Pausar / reanudar

/**
 * El switch del calendario. Pausar retira el banner de inmediato; reanudar lo
 * devuelve al estado que le toque por fecha, que puede ser "Programada" si
 * todavía no empieza.
 */
export async function setPromotionEnabled(input: {
  id: string;
  enabled: boolean;
}): Promise<ActionResult<{ status: PromotionStatus }>> {
  const user = await requireMarketingWrite();
  if (isDenied(user)) return fail(user.error);

  const promotion = await prisma.promotion.findUnique({ where: { id: input.id } });
  if (!promotion) return fail("Esa promoción ya no existe.");

  if (promotion.status === "DRAFT") {
    return fail("Un borrador no se puede pausar: primero publícalo.");
  }

  const status = promotionStatusFor({
    startsAt: promotion.startsAt,
    endsAt: promotion.endsAt,
    enabled: input.enabled,
  });

  await prisma.promotion.update({
    where: { id: promotion.id },
    data: { enabled: input.enabled, status },
  });

  await audit({
    actorId: user.id,
    action: input.enabled ? "PROMOTION_RESUMED" : "PROMOTION_PAUSED",
    entityType: "Promotion",
    entityId: promotion.id,
    detail: { title: promotion.title, status },
  });

  revalidatePath("/admin/marketing");
  revalidatePath("/app");

  return { ok: true, status };
}

// -------------------------------------------------------------- Duplicar

/**
 * Duplicar deja la copia en borrador y con los contadores en cero: las
 * métricas son de la promoción que la gente vio, no del texto.
 */
export async function duplicatePromotion(
  id: string,
): Promise<ActionResult<{ id: string }>> {
  const user = await requireMarketingWrite();
  if (isDenied(user)) return fail(user.error);

  const original = await prisma.promotion.findUnique({ where: { id } });
  if (!original) return fail("Esa promoción ya no existe.");

  const copy = await prisma.promotion.create({
    data: {
      title: `${original.title} (copia)`.slice(0, PROMO_LIMITS.title),
      subtitle: original.subtitle,
      tag: original.tag,
      ctaText: original.ctaText,
      ctaTarget: original.ctaTarget,
      bgColor: original.bgColor,
      imageKey: original.imageKey,
      startsAt: original.startsAt,
      endsAt: original.endsAt,
      audience: original.audience,
      branchIds: original.branchIds,
      status: "DRAFT",
      enabled: true,
    },
  });

  await audit({
    actorId: user.id,
    action: "PROMOTION_DUPLICATED",
    entityType: "Promotion",
    entityId: copy.id,
    detail: { from: original.id, title: copy.title },
  });

  revalidatePath("/admin/marketing");
  return { ok: true, id: copy.id };
}

// ----------------------------------------------------------------- Imagen

/**
 * URL firmada para ver en el editor la imagen recién subida.
 *
 * Los archivos no viven en `public/`, así que no hay forma de componer la URL
 * en el cliente: hay que pedirla. Solo se firman claves de la carpeta de
 * promociones, para que esto no se convierta en una puerta a cualquier
 * archivo del almacén.
 */
export async function promoImageUrl(
  imageKey: string,
): Promise<ActionResult<{ url: string }>> {
  const user = await requireMarketingWrite();
  if (isDenied(user)) return fail(user.error);

  if (!imageKey.startsWith("promociones/")) {
    return fail("Esa imagen no es de una promoción.");
  }
  return { ok: true, url: signedUrl(imageKey) };
}

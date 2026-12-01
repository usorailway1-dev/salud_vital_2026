"use server";

import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { actorOf } from "@/lib/access";
import { audit } from "@/lib/audit";
import { can } from "@/lib/permissions";
import {
  buildKey,
  storage,
  validateUpload,
  MAX_UPLOAD_BYTES,
} from "@/lib/storage";
import { fail, type ActionResult } from "@/server/types";

/**
 * Subida de archivos (spec §12.4).
 *
 * Un único punto de entrada para fotos de comida, adjuntos de chat y
 * documentos clínicos: valida tamaño y tipo **en el servidor**, guarda con una
 * clave que no deja adivinar otras y devuelve solo esa clave. Quien la reciba
 * decide a qué registro la asocia y quién puede verla.
 */

const SCOPES = {
  /** Foto del diario de Nutrición: la sube el propio paciente. */
  MEAL: { folder: "comidas", mimes: ["image/jpeg", "image/png", "image/webp"] },
  /** Adjunto del chat: imagen o PDF. */
  CHAT: {
    folder: "chat",
    mimes: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
  },
  /** Documento o fotografía clínica: la sube un profesional. */
  CLINICAL: {
    folder: "clinico",
    mimes: [
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/pdf",
      "video/mp4",
    ],
  },
  /** Receta adjunta a una solicitud especial de farmacia. */
  PHARMACY: {
    folder: "farmacia",
    mimes: ["image/jpeg", "image/png", "application/pdf"],
  },
  /** Imagen de fondo de una promoción: la sube marketing. */
  PROMO: {
    folder: "promociones",
    mimes: ["image/jpeg", "image/png"],
  },
  /** Video de un ejercicio del catálogo: lo sube superadministración. */
  EXERCISE: {
    folder: "ejercicios",
    mimes: ["video/mp4", "video/webm", "image/jpeg", "image/png"],
  },
} as const;

export type UploadScope = keyof typeof SCOPES;

const schema = z.object({
  scope: z.enum(["MEAL", "CHAT", "CLINICAL", "PHARMACY", "PROMO", "EXERCISE"]),
});

export async function uploadFile(
  formData: FormData,
): Promise<ActionResult<{ fileKey: string; mime: string; size: number }>> {
  const user = await requireUser();

  const parsed = schema.safeParse({ scope: formData.get("scope") });
  if (!parsed.success) return fail("Destino de archivo no válido.");
  const scope = SCOPES[parsed.data.scope];

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return fail("No recibimos ningún archivo.");
  }

  const basic = validateUpload({ size: file.size, type: file.type });
  if (!basic.ok) return fail(basic.error);

  if (!scope.mimes.includes(file.type as never)) {
    return fail("Ese tipo de archivo no se acepta aquí.");
  }

  // Quien sube documentos clínicos debe ser profesional.
  if (parsed.data.scope === "CLINICAL" && !user.professional) {
    return fail("Solo un profesional puede subir documentos clínicos.");
  }

  // La imagen de una promoción la ve todo el padrón: solo marketing la sube.
  if (
    parsed.data.scope === "PROMO" &&
    !can(actorOf(user), "admin:write", { type: "admin", area: "marketing" }).allowed
  ) {
    return fail("Solo el equipo de marketing puede subir imágenes de promoción.");
  }

  // El catálogo de ejercicios es de superadministración (spec §9.8).
  if (
    parsed.data.scope === "EXERCISE" &&
    !can(actorOf(user), "admin:write", { type: "admin", area: "configuracion" })
      .allowed
  ) {
    return fail("Solo superadministración puede subir videos del catálogo.");
  }

  const fileKey = buildKey({
    scope: scope.folder,
    ownerId: user.id,
    filename: file.name || "archivo",
  });

  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    await storage.put(fileKey, bytes, file.type);

    await audit({
      actorId: user.id,
      action: "FILE_UPLOADED",
      entityType: "File",
      entityId: fileKey,
      detail: { scope: parsed.data.scope, mime: file.type, size: file.size },
    });

    return { ok: true, fileKey, mime: file.type, size: file.size };
  } catch (error) {
    console.error("[uploadFile]", error);
    return fail("No pudimos guardar el archivo. Intenta de nuevo.");
  }
}

/** Límite en MB, para mostrarlo en la interfaz sin duplicar la constante. */
export async function uploadLimitMB(): Promise<number> {
  return Math.round(MAX_UPLOAD_BYTES / 1024 / 1024);
}

/** Conteo de archivos subidos por el usuario; útil para cuotas futuras. */
export async function myUploadCount(): Promise<number> {
  const user = await requireUser();
  return prisma.auditLog.count({
    where: { actorId: user.id, action: "FILE_UPLOADED" },
  });
}

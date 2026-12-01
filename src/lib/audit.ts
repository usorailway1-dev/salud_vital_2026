import "server-only";

import { headers } from "next/headers";
import { prisma } from "@/lib/db";

/** Bitácora de acciones sensibles (spec §13). Inmutable: solo se inserta. */
export async function audit(input: {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  detail?: unknown;
}) {
  let ip: string | null = null;
  try {
    ip = (await headers()).get("x-forwarded-for");
  } catch {
    // Fuera de una petición (tareas programadas, seed).
  }

  await prisma.auditLog.create({
    data: {
      actorId: input.actorId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      detail: input.detail === undefined ? null : JSON.stringify(input.detail),
      ip,
    },
  });
}

/** Bitácora de lectura de información clínica compartida (spec §4.2 regla 5). */
export async function logAccess(input: {
  actorId: string;
  patientId: string;
  referralId?: string | null;
  resourceType: string;
  resourceId?: string | null;
  action?: string;
}) {
  let ip: string | null = null;
  try {
    ip = (await headers()).get("x-forwarded-for");
  } catch {
    /* fuera de petición */
  }

  await prisma.accessLog.create({
    data: {
      actorId: input.actorId,
      patientId: input.patientId,
      referralId: input.referralId ?? null,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
      action: input.action ?? "READ",
      ip,
    },
  });
}

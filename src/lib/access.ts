import "server-only";

import { prisma } from "@/lib/db";
import { logAccess } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth";
import {
  REFERRAL_READABLE_STATUSES,
  type SharedItemKind,
  type Specialty,
} from "@/lib/enums";
import {
  can,
  ForbiddenError,
  type Action,
  type Actor,
  type ClinicalResource,
  type Decision,
  type ReferralGrant,
} from "@/lib/permissions";

/** Convierte la sesión en el actor que entiende `can()`. */
export function actorOf(user: SessionUser): Actor {
  return {
    id: user.id,
    roles: user.roles,
    patientId: user.patientId,
    professional: user.professional
      ? { id: user.professional.id, specialty: user.professional.specialty }
      : null,
  };
}

export type SharedItemSpec = {
  kind: SharedItemKind;
  label: string;
  ids: string[];
};

export function parseSharedItems(json: string): SharedItemSpec[] {
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? (parsed as SharedItemSpec[]) : [];
  } catch {
    return [];
  }
}

/**
 * ¿El profesional tiene relación de atención con el paciente?
 * Cita (pasada o futura) o referencia aceptada (spec §4.2 regla 2).
 *
 * Se añade un tercer caso que la spec no contemplaba porque el alta en
 * mostrador no existía: **haber abierto tú el expediente**. Un médico que da
 * de alta al paciente que tiene enfrente lo está atendiendo; sin esto crearía
 * el expediente y acto seguido se toparía con "no tienes una relación de
 * atención con este paciente". No ensancha nada más: sigue siendo solo su
 * propia especialidad, y Psicología sigue sin compartirse jamás.
 */
export async function hasCareRelationship(
  professionalId: string,
  patientId: string,
): Promise<boolean> {
  const appointment = await prisma.appointment.findFirst({
    where: { professionalId, patientId },
    select: { id: true },
  });
  if (appointment) return true;

  const referral = await prisma.referral.findFirst({
    where: {
      patientId,
      toProfessionalId: professionalId,
      status: { in: [...REFERRAL_READABLE_STATUSES] },
    },
    select: { id: true },
  });
  if (referral) return true;

  const alta = await prisma.patient.findFirst({
    where: { id: patientId, registeredBy: { professional: { id: professionalId } } },
    select: { id: true },
  });
  return Boolean(alta);
}

/** Referencias que podrían dar acceso a este profesional sobre este paciente. */
export async function loadGrants(
  professionalId: string,
  patientId: string,
): Promise<ReferralGrant[]> {
  const referrals = await prisma.referral.findMany({
    where: {
      patientId,
      status: { in: [...REFERRAL_READABLE_STATUSES] },
      OR: [{ toProfessionalId: professionalId }, { toProfessionalId: null }],
    },
  });

  return referrals.map((r) => ({
    id: r.id,
    status: r.status as ReferralGrant["status"],
    toProfessionalId: r.toProfessionalId,
    toSpecialty: r.toSpecialty as Specialty,
    fromSpecialty: r.fromSpecialty as Specialty,
    sharedItemKinds: parseSharedItems(r.sharedItems).map((i) => i.kind),
    expiresAt: r.expiresAt,
  }));
}

/**
 * Resuelve los hechos desde la base de datos y evalúa `can()`.
 * Si el acceso viene de una referencia, registra el `AccessLog`.
 */
export async function checkClinicalAccess(
  user: SessionUser,
  action: Action,
  target: {
    patientId: string;
    specialty: Specialty;
    itemKind?: SharedItemKind;
    resourceId?: string;
    /** Pon `false` para evaluar sin dejar huella en la bitácora. */
    log?: boolean;
  },
): Promise<Decision> {
  const actor = actorOf(user);

  let careRelationship = false;
  let grants: ReferralGrant[] = [];

  if (actor.professional) {
    [careRelationship, grants] = await Promise.all([
      hasCareRelationship(actor.professional.id, target.patientId),
      loadGrants(actor.professional.id, target.patientId),
    ]);
  }

  const resource: ClinicalResource = {
    type: "clinical",
    patientId: target.patientId,
    specialty: target.specialty,
    hasCareRelationship: careRelationship,
    grants,
    itemKind: target.itemKind,
  };

  const decision = can(actor, action, resource);

  if (decision.allowed && decision.viaReferralId && target.log !== false) {
    await logAccess({
      actorId: user.id,
      patientId: target.patientId,
      referralId: decision.viaReferralId,
      resourceType: target.itemKind ?? `RECORD:${target.specialty}`,
      resourceId: target.resourceId ?? null,
    });
  }

  return decision;
}

export async function assertClinicalAccess(
  user: SessionUser,
  action: Action,
  target: Parameters<typeof checkClinicalAccess>[2],
): Promise<Decision> {
  const decision = await checkClinicalAccess(user, action, target);
  if (!decision.allowed) {
    throw new ForbiddenError(decision.reason ?? "Acción no permitida.");
  }
  return decision;
}

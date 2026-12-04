/**
 * Capa central de autorización (spec §4.2).
 *
 * `can()` es una función **pura**: recibe al actor, la acción y un recurso que
 * ya trae resueltos los hechos relevantes (relación de atención, referencia
 * vigente…). Así se puede probar sin base de datos — ver `permissions.test.ts`.
 *
 * Las consultas que resuelven esos hechos viven en `src/lib/access.ts`, que es
 * lo que usan las server actions. Nunca autorices solo en el cliente.
 */

import {
  ADMIN_ONLY_ROLES,
  NEVER_SHAREABLE_SPECIALTIES,
  REFERRAL_READABLE_STATUSES,
  type ReferralStatus,
  type Role,
  type SharedItemKind,
  type Specialty,
} from "@/lib/enums";

export type Actor = {
  id: string;
  roles: Role[];
  patientId: string | null;
  professional: { id: string; specialty: Specialty } | null;
};

/** Referencia vigente que da acceso de solo lectura a otra especialidad. */
export type ReferralGrant = {
  id: string;
  status: ReferralStatus;
  toProfessionalId: string | null;
  toSpecialty: Specialty;
  fromSpecialty: Specialty;
  sharedItemKinds: SharedItemKind[];
  expiresAt: Date | null;
};

export type ClinicalResource = {
  type: "clinical";
  patientId: string;
  specialty: Specialty;
  /** El profesional atiende o atendió a este paciente (cita o referencia aceptada). */
  hasCareRelationship: boolean;
  /** Referencias que apuntan a este profesional y paciente. */
  grants: ReferralGrant[];
  /** Si se consulta un elemento concreto, su tipo. */
  itemKind?: SharedItemKind;
};

export type AdminResource = {
  type: "admin";
  area:
    | "operacion"
    | "finanzas"
    | "consultorios"
    | "marketing"
    | "recepcion"
    | "farmacia"
    | "laboratorio"
    | "configuracion";
};

export type PatientResource = {
  type: "patient";
  patientId: string;
  /**
   * `User.id` de quien abrió el expediente. Solo lo necesita
   * `patient:grant-access`; el resto de acciones sobre el paciente no miran
   * quién lo dio de alta.
   */
  registeredById?: string | null;
};

/**
 * El padrón de pacientes, no un paciente concreto: es el recurso sobre el que
 * se decide quién puede abrir un expediente nuevo. Hace falta un tipo aparte
 * porque en el alta todavía no hay `patientId` al que apuntar.
 */
export type PatientRegistryResource = {
  type: "patient-registry";
};

export type Resource =
  | ClinicalResource
  | AdminResource
  | PatientResource
  | PatientRegistryResource;

export type Action =
  | "clinical:read"
  | "clinical:write"
  | "clinical:sign"
  | "clinical:refer"
  | "patient:read"
  | "patient:write"
  | "patient:create"
  | "patient:grant-access"
  | "admin:read"
  | "admin:write";

export type Decision = {
  allowed: boolean;
  /** Motivo legible; se usa para los mensajes de expediente bloqueado. */
  reason?: string;
  /** Si el acceso viene de una referencia, cuál. Dispara el AccessLog. */
  viaReferralId?: string;
  /** El acceso por referencia es siempre de solo lectura. */
  readOnly?: boolean;
};

const ALLOW: Decision = { allowed: true };

function deny(reason: string): Decision {
  return { allowed: false, reason };
}

function isStaffOnly(actor: Actor): boolean {
  return (
    actor.roles.some((r) => ADMIN_ONLY_ROLES.includes(r)) &&
    !actor.professional &&
    !actor.patientId
  );
}

/** Una referencia da acceso si está en estado legible y no ha vencido. */
export function grantIsActive(grant: ReferralGrant, now = new Date()): boolean {
  if (!REFERRAL_READABLE_STATUSES.includes(grant.status)) return false;
  if (grant.expiresAt && grant.expiresAt <= now) return false;
  return true;
}

export function can(
  actor: Actor,
  action: Action,
  resource: Resource,
  now = new Date(),
): Decision {
  // SUPERADMIN administra la plataforma, pero no es una llave maestra clínica.
  const isSuperadmin = actor.roles.includes("SUPERADMIN");

  switch (resource.type) {
    // ------------------------------------------------------------ Clínico
    case "clinical": {
      // Regla 7: los roles administrativos nunca ven contenido clínico.
      if (isStaffOnly(actor) || (isSuperadmin && !actor.professional && !actor.patientId)) {
        return deny("Los roles administrativos no tienen acceso al expediente clínico.");
      }

      // El paciente ve su propio expediente, pero no lo edita ni lo firma.
      if (actor.patientId && actor.patientId === resource.patientId) {
        if (action === "clinical:read" || action === "patient:read") return ALLOW;
        return deny("El paciente no puede modificar su expediente clínico.");
      }

      const pro = actor.professional;
      if (!pro) return deny("Sin acceso al expediente clínico.");

      // Regla 2: acceso completo solo a la propia especialidad y solo si hay
      // relación de atención con el paciente.
      if (pro.specialty === resource.specialty) {
        if (!resource.hasCareRelationship) {
          return deny(
            "No tienes una relación de atención con este paciente. Agenda una cita o recibe una referencia.",
          );
        }
        return ALLOW;
      }

      // Regla 4: Psicología nunca se comparte, bajo ninguna circunstancia.
      if (NEVER_SHAREABLE_SPECIALTIES.includes(resource.specialty)) {
        return deny(
          "Sin acceso. Las notas de Psicología están protegidas y no forman parte de referencias internas.",
        );
      }

      // Regla 3: otra especialidad solo mediante referencia vigente,
      // autorizada por el paciente, de solo lectura y limitada a lo elegido.
      if (action !== "clinical:read") {
        return deny("El acceso por referencia es de solo lectura.");
      }

      const grant = resource.grants.find(
        (g) =>
          g.fromSpecialty === resource.specialty &&
          g.toSpecialty === pro.specialty &&
          (g.toProfessionalId === null || g.toProfessionalId === pro.id) &&
          grantIsActive(g, now) &&
          (resource.itemKind ? g.sharedItemKinds.includes(resource.itemKind) : true),
      );

      if (!grant) {
        return deny(
          `Sin acceso al expediente de ${labelFor(resource.specialty)}. Envía una referencia interna para solicitar la información que necesitas.`,
        );
      }

      return { allowed: true, viaReferralId: grant.id, readOnly: true };
    }

    // ------------------------------------------------------------ Paciente
    case "patient": {
      /*
       * Dar acceso a la app es terminar un alta que quedó a medias, no
       * mantener los datos del paciente, y por eso no sigue la regla de
       * `patient:write`: además de recepción puede hacerlo **quien abrió el
       * expediente**, y solo sobre ese paciente.
       *
       * Sin esto el profesional que da de alta a alguien sin correo no tiene
       * ninguna salida: no puede capturarlo él y tampoco puede entrar al panel
       * de recepción a pedirlo.
       */
      if (action === "patient:grant-access") {
        if (
          actor.roles.includes("RECEPTION") ||
          actor.roles.includes("SUPERADMIN")
        ) {
          return ALLOW;
        }
        if (resource.registeredById && resource.registeredById === actor.id) {
          return ALLOW;
        }
        return deny(
          "Solo recepción o quien abrió el expediente pueden darle acceso a la app.",
        );
      }

      if (actor.patientId === resource.patientId) return ALLOW;
      if (actor.professional) {
        // Datos de filiación: el profesional tratante los necesita.
        if (action === "patient:read") return ALLOW;
        return deny("Solo recepción puede editar los datos del paciente.");
      }
      if (
        actor.roles.includes("RECEPTION") ||
        actor.roles.includes("SUPERADMIN")
      ) {
        return ALLOW;
      }
      if (action === "patient:read" && actor.roles.includes("DIRECTOR")) {
        return ALLOW;
      }
      return deny("Sin acceso a los datos de este paciente.");
    }

    // ------------------------------------------------------- Alta de paciente
    case "patient-registry": {
      if (action !== "patient:create") {
        return deny("Acción no válida sobre el padrón de pacientes.");
      }

      /*
       * Quien atiende y quien recibe: cualquier profesional, sin importar su
       * especialidad, y el mostrador. Abrir un expediente son datos de
       * filiación, no contenido clínico, así que esto no contradice la regla 7
       * —recepción sigue sin poder leer una sola nota.
       *
       * Dirección queda fuera a propósito: su papel es de lectura
       * administrativa y un alta suya no corresponde a ninguna atención real.
       */
      if (actor.professional) return ALLOW;
      if (
        actor.roles.includes("RECEPTION") ||
        actor.roles.includes("SUPERADMIN")
      ) {
        return ALLOW;
      }
      return deny("Solo recepción y el personal clínico dan de alta pacientes.");
    }

    // --------------------------------------------------------- Administración
    case "admin": {
      if (isSuperadmin) return ALLOW;

      const readRoles: Record<AdminResource["area"], Role[]> = {
        operacion: ["DIRECTOR", "RECEPTION", "MARKETING"],
        finanzas: ["DIRECTOR"],
        consultorios: ["DIRECTOR", "RECEPTION"],
        marketing: ["MARKETING", "DIRECTOR"],
        recepcion: ["RECEPTION", "DIRECTOR"],
        farmacia: ["PHARMACY", "DIRECTOR"],
        laboratorio: ["LAB", "DIRECTOR"],
        configuracion: [],
      };
      const writeRoles: Record<AdminResource["area"], Role[]> = {
        operacion: [],
        finanzas: ["DIRECTOR"],
        consultorios: ["RECEPTION", "DIRECTOR"],
        marketing: ["MARKETING"],
        recepcion: ["RECEPTION"],
        farmacia: ["PHARMACY"],
        laboratorio: ["LAB"],
        configuracion: [],
      };

      const allowed =
        action === "admin:write"
          ? writeRoles[resource.area]
          : readRoles[resource.area];

      if (allowed.some((r) => actor.roles.includes(r))) return ALLOW;
      return deny("No tienes permiso para esta sección del panel.");
    }
  }
}

function labelFor(specialty: Specialty): string {
  const labels: Record<Specialty, string> = {
    FISIO: "Fisioterapia",
    NUTRI: "Nutrición",
    PSICO: "Psicología",
    MEDICINA: "Medicina",
    ESPECIALIDADES: "Especialidades",
    LABORATORIO: "Laboratorio",
  };
  return labels[specialty];
}

/** Azúcar: lanza si la decisión es negativa. */
export class ForbiddenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ForbiddenError";
  }
}

export function assertCan(
  actor: Actor,
  action: Action,
  resource: Resource,
  now = new Date(),
): Decision {
  const decision = can(actor, action, resource, now);
  if (!decision.allowed) {
    throw new ForbiddenError(decision.reason ?? "Acción no permitida.");
  }
  return decision;
}

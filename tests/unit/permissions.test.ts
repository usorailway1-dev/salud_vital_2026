import { describe, expect, it } from "vitest";
import {
  can,
  grantIsActive,
  type Actor,
  type ClinicalResource,
  type ReferralGrant,
} from "@/lib/permissions";

/**
 * Reglas de acceso clínico (spec §4.2) y criterio de aceptación §17.8:
 * un fisioterapeuta no puede leer el expediente de Psicología ni el de
 * Nutrición sin una referencia vigente.
 */

const fisio: Actor = {
  id: "u-andres",
  roles: ["PROFESSIONAL"],
  patientId: null,
  professional: { id: "pro-andres", specialty: "FISIO" },
};

const nutri: Actor = {
  id: "u-paula",
  roles: ["PROFESSIONAL"],
  patientId: null,
  professional: { id: "pro-paula", specialty: "NUTRI" },
};

const recepcion: Actor = {
  id: "u-dani",
  roles: ["RECEPTION"],
  patientId: null,
  professional: null,
};

const direccion: Actor = {
  id: "u-bea",
  roles: ["DIRECTOR"],
  patientId: null,
  professional: null,
};

const paciente: Actor = {
  id: "u-mariana",
  roles: ["PATIENT"],
  patientId: "pac-1",
  professional: null,
};

function clinical(
  overrides: Partial<ClinicalResource> = {},
): ClinicalResource {
  return {
    type: "clinical",
    patientId: "pac-1",
    specialty: "FISIO",
    hasCareRelationship: true,
    grants: [],
    ...overrides,
  };
}

function grant(overrides: Partial<ReferralGrant> = {}): ReferralGrant {
  return {
    id: "ref-1",
    status: "ACCEPTED",
    toProfessionalId: "pro-paula",
    toSpecialty: "NUTRI",
    fromSpecialty: "FISIO",
    sharedItemKinds: ["DIAGNOSIS", "PROGRESS_NOTES"],
    expiresAt: new Date(Date.now() + 86_400_000),
    ...overrides,
  };
}

describe("can() · expediente propio", () => {
  it("permite acceso completo a su especialidad cuando hay relación de atención", () => {
    expect(can(fisio, "clinical:read", clinical()).allowed).toBe(true);
    expect(can(fisio, "clinical:write", clinical()).allowed).toBe(true);
    expect(can(fisio, "clinical:sign", clinical()).allowed).toBe(true);
  });

  it("niega si no hay relación de atención con el paciente", () => {
    const decision = can(
      fisio,
      "clinical:read",
      clinical({ hasCareRelationship: false }),
    );
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toMatch(/relación de atención/i);
  });
});

describe("can() · otras especialidades", () => {
  it("niega Nutrición a un fisioterapeuta sin referencia", () => {
    const decision = can(fisio, "clinical:read", clinical({ specialty: "NUTRI" }));
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toContain("Envía una referencia interna");
  });

  it("niega Psicología SIEMPRE, incluso con una referencia que la incluyera", () => {
    const decision = can(
      fisio,
      "clinical:read",
      clinical({
        specialty: "PSICO",
        grants: [
          grant({
            fromSpecialty: "PSICO",
            toSpecialty: "FISIO",
            toProfessionalId: "pro-andres",
          }),
        ],
      }),
    );
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toContain("notas de Psicología están protegidas");
  });

  it("permite lectura con referencia vigente, y solo lectura", () => {
    const resource = clinical({
      specialty: "FISIO",
      grants: [grant()],
    });
    const read = can(nutri, "clinical:read", resource);
    expect(read.allowed).toBe(true);
    expect(read.readOnly).toBe(true);
    expect(read.viaReferralId).toBe("ref-1");

    expect(can(nutri, "clinical:write", resource).allowed).toBe(false);
  });

  it("niega si la referencia venció", () => {
    const resource = clinical({
      specialty: "FISIO",
      grants: [grant({ expiresAt: new Date(Date.now() - 1000) })],
    });
    expect(can(nutri, "clinical:read", resource).allowed).toBe(false);
  });

  it("niega si la referencia fue revocada o aún espera al paciente", () => {
    for (const status of ["REVOKED", "AWAITING_PATIENT", "DECLINED", "EXPIRED"] as const) {
      const resource = clinical({
        specialty: "FISIO",
        grants: [grant({ status })],
      });
      expect(can(nutri, "clinical:read", resource).allowed).toBe(false);
    }
  });

  it("limita el acceso a los elementos elegidos en la referencia", () => {
    const resource = clinical({
      specialty: "FISIO",
      grants: [grant({ sharedItemKinds: ["DIAGNOSIS"] })],
    });
    expect(
      can(nutri, "clinical:read", { ...resource, itemKind: "DIAGNOSIS" }).allowed,
    ).toBe(true);
    expect(
      can(nutri, "clinical:read", { ...resource, itemKind: "PHOTOS" }).allowed,
    ).toBe(false);
  });

  it("niega si la referencia apunta a otro profesional de la misma área", () => {
    const resource = clinical({
      specialty: "FISIO",
      grants: [grant({ toProfessionalId: "pro-diego" })],
    });
    expect(can(nutri, "clinical:read", resource).allowed).toBe(false);
  });
});

describe("can() · roles administrativos (regla 7)", () => {
  it("recepción y dirección nunca ven contenido clínico", () => {
    for (const actor of [recepcion, direccion]) {
      const decision = can(actor, "clinical:read", clinical());
      expect(decision.allowed).toBe(false);
      expect(decision.reason).toMatch(/administrativos/i);
    }
  });

  it("dirección ve finanzas; recepción no", () => {
    expect(
      can(direccion, "admin:read", { type: "admin", area: "finanzas" }).allowed,
    ).toBe(true);
    expect(
      can(recepcion, "admin:read", { type: "admin", area: "finanzas" }).allowed,
    ).toBe(false);
  });

  it("solo SUPERADMIN entra a configuración", () => {
    expect(
      can(direccion, "admin:read", { type: "admin", area: "configuracion" })
        .allowed,
    ).toBe(false);
    expect(
      can(
        { ...direccion, roles: ["SUPERADMIN"] },
        "admin:read",
        { type: "admin", area: "configuracion" },
      ).allowed,
    ).toBe(true);
  });
});

describe("can() · paciente", () => {
  it("lee su expediente pero no lo modifica", () => {
    expect(can(paciente, "clinical:read", clinical()).allowed).toBe(true);
    expect(can(paciente, "clinical:write", clinical()).allowed).toBe(false);
  });

  it("no lee el expediente de otro paciente", () => {
    expect(
      can(paciente, "clinical:read", clinical({ patientId: "pac-2" })).allowed,
    ).toBe(false);
  });
});

/**
 * Alta de pacientes en mostrador: la decide el padrón, no un paciente
 * concreto, porque en ese momento todavía no existe ninguno.
 */
describe("can() · alta de pacientes", () => {
  const padron = { type: "patient-registry" } as const;

  it("la hace recepción y cualquier profesional, sea cual sea su área", () => {
    expect(can(recepcion, "patient:create", padron).allowed).toBe(true);
    expect(can(fisio, "patient:create", padron).allowed).toBe(true);
    expect(can(nutri, "patient:create", padron).allowed).toBe(true);
  });

  it("no la hacen dirección ni los demás roles de mostrador", () => {
    expect(can(direccion, "patient:create", padron).allowed).toBe(false);
    for (const role of ["MARKETING", "PHARMACY", "LAB"] as const) {
      expect(
        can({ ...direccion, roles: [role] }, "patient:create", padron).allowed,
      ).toBe(false);
    }
  });

  it("no la hace un paciente", () => {
    expect(can(paciente, "patient:create", padron).allowed).toBe(false);
  });

  /*
   * Abrir el expediente y mantenerlo después son permisos distintos: el
   * profesional da de alta al que tiene enfrente, pero los datos de filiación
   * los sostiene recepción.
   */
  it("editar los datos del paciente sigue siendo de recepción", () => {
    const datos = { type: "patient", patientId: "pac-1" } as const;
    expect(can(recepcion, "patient:write", datos).allowed).toBe(true);
    expect(can(fisio, "patient:write", datos).allowed).toBe(false);
    expect(can(fisio, "patient:read", datos).allowed).toBe(true);
  });
});

/**
 * Dar acceso a la app es terminar un alta que quedó a medias. Si solo lo
 * pudiera hacer recepción, el profesional que da de alta a alguien sin correo
 * se quedaría sin salida: no puede capturarlo él y tampoco entra al panel.
 */
describe("can() · dar acceso a la app", () => {
  const expediente = (registeredById: string | null) =>
    ({ type: "patient", patientId: "pac-9", registeredById }) as const;

  it("lo hace recepción con cualquier expediente", () => {
    expect(
      can(recepcion, "patient:grant-access", expediente(null)).allowed,
    ).toBe(true);
  });

  it("lo hace quien abrió el expediente", () => {
    expect(
      can(fisio, "patient:grant-access", expediente(fisio.id)).allowed,
    ).toBe(true);
  });

  it("no lo hace un profesional sobre un expediente que no abrió", () => {
    expect(
      can(fisio, "patient:grant-access", expediente(nutri.id)).allowed,
    ).toBe(false);
    expect(
      can(fisio, "patient:grant-access", expediente(null)).allowed,
    ).toBe(false);
  });

  /*
   * Dirección no figura nunca como autora de un alta —`patient:create` se lo
   * niega—, así que lo que hay que comprobar es que tampoco se cuele por la
   * puerta de recepción.
   */
  it("no lo hace dirección", () => {
    expect(
      can(direccion, "patient:grant-access", expediente(null)).allowed,
    ).toBe(false);
    expect(
      can(direccion, "patient:grant-access", expediente("u-dani")).allowed,
    ).toBe(false);
  });

  /* El paciente tiene paso libre sobre su propio recurso para todo lo demás;
   * esta acción se decide antes, o se daría acceso a sí mismo. */
  it("no lo hace el propio paciente", () => {
    expect(
      can(paciente, "patient:grant-access", {
        type: "patient",
        patientId: "pac-1",
        registeredById: null,
      }).allowed,
    ).toBe(false);
  });
});

describe("grantIsActive", () => {
  it("acepta 'hasta el alta' (sin fecha de vencimiento)", () => {
    expect(grantIsActive(grant({ expiresAt: null }))).toBe(true);
  });
});

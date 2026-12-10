import { describe, expect, it } from "vitest";
import {
  faltaParaEntrar,
  homePathFor,
  SIN_ACCESO,
  type LandingUser,
} from "@/lib/landing";
import type { Role } from "@/lib/enums";

/**
 * A dónde entra cada quien (spec §2).
 *
 * Esto se prueba porque equivocarse aquí no da un error visible: da un ciclo
 * de redirecciones. `/` manda al usuario a su entrada y cada entrada devuelve
 * a `/` a quien no cumple sus requisitos, así que prometer un destino que la
 * pantalla va a rechazar deja la sesión rebotando hasta que el navegador
 * corta con ERR_TOO_MANY_REDIRECTS —sin poder siquiera cerrar sesión, porque
 * `/login` también echa a quien ya tiene una.
 */

function usuario(parcial: Partial<LandingUser> & { roles: Role[] }): LandingUser {
  return { patientId: null, professional: null, ...parcial };
}

const FICHA = { id: "pro-1" };

describe("homePathFor", () => {
  it("manda al paciente con expediente a su app", () => {
    expect(
      homePathFor(usuario({ roles: ["PATIENT"], patientId: "pac-1" })),
    ).toBe("/app");
  });

  it("manda al profesional con ficha a su portal", () => {
    expect(
      homePathFor(usuario({ roles: ["PROFESSIONAL"], professional: FICHA })),
    ).toBe("/pro");
  });

  /**
   * El caso que rompía: el usuario nace con el rol cuando administración lo
   * da de alta en Personal, y la ficha se crea en un segundo paso. Entre uno
   * y otro, la cuenta existe y puede iniciar sesión.
   */
  it("no manda al portal al profesional que todavía no tiene ficha", () => {
    expect(homePathFor(usuario({ roles: ["PROFESSIONAL"] }))).toBeNull();
  });

  it("no manda a la app al paciente sin expediente", () => {
    expect(homePathFor(usuario({ roles: ["PATIENT"] }))).toBeNull();
  });

  it("deja entrar por el panel a quien además tiene un rol de mostrador", () => {
    expect(
      homePathFor(usuario({ roles: ["PROFESSIONAL", "RECEPTION"] })),
    ).toBe("/admin/recepcion");
  });

  it("respeta el orden del menú cuando hay varios roles administrativos", () => {
    expect(homePathFor(usuario({ roles: ["LAB", "RECEPTION"] }))).toBe(
      "/admin/recepcion",
    );
  });

  it("devuelve null cuando la cuenta no tiene ningún rol", () => {
    expect(homePathFor(usuario({ roles: [] }))).toBeNull();
  });

  /**
   * Ninguna entrada puede devolver a `/`: ahí es donde se cierra el ciclo.
   * Si un destino deja de ser abrible, lo que corresponde es `null`.
   */
  it("nunca devuelve la raíz como destino", () => {
    const casos: Role[][] = [
      ["PATIENT"],
      ["PROFESSIONAL"],
      ["RECEPTION"],
      ["PHARMACY"],
      ["LAB"],
      ["MARKETING"],
      ["DIRECTOR"],
      ["SUPERADMIN"],
      [],
    ];
    for (const roles of casos) {
      expect(homePathFor(usuario({ roles }))).not.toBe("/");
    }
  });
});

describe("faltaParaEntrar", () => {
  it("calla cuando la cuenta sí tiene a dónde entrar", () => {
    expect(
      faltaParaEntrar(usuario({ roles: ["PROFESSIONAL"], professional: FICHA })),
    ).toBeNull();
  });

  it("al profesional sin ficha le dice que es la ficha lo que falta", () => {
    expect(faltaParaEntrar(usuario({ roles: ["PROFESSIONAL"] }))).toContain(
      "ficha",
    );
  });

  it("al paciente sin expediente le dice que es el expediente", () => {
    expect(faltaParaEntrar(usuario({ roles: ["PATIENT"] }))).toContain(
      "expediente",
    );
  });

  it("tiene algo que decir aunque la cuenta no tenga rol", () => {
    expect(faltaParaEntrar(usuario({ roles: [] }))).toBeTruthy();
  });
});

describe("SIN_ACCESO", () => {
  it("es una ruta propia y no la raíz", () => {
    expect(SIN_ACCESO).toBe("/sin-acceso");
  });
});

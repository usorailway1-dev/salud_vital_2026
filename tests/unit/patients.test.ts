import { describe, expect, it } from "vitest";
import {
  appAccessOf,
  displayEmail,
  folioNumber,
  isPlaceholderEmail,
  nextFolio,
  normalizeForSearch,
  placeholderEmail,
} from "@/lib/patients";

/**
 * Reglas del alta de pacientes (spec §5, §9.5).
 */

describe("nextFolio", () => {
  it("arranca en PAC-00500 cuando no hay ningún paciente", () => {
    expect(nextFolio(null)).toBe("PAC-00500");
    expect(nextFolio(undefined)).toBe("PAC-00500");
  });

  it("continúa a partir del folio más alto", () => {
    expect(nextFolio("PAC-00482")).toBe("PAC-00483");
    expect(nextFolio("PAC-00999")).toBe("PAC-01000");
  });

  /**
   * El caso que rompía el cálculo anterior (`500 + total de pacientes`): al
   * dar de baja un expediente el total retrocede y el siguiente alta reclama
   * un folio ya emitido. Partir del máximo no retrocede nunca.
   */
  it("no reutiliza un folio aunque se haya borrado un expediente", () => {
    const maximo = "PAC-00512";
    expect(nextFolio(maximo)).toBe("PAC-00513");
  });

  it("no se atraganta con un folio mal formado", () => {
    expect(nextFolio("sin-folio")).toBe("PAC-00500");
    expect(nextFolio("")).toBe("PAC-00500");
  });

  it("tolera minúsculas y espacios", () => {
    expect(nextFolio("  pac-00120 ")).toBe("PAC-00121");
  });
});

describe("folioNumber", () => {
  it("extrae el número o devuelve null", () => {
    expect(folioNumber("PAC-00482")).toBe(482);
    expect(folioNumber("PAC-X")).toBeNull();
    expect(folioNumber(null)).toBeNull();
  });
});

describe("correo de relleno", () => {
  it("lo deriva del folio y lo reconoce después", () => {
    const email = placeholderEmail("PAC-00512");
    expect(email).toBe("pac-00512@sin-correo.saludvital.local");
    expect(isPlaceholderEmail(email)).toBe(true);
  });

  it("no confunde un correo real con uno de relleno", () => {
    expect(isPlaceholderEmail("mariana@example.com")).toBe(false);
    expect(isPlaceholderEmail("MARIANA@EXAMPLE.COM")).toBe(false);
  });

  /**
   * Enseñar el relleno haría que alguien intentara escribirle ahí, así que
   * toda pantalla pasa por `displayEmail`.
   */
  it("no se muestra al usuario", () => {
    expect(displayEmail(placeholderEmail("PAC-00512"))).toBeNull();
    expect(displayEmail("mariana@example.com")).toBe("mariana@example.com");
  });
});

describe("appAccessOf", () => {
  it("distingue las tres situaciones de una cuenta", () => {
    expect(appAccessOf({ email: "a@b.com", active: true })).toBe("ACTIVE");
    expect(appAccessOf({ email: "a@b.com", active: false })).toBe("DISABLED");
    expect(
      appAccessOf({ email: placeholderEmail("PAC-00512"), active: false }),
    ).toBe("NO_EMAIL");
  });
});

describe("normalizeForSearch", () => {
  it("iguala acentos, mayúsculas y espacios de más", () => {
    expect(normalizeForSearch("  Mariana   LÓPEZ Herrera ")).toBe(
      "mariana lopez herrera",
    );
    expect(normalizeForSearch("Muñoz")).toBe("munoz");
  });

  it("hace comparables dos escrituras del mismo nombre", () => {
    expect(normalizeForSearch("José Ángel Ruíz")).toBe(
      normalizeForSearch("jose angel ruiz"),
    );
  });
});

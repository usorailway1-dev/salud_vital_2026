import { describe, expect, it } from "vitest";
import {
  coerceSetting,
  defaultSettings,
  fieldFor,
  SETTING_FIELDS,
} from "@/lib/settings";
import { cancellationNotice, resolveCancellation } from "@/lib/policies";

/**
 * Políticas configurables (spec §9.8) y su efecto sobre lo que el paciente
 * lee y recibe al cancelar.
 */

describe("defaultSettings", () => {
  it("toma la política del entorno como valor inicial", () => {
    expect(
      defaultSettings({ CANCELLATION_LATE_POLICY: "PARTIAL_CREDIT" })
        .lateCancellationPolicy,
    ).toBe("PARTIAL_CREDIT");
  });

  it("ignora un valor de entorno que no existe", () => {
    expect(
      defaultSettings({ CANCELLATION_LATE_POLICY: "LO_QUE_SEA" })
        .lateCancellationPolicy,
    ).toBe("NO_CREDIT");
  });

  it("sin entorno, usa los valores documentados", () => {
    const settings = defaultSettings();
    expect(settings.cancellationWindowHours).toBe(24);
    expect(settings.homeDeliveryFee).toBe(49);
    expect(settings.prescriptionValidDays).toBe(30);
  });
});

describe("coerceSetting", () => {
  it("acepta un número dentro del rango", () => {
    expect(coerceSetting("cancellationWindowHours", "48")).toBe(48);
  });

  it("rechaza lo que se sale del rango que anuncia el panel", () => {
    const campo = fieldFor("cancellationWindowHours");
    expect(campo?.kind).toBe("number");
    expect(coerceSetting("cancellationWindowHours", 900)).toBeNull();
    expect(coerceSetting("cancellationWindowHours", 0)).toBeNull();
  });

  it("rechaza decimales y texto", () => {
    expect(coerceSetting("prescriptionValidDays", 7.5)).toBeNull();
    expect(coerceSetting("prescriptionValidDays", "pronto")).toBeNull();
  });

  it("solo deja las opciones declaradas", () => {
    expect(coerceSetting("lateCancellationPolicy", "FULL_CREDIT")).toBe("FULL_CREDIT");
    expect(coerceSetting("lateCancellationPolicy", "REGALAR_TODO")).toBeNull();
  });

  it("todo campo declarado se puede normalizar con su propio valor por defecto", () => {
    const settings = defaultSettings();
    for (const field of SETTING_FIELDS) {
      expect(coerceSetting(field.key, settings[field.key])).not.toBeNull();
    }
  });
});

describe("la ventana configurada manda sobre la de 24 h", () => {
  const NOW = new Date("2026-06-15T10:00:00.000Z");
  const enHoras = (h: number) => new Date(NOW.getTime() + h * 3_600_000);

  it("con una ventana de 48 h, cancelar a 30 h ya es tarde", () => {
    const outcome = resolveCancellation({
      startsAt: enHoras(30),
      paidAmount: 649,
      now: NOW,
      policy: "NO_CREDIT",
      windowHours: 48,
    });
    expect(outcome.early).toBe(false);
    expect(outcome.creditAmount).toBe(0);
    // El mensaje cita la ventana real, no un "24 h" fijo.
    expect(outcome.message).toContain("48 h");
  });

  it("con la ventana por defecto, cancelar a 30 h sigue siendo a tiempo", () => {
    const outcome = resolveCancellation({
      startsAt: enHoras(30),
      paidAmount: 649,
      now: NOW,
      policy: "NO_CREDIT",
    });
    expect(outcome.early).toBe(true);
    expect(outcome.creditAmount).toBe(649);
  });

  it("el porcentaje parcial configurado es el que se abona", () => {
    const outcome = resolveCancellation({
      startsAt: enHoras(2),
      paidAmount: 600,
      now: NOW,
      policy: "PARTIAL_CREDIT",
      partialRate: 0.3,
    });
    expect(outcome.creditAmount).toBe(180);
    expect(outcome.message).toContain("30 %");
  });
});

describe("cancellationNotice", () => {
  it("le dice al paciente la ventana vigente, no una fija", () => {
    const texto = cancellationNotice({
      windowHours: 48,
      policy: "NO_CREDIT",
      partialRate: 0.5,
    });
    expect(texto).toContain("más de 48 horas");
    expect(texto).toContain("no se genera saldo a favor");
    expect(texto).not.toContain("24");
  });

  it("cambia de final según la política", () => {
    const base = { windowHours: 24, partialRate: 0.5 } as const;
    expect(
      cancellationNotice({ ...base, policy: "FULL_CREDIT" }),
    ).toContain("saldo completo");
    expect(
      cancellationNotice({ ...base, policy: "PARTIAL_CREDIT" }),
    ).toContain("50 %");
  });
});

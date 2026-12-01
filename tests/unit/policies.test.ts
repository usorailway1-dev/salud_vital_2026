import { describe, expect, it } from "vitest";
import {
  CANCELLATION_WINDOW_HOURS,
  hoursUntil,
  isEarlyCancellation,
  prescriptionValidUntil,
  referralExpiry,
  resolveCancellation,
} from "@/lib/policies";

/** Políticas de negocio (spec §6.1, §6.2, §18). */

const NOW = new Date("2026-11-25T12:00:00.000Z");

function inHours(h: number): Date {
  return new Date(NOW.getTime() + h * 3_600_000);
}

describe("ventana de cancelación", () => {
  it("son 24 horas", () => {
    expect(CANCELLATION_WINDOW_HOURS).toBe(24);
  });

  it("clasifica bien los bordes", () => {
    expect(isEarlyCancellation(inHours(25), NOW)).toBe(true);
    expect(isEarlyCancellation(inHours(24), NOW)).toBe(true);
    expect(isEarlyCancellation(inHours(23.9), NOW)).toBe(false);
  });

  it("hoursUntil es negativo para citas pasadas", () => {
    expect(hoursUntil(inHours(-3), NOW)).toBeCloseTo(-3);
  });
});

describe("resolveCancellation", () => {
  it("con más de 24 h y pago en línea, el monto queda como saldo a favor", () => {
    const outcome = resolveCancellation({
      startsAt: inHours(48),
      paidAmount: 650,
      now: NOW,
    });
    expect(outcome.early).toBe(true);
    expect(outcome.creditAmount).toBe(650);
    expect(outcome.message).toContain("saldo a favor");
  });

  it("sin pago no genera saldo, aunque sea con anticipación", () => {
    const outcome = resolveCancellation({
      startsAt: inHours(48),
      paidAmount: 0,
      now: NOW,
    });
    expect(outcome.creditAmount).toBe(0);
    expect(outcome.message).toBe("Cita cancelada. Te avisamos por correo.");
  });

  it("con menos de 24 h aplica la política por defecto: sin saldo", () => {
    const outcome = resolveCancellation({
      startsAt: inHours(3),
      paidAmount: 650,
      now: NOW,
      policy: "NO_CREDIT",
    });
    expect(outcome.early).toBe(false);
    expect(outcome.creditAmount).toBe(0);
    expect(outcome.message).toContain("menos de 24 h");
  });

  it("respeta la política FULL_CREDIT", () => {
    expect(
      resolveCancellation({
        startsAt: inHours(3),
        paidAmount: 650,
        now: NOW,
        policy: "FULL_CREDIT",
      }).creditAmount,
    ).toBe(650);
  });

  it("respeta la política PARTIAL_CREDIT (mitad, redondeada)", () => {
    expect(
      resolveCancellation({
        startsAt: inHours(3),
        paidAmount: 649,
        now: NOW,
        policy: "PARTIAL_CREDIT",
      }).creditAmount,
    ).toBe(325);
  });
});

describe("vigencias", () => {
  it("la referencia de 30 y 90 días vence cuando toca", () => {
    expect(referralExpiry("30D", NOW)?.toISOString()).toBe(
      new Date(NOW.getTime() + 30 * 86_400_000).toISOString(),
    );
    expect(referralExpiry("90D", NOW)?.toISOString()).toBe(
      new Date(NOW.getTime() + 90 * 86_400_000).toISOString(),
    );
  });

  it("'hasta el alta' no tiene fecha de vencimiento", () => {
    expect(referralExpiry("UNTIL_DISCHARGE", NOW)).toBeNull();
  });

  it("la receta vale 30 días", () => {
    expect(prescriptionValidUntil(NOW).toISOString()).toBe(
      new Date(NOW.getTime() + 30 * 86_400_000).toISOString(),
    );
  });
});

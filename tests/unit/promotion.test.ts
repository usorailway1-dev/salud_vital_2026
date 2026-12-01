import { describe, expect, it } from "vitest";
import {
  clickThroughRate,
  isPromotionColor,
  isPromotionTarget,
  promotionStatusFor,
  rolledPromotionStatus,
} from "@/lib/promotion";

/**
 * Máquina de estados de una promoción (spec §9.4) y las listas cerradas que
 * protegen el banner del paciente.
 */

const HOY = new Date("2026-06-15T18:00:00.000Z");
const antes = (dias: number) =>
  new Date(HOY.getTime() - dias * 86_400_000);
const despues = (dias: number) =>
  new Date(HOY.getTime() + dias * 86_400_000);

describe("promotionStatusFor", () => {
  it("publica lo que está dentro de vigencia y encendido", () => {
    expect(
      promotionStatusFor(
        { startsAt: antes(2), endsAt: despues(10), enabled: true },
        HOY,
      ),
    ).toBe("PUBLISHED");
  });

  it("deja programada la que todavía no empieza", () => {
    expect(
      promotionStatusFor(
        { startsAt: despues(3), endsAt: despues(20), enabled: true },
        HOY,
      ),
    ).toBe("SCHEDULED");
  });

  it("pausa la que tiene el switch apagado", () => {
    expect(
      promotionStatusFor(
        { startsAt: antes(2), endsAt: despues(10), enabled: false },
        HOY,
      ),
    ).toBe("PAUSED");
  });

  it("una promoción terminada se lee Finalizada aunque además esté pausada", () => {
    expect(
      promotionStatusFor(
        { startsAt: antes(40), endsAt: antes(1), enabled: false },
        HOY,
      ),
    ).toBe("ENDED");
  });
});

describe("rolledPromotionStatus", () => {
  it("un borrador no se publica solo al llegar su fecha", () => {
    expect(
      rolledPromotionStatus(
        "DRAFT",
        { startsAt: antes(1), endsAt: despues(10), enabled: true },
        HOY,
      ),
    ).toBe("DRAFT");
  });

  it("una finalizada revive si le extienden la vigencia", () => {
    expect(
      rolledPromotionStatus(
        "ENDED",
        { startsAt: antes(40), endsAt: despues(5), enabled: true },
        HOY,
      ),
    ).toBe("PUBLISHED");
  });

  it("reanudar una pausada la devuelve a programada si aún no empieza", () => {
    expect(
      rolledPromotionStatus(
        "PAUSED",
        { startsAt: despues(2), endsAt: despues(20), enabled: true },
        HOY,
      ),
    ).toBe("SCHEDULED");
  });
});

describe("listas cerradas", () => {
  it("acepta un destino de la app y rechaza cualquier otro", () => {
    expect(isPromotionTarget("/app/farmacia")).toBe(true);
    expect(isPromotionTarget("https://example.com")).toBe(false);
    expect(isPromotionTarget("/admin/finanzas")).toBe(false);
  });

  it("solo deja los cuatro colores de la paleta", () => {
    expect(isPromotionColor("#0E3B52")).toBe(true);
    expect(isPromotionColor("#FF0000")).toBe(false);
  });
});

describe("clickThroughRate", () => {
  it("no inventa una tasa cuando nadie la ha visto", () => {
    expect(clickThroughRate(0, 0)).toBeNull();
  });

  it("calcula clics entre vistas", () => {
    expect(clickThroughRate(200, 50)).toBe(25);
  });
});

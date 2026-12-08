import { describe, expect, it } from "vitest";
import {
  doseChips,
  doseLine,
  doseParts,
  isDurationLike,
  restLabel,
} from "@/lib/exercise-dose";

/**
 * La dosis que lee el paciente, en la app y en la hoja impresa.
 *
 * Los casos vienen de la semilla real: es ahí donde el descanso trae texto
 * que no es una duración.
 */

describe("restLabel", () => {
  it("antepone «Descanso» solo a las duraciones", () => {
    expect(restLabel("45 s")).toBe("Descanso 45 s");
    expect(restLabel("30 seg")).toBe("Descanso 30 seg");
  });

  /** El fallo que apareció en el PDF: "descanso Sin descanso". */
  it("deja la nota tal cual cuando no es una duración", () => {
    expect(restLabel("Sin descanso")).toBe("Sin descanso");
    expect(restLabel("Ritmo lento")).toBe("Ritmo lento");
  });

  it("se calla cuando no hay descanso", () => {
    expect(restLabel(null)).toBeNull();
    expect(restLabel("   ")).toBeNull();
  });
});

describe("doseLine", () => {
  it("arma la línea completa sin huecos", () => {
    expect(
      doseLine({
        sets: 3,
        repsOrTime: "12 reps",
        rest: "45 s",
        rhythm: null,
        side: "Por lado",
      }),
    ).toBe("3 series · 12 reps · Descanso 45 s · Por lado");
  });

  it("dice «serie» en singular", () => {
    expect(doseLine({ sets: 1, repsOrTime: "30 s" })).toBe("1 serie · 30 s");
  });

  it("omite lo que no viene", () => {
    expect(doseLine({ sets: 2, repsOrTime: "10 reps", rest: null })).toBe(
      "2 series · 10 reps",
    );
  });

  /**
   * Hay fichas con el ritmo escrito dos veces, en el descanso y en su campo.
   * Sin deduplicar, la hoja decía "Ritmo lento · Lento".
   */
  it("no repite el ritmo cuando viene duplicado", () => {
    expect(
      doseLine({
        sets: 2,
        repsOrTime: "10 reps",
        rest: "Ritmo lento",
        rhythm: "Lento",
      }),
    ).toBe("2 series · 10 reps · Ritmo lento");
  });

  it("sí conserva dos matices distintos", () => {
    expect(
      doseParts({
        sets: 3,
        repsOrTime: "30 s",
        rest: "Sin descanso",
        side: "Por pierna",
      }),
    ).toEqual(["3 series", "30 s", "Sin descanso", "Por pierna"]);
  });
});

describe("doseChips", () => {
  /**
   * La fila del móvil son tres chips contados; el ritmo y el lado se quedan
   * para la hoja impresa y para el detalle del ejercicio.
   */
  it("deja fuera el ritmo y el lado", () => {
    expect(
      doseChips({
        sets: 3,
        repsOrTime: "10 reps por lado",
        rest: "30 s",
        side: "Alterno",
      }),
    ).toEqual(["3 series", "10 reps por lado", "Descanso 30 s"]);
  });

  it("omite el descanso cuando no viene", () => {
    expect(doseChips({ sets: 2, repsOrTime: "15 reps" })).toEqual([
      "2 series",
      "15 reps",
    ]);
  });
});

describe("isDurationLike", () => {
  it("reconoce lo que empieza por número", () => {
    expect(isDurationLike("45 s")).toBe(true);
    expect(isDurationLike(" 2 min ")).toBe(true);
    expect(isDurationLike("Sin descanso")).toBe(false);
  });
});

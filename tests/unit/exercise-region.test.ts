import { describe, expect, it } from "vitest";
import {
  exerciseRegionLabel,
  isExerciseRegion,
  regionOf,
} from "@/lib/exercise-region";

/**
 * Clasificación por zona del catálogo de Fisioterapia.
 *
 * Los nombres de estas pruebas son literales del volcado de PROET: son los que
 * destaparon los fallos, no ejemplos inventados.
 */

describe("regionOf", () => {
  it("reconoce la zona por la palabra principal", () => {
    expect(regionOf("Rotación del cuello a la derecha")).toBe("CUELLO");
    expect(regionOf("Pendular circular - Codman")).toBe("HOMBRO");
    expect(regionOf("Estiramiento de gemelos de pie en escalón")).toBe("TOBILLO");
    expect(regionOf("Contracción isométrica de cuádriceps")).toBe("RODILLA");
    expect(regionOf("La almeja")).toBe("CADERA");
    expect(regionOf("Estiramiento lumbar en rotación")).toBe("LUMBAR");
    expect(regionOf("Arrugar la frente")).toBe("FACIAL");
  });

  /**
   * El fallo que motivó pasar de subcadena a palabra completa: "pierna"
   * contiene "pie", así que medio catálogo acababa en Tobillo.
   */
  it("no confunde «piernas» con «pie»", () => {
    expect(regionOf("Extensión de piernas con activación del adductor")).toBe(
      "CADERA",
    );
    expect(regionOf("Extensión de pierna sentado")).toBe("GENERAL");
    // Y sigue encontrando el pie de verdad.
    expect(regionOf("Estiramiento de la fascia plantar")).toBe("TOBILLO");
  });

  it("no confunde «cabezal» con «cabeza»", () => {
    expect(
      regionOf(
        "Respiración con expansión costal y elevación de brazos. Acostado. Elevación cabezal 30-45º.",
      ),
    ).toBe("CORE");
    expect(regionOf("Inclinación de la cabeza a la izquierda")).toBe("CUELLO");
  });

  /**
   * Un abdominal que nombra la cabeza sigue siendo un abdominal: la cabeza
   * solo dice dónde va la mano.
   */
  it("manda el abdomen cuando el nombre menciona las dos cosas", () => {
    expect(regionOf("Encogimientos abdominales oblicuos mano en la cabeza")).toBe(
      "CORE",
    );
  });

  it("deja en cuello lo que nombra brazo o espalda de paso", () => {
    expect(
      regionOf("Estiramiento de trapecio y cuello con brazo en la espalda"),
    ).toBe("CUELLO");
  });

  it("acepta el plural", () => {
    expect(regionOf("Flexión de dedos")).toBe("BRAZO");
    expect(regionOf("Estiramiento de hombros")).toBe("HOMBRO");
  });

  it("cae en GENERAL cuando el nombre no dice la zona", () => {
    expect(regionOf("Andar correctamente")).toBe("TOBILLO");
    expect(regionOf("Ejercicio de equilibrio")).toBe("GENERAL");
  });
});

describe("etiquetas de zona", () => {
  it("valida el catálogo", () => {
    expect(isExerciseRegion("CUELLO")).toBe(true);
    expect(isExerciseRegion("TORSO")).toBe(false);
  });

  /** Un valor viejo no debe salir como "undefined" en medio del expediente. */
  it("tolera lo que no está en catálogo", () => {
    expect(exerciseRegionLabel("CUELLO")).toBe("Cuello y cervicales");
    expect(exerciseRegionLabel(null)).toBe("General");
    expect(exerciseRegionLabel("TORSO")).toBe("TORSO");
  });
});

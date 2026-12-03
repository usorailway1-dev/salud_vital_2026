import { describe, expect, it } from "vitest";
import {
  extensionFor,
  isLabDocumentMime,
  labDocumentFilename,
  labDocumentKindLabel,
  labDocumentTitle,
  patientCanSeeLabDocument,
} from "@/lib/lab-documents";
import { fileSize } from "@/lib/format";

/**
 * Archivos que el laboratorio adjunta a un estudio (spec §9.6, §7.10).
 */

describe("patientCanSeeLabDocument", () => {
  it("muestra el archivo del estudio publicado y marcado como visible", () => {
    expect(
      patientCanSeeLabDocument({ stage: "READY", visibleToPatient: true }),
    ).toBe(true);
  });

  it("esconde el archivo marcado como interno aunque el estudio esté listo", () => {
    expect(
      patientCanSeeLabDocument({ stage: "READY", visibleToPatient: false }),
    ).toBe(false);
  });

  /**
   * La condición que de verdad protege al paciente: el laboratorio adjunta el
   * informe mientras captura, con la casilla de visible encendida por defecto,
   * y nadie lo ha validado todavía.
   */
  it("esconde el borrador de un estudio que aún no se valida", () => {
    for (const stage of ["SAMPLE", "ANALYSIS", "VALIDATION"] as const) {
      expect(
        patientCanSeeLabDocument({ stage, visibleToPatient: true }),
      ).toBe(false);
    }
  });
});

describe("labDocumentTitle", () => {
  it("quita la extensión y deja el nombre legible", () => {
    expect(labDocumentTitle("Quimica sanguinea.pdf")).toBe("Quimica sanguinea");
  });

  it("descarta la ruta que mandan algunos navegadores", () => {
    expect(labDocumentTitle("C:\\Users\\lab\\informe final.pdf")).toBe(
      "informe final",
    );
  });

  it("convierte los guiones bajos en espacios", () => {
    expect(labDocumentTitle("informe_tiroideo_2026.pdf")).toBe(
      "informe tiroideo 2026",
    );
  });

  it("usa el respaldo cuando el nombre no deja nada", () => {
    expect(labDocumentTitle(".pdf", "Biometría")).toBe("Biometría");
  });
});

describe("labDocumentFilename", () => {
  /**
   * El nombre viaja en `Content-Disposition`, que es un encabezado HTTP: una
   * "í" ahí llega como bytes sueltos y cada navegador la interpreta distinto.
   */
  it("deja solo ASCII y la extensión del tipo", () => {
    expect(labDocumentFilename("Informe de Química sanguínea", "application/pdf")).toBe(
      "Informe-de-Quimica-sanguinea.pdf",
    );
  });

  it("usa la extensión que corresponde a una imagen", () => {
    expect(labDocumentFilename("Placa de tórax", "image/jpeg")).toBe(
      "Placa-de-torax.jpg",
    );
  });

  it("no se queda sin nombre si el título era puro símbolo", () => {
    expect(labDocumentFilename("¿¡—!?", "application/pdf")).toBe(
      "documento.pdf",
    );
  });
});

describe("tipos aceptados", () => {
  it("acepta PDF e imágenes y rechaza lo demás", () => {
    expect(isLabDocumentMime("application/pdf")).toBe(true);
    expect(isLabDocumentMime("image/png")).toBe(true);
    expect(isLabDocumentMime("video/mp4")).toBe(false);
    expect(isLabDocumentMime("text/html")).toBe(false);
  });

  it("etiqueta el tipo tal como se lee en la tarjeta", () => {
    expect(labDocumentKindLabel("application/pdf")).toBe("PDF");
    expect(labDocumentKindLabel("image/webp")).toBe("Imagen");
  });

  it("traduce el tipo a una extensión conocida", () => {
    expect(extensionFor("image/webp")).toBe("webp");
    expect(extensionFor("application/octet-stream")).toBe("bin");
  });
});

describe("fileSize", () => {
  it("nunca muestra 0 KB para un archivo que sí existe", () => {
    expect(fileSize(300)).toBe("1 KB");
  });

  it("redondea los kilobytes y pasa a MB cuando toca", () => {
    expect(fileSize(840 * 1024)).toBe("840 KB");
    expect(fileSize(2.4 * 1024 * 1024)).toBe("2.4 MB");
  });

  it("no inventa tamaños para un archivo vacío", () => {
    expect(fileSize(0)).toBe("0 KB");
  });
});

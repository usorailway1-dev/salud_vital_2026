import type { LabFlag } from "@/lib/enums";

/**
 * Deducción de la bandera Normal / Alto / Bajo a partir del rango de
 * referencia (spec §9.7).
 *
 * Lo comparten tres sitios: el formulario de captura del panel (para enseñar
 * la bandera en cuanto se escribe el valor), la server action que guarda —que
 * vuelve a deducirla en el servidor, porque el cliente no decide— y la
 * pantalla del paciente, que solo necesita el color.
 *
 * Formatos reconocidos: "70 – 99", "70-99", "70 a 99", "< 200" y "> 40".
 * Si el valor o el rango no son numéricos devuelve `null`: entonces mandan la
 * bandera elegida a mano.
 */
export function inferLabFlag(value: string, refRange: string): LabFlag | null {
  const numeric = Number(String(value).trim().replace(",", "."));
  if (!Number.isFinite(numeric)) return null;

  const range = String(refRange).replace(",", ".").trim();
  if (!range) return null;

  const between = range.match(/(-?[\d.]+)\s*(?:–|-|a)\s*(-?[\d.]+)/i);
  if (between) {
    const low = Number(between[1]);
    const high = Number(between[2]);
    if (!Number.isFinite(low) || !Number.isFinite(high)) return null;
    if (numeric < low) return "LOW";
    if (numeric > high) return "HIGH";
    return "NORMAL";
  }

  const under = range.match(/<\s*=?\s*(-?[\d.]+)/);
  if (under) return numeric >= Number(under[1]) ? "HIGH" : "NORMAL";

  const over = range.match(/>\s*=?\s*(-?[\d.]+)/);
  if (over) return numeric <= Number(over[1]) ? "LOW" : "NORMAL";

  return null;
}

/** Tono de la bandera: Normal verde, Alto y Bajo naranja (spec §3.1). */
export const LAB_FLAG_TONE: Record<LabFlag, "green" | "orange"> = {
  NORMAL: "green",
  HIGH: "orange",
  LOW: "orange",
};

/**
 * Cómo se lee la dosis de un ejercicio.
 *
 * Vive aquí, puro y compartido, porque lo usan la app del paciente y la hoja
 * impresa, y tienen que decir exactamente lo mismo: el paciente compara la
 * pantalla con el papel. Cuando la regla estaba duplicada, la versión del PDF
 * acabó imprimiendo "descanso Sin descanso".
 */

export type ExerciseDose = {
  sets: number;
  repsOrTime: string;
  rest?: string | null;
  rhythm?: string | null;
  side?: string | null;
};

/**
 * El descanso llega como duración ("45 s") o como nota ("Ritmo lento",
 * "Sin descanso"). Solo a las primeras se les antepone la palabra.
 */
export function isDurationLike(text: string): boolean {
  return /^\d/.test(text.trim());
}

/** "Descanso 45 s", "Sin descanso", o `null` si no hay nada que decir. */
export function restLabel(rest: string | null | undefined): string | null {
  const value = rest?.trim();
  if (!value) return null;
  return isDurationLike(value) ? `Descanso ${value}` : value;
}

/**
 * Dosis básica para la fila del paciente: series, repeticiones y descanso
 * (spec §7.5).
 *
 * Deja fuera el ritmo y el lado a propósito. En la hoja impresa caben y
 * ayudan, pero la fila del móvil son tres chips contados: añadir un cuarto la
 * parte en dos líneas. Quien quiera el detalle abre el ejercicio.
 */
export function doseChips(item: ExerciseDose): string[] {
  return [
    `${item.sets} ${item.sets === 1 ? "serie" : "series"}`,
    item.repsOrTime.trim(),
    restLabel(item.rest),
  ].filter((chip): chip is string => Boolean(chip));
}

/** Trozos de la dosis, sin huecos vacíos y sin repetir lo mismo dos veces. */
export function doseParts(item: ExerciseDose): string[] {
  const partes = [
    `${item.sets} ${item.sets === 1 ? "serie" : "series"}`,
    item.repsOrTime.trim(),
    restLabel(item.rest),
    item.rhythm?.trim() || null,
    item.side?.trim() || null,
  ].filter((parte): parte is string => Boolean(parte));

  /*
   * Hay fichas con el ritmo escrito a la vez en el descanso y en su propio
   * campo ("Ritmo lento" y "Lento"). Sin esto la línea lo dice dos veces.
   */
  const vistas = new Set<string>();
  return partes.filter((parte) => {
    const clave = parte.toLocaleLowerCase("es-MX").replace(/^ritmo\s+/, "");
    if (vistas.has(clave)) return false;
    vistas.add(clave);
    return true;
  });
}

/** "3 series · 12 reps · Descanso 45 s · Por lado". */
export function doseLine(item: ExerciseDose): string {
  return doseParts(item).join(" · ");
}

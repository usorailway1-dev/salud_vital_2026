/**
 * Zona del cuerpo de un ejercicio, deducida de su nombre.
 *
 * El catálogo tiene casi trescientos ejercicios y PROET no los clasifica, así
 * que sin esto el fisioterapeuta busca a ciegas. Se deduce del nombre porque
 * es el único dato que hay; es una ayuda para filtrar, no una verdad clínica,
 * y por eso siempre se puede corregir a mano desde el catálogo.
 */

export const EXERCISE_REGIONS = [
  "CUELLO",
  "HOMBRO",
  "BRAZO",
  "CORE",
  "LUMBAR",
  "CADERA",
  "RODILLA",
  "TOBILLO",
  "FACIAL",
  "GENERAL",
] as const;

export type ExerciseRegion = (typeof EXERCISE_REGIONS)[number];

export const EXERCISE_REGION_LABEL: Record<ExerciseRegion, string> = {
  CUELLO: "Cuello y cervicales",
  HOMBRO: "Hombro",
  BRAZO: "Brazo y codo",
  CORE: "Core y abdomen",
  LUMBAR: "Lumbar y espalda",
  CADERA: "Cadera y glúteo",
  RODILLA: "Rodilla",
  TOBILLO: "Tobillo y pie",
  FACIAL: "Facial",
  GENERAL: "General",
};

/**
 * El orden importa: se devuelve la primera que coincide.
 *
 * "Estiramiento de trapecio y cuello con brazo en la espalda" menciona brazo y
 * espalda, pero es un ejercicio de cuello; por eso CUELLO va antes que BRAZO y
 * que LUMBAR. Las zonas más específicas van arriba y GENERAL es el cajón de
 * sastre.
 *
 * CORE va antes que CUELLO por "Encogimientos abdominales oblicuos mano en la
 * cabeza": nombra la cabeza, pero porque es donde se pone la mano. Cuando un
 * nombre menciona el abdomen y además una parte del cuerpo suelta, manda el
 * abdomen.
 */
const REGLAS: { region: ExerciseRegion; palabras: string[] }[] = [
  {
    region: "FACIAL",
    palabras: [
      "facial", "frente", "ceja", "ceno", "ojo", "parpad", "sonrisa", "beso",
      "mejilla", "labio", "infraorbitario", "rodillo de jade",
    ],
  },
  {
    region: "CORE",
    palabras: [
      "abdomin", "core", "plancha", "oblicuo", "isometrico abdominal",
      "respiracion", "respiración", "diafrag", "cintura",
    ],
  },
  {
    region: "CUELLO",
    palabras: [
      "cuello", "cervical", "trapecio", "nuca", "esternocleido", "cabeza",
    ],
  },
  {
    region: "HOMBRO",
    palabras: [
      "hombro", "escapul", "manguito", "deltoid", "codman", "pendular",
    ],
  },
  {
    region: "BRAZO",
    palabras: [
      "codo", "muneca", "muñeca", "biceps", "bíceps", "triceps", "tríceps",
      "antebrazo", "mano", "dedo", "epicondil",
    ],
  },
  {
    region: "TOBILLO",
    palabras: [
      "tobillo", "pie", "gemelo", "aquiles", "fascitis", "plantar", "talon",
      "talón", "dorsiflex", "arco del pie", "marcha", "andar",
    ],
  },
  {
    region: "RODILLA",
    palabras: [
      "rodilla", "cuadriceps", "cuádriceps", "rotulian", "femoral", "menisc",
      "isquiotibial", "sentadilla", "zancada", "escalon", "escalón",
    ],
  },
  {
    region: "CADERA",
    palabras: [
      "cadera", "gluteo", "glúteo", "aductor", "adductor", "abduccion",
      "abducción", "almeja", "piramidal", "iliotibial", "psoas", "pubis",
      "faber",
    ],
  },
  {
    region: "LUMBAR",
    palabras: [
      "lumbar", "espalda", "dorsal", "paravertebral", "ciatico", "ciático",
      "superman", "gato", "postural", "pelvic", "pelvis", "escoliosis",
    ],
  },
];

/** Normaliza igual que el buscador: sin acentos y en minúsculas. */
function llano(texto: string): string {
  const descompuesto = texto.normalize("NFD");
  let limpio = "";
  for (const ch of descompuesto) {
    const code = ch.charCodeAt(0);
    if (code < 0x300 || code > 0x36f) limpio += ch;
  }
  return limpio.toLowerCase();
}

/**
 * ¿Aparece la palabra como palabra, y no dentro de otra?
 *
 * Buscar por subcadena clasificaba "Extensión de piernas" como tobillo, porque
 * "pierna" contiene "pie"; y "Elevación cabezal" como cuello, por "cabeza". Se
 * admite el plural para que "mano" encuentre "manos".
 *
 * Las raíces que ya terminan en guion lógico —"abdomin", "diafrag"— se dejan
 * abiertas por la derecha a propósito: cubren "abdominal" y "abdominales" sin
 * listar cada forma.
 */
const ABIERTAS = new Set([
  "abdomin", "diafrag", "escalon", "dorsiflex", "isometrico abdominal",
  "epicondil", "menisc", "rotulian", "deltoid", "esternocleido", "piramidal",
  "abduccion", "pelvic", "respiracion", "postural", "paravertebral",
]);

function mencion(texto: string, palabra: string): boolean {
  // Las palabras de REGLAS son letras y espacios, nada que escapar.
  const raiz = llano(palabra);
  const cola = ABIERTAS.has(palabra) ? "[a-z]*" : "(?:es|s)?";
  return new RegExp(`(^|[^a-z0-9])${raiz}${cola}($|[^a-z0-9])`).test(texto);
}

export function regionOf(name: string): ExerciseRegion {
  const texto = llano(name);
  for (const regla of REGLAS) {
    if (regla.palabras.some((palabra) => mencion(texto, palabra))) {
      return regla.region;
    }
  }
  return "GENERAL";
}

export function isExerciseRegion(value: string): value is ExerciseRegion {
  return (EXERCISE_REGIONS as readonly string[]).includes(value);
}

/** Etiqueta tolerante con un valor viejo o fuera de catálogo. */
export function exerciseRegionLabel(value: string | null): string {
  if (!value) return EXERCISE_REGION_LABEL.GENERAL;
  return isExerciseRegion(value) ? EXERCISE_REGION_LABEL[value] : value;
}

/**
 * Destila el volcado de PROET en el catálogo que sí entra al repositorio.
 *
 *   npx tsx prisma/extraer-catalogo.ts ../proet-datos/datos.json
 *
 * El volcado original **no se versiona**: 123 de sus 141 programas se titulan
 * con el nombre de un paciente real de otra clínica y el campo de objetivo
 * lleva el del fisioterapeuta. Son datos de salud identificables y no tienen
 * por qué viajar en un repositorio ni acabar en un servidor.
 *
 * De ahí que exista este paso. Lo que se queda es lo único que necesitamos:
 * los nombres de los ejercicios y el contenido de las plantillas. Lo que se
 * tira no se puede recuperar desde el archivo generado, que es justo la idea.
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

type Volcado = {
  fuente?: string;
  extraido?: string;
  programas: { id: number; titulo: string; objetivo: string | null }[];
  ejercicios: { id: number; nombre: string; media: string }[];
  programa_ejercicios: {
    programa_id: number;
    orden: number;
    ejercicio_id: number;
    series: number | null;
    dosis: string | null;
    descanso: string | null;
    notas: string | null;
  }[];
};

/** Las plantillas que la clínica clonó a su cuenta llevan este sufijo. */
const SUFIJO_PLANTILLA = "-bkp";

/**
 * El objetivo es texto libre y a veces trae el nombre del fisioterapeuta
 * ("LFT Josue Addiel Mata Meneses"). Las descripciones útiles son las de la
 * plantilla original, que explican el protocolo y empiezan por otra cosa.
 */
function descripcionLimpia(objetivo: string | null): string | null {
  const texto = objetivo?.trim();
  if (!texto) return null;
  if (/^LFT\b|^LIC\b|^DR\b/i.test(texto)) return null;
  if (texto.length < 40) return null;
  return texto;
}

function main() {
  const entrada = process.argv[2];
  if (!entrada) {
    console.error("Uso: npx tsx prisma/extraer-catalogo.ts <ruta/datos.json>");
    process.exit(1);
  }

  const volcado = JSON.parse(readFileSync(entrada, "utf8")) as Volcado;

  const porId = new Map(volcado.ejercicios.map((e) => [e.id, e]));
  const porPrograma = new Map<number, Volcado["programa_ejercicios"]>();
  for (const fila of volcado.programa_ejercicios) {
    const lista = porPrograma.get(fila.programa_id) ?? [];
    lista.push(fila);
    porPrograma.set(fila.programa_id, lista);
  }

  const ejercicios = volcado.ejercicios
    .map((e) => ({ slug: e.media, nombre: e.nombre }))
    .sort((a, b) => a.slug.localeCompare(b.slug));

  /** nombre de plantilla -> la versión más completa que aparezca. */
  const plantillas = new Map<
    string,
    {
      nombre: string;
      descripcion: string | null;
      items: {
        slug: string;
        series: number;
        dosis: string;
        descanso: string | null;
        notas: string | null;
      }[];
    }
  >();

  for (const programa of volcado.programas) {
    if (!programa.titulo.endsWith(SUFIJO_PLANTILLA)) continue;

    const filas = (porPrograma.get(programa.id) ?? []).sort(
      (a, b) => a.orden - b.orden,
    );
    if (filas.length === 0) continue;

    const nombre = programa.titulo.slice(0, -SUFIJO_PLANTILLA.length).trim();
    const items = filas
      .map((fila) => {
        const ejercicio = porId.get(fila.ejercicio_id);
        if (!ejercicio) return null;
        return {
          slug: ejercicio.media,
          series: fila.series ?? 3,
          dosis: fila.dosis?.trim() || "10 reps",
          descanso: fila.descanso?.trim() || null,
          notas: fila.notas?.trim() || null,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    /*
     * El mismo protocolo aparece clonado dos veces con distinto contenido
     * ("Artrosis de rodilla-AP" con 7 ejercicios y con 18). Nos quedamos con
     * el más completo: una plantilla larga de más se recorta en dos clics, una
     * incompleta pasa desapercibida.
     */
    const previa = plantillas.get(nombre);
    if (previa && previa.items.length >= items.length) continue;

    plantillas.set(nombre, {
      nombre,
      descripcion: descripcionLimpia(programa.objetivo),
      items,
    });
  }

  const catalogo = {
    fuente: volcado.fuente ?? "PROET",
    extraido: volcado.extraido ?? null,
    nota:
      "Catálogo depurado: solo nombres de ejercicio y contenido de plantillas. " +
      "No incluye programas de pacientes ni nombres de personas.",
    ejercicios,
    plantillas: [...plantillas.values()].sort((a, b) =>
      a.nombre.localeCompare(b.nombre, "es-MX"),
    ),
  };

  const salida = path.resolve(process.cwd(), "prisma/catalogo-fisio.json");
  writeFileSync(salida, `${JSON.stringify(catalogo, null, 2)}\n`, "utf8");

  const items = catalogo.plantillas.reduce((n, p) => n + p.items.length, 0);
  console.log(`· ${salida}`);
  console.log(
    `  ${catalogo.ejercicios.length} ejercicios · ${catalogo.plantillas.length} plantillas · ${items} líneas`,
  );
  console.log(
    `  descartados ${volcado.programas.length - catalogo.plantillas.length} programas del volcado`,
  );
}

main();

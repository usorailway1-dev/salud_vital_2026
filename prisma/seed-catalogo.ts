/**
 * Catálogo de Fisioterapia: ejercicios y plantillas de rutina.
 *
 * Lee `prisma/catalogo-fisio.json`, que es el volcado de PROET ya depurado
 * (ver `extraer-catalogo.ts`): solo nombres de ejercicio y contenido de
 * plantillas, sin un solo dato de paciente.
 *
 * Lo llama la semilla, así que el catálogo existe en desarrollo, en las
 * pruebas y en producción sin pasos manuales.
 */

import { mkdir, copyFile, access } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";

import { regionOf } from "../src/lib/exercise-region";

type Catalogo = {
  ejercicios: { slug: string; nombre: string }[];
  plantillas: {
    nombre: string;
    descripcion: string | null;
    items: {
      slug: string;
      series: number;
      dosis: string;
      descanso: string | null;
      notas: string | null;
    }[];
  }[];
};

/** Delegados que usamos; evita depender del tipo generado en la firma. */
type Cliente = {
  exercise: {
    findFirst(args: unknown): Promise<{ id: string; mediaStatus: string } | null>;
    create(args: unknown): Promise<{ id: string }>;
    update(args: unknown): Promise<unknown>;
    count(args?: unknown): Promise<number>;
  };
  routineTemplate: {
    findUnique(args: unknown): Promise<{ id: string } | null>;
    create(args: unknown): Promise<{ id: string }>;
    update(args: unknown): Promise<{ id: string }>;
  };
  routineTemplateItem: {
    deleteMany(args: unknown): Promise<unknown>;
    create(args: unknown): Promise<unknown>;
  };
};

const CATALOGO = path.resolve(process.cwd(), "prisma/catalogo-fisio.json");
const ILUSTRACIONES = path.resolve(process.cwd(), "seed-media/proet/ilustraciones");

function destino(): string {
  return path.resolve(process.cwd(), process.env.STORAGE_LOCAL_DIR ?? "./storage");
}

/** Clave estable: el mismo ejercicio da siempre la misma, corra lo que corra. */
export function claveIlustracion(slug: string): string {
  return `catalogo/ejercicios/${slug}.png`;
}

async function existe(ruta: string): Promise<boolean> {
  try {
    await access(ruta);
    return true;
  } catch {
    return false;
  }
}

/**
 * Indicaciones de partida.
 *
 * El volcado no trae las descripciones técnicas de PROET. En vez de redactar
 * una indicación clínica inventada —que es lo peligroso— dejamos dicho que
 * falta, para que el fisioterapeuta sepa que tiene que escribirla.
 */
function instruccionPendiente(nombre: string): string {
  return `${nombre}. Pendiente de redactar las indicaciones para el paciente.`;
}

export async function seedCatalogoFisio(prisma: Cliente): Promise<void> {
  if (!(await existe(CATALOGO))) {
    console.log("· Sin catálogo de Fisioterapia que sembrar.");
    return;
  }

  const catalogo = JSON.parse(readFileSync(CATALOGO, "utf8")) as Catalogo;
  const hayIlustraciones = await existe(ILUSTRACIONES);
  const raiz = destino();

  /** slug de PROET -> id nuestro, para resolver después las plantillas. */
  const idPorSlug = new Map<string, string>();
  let creados = 0;

  for (const fila of catalogo.ejercicios) {
    const key = claveIlustracion(fila.slug);
    let imageKey: string | null = null;

    if (hayIlustraciones) {
      const origen = path.join(ILUSTRACIONES, `${fila.slug}.png`);
      if (await existe(origen)) {
        const ruta = path.join(raiz, key);
        /*
         * Solo se copia lo que falta. Esto corre en cada arranque del
         * contenedor —que se reinicia por un fallo o un cambio de variable,
         * no solo al desplegar— y copiar las 296 ilustraciones cada vez no
         * aporta nada.
         */
        if (!(await existe(ruta))) {
          await mkdir(path.dirname(ruta), { recursive: true });
          await copyFile(origen, ruta);
        }
        imageKey = key;
      }
    }

    /*
     * La ilustración entra marcada como provisional porque lo es: son dibujos
     * generados que a menudo no representan el movimiento —el de "rotación del
     * cuello" es una cara mirando al frente—. La app se lo advierte al paciente
     * y el catálogo lista lo que falta por sustituir. Sin esta marca, lo
     * provisional se queda para siempre sin que nadie se entere.
     */
    const mediaStatus = imageKey ? "PROVISIONAL" : "NONE";

    const existente = await prisma.exercise.findFirst({
      where: { OR: [{ imageKey: key }, { name: fila.nombre }] },
      select: { id: true, mediaStatus: true },
    });

    if (existente) {
      // Si la clínica ya validó o sustituyó la media, no se toca.
      const conservar = existente.mediaStatus === "VALIDATED";
      await prisma.exercise.update({
        where: { id: existente.id },
        data: {
          name: fila.nombre,
          region: regionOf(fila.nombre),
          ...(conservar ? {} : { imageKey, mediaStatus }),
        },
      });
      idPorSlug.set(fila.slug, existente.id);
      continue;
    }

    const creado = await prisma.exercise.create({
      data: {
        name: fila.nombre,
        imageKey,
        mediaStatus,
        region: regionOf(fila.nombre),
        durationLabel: "—",
        instructions: instruccionPendiente(fila.nombre),
        tint: "ice",
      },
      select: { id: true },
    });
    idPorSlug.set(fila.slug, creado.id);
    creados++;
  }

  let plantillas = 0;

  for (const fila of catalogo.plantillas) {
    const items = fila.items.filter((item) => idPorSlug.has(item.slug));
    if (items.length === 0) continue;

    const previa = await prisma.routineTemplate.findUnique({
      where: { name: fila.nombre },
      select: { id: true },
    });

    const plantilla = previa
      ? await prisma.routineTemplate.update({
          where: { id: previa.id },
          data: { description: fila.descripcion, active: true },
        })
      : await prisma.routineTemplate.create({
          data: {
            name: fila.nombre,
            description: fila.descripcion,
            source: "CLINIC",
          },
        });

    await prisma.routineTemplateItem.deleteMany({
      where: { templateId: plantilla.id },
    });

    for (const [indice, item] of items.entries()) {
      await prisma.routineTemplateItem.create({
        data: {
          templateId: plantilla.id,
          exerciseId: idPorSlug.get(item.slug)!,
          sets: item.series,
          repsOrTime: item.dosis,
          rest: item.descanso,
          notes: item.notas,
          order: indice,
        },
      });
    }

    plantillas++;
  }

  const provisional = await prisma.exercise.count({
    where: { mediaStatus: "PROVISIONAL" },
  });

  console.log(
    `· Catálogo de Fisioterapia: ${catalogo.ejercicios.length} ejercicios (${creados} nuevos), ${plantillas} plantillas.`,
  );
  if (provisional > 0) {
    console.log(
      `  ${provisional} con ilustración provisional, pendiente de validar.`,
    );
  }
}

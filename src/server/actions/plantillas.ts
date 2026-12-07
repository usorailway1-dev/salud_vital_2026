"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { prisma } from "@/lib/db";
import { requireUser, type SessionUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { fail, type ActionResult } from "@/server/types";

/**
 * Plantillas de rutina de Fisioterapia.
 *
 * Una plantilla es un punto de partida, no la rutina de nadie: el fisio la
 * carga, la ajusta para el paciente que tiene delante y lo que se guarda en el
 * expediente es un `ExerciseProgram`. Solo vuelve aquí si decide guardar su
 * versión, y entonces es suya.
 *
 * Son del área: las administra Fisioterapia, no configuración, porque quien
 * sabe si un protocolo está bien es quien lo aplica.
 */

async function requireFisio(): Promise<SessionUser | { error: string }> {
  const user = await requireUser();
  if (!user.professional) return { error: "Esta acción es para profesionales." };
  if (user.professional.specialty !== "FISIO") {
    return { error: "Solo Fisioterapia administra plantillas de rutina." };
  }
  return user;
}

function isDenied(value: unknown): value is { error: string } {
  return typeof value === "object" && value !== null && "error" in value;
}

// ------------------------------------------------------------------ Cargar

export type TemplateRow = {
  exerciseId: string;
  exerciseName: string;
  sets: number;
  repsOrTime: string;
  rest: string;
  rhythm: string;
  side: string;
  notes: string;
};

/** Devuelve los ejercicios de una plantilla para precargar el editor. */
export async function loadRoutineTemplate(
  templateId: string,
): Promise<ActionResult<{ name: string; rows: TemplateRow[] }>> {
  const user = await requireFisio();
  if (isDenied(user)) return fail(user.error);

  const template = await prisma.routineTemplate.findUnique({
    where: { id: templateId },
    include: {
      items: {
        orderBy: { order: "asc" },
        include: { exercise: { select: { id: true, name: true } } },
      },
    },
  });
  if (!template) return fail("Esa plantilla ya no existe.");

  return {
    ok: true,
    name: template.name,
    rows: template.items.map((item) => ({
      exerciseId: item.exerciseId,
      exerciseName: item.exercise.name,
      sets: item.sets,
      repsOrTime: item.repsOrTime,
      rest: item.rest ?? "",
      rhythm: item.rhythm ?? "",
      side: item.side ?? "",
      notes: item.notes ?? "",
    })),
  };
}

// ----------------------------------------------------------------- Guardar

const guardarSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, "Ponle nombre a la plantilla.")
    .max(80, "Ese nombre es demasiado largo."),
  exercises: z
    .array(
      z.object({
        exerciseId: z.string().min(1),
        sets: z.number().int().min(1).max(10),
        repsOrTime: z.string().min(1, "Indica repeticiones o tiempo."),
        rest: z.string().optional(),
        rhythm: z.string().optional(),
        side: z.string().optional(),
        notes: z.string().max(300).optional(),
      }),
    )
    .min(1, "Una plantilla vacía no sirve de nada."),
  /** Sustituir una plantilla propia que ya exista con ese nombre. */
  overwrite: z.boolean().optional(),
});

export type GuardarPlantillaInput = z.input<typeof guardarSchema>;

export async function saveRoutineTemplate(
  input: GuardarPlantillaInput,
): Promise<ActionResult<{ id: string; name: string; message: string }>> {
  const user = await requireFisio();
  if (isDenied(user)) return fail(user.error);

  const parsed = guardarSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa la plantilla.");
  }
  const data = parsed.data;

  const previa = await prisma.routineTemplate.findUnique({
    where: { name: data.name },
    select: { id: true, source: true, createdById: true },
  });

  if (previa) {
    /*
     * Las del catálogo de la clínica no se pisan desde aquí. Son protocolos
     * compartidos: si una se pudiera sobrescribir al guardar, el primero que
     * ajustara "Escoliosis" para su paciente se la cambiaría a todos.
     */
    if (previa.source === "CLINIC") {
      return fail(
        `«${data.name}» es una plantilla de la clínica y no se sobrescribe. Guárdala con otro nombre.`,
      );
    }
    if (previa.createdById !== user.id) {
      return fail(`Ya existe una plantilla «${data.name}» de otra persona.`);
    }
    if (!data.overwrite) {
      return fail(`Ya tienes una plantilla «${data.name}».`);
    }
  }

  const plantilla = previa
    ? await prisma.routineTemplate.update({
        where: { id: previa.id },
        data: { active: true },
      })
    : await prisma.routineTemplate.create({
        data: {
          name: data.name,
          source: "PROFESSIONAL",
          createdById: user.id,
        },
      });

  await prisma.routineTemplateItem.deleteMany({
    where: { templateId: plantilla.id },
  });

  for (const [index, row] of data.exercises.entries()) {
    await prisma.routineTemplateItem.create({
      data: {
        templateId: plantilla.id,
        exerciseId: row.exerciseId,
        sets: row.sets,
        repsOrTime: row.repsOrTime,
        rest: row.rest?.trim() || null,
        rhythm: row.rhythm?.trim() || null,
        side: row.side?.trim() || null,
        notes: row.notes?.trim() || null,
        order: index,
      },
    });
  }

  await audit({
    actorId: user.id,
    action: previa ? "ROUTINE_TEMPLATE_UPDATED" : "ROUTINE_TEMPLATE_CREATED",
    entityType: "RoutineTemplate",
    entityId: plantilla.id,
    detail: { name: data.name, exercises: data.exercises.length },
  });

  revalidatePath("/pro");

  return {
    ok: true,
    id: plantilla.id,
    name: data.name,
    message: previa
      ? `Plantilla «${data.name}» actualizada.`
      : `Plantilla «${data.name}» guardada.`,
  };
}

// ------------------------------------------------------------------ Borrar

export async function deleteRoutineTemplate(
  templateId: string,
): Promise<ActionResult<{ message: string }>> {
  const user = await requireFisio();
  if (isDenied(user)) return fail(user.error);

  const plantilla = await prisma.routineTemplate.findUnique({
    where: { id: templateId },
    select: { id: true, name: true, source: true, createdById: true },
  });
  if (!plantilla) return fail("Esa plantilla ya no existe.");

  if (plantilla.source === "CLINIC") {
    return fail("Las plantillas de la clínica no se borran desde aquí.");
  }
  if (plantilla.createdById !== user.id) {
    return fail("Solo quien guardó la plantilla puede quitarla.");
  }

  await prisma.routineTemplate.delete({ where: { id: plantilla.id } });

  await audit({
    actorId: user.id,
    action: "ROUTINE_TEMPLATE_DELETED",
    entityType: "RoutineTemplate",
    entityId: plantilla.id,
    detail: { name: plantilla.name },
  });

  revalidatePath("/pro");
  return { ok: true, message: `Se quitó «${plantilla.name}».` };
}

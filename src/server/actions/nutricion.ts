"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { prisma } from "@/lib/db";
import { requirePatient, requireUser } from "@/lib/auth";
import { assertClinicalAccess } from "@/lib/access";
import { audit } from "@/lib/audit";
import { notifyPatient } from "@/lib/notify";
import { dayKey, number, startOfDay } from "@/lib/format";
import { MEAL_TYPES, MEAL_TYPE_LABEL, type MealType } from "@/lib/enums";
import { fail, type ActionResult } from "@/server/types";
import {
  getDiaryForReview,
  getMeasurements,
  getPlanEditor,
  type DiaryDay,
  type MeasurementsData,
  type PlanEditorData,
} from "@/server/queries/nutricion";

/**
 * Acciones de Nutrición (spec §6.7, §7.6, §8.2).
 *
 * Reglas que valen para todas:
 * - El paciente solo toca lo suyo: `requirePatient()` + filtro por `patientId`.
 * - La nutrióloga pasa por `assertClinicalAccess(..., "clinical:write", NUTRI)`,
 *   así que un fisioterapeuta no puede editar el plan ni revisar fotos.
 * - Al registrar peso también se escribe el `WellbeingLog` de métrica WEIGHT
 *   para que la gráfica de Inicio siga cuadrando.
 */

// --------------------------------------------------------------- Utilidades

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "No pudimos completar la acción. Intenta de nuevo.";
}

function revalidatePatientNutri(patientId: string) {
  revalidatePath("/app/salud/nutricion");
  revalidatePath("/app/salud");
  revalidatePath("/app");
  revalidatePath(`/pro/pacientes/${patientId}`);
}

/** Comprueba el permiso de escritura sobre el expediente de Nutrición. */
async function requireNutritionist(patientId: string) {
  const user = await requireUser();
  if (!user.professional) {
    throw new Error("Esta acción es para profesionales de la salud.");
  }
  if (user.professional.specialty !== "NUTRI") {
    throw new Error("Solo Nutrición administra el plan alimenticio.");
  }
  await assertClinicalAccess(user, "clinical:write", {
    patientId,
    specialty: "NUTRI",
  });
  return user;
}

/** Expediente propio de Nutrición; lo crea si todavía no existe. */
async function nutriRecordId(patientId: string): Promise<string> {
  const existing = await prisma.clinicalRecord.findUnique({
    where: { patientId_specialty: { patientId, specialty: "NUTRI" } },
    select: { id: true },
  });
  if (existing) return existing.id;

  const created = await prisma.clinicalRecord.create({
    data: { patientId, specialty: "NUTRI" },
    select: { id: true },
  });
  return created.id;
}

/** Nombre de la nutrióloga que atiende al paciente, para los textos. */
async function nutritionistNameFor(patientId: string): Promise<string> {
  const appointment = await prisma.appointment.findFirst({
    where: { patientId, service: { specialty: "NUTRI" } },
    orderBy: { startsAt: "desc" },
    include: { professional: { include: { user: true } } },
  });
  if (!appointment) return "Tu nutrióloga";
  return `${appointment.professional.title} ${appointment.professional.user.name}`;
}

// ------------------------------------------------- Diario del paciente (§6.7)

const mealPhotoSchema = z.object({
  fileKey: z.string().min(1, "Falta la foto."),
  mealType: z.enum(MEAL_TYPES),
});

export type UploadMealPhotoInput = z.input<typeof mealPhotoSchema>;

/**
 * Registra la foto de comida que el paciente acaba de subir.
 *
 * La clave del archivo la devuelve `uploadFile`, que ya validó tipo y tamaño;
 * aquí comprobamos además que pertenezca a esta persona (el prefijo de la
 * clave lleva su id de usuario), para que nadie pueda adjuntar la foto de
 * alguien más conociendo su clave.
 */
export async function uploadMealPhoto(
  input: UploadMealPhotoInput,
): Promise<ActionResult<{ message: string }>> {
  const parsed = mealPhotoSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa el registro.");
  }

  try {
    const { user, patientId } = await requirePatient();

    if (!parsed.data.fileKey.startsWith(`comidas/${user.id}/`)) {
      return fail("Esa foto no corresponde a tu cuenta.");
    }

    const photo = await prisma.mealPhoto.create({
      data: {
        patientId,
        mealType: parsed.data.mealType,
        photoKey: parsed.data.fileKey,
        status: "PENDING_REVIEW",
      },
    });

    await audit({
      actorId: user.id,
      action: "MEAL_PHOTO_UPLOADED",
      entityType: "MealPhoto",
      entityId: photo.id,
      detail: { mealType: parsed.data.mealType },
    });

    const nutritionist = await nutritionistNameFor(patientId);

    revalidatePatientNutri(patientId);

    return {
      ok: true,
      message: `¡Foto enviada! ${nutritionist} la revisará pronto.`,
    };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

// ------------------------------------------------- Peso del paciente (§7.6)

/** Rango fisiológico razonable para un registro manual. */
const MIN_WEIGHT_KG = 30;
const MAX_WEIGHT_KG = 300;
/** Salto creíble contra el último registro conocido. */
const MAX_WEIGHT_JUMP_KG = 10;

const weightSchema = z.object({
  weightKg: z
    .number()
    .min(MIN_WEIGHT_KG, `El peso debe estar entre ${MIN_WEIGHT_KG} y ${MAX_WEIGHT_KG} kg.`)
    .max(MAX_WEIGHT_KG, `El peso debe estar entre ${MIN_WEIGHT_KG} y ${MAX_WEIGHT_KG} kg.`),
});

export type LogWeightInput = z.input<typeof weightSchema>;

/** Registra el peso de hoy del paciente (un registro por día, editable). */
export async function logTodayWeight(
  input: LogWeightInput,
): Promise<ActionResult<{ message: string }>> {
  const parsed = weightSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa el peso.");
  }
  const weightKg = Math.round(parsed.data.weightKg * 10) / 10;

  try {
    const { user, patientId } = await requirePatient();
    const now = new Date();
    const today = startOfDay(now);

    const last = await prisma.bodyMeasurement.findFirst({
      where: { patientId, weightKg: { not: null }, date: { lt: today } },
      orderBy: { date: "desc" },
      select: { weightKg: true },
    });

    if (
      last?.weightKg != null &&
      Math.abs(weightKg - last.weightKg) > MAX_WEIGHT_JUMP_KG
    ) {
      return fail(
        `Ese peso se aleja mucho de tu último registro (${number(last.weightKg, 1)} kg). Revísalo o coméntalo en tu consulta.`,
      );
    }

    // Un registro por día: si ya existe el de hoy, se actualiza.
    const existing = await prisma.bodyMeasurement.findFirst({
      where: { patientId, date: { gte: today } },
      orderBy: { date: "desc" },
    });

    const measurement = existing
      ? await prisma.bodyMeasurement.update({
          where: { id: existing.id },
          data: { weightKg, source: "PATIENT" },
        })
      : await prisma.bodyMeasurement.create({
          data: { patientId, date: now, weightKg, source: "PATIENT" },
        });

    await upsertWeightLog(patientId, now, weightKg);

    await audit({
      actorId: user.id,
      action: "BODY_WEIGHT_LOGGED",
      entityType: "BodyMeasurement",
      entityId: measurement.id,
      detail: { weightKg, day: dayKey(now) },
    });

    revalidatePatientNutri(patientId);

    return {
      ok: true,
      message: `Peso registrado: ${number(weightKg, 1)} kg.`,
    };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

/** La gráfica de Inicio lee `WellbeingLog`, así que lo mantenemos al día. */
async function upsertWeightLog(patientId: string, date: Date, value: number) {
  const today = startOfDay(date);
  const existing = await prisma.wellbeingLog.findFirst({
    where: { patientId, metric: "WEIGHT", date: { gte: today } },
  });

  if (existing) {
    await prisma.wellbeingLog.update({
      where: { id: existing.id },
      data: { value },
    });
    return;
  }

  await prisma.wellbeingLog.create({
    data: { patientId, metric: "WEIGHT", date, value },
  });
}

// ------------------------------------------- Plan alimenticio del pro (§8.2)

const planSchema = z.object({
  patientId: z.string().min(1),
  week: z.number().int().min(1).max(104),
  dailyKcal: z.number().int().min(800).max(5000),
  proteinG: z.number().int().min(20).max(400),
  waterL: z.number().min(0.5).max(8),
  days: z
    .array(
      z.array(
        z.object({
          mealType: z.enum(MEAL_TYPES),
          dish: z.string().max(160).default(""),
          portion: z.string().max(160).default(""),
          kcal: z.number().int().min(0).max(3000),
          imageKey: z.string().max(300).nullable().default(null),
        }),
      ),
    )
    .length(7, "El plan necesita los siete días de la semana."),
});

export type PublishPlanInput = z.input<typeof planSchema>;

/**
 * Guarda el plan y lo publica en la app del paciente.
 * `days` llega en orden L–D y se reacomoda al índice de día de la semana
 * (0 = domingo) que usa el resto de la plataforma.
 */
export async function publishNutritionPlan(
  input: PublishPlanInput,
): Promise<ActionResult<{ message: string }>> {
  const parsed = planSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa el plan.");
  }
  const data = parsed.data;

  const filled = data.days.flat().filter((meal) => meal.dish.trim().length > 0);
  if (filled.length === 0) {
    return fail("Captura al menos un platillo antes de publicar el plan.");
  }

  try {
    const user = await requireNutritionist(data.patientId);
    const recordId = await nutriRecordId(data.patientId);

    // Orden de pantalla (L–D) → índice de día de la semana (0 = domingo).
    const byWeekday: typeof data.days = Array.from({ length: 7 }, () => []);
    data.days.forEach((meals, position) => {
      const weekday = (position + 1) % 7;
      byWeekday[weekday] = meals
        .filter((meal) => meal.dish.trim().length > 0)
        .map((meal) => ({
          mealType: meal.mealType,
          dish: meal.dish.trim(),
          portion: meal.portion.trim(),
          kcal: meal.kcal,
          imageKey: meal.imageKey,
        }));
    });

    const existing = await prisma.nutritionPlan.findFirst({
      where: { recordId, active: true },
      orderBy: { week: "desc" },
      select: { id: true },
    });

    const payload = {
      week: data.week,
      dailyKcal: data.dailyKcal,
      proteinG: data.proteinG,
      waterL: data.waterL,
      days: JSON.stringify(byWeekday),
    };

    const plan = existing
      ? await prisma.nutritionPlan.update({
          where: { id: existing.id },
          data: payload,
        })
      : await prisma.nutritionPlan.create({
          data: { recordId, ...payload },
        });

    await audit({
      actorId: user.id,
      action: "NUTRITION_PLAN_PUBLISHED",
      entityType: "NutritionPlan",
      entityId: plan.id,
      detail: { week: data.week, meals: filled.length },
    });

    await notifyPatient(data.patientId, {
      type: "NUTRITION_PLAN_UPDATED",
      title: "Plan alimenticio actualizado",
      body: `Semana ${data.week} · ${number(data.dailyKcal)} kcal al día`,
      link: "/app/salud/nutricion",
      channels: ["INAPP", "PUSH"],
    });

    revalidatePatientNutri(data.patientId);

    return {
      ok: true,
      message: "Plan publicado · notificación enviada",
    };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

// ----------------------------------------------- Revisión del diario (§6.7)

const reviewSchema = z.object({
  photoId: z.string().min(1),
  feedback: z
    .string()
    .trim()
    .min(3, "Escribe una retroalimentación corta.")
    .max(280, "La retroalimentación es demasiado larga."),
});

export type ReviewMealPhotoInput = z.input<typeof reviewSchema>;

/** Marca la foto como revisada y avisa al paciente (spec §11). */
export async function reviewMealPhoto(
  input: ReviewMealPhotoInput,
): Promise<ActionResult<{ message: string }>> {
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa la retroalimentación.");
  }

  try {
    const photo = await prisma.mealPhoto.findUnique({
      where: { id: parsed.data.photoId },
      select: { id: true, patientId: true, mealType: true },
    });
    if (!photo) return fail("No encontramos esa foto.");

    const user = await requireNutritionist(photo.patientId);

    await prisma.mealPhoto.update({
      where: { id: photo.id },
      data: {
        status: "REVIEWED",
        feedback: parsed.data.feedback,
        reviewedBy: user.id,
        reviewedAt: new Date(),
      },
    });

    await audit({
      actorId: user.id,
      action: "MEAL_PHOTO_REVIEWED",
      entityType: "MealPhoto",
      entityId: photo.id,
    });

    await notifyPatient(photo.patientId, {
      type: "MEAL_PHOTO_REVIEWED",
      title: "Foto de comida revisada",
      body: `${MEAL_TYPE_LABEL[photo.mealType as MealType] ?? "Tu registro"} · ${parsed.data.feedback}`,
      link: "/app/salud/nutricion",
      channels: ["INAPP"],
    });

    revalidatePatientNutri(photo.patientId);

    return { ok: true, message: "Revisada · el paciente ya lo verá en su diario" };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

// -------------------------------------------------- Mediciones del pro (§8.2)

const measurementSchema = z
  .object({
    patientId: z.string().min(1),
    weightKg: z.number().min(MIN_WEIGHT_KG).max(MAX_WEIGHT_KG).nullable(),
    waistCm: z.number().min(30).max(250).nullable(),
    hipCm: z.number().min(30).max(250).nullable(),
    bodyFatPct: z.number().min(2).max(70).nullable(),
  })
  .refine(
    (value) =>
      value.weightKg !== null ||
      value.waistCm !== null ||
      value.hipCm !== null ||
      value.bodyFatPct !== null,
    { message: "Captura al menos una medida." },
  );

export type SaveMeasurementInput = z.input<typeof measurementSchema>;

/** Medición completa tomada en consulta (`source: "PROFESSIONAL"`). */
export async function saveBodyMeasurement(
  input: SaveMeasurementInput,
): Promise<ActionResult<{ message: string }>> {
  const parsed = measurementSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa las medidas.");
  }
  const data = parsed.data;

  try {
    const user = await requireNutritionist(data.patientId);
    const now = new Date();

    const measurement = await prisma.bodyMeasurement.create({
      data: {
        patientId: data.patientId,
        date: now,
        weightKg: data.weightKg,
        waistCm: data.waistCm,
        hipCm: data.hipCm,
        bodyFatPct: data.bodyFatPct,
        source: "PROFESSIONAL",
      },
    });

    if (data.weightKg !== null) {
      await upsertWeightLog(data.patientId, now, data.weightKg);
    }

    await audit({
      actorId: user.id,
      action: "BODY_MEASUREMENT_SAVED",
      entityType: "BodyMeasurement",
      entityId: measurement.id,
      detail: { source: "PROFESSIONAL" },
    });

    revalidatePatientNutri(data.patientId);

    return { ok: true, message: "Medición guardada en el expediente." };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

// ------------------------------- Cargadores para las pestañas del profesional

/**
 * Las pestañas del expediente se renderizan dentro de un componente de
 * cliente, así que piden sus datos con estas acciones. Cada una revalida el
 * permiso en el servidor; el cliente nunca decide qué puede ver.
 */

export async function loadPlanEditor(
  patientId: string,
): Promise<ActionResult<{ data: PlanEditorData }>> {
  try {
    const user = await requireUser();
    return { ok: true, data: await getPlanEditor(user, patientId) };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

export async function loadDiaryForReview(
  patientId: string,
): Promise<ActionResult<{ days: DiaryDay[] }>> {
  try {
    const user = await requireUser();
    return { ok: true, days: await getDiaryForReview(user, patientId) };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

export async function loadMeasurements(
  patientId: string,
): Promise<ActionResult<{ data: MeasurementsData }>> {
  try {
    const user = await requireUser();
    return { ok: true, data: await getMeasurements(user, patientId) };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

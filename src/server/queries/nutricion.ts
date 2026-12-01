import "server-only";

import { prisma } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { assertClinicalAccess } from "@/lib/access";
import { signedUrl } from "@/lib/storage";
import {
  dayKey,
  endOfDay,
  longDate,
  number,
  shortDate,
  shortDateTime,
  startOfDay,
  time,
  weekdayInTz,
} from "@/lib/format";
import { MEAL_TYPES, MEAL_TYPE_LABEL, type MealType } from "@/lib/enums";

/**
 * Cargadores de Nutrición: pantalla del paciente (spec §7.6) y pestañas del
 * expediente de la nutrióloga (spec §8.2).
 *
 * Todo devuelve DTO planos (sin instancias de `Date`) para poder cruzar al
 * cliente. La autorización vive aquí o en la acción que llama: el paciente
 * filtra por su propio `patientId` y el profesional pasa por
 * `assertClinicalAccess` contra la especialidad NUTRI.
 */

const UPCOMING_STATUSES = [
  "PENDING_CONFIRMATION",
  "CONFIRMED",
  "CHECKED_IN",
  "IN_CONSULTATION",
];

/** Cuántos días del diario carga la nutrióloga de una vez. */
const DIARY_DAYS = 14;

// ------------------------------------------------------- Plan: forma común

export type PlanMealRow = {
  mealType: MealType;
  dish: string;
  portion: string;
  kcal: number;
  imageKey: string | null;
};

/**
 * Orden de la tira L–D. El índice es el día de la semana con 0 = domingo,
 * igual que `weekdayInTz`, para que el arreglo `days` del plan se lea igual
 * aquí y en el resumen de Mi salud.
 */
export const PLAN_WEEKDAYS: {
  index: number;
  letter: string;
  label: string;
}[] = [
  { index: 1, letter: "L", label: "Lunes" },
  { index: 2, letter: "M", label: "Martes" },
  { index: 3, letter: "M", label: "Miércoles" },
  { index: 4, letter: "J", label: "Jueves" },
  { index: 5, letter: "V", label: "Viernes" },
  { index: 6, letter: "S", label: "Sábado" },
  { index: 0, letter: "D", label: "Domingo" },
];

function normalizeMeal(value: unknown): PlanMealRow | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Record<string, unknown>;
  const mealType = String(raw.mealType ?? "");
  if (!(MEAL_TYPES as readonly string[]).includes(mealType)) return null;

  const kcal = Number(raw.kcal);
  return {
    mealType: mealType as MealType,
    dish: typeof raw.dish === "string" ? raw.dish : "",
    portion: typeof raw.portion === "string" ? raw.portion : "",
    kcal: Number.isFinite(kcal) ? Math.max(0, Math.round(kcal)) : 0,
    imageKey: typeof raw.imageKey === "string" && raw.imageKey ? raw.imageKey : null,
  };
}

/** Siempre devuelve 7 días, aunque el JSON venga corto o dañado. */
export function parsePlanDays(json: string): PlanMealRow[][] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    parsed = null;
  }

  const source = Array.isArray(parsed) ? parsed : [];
  return Array.from({ length: 7 }, (_, index) => {
    const day = source[index];
    if (!Array.isArray(day)) return [];
    return day
      .map(normalizeMeal)
      .filter((meal): meal is PlanMealRow => meal !== null);
  });
}

function goalLabel(dailyKcal: number, proteinG: number, waterL: number): string {
  const water = number(waterL, Number.isInteger(waterL) ? 0 : 1);
  return `Meta diaria ${number(dailyKcal)} kcal · Proteína ${proteinG} g · Agua ${water} L`;
}

// ------------------------------------------------- Paciente (spec §7.6)

export type PatientPlanMeal = {
  mealType: MealType;
  mealLabel: string;
  dish: string;
  portion: string;
  kcal: number;
  imageUrl: string | null;
};

export type PatientPlanDay = {
  index: number;
  letter: string;
  label: string;
  meals: PatientPlanMeal[];
  totalKcal: number;
};

export type PatientPlan = {
  week: number;
  goalLabel: string;
  days: PatientPlanDay[];
  /** Índice dentro de `days` (L–D) que corresponde a hoy. */
  todayPosition: number;
};

export type DiaryPhoto = {
  id: string;
  mealLabel: string;
  imageUrl: string;
  timeLabel: string;
  reviewed: boolean;
  statusLabel: string;
  feedback: string | null;
  reviewerName: string | null;
};

export type MeasurementCard = {
  key: "waist" | "hip" | "fat";
  label: string;
  valueLabel: string;
  changeLabel: string;
  improved: boolean | null;
};

export type PatientProgress = {
  chart: { values: number[]; labels: string[]; description: string } | null;
  currentWeightLabel: string | null;
  totalChangeLabel: string | null;
  improved: boolean;
  /** Último peso conocido: sirve para validar el salto del nuevo registro. */
  lastWeightKg: number | null;
  /** Peso que el paciente ya registró hoy, si lo hizo. */
  todayWeightKg: number | null;
  cards: MeasurementCard[];
  nextVisitLabel: string | null;
};

export type NutricionArea = {
  nutritionistName: string | null;
  headerSubtitle: string;
  threadId: string | null;
  unreadMessages: number;
  plan: PatientPlan | null;
  photos: DiaryPhoto[];
  progress: PatientProgress;
};

function changeLabel(
  delta: number,
  unit: string,
  decimals = 1,
): string {
  if (Math.abs(delta) < 0.05) return `Sin cambio en ${unit}`;
  const sign = delta > 0 ? "+" : "−";
  return `${sign}${number(Math.abs(delta), decimals)} ${unit}`;
}

/** Todo lo que necesita la pantalla de Nutrición del paciente. */
export async function getNutricionArea(
  patientId: string,
  now = new Date(),
): Promise<NutricionArea> {
  const record = await prisma.clinicalRecord.findFirst({
    where: { patientId, specialty: "NUTRI" },
    select: { id: true },
  });

  const [plan, photos, measurements, nextAppointment, pastAppointment, thread] =
    await Promise.all([
      record
        ? prisma.nutritionPlan.findFirst({
            where: { recordId: record.id, active: true },
            orderBy: { week: "desc" },
          })
        : null,
      prisma.mealPhoto.findMany({
        where: {
          patientId,
          takenAt: { gte: startOfDay(now), lte: endOfDay(now) },
        },
        orderBy: { takenAt: "desc" },
      }),
      prisma.bodyMeasurement.findMany({
        where: { patientId },
        orderBy: { date: "asc" },
        take: 60,
      }),
      prisma.appointment.findFirst({
        where: {
          patientId,
          service: { specialty: "NUTRI" },
          status: { in: UPCOMING_STATUSES },
          startsAt: { gte: now },
        },
        orderBy: { startsAt: "asc" },
        include: { professional: { include: { user: true } } },
      }),
      prisma.appointment.findFirst({
        where: { patientId, service: { specialty: "NUTRI" } },
        orderBy: { startsAt: "desc" },
        include: { professional: { include: { user: true } } },
      }),
      prisma.chatThread.findFirst({
        where: { patientId, specialty: "NUTRI" },
        select: { id: true, professionalId: true },
      }),
    ]);

  // La nutrióloga de referencia es la de la próxima consulta; si no hay cita
  // próxima, la de la última consulta registrada.
  const pro = nextAppointment?.professional ?? pastAppointment?.professional ?? null;
  const nutritionistName = pro ? `${pro.title} ${pro.user.name}` : null;

  const unreadMessages = thread
    ? await prisma.chatMessage.count({
        where: {
          threadId: thread.id,
          readAt: null,
          sender: { patient: { is: null } },
        },
      })
    : 0;

  // ---------------------------------------------------------------- Plan
  let patientPlan: PatientPlan | null = null;
  if (plan) {
    const days = parsePlanDays(plan.days);
    const todayIndex = weekdayInTz(now);

    patientPlan = {
      week: plan.week,
      goalLabel: goalLabel(plan.dailyKcal, plan.proteinG, plan.waterL),
      days: PLAN_WEEKDAYS.map((weekday) => {
        const meals = days[weekday.index] ?? [];
        return {
          index: weekday.index,
          letter: weekday.letter,
          label: weekday.label,
          totalKcal: meals.reduce((sum, meal) => sum + meal.kcal, 0),
          meals: meals.map((meal) => ({
            mealType: meal.mealType,
            mealLabel: MEAL_TYPE_LABEL[meal.mealType],
            dish: meal.dish,
            portion: meal.portion,
            kcal: meal.kcal,
            imageUrl: meal.imageKey ? signedUrl(meal.imageKey) : null,
          })),
        };
      }),
      todayPosition: Math.max(
        0,
        PLAN_WEEKDAYS.findIndex((weekday) => weekday.index === todayIndex),
      ),
    };
  }

  // ------------------------------------------------------------- Diario
  const reviewerIds = [
    ...new Set(photos.map((photo) => photo.reviewedBy).filter(Boolean)),
  ] as string[];
  const reviewers = reviewerIds.length
    ? await prisma.user.findMany({
        where: { id: { in: reviewerIds } },
        include: { professional: { select: { title: true } } },
      })
    : [];
  const reviewerById = new Map(
    reviewers.map((user) => [
      user.id,
      user.professional ? `${user.professional.title} ${user.name}` : user.name,
    ]),
  );

  const diaryPhotos: DiaryPhoto[] = photos.map((photo) => {
    const reviewed = photo.status === "REVIEWED";
    return {
      id: photo.id,
      mealLabel: MEAL_TYPE_LABEL[photo.mealType as MealType] ?? "Comida",
      imageUrl: signedUrl(photo.photoKey),
      timeLabel: time(photo.takenAt),
      reviewed,
      statusLabel: reviewed ? "Revisada" : "Pendiente de revisión",
      feedback: photo.feedback,
      reviewerName: photo.reviewedBy
        ? (reviewerById.get(photo.reviewedBy) ?? null)
        : null,
    };
  });

  // ------------------------------------------------------------ Avances
  const weights = measurements.filter(
    (m): m is (typeof measurements)[number] & { weightKg: number } =>
      m.weightKg !== null,
  );
  const lastSix = weights.slice(-6);

  const chart =
    lastSix.length >= 2
      ? {
          values: lastSix.map((m) => m.weightKg),
          labels: lastSix.map((_, index) =>
            index === lastSix.length - 1 ? "Hoy" : `Sem ${index + 1}`,
          ),
          description: `Peso de las últimas ${lastSix.length} semanas: ${lastSix
            .map((m) => `${number(m.weightKg, 1)} kilogramos`)
            .join(", ")}.`,
        }
      : null;

  const latest = measurements[measurements.length - 1] ?? null;
  const first = measurements[0] ?? null;
  const lastWeight = weights[weights.length - 1] ?? null;
  const todayMeasurement = measurements.find(
    (m) => dayKey(m.date) === dayKey(now) && m.weightKg !== null,
  );

  const cards: MeasurementCard[] = [];
  const push = (
    key: MeasurementCard["key"],
    label: string,
    unit: string,
    current: number | null,
    initial: number | null,
  ) => {
    if (current === null) return;
    cards.push({
      key,
      label,
      valueLabel: `${number(current, 1)} ${unit}`,
      changeLabel:
        initial === null ? "Primer registro" : changeLabel(current - initial, unit),
      improved: initial === null ? null : current < initial,
    });
  };

  push("waist", "Cintura", "cm", latest?.waistCm ?? null, first?.waistCm ?? null);
  push("hip", "Cadera", "cm", latest?.hipCm ?? null, first?.hipCm ?? null);
  push(
    "fat",
    "Grasa corporal",
    "%",
    latest?.bodyFatPct ?? null,
    first?.bodyFatPct ?? null,
  );

  const totalWeightChange =
    weights.length >= 2
      ? weights[weights.length - 1].weightKg - weights[0].weightKg
      : null;

  return {
    nutritionistName,
    headerSubtitle: plan
      ? `Plan semana ${plan.week}${nutritionistName ? ` · ${nutritionistName}` : ""}`
      : (nutritionistName ?? "Tu seguimiento nutricional"),
    threadId: thread?.id ?? null,
    unreadMessages,
    plan: patientPlan,
    photos: diaryPhotos,
    progress: {
      chart,
      currentWeightLabel: lastWeight
        ? `${number(lastWeight.weightKg, 1)} kg`
        : null,
      totalChangeLabel:
        totalWeightChange === null ? null : changeLabel(totalWeightChange, "kg"),
      improved: totalWeightChange !== null && totalWeightChange < 0,
      lastWeightKg: lastWeight?.weightKg ?? null,
      todayWeightKg: todayMeasurement?.weightKg ?? null,
      cards,
      nextVisitLabel: nextAppointment
        ? `${longDate(nextAppointment.startsAt)} · ${time(nextAppointment.startsAt)}`
        : null,
    },
  };
}

// --------------------------------------------- Profesional (spec §8.2)

export type PlanEditorData = {
  planId: string | null;
  week: number;
  dailyKcal: number;
  proteinG: number;
  waterL: number;
  /** 7 días en orden L–D, con una fila por tiempo de comida. */
  days: { letter: string; label: string; meals: PlanMealRow[] }[];
  publishedLabel: string | null;
};

export type DiaryPhotoForReview = {
  id: string;
  mealLabel: string;
  imageUrl: string;
  timeLabel: string;
  reviewed: boolean;
  feedback: string | null;
  reviewedLabel: string | null;
};

export type DiaryDay = {
  day: string;
  dayLabel: string;
  pending: number;
  photos: DiaryPhotoForReview[];
};

export type MeasurementHistoryRow = {
  id: string;
  dateLabel: string;
  weightKg: number | null;
  waistCm: number | null;
  hipCm: number | null;
  bodyFatPct: number | null;
  sourceLabel: string;
  /** Diferencia de peso contra el registro anterior. */
  weightDeltaLabel: string | null;
};

export type MeasurementsData = {
  rows: MeasurementHistoryRow[];
  latest: {
    weightKg: number | null;
    waistCm: number | null;
    hipCm: number | null;
    bodyFatPct: number | null;
  } | null;
};

/** Expediente de Nutrición del profesional, tras comprobar el permiso. */
async function assertNutriRecord(
  user: SessionUser,
  patientId: string,
): Promise<string | null> {
  await assertClinicalAccess(user, "clinical:write", {
    patientId,
    specialty: "NUTRI",
  });
  const record = await prisma.clinicalRecord.findUnique({
    where: { patientId_specialty: { patientId, specialty: "NUTRI" } },
    select: { id: true },
  });
  return record?.id ?? null;
}

export async function getPlanEditor(
  user: SessionUser,
  patientId: string,
): Promise<PlanEditorData> {
  const recordId = await assertNutriRecord(user, patientId);

  const plan = recordId
    ? await prisma.nutritionPlan.findFirst({
        where: { recordId, active: true },
        orderBy: { week: "desc" },
      })
    : null;

  const days = plan ? parsePlanDays(plan.days) : [];

  return {
    planId: plan?.id ?? null,
    week: plan?.week ?? 1,
    dailyKcal: plan?.dailyKcal ?? 1650,
    proteinG: plan?.proteinG ?? 110,
    waterL: plan?.waterL ?? 2,
    days: PLAN_WEEKDAYS.map((weekday) => {
      const meals = days[weekday.index] ?? [];
      // Completamos los cinco tiempos para que el editor siempre tenga filas.
      const byType = new Map(meals.map((meal) => [meal.mealType, meal]));
      return {
        letter: weekday.letter,
        label: weekday.label,
        meals: MEAL_TYPES.map(
          (mealType) =>
            byType.get(mealType) ?? {
              mealType,
              dish: "",
              portion: "",
              kcal: 0,
              imageKey: null,
            },
        ),
      };
    }),
    publishedLabel: plan ? shortDateTime(plan.updatedAt) : null,
  };
}

export async function getDiaryForReview(
  user: SessionUser,
  patientId: string,
  now = new Date(),
): Promise<DiaryDay[]> {
  await assertClinicalAccess(user, "clinical:write", {
    patientId,
    specialty: "NUTRI",
  });

  const since = new Date(
    startOfDay(now).getTime() - (DIARY_DAYS - 1) * 86_400_000,
  );
  const photos = await prisma.mealPhoto.findMany({
    where: { patientId, takenAt: { gte: since } },
    orderBy: { takenAt: "desc" },
  });

  const groups = new Map<string, DiaryDay>();
  for (const photo of photos) {
    const key = dayKey(photo.takenAt);
    let group = groups.get(key);
    if (!group) {
      group = {
        day: key,
        dayLabel:
          key === dayKey(now) ? "Hoy" : shortDate(photo.takenAt),
        pending: 0,
        photos: [],
      };
      groups.set(key, group);
    }
    const reviewed = photo.status === "REVIEWED";
    if (!reviewed) group.pending += 1;
    group.photos.push({
      id: photo.id,
      mealLabel: MEAL_TYPE_LABEL[photo.mealType as MealType] ?? "Comida",
      imageUrl: signedUrl(photo.photoKey),
      timeLabel: time(photo.takenAt),
      reviewed,
      feedback: photo.feedback,
      reviewedLabel:
        reviewed && photo.reviewedAt
          ? `Revisada ${shortDateTime(photo.reviewedAt)}`
          : null,
    });
  }

  return [...groups.values()];
}

const SOURCE_LABEL: Record<string, string> = {
  PATIENT: "Paciente",
  PROFESSIONAL: "Consulta",
};

export async function getMeasurements(
  user: SessionUser,
  patientId: string,
): Promise<MeasurementsData> {
  await assertClinicalAccess(user, "clinical:write", {
    patientId,
    specialty: "NUTRI",
  });

  const rows = await prisma.bodyMeasurement.findMany({
    where: { patientId },
    orderBy: { date: "asc" },
    take: 60,
  });

  let previousWeight: number | null = null;
  const history: MeasurementHistoryRow[] = rows.map((row) => {
    const delta =
      row.weightKg !== null && previousWeight !== null
        ? row.weightKg - previousWeight
        : null;
    if (row.weightKg !== null) previousWeight = row.weightKg;

    return {
      id: row.id,
      dateLabel: shortDate(row.date),
      weightKg: row.weightKg,
      waistCm: row.waistCm,
      hipCm: row.hipCm,
      bodyFatPct: row.bodyFatPct,
      sourceLabel: SOURCE_LABEL[row.source] ?? row.source,
      weightDeltaLabel: delta === null ? null : changeLabel(delta, "kg"),
    };
  });

  const last = rows[rows.length - 1] ?? null;

  return {
    rows: history.reverse(),
    latest: last
      ? {
          weightKg: last.weightKg,
          waistCm: last.waistCm,
          hipCm: last.hipCm,
          bodyFatPct: last.bodyFatPct,
        }
      : null,
  };
}

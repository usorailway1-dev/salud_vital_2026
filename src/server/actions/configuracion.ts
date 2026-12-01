"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { prisma } from "@/lib/db";
import { hashPassword, requireUser, type SessionUser } from "@/lib/auth";
import { actorOf } from "@/lib/access";
import { audit } from "@/lib/audit";
import { can } from "@/lib/permissions";
import { initialsOf, parseHHMM, toHHMM } from "@/lib/format";
import {
  ROLES,
  ROOM_KINDS,
  ROOM_MANUAL_STATUSES,
  SPECIALTIES,
  serializeList,
  type Role,
} from "@/lib/enums";
import { coerceSetting, SETTING_FIELDS, type SettingKey } from "@/lib/settings";
import { fail, type ActionResult } from "@/server/types";

/**
 * Usuarios y catálogos (spec §9.8).
 *
 * Todo este archivo es de **superadministración**: `can()` no da permiso de
 * escritura en el área `configuracion` a ningún otro rol, ni siquiera a
 * dirección.
 *
 * Tres reglas se aplican solo aquí y solo en el servidor, porque son las que
 * evitan dejar el sistema sin salida:
 *  - nadie puede quitarse a sí mismo el rol de superadministración ni
 *    desactivarse, y la clínica no puede quedarse sin ningún superadmin;
 *  - un servicio o un espacio con citas no se borra, se desactiva;
 *  - las políticas se validan contra los mismos rangos que muestra el panel.
 */

const COLORES_AVATAR = [
  "#0E3B52",
  "#2F5BA8",
  "#1C5470",
  "#0F7A5E",
  "#B4540A",
  "#55677A",
];

// ------------------------------------------------------------ Autorización

async function requireSuperadmin(): Promise<SessionUser | { error: string }> {
  const user = await requireUser();
  const allowed = can(actorOf(user), "admin:write", {
    type: "admin",
    area: "configuracion",
  }).allowed;
  if (!allowed) {
    return { error: "Esta sección es solo para superadministración." };
  }
  return user;
}

function isDenied(value: SessionUser | { error: string }): value is { error: string } {
  return "error" in value;
}

function revalidate() {
  revalidatePath("/admin/configuracion");
}

// ------------------------------------------------------------------ Personal

const staffSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(3, "El nombre es muy corto."),
  email: z.string().trim().toLowerCase().email("Ese correo no es válido."),
  phone: z.string().trim().max(20).nullable(),
  roles: z.array(z.enum(ROLES)).min(1, "Elige al menos un rol."),
  branchIds: z.array(z.string().min(1)),
  active: z.boolean(),
  /** Solo al dar de alta; después se restablece con su propia acción. */
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres.").optional(),
});

export type StaffInput = z.input<typeof staffSchema>;

export async function saveStaff(
  input: StaffInput,
): Promise<ActionResult<{ id: string; created: boolean }>> {
  const user = await requireSuperadmin();
  if (isDenied(user)) return fail(user.error);

  const parsed = staffSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa los datos del usuario.");
  }
  const data = parsed.data;

  if (data.roles.includes("PATIENT")) {
    return fail("Las cuentas de paciente se crean desde el registro de la app.");
  }

  const existing = data.id
    ? await prisma.user.findUnique({
        where: { id: data.id },
        include: { professional: { select: { id: true } } },
      })
    : null;
  if (data.id && !existing) return fail("Ese usuario ya no existe.");

  const duplicate = await prisma.user.findUnique({ where: { email: data.email } });
  if (duplicate && duplicate.id !== existing?.id) {
    return fail("Ya hay una cuenta con ese correo.");
  }

  /* Candado de salida: si te quitas el rol o te apagas a ti mismo, pierdes el
   * acceso a esta pantalla y nadie puede devolvértelo desde la interfaz. */
  if (existing?.id === user.id) {
    if (!data.roles.includes("SUPERADMIN")) {
      return fail("No puedes quitarte a ti mismo la superadministración.");
    }
    if (!data.active) {
      return fail("No puedes desactivar tu propia cuenta.");
    }
  }

  // Y la clínica tampoco puede quedarse sin ninguna.
  if (existing && !data.roles.includes("SUPERADMIN")) {
    const otros = await contarSuperadmins(existing.id);
    if (otros === 0) {
      return fail("Debe quedar al menos una cuenta de superadministración.");
    }
  }

  // Quien deja de ser profesional no puede conservar su ficha clínica.
  if (existing?.professional && !data.roles.includes("PROFESSIONAL")) {
    return fail(
      "Primero hay que dar de baja su ficha de profesional: tiene expediente y agenda asociados.",
    );
  }

  const fields = {
    name: data.name,
    email: data.email,
    phone: data.phone?.trim() || null,
    initials: initialsOf(data.name),
    roles: serializeList(data.roles),
    branchIds: serializeList(data.branchIds),
    active: data.active,
  };

  let saved;
  if (existing) {
    saved = await prisma.user.update({ where: { id: existing.id }, data: fields });
  } else {
    if (!data.password) return fail("Asigna una contraseña inicial.");
    const total = await prisma.user.count();
    saved = await prisma.user.create({
      data: {
        ...fields,
        passwordHash: await hashPassword(data.password),
        avatarColor: COLORES_AVATAR[total % COLORES_AVATAR.length],
      },
    });
  }

  await audit({
    actorId: user.id,
    action: existing ? "STAFF_UPDATED" : "STAFF_CREATED",
    entityType: "User",
    entityId: saved.id,
    detail: { email: saved.email, roles: saved.roles, active: saved.active },
  });

  revalidate();
  return { ok: true, id: saved.id, created: !existing };
}

/** Cuántas cuentas de superadministración activas hay además de `exceptId`. */
async function contarSuperadmins(exceptId: string): Promise<number> {
  const candidatos = await prisma.user.findMany({
    where: { active: true, id: { not: exceptId }, roles: { contains: "SUPERADMIN" } },
    select: { roles: true },
  });
  // `contains` es textual; confirmamos contra la lista ya partida.
  return candidatos.filter((row) =>
    row.roles.split(",").includes("SUPERADMIN" satisfies Role),
  ).length;
}

/**
 * Contraseña nueva para un miembro del personal.
 *
 * Además de cambiarla, cierra sus sesiones abiertas y limpia el bloqueo por
 * intentos fallidos: de poco sirve una contraseña nueva si la sesión vieja
 * sigue viva en otro navegador.
 */
export async function resetStaffPassword(input: {
  userId: string;
  password: string;
}): Promise<ActionResult> {
  const user = await requireSuperadmin();
  if (isDenied(user)) return fail(user.error);

  if (input.password.length < 8) {
    return fail("La contraseña debe tener al menos 8 caracteres.");
  }

  const target = await prisma.user.findUnique({ where: { id: input.userId } });
  if (!target) return fail("Ese usuario ya no existe.");

  await prisma.$transaction([
    prisma.user.update({
      where: { id: target.id },
      data: {
        passwordHash: await hashPassword(input.password),
        failedLogins: 0,
        lockedUntil: null,
      },
    }),
    prisma.session.deleteMany({ where: { userId: target.id } }),
  ]);

  await audit({
    actorId: user.id,
    action: "STAFF_PASSWORD_RESET",
    entityType: "User",
    entityId: target.id,
    detail: { email: target.email },
  });

  revalidate();
  return { ok: true };
}

/** Libera un bloqueo por intentos fallidos sin tocar la contraseña. */
export async function unlockStaff(userId: string): Promise<ActionResult> {
  const user = await requireSuperadmin();
  if (isDenied(user)) return fail(user.error);

  await prisma.user.update({
    where: { id: userId },
    data: { failedLogins: 0, lockedUntil: null },
  });

  await audit({
    actorId: user.id,
    action: "STAFF_UNLOCKED",
    entityType: "User",
    entityId: userId,
  });

  revalidate();
  return { ok: true };
}

// ------------------------------------------------------------ Profesionales

const professionalSchema = z.object({
  id: z.string().min(1).optional(),
  /** Al dar de alta, la cuenta de personal a la que se le añade la ficha. */
  userId: z.string().min(1),
  specialty: z.enum(SPECIALTIES),
  subspecialty: z.string().trim().max(80).nullable(),
  title: z.string().trim().min(2, "Falta el título (Dr., Lic., Mtra.…)."),
  cedula: z.string().trim().min(4, "La cédula profesional es obligatoria."),
  bio: z.string().trim().max(400).nullable(),
  chatEnabled: z.boolean(),
});

export type ProfessionalInput = z.input<typeof professionalSchema>;

export async function saveProfessional(
  input: ProfessionalInput,
): Promise<ActionResult<{ id: string; created: boolean }>> {
  const user = await requireSuperadmin();
  if (isDenied(user)) return fail(user.error);

  const parsed = professionalSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa la ficha del profesional.");
  }
  const data = parsed.data;

  const cuenta = await prisma.user.findUnique({
    where: { id: data.userId },
    include: { professional: true },
  });
  if (!cuenta) return fail("Esa cuenta ya no existe.");
  if (!cuenta.roles.split(",").includes("PROFESSIONAL")) {
    return fail("Primero dale a esa cuenta el rol de Profesional.");
  }
  if (!data.id && cuenta.professional) {
    return fail("Esa cuenta ya tiene ficha de profesional.");
  }

  const fields = {
    specialty: data.specialty,
    subspecialty: data.subspecialty?.trim() || null,
    title: data.title,
    cedula: data.cedula,
    bio: data.bio?.trim() || null,
    chatEnabled: data.chatEnabled,
  };

  const saved = data.id
    ? await prisma.professional.update({ where: { id: data.id }, data: fields })
    : await prisma.professional.create({
        data: { ...fields, userId: data.userId },
      });

  await audit({
    actorId: user.id,
    action: data.id ? "PROFESSIONAL_UPDATED" : "PROFESSIONAL_CREATED",
    entityType: "Professional",
    entityId: saved.id,
    detail: { specialty: saved.specialty, cedula: saved.cedula },
  });

  revalidate();
  return { ok: true, id: saved.id, created: !data.id };
}

const blockSchema = z.object({
  professionalId: z.string().min(1),
  branchId: z.string().min(1),
  weekday: z.number().int().min(0).max(6),
  start: z.string().regex(/^\d{2}:\d{2}$/, "Hora de inicio no válida."),
  end: z.string().regex(/^\d{2}:\d{2}$/, "Hora de fin no válida."),
});

export type ScheduleBlockInput = z.input<typeof blockSchema>;

/**
 * Añade un bloque de agenda.
 *
 * Rechaza los traslapes con los bloques que ya tiene ese profesional ese día:
 * dos franjas superpuestas harían que el buscador de horarios ofreciera el
 * mismo hueco dos veces.
 */
export async function addScheduleBlock(
  input: ScheduleBlockInput,
): Promise<ActionResult<{ id: string }>> {
  const user = await requireSuperadmin();
  if (isDenied(user)) return fail(user.error);

  const parsed = blockSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa el horario.");
  }
  const data = parsed.data;

  const startMin = parseHHMM(data.start);
  const endMin = parseHHMM(data.end);
  if (endMin <= startMin) {
    return fail("La hora de fin tiene que ser posterior a la de inicio.");
  }

  const existentes = await prisma.scheduleBlock.findMany({
    where: { professionalId: data.professionalId, weekday: data.weekday },
  });
  const choca = existentes.find(
    (block) => startMin < block.endMin && endMin > block.startMin,
  );
  if (choca) {
    return fail(
      `Ese horario se encima con el de ${toHHMM(choca.startMin)} a ${toHHMM(choca.endMin)}.`,
    );
  }

  const block = await prisma.scheduleBlock.create({
    data: {
      professionalId: data.professionalId,
      branchId: data.branchId,
      weekday: data.weekday,
      startMin,
      endMin,
    },
  });

  await audit({
    actorId: user.id,
    action: "SCHEDULE_BLOCK_ADDED",
    entityType: "ScheduleBlock",
    entityId: block.id,
    detail: { professionalId: data.professionalId, weekday: data.weekday },
  });

  revalidate();
  return { ok: true, id: block.id };
}

export async function removeScheduleBlock(id: string): Promise<ActionResult> {
  const user = await requireSuperadmin();
  if (isDenied(user)) return fail(user.error);

  await prisma.scheduleBlock.delete({ where: { id } });

  await audit({
    actorId: user.id,
    action: "SCHEDULE_BLOCK_REMOVED",
    entityType: "ScheduleBlock",
    entityId: id,
  });

  revalidate();
  return { ok: true };
}

// ---------------------------------------------------------------- Servicios

const serviceSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(3, "Falta el nombre del servicio."),
  description: z.string().trim().min(3, "Falta la descripción."),
  specialty: z.enum(SPECIALTIES),
  priceMXN: z.number().int().min(0).max(100_000),
  durationMin: z.number().int().min(10).max(240),
  requiresFasting: z.boolean(),
  homeServiceSurcharge: z.number().int().min(0).max(10_000),
  roomKind: z.enum(ROOM_KINDS),
  slotTimes: z.array(z.string().regex(/^\d{2}:\d{2}$/)).min(1, "Deja al menos un horario."),
  active: z.boolean(),
});

export type ServiceInput = z.input<typeof serviceSchema>;

export async function saveService(
  input: ServiceInput,
): Promise<ActionResult<{ id: string; created: boolean }>> {
  const user = await requireSuperadmin();
  if (isDenied(user)) return fail(user.error);

  const parsed = serviceSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa el servicio.");
  }
  const data = parsed.data;

  // Ordenados y sin repetidos: es lo que espera el buscador de horarios.
  const slotTimes = [...new Set(data.slotTimes)].sort();

  const fields = {
    name: data.name,
    description: data.description,
    specialty: data.specialty,
    priceMXN: data.priceMXN,
    durationMin: data.durationMin,
    requiresFasting: data.requiresFasting,
    homeServiceSurcharge: data.homeServiceSurcharge,
    roomKind: data.roomKind,
    slotTimes: serializeList(slotTimes),
    active: data.active,
  };

  const saved = data.id
    ? await prisma.service.update({ where: { id: data.id }, data: fields })
    : await prisma.service.create({ data: fields });

  await audit({
    actorId: user.id,
    action: data.id ? "SERVICE_UPDATED" : "SERVICE_CREATED",
    entityType: "Service",
    entityId: saved.id,
    detail: { name: saved.name, priceMXN: saved.priceMXN, active: saved.active },
  });

  revalidate();
  revalidatePath("/app/agendar");
  return { ok: true, id: saved.id, created: !data.id };
}

// ---------------------------------------------------------- Espacios y sedes

const roomSchema = z.object({
  id: z.string().min(1).optional(),
  branchId: z.string().min(1),
  code: z.string().trim().min(1, "Falta el código del espacio.").max(12),
  name: z.string().trim().min(2, "Falta el nombre del espacio."),
  kind: z.enum(ROOM_KINDS),
  manualStatus: z.enum(ROOM_MANUAL_STATUSES),
});

export type RoomInput = z.input<typeof roomSchema>;

export async function saveRoom(
  input: RoomInput,
): Promise<ActionResult<{ id: string; created: boolean }>> {
  const user = await requireSuperadmin();
  if (isDenied(user)) return fail(user.error);

  const parsed = roomSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa el espacio.");
  }
  const data = parsed.data;

  const repetido = await prisma.room.findFirst({
    where: { branchId: data.branchId, code: data.code, id: { not: data.id } },
  });
  if (repetido) return fail("Ya hay un espacio con ese código en esa sucursal.");

  const fields = {
    branchId: data.branchId,
    code: data.code,
    name: data.name,
    kind: data.kind,
    manualStatus: data.manualStatus,
  };

  const saved = data.id
    ? await prisma.room.update({ where: { id: data.id }, data: fields })
    : await prisma.room.create({ data: fields });

  await audit({
    actorId: user.id,
    action: data.id ? "ROOM_UPDATED" : "ROOM_CREATED",
    entityType: "Room",
    entityId: saved.id,
    detail: { code: saved.code, kind: saved.kind, status: saved.manualStatus },
  });

  revalidate();
  revalidatePath("/admin/consultorios");
  return { ok: true, id: saved.id, created: !data.id };
}

const branchSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(3, "Falta el nombre de la sucursal."),
  address: z.string().trim().min(5, "Falta la dirección."),
});

export type BranchInput = z.input<typeof branchSchema>;

export async function saveBranch(
  input: BranchInput,
): Promise<ActionResult<{ id: string; created: boolean }>> {
  const user = await requireSuperadmin();
  if (isDenied(user)) return fail(user.error);

  const parsed = branchSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa la sucursal.");
  }
  const data = parsed.data;

  const saved = data.id
    ? await prisma.branch.update({
        where: { id: data.id },
        data: { name: data.name, address: data.address },
      })
    : await prisma.branch.create({
        data: { name: data.name, address: data.address },
      });

  await audit({
    actorId: user.id,
    action: data.id ? "BRANCH_UPDATED" : "BRANCH_CREATED",
    entityType: "Branch",
    entityId: saved.id,
    detail: { name: saved.name },
  });

  revalidate();
  return { ok: true, id: saved.id, created: !data.id };
}

// --------------------------------------------------------------- Ejercicios

const exerciseSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(3, "Falta el nombre del ejercicio."),
  durationLabel: z.string().trim().min(1, "Falta la duración (p. ej. «3 × 10»)."),
  instructions: z.string().trim().min(10, "Describe cómo se hace el ejercicio."),
  tint: z.string().trim().min(2),
  videoKey: z.string().min(1).nullable(),
});

export type ExerciseInput = z.input<typeof exerciseSchema>;

export async function saveExercise(
  input: ExerciseInput,
): Promise<ActionResult<{ id: string; created: boolean }>> {
  const user = await requireSuperadmin();
  if (isDenied(user)) return fail(user.error);

  const parsed = exerciseSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa el ejercicio.");
  }
  const data = parsed.data;

  const saved = data.id
    ? await prisma.exercise.update({
        where: { id: data.id },
        data: {
          name: data.name,
          durationLabel: data.durationLabel,
          instructions: data.instructions,
          tint: data.tint,
          videoKey: data.videoKey,
        },
      })
    : await prisma.exercise.create({
        data: {
          name: data.name,
          durationLabel: data.durationLabel,
          instructions: data.instructions,
          tint: data.tint,
          videoKey: data.videoKey,
        },
      });

  await audit({
    actorId: user.id,
    action: data.id ? "EXERCISE_UPDATED" : "EXERCISE_CREATED",
    entityType: "Exercise",
    entityId: saved.id,
    detail: { name: saved.name, hasVideo: saved.videoKey !== null },
  });

  revalidate();
  return { ok: true, id: saved.id, created: !data.id };
}

/**
 * Un ejercicio solo se borra si nadie lo tiene asignado.
 *
 * Borrarlo con programas vivos dejaría la rutina de alguien con un hueco y el
 * historial de adherencia apuntando a nada.
 */
export async function deleteExercise(id: string): Promise<ActionResult> {
  const user = await requireSuperadmin();
  if (isDenied(user)) return fail(user.error);

  const enUso = await prisma.programExercise.count({ where: { exerciseId: id } });
  if (enUso > 0) {
    return fail(
      `Ese ejercicio está en ${enUso} ${enUso === 1 ? "rutina" : "rutinas"}. Quítalo de ellas antes de borrarlo.`,
    );
  }

  const exercise = await prisma.exercise.findUnique({ where: { id } });
  if (!exercise) return fail("Ese ejercicio ya no existe.");

  await prisma.exercise.delete({ where: { id } });

  await audit({
    actorId: user.id,
    action: "EXERCISE_DELETED",
    entityType: "Exercise",
    entityId: id,
    detail: { name: exercise.name },
  });

  revalidate();
  return { ok: true };
}

// ---------------------------------------------------------------- Políticas

/**
 * Guarda las políticas de la clínica.
 *
 * Se validan contra los mismos rangos que describe `lib/settings.ts`, que son
 * los que el formulario enseña: el panel no es la única defensa.
 */
export async function saveSettings(
  input: Record<string, unknown>,
): Promise<ActionResult<{ saved: number }>> {
  const user = await requireSuperadmin();
  if (isDenied(user)) return fail(user.error);

  const cambios: { key: SettingKey; value: string }[] = [];

  for (const field of SETTING_FIELDS) {
    if (!(field.key in input)) continue;
    const value = coerceSetting(field.key, input[field.key]);
    if (value === null) {
      return fail(`«${field.label}» tiene un valor fuera de lo permitido.`);
    }
    cambios.push({ key: field.key, value: String(value) });
  }

  if (cambios.length === 0) return fail("No hay nada que guardar.");

  await prisma.$transaction(
    cambios.map((cambio) =>
      prisma.appSetting.upsert({
        where: { key: cambio.key },
        create: { key: cambio.key, value: cambio.value },
        update: { value: cambio.value },
      }),
    ),
  );

  await audit({
    actorId: user.id,
    action: "SETTINGS_UPDATED",
    entityType: "AppSetting",
    detail: Object.fromEntries(cambios.map((c) => [c.key, c.value])),
  });

  revalidate();
  // Las políticas se leen al pintar citas y farmacia, así que hay que
  // invalidar también lo que el paciente ya tenía en caché.
  revalidatePath("/app/citas");
  revalidatePath("/app/farmacia");
  return { ok: true, saved: cambios.length };
}

import "server-only";

import { prisma } from "@/lib/db";
import { toHHMM } from "@/lib/format";
import { signedUrl } from "@/lib/storage";
import { exerciseRegionLabel } from "@/lib/exercise-region";
import {
  parseList,
  ROOM_KIND_LABEL,
  ROLE_LABEL,
  SPECIALTY_LABEL,
  type Role,
  type RoomKind,
  type RoomManualStatus,
  type Specialty,
} from "@/lib/enums";
import type { ClinicSettings } from "@/lib/settings";
import { getSettings } from "@/server/queries/settings";

/**
 * Datos de Usuarios y catálogos (spec §9.8).
 *
 * Todo sale en DTO planos y con sus etiquetas ya resueltas: la pantalla son
 * seis tablas y ninguna debería tener que saber cómo se guarda un rol en CSV
 * ni cómo se traduce una especialidad.
 */

// ------------------------------------------------------------------ Personal

export type StaffRow = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  initials: string;
  avatarColor: string;
  roles: Role[];
  roleLabels: string[];
  branchIds: string[];
  branchLabel: string;
  active: boolean;
  /** Bloqueado por intentos fallidos; se puede liberar desde aquí. */
  locked: boolean;
  /** Si además es profesional, su ficha clínica. */
  professionalId: string | null;
};

// ------------------------------------------------------------ Profesionales

export type ScheduleRow = {
  id: string;
  weekday: number;
  branchId: string;
  branchName: string;
  /** "08:00" */
  start: string;
  end: string;
};

export type ProfessionalRow = {
  id: string;
  userId: string;
  name: string;
  email: string;
  title: string;
  specialty: Specialty;
  specialtyLabel: string;
  subspecialty: string | null;
  cedula: string;
  bio: string | null;
  chatEnabled: boolean;
  active: boolean;
  schedule: ScheduleRow[];
  /** Horas por semana, para ver de un vistazo quién tiene agenda. */
  weeklyHours: number;
};

// ---------------------------------------------------------------- Servicios

export type ServiceRow = {
  id: string;
  name: string;
  description: string;
  specialty: Specialty;
  specialtyLabel: string;
  priceMXN: number;
  durationMin: number;
  requiresFasting: boolean;
  homeServiceSurcharge: number;
  roomKind: RoomKind;
  roomKindLabel: string;
  slotTimes: string[];
  active: boolean;
  /** Citas ya agendadas; si las hay, desactivar es mejor que borrar. */
  appointments: number;
};

// --------------------------------------------------------- Espacios y sedes

export type RoomRow = {
  id: string;
  branchId: string;
  branchName: string;
  code: string;
  name: string;
  kind: RoomKind;
  kindLabel: string;
  manualStatus: RoomManualStatus;
};

export type BranchRow = {
  id: string;
  name: string;
  address: string;
  timezone: string;
  rooms: number;
};

// --------------------------------------------------------------- Ejercicios

export type ExerciseRow = {
  id: string;
  name: string;
  durationLabel: string;
  instructions: string;
  tint: string;
  videoKey: string | null;
  videoUrl: string | null;
  imageUrl: string | null;
  /** La ilustración viene del catálogo importado y nadie la ha validado. */
  mediaProvisional: boolean;
  regionLabel: string;
  /** En cuántos programas se está usando ahora mismo. */
  programs: number;
};

// ------------------------------------------------------------------ Conjunto

export type ConfigBoard = {
  staff: StaffRow[];
  professionals: ProfessionalRow[];
  services: ServiceRow[];
  rooms: RoomRow[];
  branches: BranchRow[];
  exercises: ExerciseRow[];
  settings: ClinicSettings;
  /** Para los selectores de sucursal del formulario. */
  branchOptions: { id: string; name: string }[];
  kpis: {
    staff: number;
    professionals: number;
    services: number;
    rooms: number;
  };
};

/** Un usuario es "personal" si tiene algún rol que no sea el de paciente. */
const STAFF_ROLES: Role[] = [
  "PROFESSIONAL",
  "RECEPTION",
  "DIRECTOR",
  "MARKETING",
  "PHARMACY",
  "LAB",
  "SUPERADMIN",
];

export async function getConfigBoard(now = new Date()): Promise<ConfigBoard> {
  const [users, professionals, services, rooms, branches, exercises, settings] =
    await Promise.all([
      prisma.user.findMany({
        where: { patient: null },
        orderBy: { name: "asc" },
        include: { professional: { select: { id: true } } },
      }),
      prisma.professional.findMany({
        orderBy: { user: { name: "asc" } },
        include: {
          user: true,
          scheduleBlocks: { orderBy: [{ weekday: "asc" }, { startMin: "asc" }] },
        },
      }),
      prisma.service.findMany({
        orderBy: [{ specialty: "asc" }, { name: "asc" }],
        include: { _count: { select: { appointments: true } } },
      }),
      prisma.room.findMany({ orderBy: { code: "asc" }, include: { branch: true } }),
      prisma.branch.findMany({
        orderBy: { name: "asc" },
        include: { _count: { select: { rooms: true } } },
      }),
      prisma.exercise.findMany({
        orderBy: { name: "asc" },
        include: { _count: { select: { programItems: true } } },
      }),
      getSettings(),
    ]);

  const branchName = new Map(branches.map((branch) => [branch.id, branch.name]));

  const labelBranches = (ids: string[]): string => {
    const named = ids
      .map((id) => branchName.get(id))
      .filter((name): name is string => Boolean(name));
    if (named.length === 0 || named.length === branches.length) {
      return "Todas las sucursales";
    }
    return named.join(" · ");
  };

  const staff: StaffRow[] = users
    .map((user) => {
      const roles = parseList<Role>(user.roles);
      const branchIds = parseList(user.branchIds);
      return {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        initials: user.initials,
        avatarColor: user.avatarColor,
        roles,
        roleLabels: roles.map((role) => ROLE_LABEL[role] ?? role),
        branchIds,
        branchLabel: labelBranches(branchIds),
        active: user.active,
        locked: user.lockedUntil !== null && user.lockedUntil > now,
        professionalId: user.professional?.id ?? null,
      };
    })
    .filter((row) => row.roles.some((role) => STAFF_ROLES.includes(role)));

  return {
    staff,
    professionals: professionals.map((pro) => {
      const schedule = pro.scheduleBlocks.map((block) => ({
        id: block.id,
        weekday: block.weekday,
        branchId: block.branchId,
        branchName: branchName.get(block.branchId) ?? "—",
        start: toHHMM(block.startMin),
        end: toHHMM(block.endMin),
      }));
      const minutes = pro.scheduleBlocks.reduce(
        (total, block) => total + (block.endMin - block.startMin),
        0,
      );

      return {
        id: pro.id,
        userId: pro.userId,
        name: pro.user.name,
        email: pro.user.email,
        title: pro.title,
        specialty: pro.specialty as Specialty,
        specialtyLabel: SPECIALTY_LABEL[pro.specialty as Specialty] ?? pro.specialty,
        subspecialty: pro.subspecialty,
        cedula: pro.cedula,
        bio: pro.bio,
        chatEnabled: pro.chatEnabled,
        active: pro.user.active,
        schedule,
        weeklyHours: Math.round((minutes / 60) * 10) / 10,
      };
    }),
    services: services.map((service) => ({
      id: service.id,
      name: service.name,
      description: service.description,
      specialty: service.specialty as Specialty,
      specialtyLabel:
        SPECIALTY_LABEL[service.specialty as Specialty] ?? service.specialty,
      priceMXN: service.priceMXN,
      durationMin: service.durationMin,
      requiresFasting: service.requiresFasting,
      homeServiceSurcharge: service.homeServiceSurcharge,
      roomKind: service.roomKind as RoomKind,
      roomKindLabel: ROOM_KIND_LABEL[service.roomKind as RoomKind] ?? service.roomKind,
      slotTimes: parseList(service.slotTimes),
      active: service.active,
      appointments: service._count.appointments,
    })),
    rooms: rooms.map((room) => ({
      id: room.id,
      branchId: room.branchId,
      branchName: room.branch.name,
      code: room.code,
      name: room.name,
      kind: room.kind as RoomKind,
      kindLabel: ROOM_KIND_LABEL[room.kind as RoomKind] ?? room.kind,
      manualStatus: room.manualStatus as RoomManualStatus,
    })),
    branches: branches.map((branch) => ({
      id: branch.id,
      name: branch.name,
      address: branch.address,
      timezone: branch.timezone,
      rooms: branch._count.rooms,
    })),
    exercises: exercises.map((exercise) => ({
      id: exercise.id,
      name: exercise.name,
      durationLabel: exercise.durationLabel,
      instructions: exercise.instructions,
      tint: exercise.tint,
      videoKey: exercise.videoKey,
      videoUrl: exercise.videoKey ? signedUrl(exercise.videoKey) : null,
      imageUrl: exercise.imageKey ? signedUrl(exercise.imageKey) : null,
      mediaProvisional: exercise.mediaStatus === "PROVISIONAL",
      regionLabel: exerciseRegionLabel(exercise.region),
      programs: exercise._count.programItems,
    })),
    settings,
    branchOptions: branches.map((branch) => ({ id: branch.id, name: branch.name })),
    kpis: {
      staff: staff.length,
      professionals: professionals.length,
      services: services.filter((service) => service.active).length,
      rooms: rooms.length,
    },
  };
}

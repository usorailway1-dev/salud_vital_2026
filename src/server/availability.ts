import "server-only";

import { prisma } from "@/lib/db";
import {
  clinicTimeOnDay,
  minutesInDay,
  startOfDay,
  weekdayInTz,
} from "@/lib/format";
import {
  BLOCKING_STATUSES,
  computeAvailability,
  type Slot,
} from "@/lib/scheduling";

/**
 * Disponibilidad real de un profesional para un servicio en una fecha
 * (spec §6.1). Intersecta turno, espacio y citas existentes.
 */
export async function getAvailability(input: {
  serviceId: string;
  professionalId: string;
  /** Medianoche local del día consultado. */
  date: Date;
  /** Cita que se está reagendando: su horario no se considera ocupado. */
  excludeAppointmentId?: string;
  now?: Date;
}): Promise<{ slots: Slot[]; roomByLabel: Record<string, string | null> }> {
  const now = input.now ?? new Date();

  const service = await prisma.service.findUnique({
    where: { id: input.serviceId },
  });
  if (!service) return { slots: [], roomByLabel: {} };

  // Los días se delimitan en la zona de la clínica, no en la del servidor.
  const dayStart = startOfDay(input.date);
  const dayEnd = new Date(dayStart.getTime() + 86_400_000);

  const [shifts, professionalAppointments, rooms] = await Promise.all([
    prisma.scheduleBlock.findMany({
      where: { professionalId: input.professionalId },
      select: { weekday: true, startMin: true, endMin: true },
    }),
    prisma.appointment.findMany({
      where: {
        professionalId: input.professionalId,
        status: { in: [...BLOCKING_STATUSES] },
        startsAt: { gte: dayStart, lt: dayEnd },
        ...(input.excludeAppointmentId
          ? { id: { not: input.excludeAppointmentId } }
          : {}),
      },
      select: { startsAt: true, endsAt: true },
    }),
    prisma.room.findMany({
      where: { kind: service.roomKind, manualStatus: "AVAILABLE" },
      select: {
        id: true,
        appointments: {
          where: {
            status: { in: [...BLOCKING_STATUSES] },
            startsAt: { gte: dayStart, lt: dayEnd },
            ...(input.excludeAppointmentId
              ? { id: { not: input.excludeAppointmentId } }
              : {}),
          },
          select: { startsAt: true, endsAt: true },
        },
      },
    }),
  ]);

  const times = service.slotTimes.split(",").map((t) => t.trim()).filter(Boolean);

  const candidates = times.map((label) => {
    const startsAt = clinicTimeOnDay(dayStart, label);
    return {
      label,
      startsAt,
      endsAt: new Date(startsAt.getTime() + service.durationMin * 60_000),
    };
  });

  const candidateMeta = candidates.map((candidate) => ({
    weekday: weekdayInTz(candidate.startsAt),
    startMin: minutesInDay(candidate.startsAt),
    endMin: minutesInDay(candidate.startsAt) + service.durationMin,
  }));

  return computeAvailability({
    candidates,
    candidateMeta,
    shifts,
    professionalBusy: professionalAppointments,
    rooms: rooms.map((room) => ({ id: room.id, busy: room.appointments })),
    now,
  });
}

/** Próximos días con al menos un horario libre (para el selector de fecha). */
export async function getAvailableDays(input: {
  serviceId: string;
  professionalId: string;
  days?: number;
  now?: Date;
}): Promise<{ date: Date; freeCount: number }[]> {
  const now = input.now ?? new Date();
  const total = input.days ?? 14;
  const out: { date: Date; freeCount: number }[] = [];

  for (let offset = 0; offset < total; offset++) {
    const date = startOfDay(new Date(now.getTime() + offset * 86_400_000));

    const { slots } = await getAvailability({
      serviceId: input.serviceId,
      professionalId: input.professionalId,
      date,
      now,
    });
    const freeCount = slots.filter((s) => s.available).length;
    if (freeCount > 0) out.push({ date, freeCount });
  }

  return out;
}

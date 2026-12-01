/**
 * Disponibilidad y reglas de agenda (spec §6.1).
 *
 * La parte pura vive aquí para poder probarla sin base de datos:
 * disponibilidad = horario del profesional ∩ espacio libre del tipo adecuado
 * ∩ sin choque con otras citas.
 */

import {
  APPOINTMENT_TRANSITIONS,
  type AppointmentStatus,
} from "@/lib/enums";

export type Interval = { startsAt: Date; endsAt: Date };

export type SlotCandidate = {
  /** "HH:MM" en la zona de la clínica. */
  label: string;
  startsAt: Date;
  endsAt: Date;
};

export type Slot = SlotCandidate & {
  available: boolean;
  /** Motivo de la indisponibilidad, para depurar y para `title`. */
  reason?: "PAST" | "OUT_OF_SHIFT" | "PROFESSIONAL_BUSY" | "NO_ROOM";
};

/** Estados que ocupan el horario del profesional y el espacio. */
export const BLOCKING_STATUSES: AppointmentStatus[] = [
  "PENDING_CONFIRMATION",
  "CONFIRMED",
  "CHECKED_IN",
  "IN_CONSULTATION",
  "COMPLETED",
];

export function overlaps(a: Interval, b: Interval): boolean {
  return a.startsAt < b.endsAt && b.startsAt < a.endsAt;
}

/** Un bloque de turno semanal del profesional. */
export type Shift = { weekday: number; startMin: number; endMin: number };

export function withinShift(
  slot: { weekday: number; startMin: number; endMin: number },
  shifts: Shift[],
): boolean {
  return shifts.some(
    (s) =>
      s.weekday === slot.weekday &&
      slot.startMin >= s.startMin &&
      slot.endMin <= s.endMin,
  );
}

export type AvailabilityInput = {
  candidates: SlotCandidate[];
  /** Día de la semana y minutos de cada candidato, ya calculados en la TZ de la clínica. */
  candidateMeta: { weekday: number; startMin: number; endMin: number }[];
  shifts: Shift[];
  professionalBusy: Interval[];
  /** Espacios elegibles para el servicio, con sus intervalos ocupados. */
  rooms: { id: string; busy: Interval[] }[];
  now: Date;
  /** Antelación mínima para reservar (minutos). */
  leadTimeMin?: number;
};

export type AvailabilityResult = {
  slots: Slot[];
  /** Espacio sugerido por horario, para pre-asignar consultorio al reservar. */
  roomByLabel: Record<string, string | null>;
};

export function computeAvailability(input: AvailabilityInput): AvailabilityResult {
  const leadMs = (input.leadTimeMin ?? 60) * 60_000;
  const earliest = new Date(input.now.getTime() + leadMs);

  const slots: Slot[] = [];
  const roomByLabel: Record<string, string | null> = {};

  input.candidates.forEach((candidate, index) => {
    const meta = input.candidateMeta[index];
    const interval = { startsAt: candidate.startsAt, endsAt: candidate.endsAt };

    if (candidate.startsAt < earliest) {
      slots.push({ ...candidate, available: false, reason: "PAST" });
      roomByLabel[candidate.label] = null;
      return;
    }

    if (!withinShift(meta, input.shifts)) {
      slots.push({ ...candidate, available: false, reason: "OUT_OF_SHIFT" });
      roomByLabel[candidate.label] = null;
      return;
    }

    if (input.professionalBusy.some((busy) => overlaps(interval, busy))) {
      slots.push({ ...candidate, available: false, reason: "PROFESSIONAL_BUSY" });
      roomByLabel[candidate.label] = null;
      return;
    }

    const freeRoom = input.rooms.find(
      (room) => !room.busy.some((busy) => overlaps(interval, busy)),
    );

    if (!freeRoom) {
      slots.push({ ...candidate, available: false, reason: "NO_ROOM" });
      roomByLabel[candidate.label] = null;
      return;
    }

    slots.push({ ...candidate, available: true });
    roomByLabel[candidate.label] = freeRoom.id;
  });

  return { slots, roomByLabel };
}

// --------------------------------------------------------- Máquina de estados

export function canTransition(
  from: AppointmentStatus,
  to: AppointmentStatus,
): boolean {
  return APPOINTMENT_TRANSITIONS[from].includes(to);
}

export class InvalidTransitionError extends Error {
  constructor(from: AppointmentStatus, to: AppointmentStatus) {
    super(`No se puede pasar la cita de "${from}" a "${to}".`);
    this.name = "InvalidTransitionError";
  }
}

export function assertTransition(
  from: AppointmentStatus,
  to: AppointmentStatus,
): void {
  if (!canTransition(from, to)) throw new InvalidTransitionError(from, to);
}

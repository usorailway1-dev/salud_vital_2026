import { describe, expect, it } from "vitest";
import {
  assertTransition,
  canTransition,
  computeAvailability,
  overlaps,
  withinShift,
  type Shift,
  type SlotCandidate,
} from "@/lib/scheduling";

/** Disponibilidad y máquina de estados de la cita (spec §6.1, §17). */

const BASE = new Date("2026-11-26T14:00:00.000Z"); // jueves

function candidate(hour: number, minutes = 0, durationMin = 60): SlotCandidate {
  const startsAt = new Date(BASE);
  startsAt.setUTCHours(hour, minutes, 0, 0);
  return {
    label: `${String(hour).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`,
    startsAt,
    endsAt: new Date(startsAt.getTime() + durationMin * 60_000),
  };
}

const shifts: Shift[] = [{ weekday: 4, startMin: 8 * 60, endMin: 20 * 60 }];

function metaOf(candidates: SlotCandidate[], durationMin = 60) {
  return candidates.map((c) => {
    const startMin = c.startsAt.getUTCHours() * 60 + c.startsAt.getUTCMinutes();
    return { weekday: 4, startMin, endMin: startMin + durationMin };
  });
}

describe("overlaps", () => {
  it("detecta traslape parcial y lo ignora cuando solo se tocan los extremos", () => {
    const a = { startsAt: new Date("2026-11-26T10:00Z"), endsAt: new Date("2026-11-26T11:00Z") };
    const b = { startsAt: new Date("2026-11-26T10:30Z"), endsAt: new Date("2026-11-26T11:30Z") };
    const c = { startsAt: new Date("2026-11-26T11:00Z"), endsAt: new Date("2026-11-26T12:00Z") };
    expect(overlaps(a, b)).toBe(true);
    expect(overlaps(a, c)).toBe(false);
  });
});

describe("withinShift", () => {
  it("exige que la cita quepa completa dentro del turno", () => {
    expect(withinShift({ weekday: 4, startMin: 600, endMin: 660 }, shifts)).toBe(true);
    expect(withinShift({ weekday: 4, startMin: 1180, endMin: 1240 }, shifts)).toBe(false);
    expect(withinShift({ weekday: 0, startMin: 600, endMin: 660 }, shifts)).toBe(false);
  });
});

describe("computeAvailability", () => {
  const candidates = [candidate(10), candidate(11), candidate(12)];
  const now = new Date("2026-11-26T06:00:00.000Z");

  it("marca libre un horario con turno y espacio disponibles", () => {
    const { slots, roomByLabel } = computeAvailability({
      candidates,
      candidateMeta: metaOf(candidates),
      shifts,
      professionalBusy: [],
      rooms: [{ id: "c3", busy: [] }],
      now,
    });
    expect(slots.every((s) => s.available)).toBe(true);
    expect(roomByLabel["10:00"]).toBe("c3");
  });

  it("bloquea el horario si el profesional ya está ocupado", () => {
    const { slots } = computeAvailability({
      candidates,
      candidateMeta: metaOf(candidates),
      shifts,
      professionalBusy: [
        { startsAt: candidates[1].startsAt, endsAt: candidates[1].endsAt },
      ],
      rooms: [{ id: "c3", busy: [] }],
      now,
    });
    expect(slots[1].available).toBe(false);
    expect(slots[1].reason).toBe("PROFESSIONAL_BUSY");
  });

  it("bloquea el horario si no queda ningún espacio libre", () => {
    const { slots } = computeAvailability({
      candidates,
      candidateMeta: metaOf(candidates),
      shifts,
      professionalBusy: [],
      rooms: [
        { id: "c3", busy: [{ startsAt: candidates[0].startsAt, endsAt: candidates[0].endsAt }] },
      ],
      now,
    });
    expect(slots[0].available).toBe(false);
    expect(slots[0].reason).toBe("NO_ROOM");
  });

  it("usa el segundo espacio cuando el primero está ocupado", () => {
    const { slots, roomByLabel } = computeAvailability({
      candidates: [candidates[0]],
      candidateMeta: metaOf([candidates[0]]),
      shifts,
      professionalBusy: [],
      rooms: [
        { id: "c3", busy: [{ startsAt: candidates[0].startsAt, endsAt: candidates[0].endsAt }] },
        { id: "c4", busy: [] },
      ],
      now,
    });
    expect(slots[0].available).toBe(true);
    expect(roomByLabel["10:00"]).toBe("c4");
  });

  it("no ofrece horarios dentro del tiempo mínimo de antelación", () => {
    const { slots } = computeAvailability({
      candidates,
      candidateMeta: metaOf(candidates),
      shifts,
      professionalBusy: [],
      rooms: [{ id: "c3", busy: [] }],
      now: new Date("2026-11-26T10:30:00.000Z"),
      leadTimeMin: 60,
    });
    expect(slots[0].reason).toBe("PAST");
    expect(slots[1].reason).toBe("PAST");
    expect(slots[2].available).toBe(true);
  });

  it("no ofrece horarios fuera del turno del profesional", () => {
    const late = [candidate(21)];
    const { slots } = computeAvailability({
      candidates: late,
      candidateMeta: metaOf(late),
      shifts,
      professionalBusy: [],
      rooms: [{ id: "c3", busy: [] }],
      now,
    });
    expect(slots[0].reason).toBe("OUT_OF_SHIFT");
  });
});

describe("máquina de estados de la cita", () => {
  it("sigue el camino feliz del prototipo", () => {
    expect(canTransition("PENDING_CONFIRMATION", "CONFIRMED")).toBe(true);
    expect(canTransition("CONFIRMED", "CHECKED_IN")).toBe(true);
    expect(canTransition("CHECKED_IN", "IN_CONSULTATION")).toBe(true);
    expect(canTransition("IN_CONSULTATION", "COMPLETED")).toBe(true);
  });

  it("no permite saltarse el registro de llegada", () => {
    expect(canTransition("CONFIRMED", "IN_CONSULTATION")).toBe(false);
    expect(canTransition("PENDING_CONFIRMATION", "CHECKED_IN")).toBe(false);
  });

  it("no permite cancelar después del check-in", () => {
    expect(canTransition("CHECKED_IN", "CANCELLED")).toBe(false);
    expect(canTransition("COMPLETED", "CANCELLED")).toBe(false);
  });

  it("los estados finales no admiten transiciones", () => {
    for (const final of ["COMPLETED", "CANCELLED", "NO_SHOW"] as const) {
      expect(canTransition(final, "CONFIRMED")).toBe(false);
    }
  });

  it("assertTransition lanza con un mensaje en español", () => {
    expect(() => assertTransition("COMPLETED", "CANCELLED")).toThrowError(
      /No se puede pasar la cita/,
    );
  });
});

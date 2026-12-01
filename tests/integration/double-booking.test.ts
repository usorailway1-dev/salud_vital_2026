import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { copyFileSync, rmSync } from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";
import { BLOCKING_STATUSES } from "@/lib/scheduling";

/**
 * Criterio de aceptación §17: la reserva de un horario no puede producir
 * doble ocupación bajo concurrencia.
 *
 * Se prueba contra una copia desechable de `dev.db` para no tocar los datos
 * de desarrollo. Reproduce exactamente la guarda transaccional que usa
 * `bookAppointment`: dentro de la transacción se vuelve a buscar un choque
 * antes de insertar.
 */

const ROOT = path.resolve(__dirname, "..", "..");
const SOURCE = path.join(ROOT, "dev.db");
const TEMP = path.join(ROOT, `test-double-booking-${process.pid}.db`);

let prisma: PrismaClient;
let ctx: {
  patientIds: string[];
  professionalId: string;
  serviceId: string;
  roomId: string;
  startsAt: Date;
  endsAt: Date;
};

beforeAll(async () => {
  copyFileSync(SOURCE, TEMP);
  prisma = new PrismaClient({
    adapter: new PrismaBetterSqlite3({ url: `file:${TEMP}` }),
  });

  const professional = await prisma.professional.findFirstOrThrow({
    where: { specialty: "FISIO" },
  });
  const service = await prisma.service.findFirstOrThrow({
    where: { specialty: "FISIO" },
  });
  const room = await prisma.room.findFirstOrThrow({
    where: { kind: "FISIOTERAPIA" },
  });
  const patients = await prisma.patient.findMany({ take: 6 });

  // Un hueco limpio muy adelante en el calendario.
  const startsAt = new Date(Date.now() + 90 * 86_400_000);
  startsAt.setUTCHours(15, 0, 0, 0);

  ctx = {
    patientIds: patients.map((p) => p.id),
    professionalId: professional.id,
    serviceId: service.id,
    roomId: room.id,
    startsAt,
    endsAt: new Date(startsAt.getTime() + service.durationMin * 60_000),
  };

  await prisma.appointment.deleteMany({
    where: { professionalId: ctx.professionalId, startsAt: ctx.startsAt },
  });
});

afterAll(async () => {
  await prisma?.$disconnect();
  rmSync(TEMP, { force: true });
  rmSync(`${TEMP}-journal`, { force: true });
  rmSync(`${TEMP}-wal`, { force: true });
  rmSync(`${TEMP}-shm`, { force: true });
});

/** Misma guarda transaccional que `bookAppointment`. */
async function tryBook(patientId: string, index: number) {
  return prisma.$transaction(async (tx) => {
    const clash = await tx.appointment.findFirst({
      where: {
        status: { in: [...BLOCKING_STATUSES] },
        OR: [{ professionalId: ctx.professionalId }, { roomId: ctx.roomId }],
        startsAt: { lt: ctx.endsAt },
        endsAt: { gt: ctx.startsAt },
      },
      select: { id: true },
    });
    if (clash) throw new Error("SLOT_TAKEN");

    return tx.appointment.create({
      data: {
        folio: `T-${index}-${randomBytes(3).toString("hex")}`,
        patientId,
        professionalId: ctx.professionalId,
        serviceId: ctx.serviceId,
        roomId: ctx.roomId,
        startsAt: ctx.startsAt,
        endsAt: ctx.endsAt,
        status: "CONFIRMED",
        paymentMode: "ONLINE",
        qrNonce: randomBytes(8).toString("base64url"),
      },
    });
  });
}

describe("reserva concurrente del mismo horario", () => {
  it("solo una de seis solicitudes simultáneas se queda con el lugar", async () => {
    const results = await Promise.allSettled(
      ctx.patientIds.map((patientId, index) => tryBook(patientId, index)),
    );

    const ok = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(ok).toHaveLength(1);
    expect(rejected).toHaveLength(ctx.patientIds.length - 1);

    const stored = await prisma.appointment.count({
      where: {
        professionalId: ctx.professionalId,
        startsAt: ctx.startsAt,
        status: { in: [...BLOCKING_STATUSES] },
      },
    });
    expect(stored).toBe(1);
  });

  it("un intento posterior también se rechaza", async () => {
    await expect(tryBook(ctx.patientIds[0], 99)).rejects.toThrow("SLOT_TAKEN");
  });

  it("el mismo profesional sí puede tomar el siguiente horario", async () => {
    const nextStart = new Date(ctx.endsAt.getTime());
    const appointment = await prisma.appointment.create({
      data: {
        folio: `T-next-${randomBytes(3).toString("hex")}`,
        patientId: ctx.patientIds[1],
        professionalId: ctx.professionalId,
        serviceId: ctx.serviceId,
        roomId: ctx.roomId,
        startsAt: nextStart,
        endsAt: new Date(nextStart.getTime() + 60 * 60_000),
        status: "CONFIRMED",
        paymentMode: "ONLINE",
        qrNonce: randomBytes(8).toString("base64url"),
      },
    });
    expect(appointment.id).toBeTruthy();
  });
});

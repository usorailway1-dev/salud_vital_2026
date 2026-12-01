import Link from "next/link";
import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import QRCode from "qrcode";

import { prisma } from "@/lib/db";
import { requirePatient } from "@/lib/auth";
import { publishAll } from "@/lib/events";
import { PAYMENT_MODE_LABEL, SPECIALTY_TINT } from "@/lib/enums";
import { dayNumber, monthAbbr, relativeDay, time } from "@/lib/format";
import { Badge, Card, EmptyState } from "@/components/ui/primitives";
import { IconCalendar, IconMapPin } from "@/components/ui/icons";
import { getNextAppointment } from "@/server/queries/home";
import { buildCheckInToken, qrIsOpen, QR_WINDOW_BEFORE_MS } from "@/server/qr";
import { fail, type ActionResult } from "@/server/types";
import { QrSheet } from "@/components/app/home/qr-sheet";

/**
 * Próxima cita del paciente con su QR de llegada (spec §7.1).
 * El QR se genera en el servidor a partir de un token firmado ligado a la
 * cita y a su `nonce` de un solo uso.
 */

/**
 * Atajo de demostración: hace el check-in sin pasar por recepción.
 * Solo existe con `NODE_ENV=development` (spec §7.1).
 */
async function simulateCheckIn(appointmentId: string): Promise<ActionResult> {
  "use server";

  if (process.env.NODE_ENV !== "development") {
    return fail("Esta acción solo existe en el entorno de desarrollo.");
  }

  const { patientId } = await requirePatient();

  const appointment = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: { room: true, professional: true, patient: true },
  });
  if (!appointment || appointment.patientId !== patientId) {
    return fail("No encontramos la cita.");
  }
  if (appointment.status === "CHECKED_IN") return { ok: true };
  if (!["PENDING_CONFIRMATION", "CONFIRMED"].includes(appointment.status)) {
    return fail("Esta cita ya no admite registro de llegada.");
  }

  await prisma.appointment.update({
    where: { id: appointment.id },
    data: {
      status: "CHECKED_IN",
      checkInAt: new Date(),
      checkInMethod: "QR",
      qrUsedAt: new Date(),
      // El QR es de un solo uso: rotamos el nonce al consumirlo.
      qrNonce: randomBytes(12).toString("base64url"),
    },
  });

  publishAll(
    [
      `patient:${appointment.patientId}`,
      `user:${appointment.patient.userId}`,
      `professional:${appointment.professionalId}`,
      `user:${appointment.professional.userId}`,
      "ops",
    ],
    {
      type: "checkin",
      appointmentId: appointment.id,
      patientId: appointment.patientId,
      roomName: appointment.room?.name ?? null,
    },
  );

  revalidatePath("/app");
  revalidatePath("/pro");
  return { ok: true };
}

export async function NextAppointment({ patientId }: { patientId: string }) {
  const appointment = await getNextAppointment(patientId);

  if (!appointment) {
    return (
      <div className="px-5">
        <Card>
          <EmptyState
            icon={<IconCalendar size={22} />}
            title="No tienes citas programadas"
            description="Agenda con el área que necesites y te esperamos en la clínica."
            action={
              <Link href="/app/agendar" className="sv-btn sv-btn-primary">
                Agendar cita
              </Link>
            }
          />
        </Card>
      </div>
    );
  }

  const startsAt = new Date(appointment.startsAt);
  const endsAt = new Date(appointment.endsAt);
  const tint = SPECIALTY_TINT[appointment.specialty];

  const token = buildCheckInToken({
    appointmentId: appointment.id,
    nonce: appointment.qrNonce,
    endsAt,
  });
  const qrDataUrl = await QRCode.toDataURL(token, {
    width: 520,
    margin: 1,
    errorCorrectionLevel: "M",
    color: { dark: "#0E3B52", light: "#FFFFFF" },
  });

  const opensAt = new Date(startsAt.getTime() - QR_WINDOW_BEFORE_MS);

  return (
    <div className="px-5">
      <Card className="animate-[var(--animate-enter)] p-4">
        <div className="flex items-start gap-3.5">
          <div
            className="flex h-[58px] w-[52px] shrink-0 flex-col items-center justify-center rounded-[14px]"
            style={{ background: tint.bg, color: tint.fg }}
            aria-hidden="true"
          >
            <span className="sv-label leading-none">{monthAbbr(startsAt)}</span>
            <span className="font-display text-[22px] font-bold leading-tight">
              {dayNumber(startsAt)}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <p className="sv-label text-muted">
              Próxima cita · {relativeDay(startsAt)}
            </p>
            <h2 className="mt-0.5 font-display text-[17px] font-bold text-navy">
              {appointment.serviceName} · {time(startsAt)}
            </h2>
            <p className="text-[13px] text-ink-2">{appointment.professionalName}</p>
            {appointment.roomName && (
              <p className="mt-0.5 flex items-center gap-1 text-[12.5px] text-muted">
                <IconMapPin size={14} />
                {appointment.roomName}
              </p>
            )}
          </div>

          <Badge tone={appointment.paymentMode === "ONLINE" ? "green" : "orange"}>
            {PAYMENT_MODE_LABEL[appointment.paymentMode]}
          </Badge>
        </div>

        <QrSheet
          appointmentId={appointment.id}
          qrDataUrl={qrDataUrl}
          folioLine={`${appointment.patientFolio} · ${appointment.folio}`}
          serviceName={appointment.serviceName}
          roomName={appointment.roomName}
          startsAtLabel={`${relativeDay(startsAt)} ${time(startsAt)}`}
          windowOpen={qrIsOpen(startsAt, endsAt)}
          opensAtLabel={`${relativeDay(opensAt)} a las ${time(opensAt)}`}
          alreadyCheckedIn={appointment.status === "CHECKED_IN"}
          simulateAction={
            process.env.NODE_ENV === "development" ? simulateCheckIn : undefined
          }
        />
      </Card>
    </div>
  );
}

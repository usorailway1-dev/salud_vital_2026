"use client";

import { cn } from "@/lib/cn";
import {
  APPOINTMENT_STATUS_LABEL,
  PAYMENT_MODE_LABEL,
  SPECIALTY_SHORT,
  SPECIALTY_TINT,
  type AppointmentStatus,
} from "@/lib/enums";
import { dayNumber, money, monthAbbr, shortDate, time } from "@/lib/format";
import { Badge, type BadgeTone } from "@/components/ui/primitives";
import { IconDownload } from "@/components/ui/icons";
import { AppointmentActions } from "@/components/app/citas/appointment-actions";
import type { AppointmentDTO } from "@/server/queries/citas";

/** Tono del badge de estado (spec §7.2). */
const STATUS_TONE: Record<AppointmentStatus, BadgeTone> = {
  PENDING_CONFIRMATION: "orange",
  CONFIRMED: "green",
  CHECKED_IN: "green",
  IN_CONSULTATION: "blue",
  COMPLETED: "neutral",
  CANCELLED: "red",
  NO_SHOW: "red",
};

function DateBlock({
  date,
  specialty,
  muted,
}: {
  date: Date;
  specialty: AppointmentDTO["specialty"];
  muted?: boolean;
}) {
  const tint = SPECIALTY_TINT[specialty];
  return (
    <div
      className="flex h-[58px] w-[52px] shrink-0 flex-col items-center justify-center rounded-[14px]"
      style={
        muted
          ? { background: "#EEF2F7", color: "#8A97A6" }
          : { background: tint.bg, color: tint.fg }
      }
      aria-hidden="true"
    >
      <span className="sv-label leading-none">{monthAbbr(date)}</span>
      <span className="font-display text-[22px] font-bold leading-tight">
        {dayNumber(date)}
      </span>
    </div>
  );
}

/** Tarjeta de cita próxima con sus acciones. */
export function AppointmentCard({
  appointment,
  highlighted,
  cancellationNotice,
}: {
  appointment: AppointmentDTO;
  highlighted?: boolean;
  /** Política de cancelación vigente, redactada por el servidor. */
  cancellationNotice: string;
}) {
  const startsAt = new Date(appointment.startsAt);
  const cancelled = appointment.status === "CANCELLED";
  const area = SPECIALTY_SHORT[appointment.specialty];

  return (
    <article
      className={cn(
        "sv-card p-4 transition-opacity",
        cancelled && "opacity-60",
        highlighted && "border-blue ring-2 ring-ice",
      )}
    >
      <div className="flex items-start gap-3.5">
        <DateBlock
          date={startsAt}
          specialty={appointment.specialty}
          muted={cancelled}
        />

        <div className="min-w-0 flex-1">
          <h3 className="font-display text-[16px] font-bold leading-tight text-navy">
            {area} · {time(startsAt)}
          </h3>
          <p className="mt-0.5 text-[13px] text-ink-2">
            {appointment.professionalName}
          </p>
          <p className="text-[12.5px] text-muted">
            {[appointment.roomName, PAYMENT_MODE_LABEL[appointment.paymentMode]]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>

        <Badge tone={STATUS_TONE[appointment.status]}>
          {APPOINTMENT_STATUS_LABEL[appointment.status]}
        </Badge>
      </div>

      <AppointmentActions appointment={appointment} notice={cancellationNotice} />
    </article>
  );
}

/** Tarjeta del historial: incluye monto y enlace al comprobante (spec §7.2). */
export function HistoryCard({ appointment }: { appointment: AppointmentDTO }) {
  const startsAt = new Date(appointment.startsAt);
  const area = SPECIALTY_SHORT[appointment.specialty];
  const session =
    appointment.sessionNumber && appointment.sessionTotal
      ? ` · sesión ${appointment.sessionNumber} de ${appointment.sessionTotal}`
      : "";

  return (
    <article className="sv-card p-4">
      <div className="flex items-start gap-3.5">
        <DateBlock date={startsAt} specialty={appointment.specialty} muted />

        <div className="min-w-0 flex-1">
          <h3 className="font-display text-[15px] font-bold leading-tight text-navy">
            {area}
            {session}
          </h3>
          <p className="mt-0.5 text-[12.5px] text-muted">
            {shortDate(startsAt)} · {time(startsAt)} ·{" "}
            {appointment.professionalName}
          </p>
        </div>

        <div className="shrink-0 text-right">
          <p className="font-display text-[15px] font-bold text-navy">
            {appointment.paidAmount > 0 ? money(appointment.paidAmount) : "—"}
          </p>
          <Badge tone={STATUS_TONE[appointment.status]} className="mt-1">
            {APPOINTMENT_STATUS_LABEL[appointment.status]}
          </Badge>
        </div>
      </div>

      {appointment.hasReceipt && (
        <a
          href={`/api/documentos?tipo=comprobante&id=${appointment.id}`}
          target="_blank"
          rel="noreferrer"
          className="sv-press mt-3 flex min-h-11 items-center gap-2 border-t border-line pt-3 text-[13px] font-semibold text-blue"
        >
          <IconDownload size={16} />
          Ver comprobante (PDF)
        </a>
      )}
    </article>
  );
}

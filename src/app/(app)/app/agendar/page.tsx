import { requirePatient } from "@/lib/auth";
import { getAvailability, getAvailableDays } from "@/server/availability";
import {
  getBookingOptions,
  getPaymentContext,
  getRescheduleContext,
  SERVICE_SLUG,
  type ScheduleResult,
} from "@/server/queries/citas";
import type { Specialty } from "@/lib/enums";
import { BookingWizard } from "@/components/app/agendar/booking-wizard";

export const dynamic = "force-dynamic";

/**
 * Disponibilidad real del paso 2 (spec §7.3).
 * Se ejecuta siempre en el servidor: el cliente nunca consulta la agenda.
 */
async function buildSchedule(input: {
  serviceId: string;
  professionalId: string;
  dateISO: string | null;
  excludeAppointmentId?: string;
}): Promise<ScheduleResult> {
  const days = await getAvailableDays({
    serviceId: input.serviceId,
    professionalId: input.professionalId,
    days: 14,
  });

  const requested = input.dateISO ? new Date(input.dateISO) : null;
  const date =
    requested && !Number.isNaN(requested.getTime())
      ? requested
      : (days[0]?.date ?? new Date());

  const { slots } = await getAvailability({
    serviceId: input.serviceId,
    professionalId: input.professionalId,
    date,
    excludeAppointmentId: input.excludeAppointmentId,
  });

  return {
    days: days.map((d) => ({
      dateISO: d.date.toISOString(),
      freeCount: d.freeCount,
    })),
    dateISO: date.toISOString(),
    slots: slots.map((s) => ({
      label: s.label,
      startsAt: s.startsAt.toISOString(),
      available: s.available,
      reason: s.reason ?? null,
    })),
  };
}

/** Asistente de 3 pasos para agendar y pagar (spec §7.3). */
export default async function AgendarPage({
  searchParams,
}: {
  searchParams: Promise<{ servicio?: string; reagendar?: string }>;
}) {
  const { patientId } = await requirePatient();
  const params = await searchParams;

  const [options, payment, reschedule] = await Promise.all([
    getBookingOptions(),
    getPaymentContext(patientId),
    params.reagendar
      ? getRescheduleContext(patientId, params.reagendar)
      : Promise.resolve(null),
  ]);

  // `?servicio=nutricion` preselecciona el servicio (lo usan las promociones).
  const slug = params.servicio?.toLowerCase();
  const initialServiceId =
    options.services.find(
      (s) => s.slug === slug || SERVICE_SLUG[s.specialty as Specialty] === slug,
    )?.id ?? null;

  const excludeAppointmentId = reschedule?.appointmentId;

  // Al reagendar entramos directo al paso 2, así que la agenda ya viene lista.
  const initialSchedule = reschedule
    ? await buildSchedule({
        serviceId: reschedule.serviceId,
        professionalId: reschedule.professionalId,
        dateISO: null,
        excludeAppointmentId,
      })
    : null;

  async function loadSchedule(input: {
    serviceId: string;
    professionalId: string;
    dateISO: string | null;
  }): Promise<ScheduleResult> {
    "use server";
    await requirePatient();
    return buildSchedule({ ...input, excludeAppointmentId });
  }

  return (
    <BookingWizard
      options={options}
      payment={payment}
      loadSchedule={loadSchedule}
      initialServiceId={initialServiceId}
      reschedule={reschedule}
      initialSchedule={initialSchedule}
    />
  );
}

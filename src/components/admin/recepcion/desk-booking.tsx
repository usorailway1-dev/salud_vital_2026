"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";

import { cn } from "@/lib/cn";
import { addDays, dayKey, money, shortDate } from "@/lib/format";
import { SPECIALTY_SHORT, type RoomKind } from "@/lib/enums";
import { Avatar, Badge, Notice, Spinner } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/sheet";
import { Field, RadioCard } from "@/components/ui/controls";
import { useToast } from "@/components/ui/toast";
import { IconCalendarPlus, IconSearch } from "@/components/ui/icons";
import {
  deskBookAppointment,
  findPatients,
  getDeskSlots,
  type DeskSlot,
} from "@/server/actions/admin";
import { rescheduleAppointment } from "@/server/actions/appointments";
import type {
  DeskBookingOptions,
  PatientOption,
} from "@/server/queries/admin";

/**
 * Agendar y reagendar en nombre del paciente (spec §9.5).
 * Queda registrado quién lo hizo: la acción del servidor guarda el actor en
 * `Appointment.createdById` y en la bitácora.
 */

const DAYS_AHEAD = 21;

function nextDays(count: number): { key: string; label: string }[] {
  const today = new Date();
  return Array.from({ length: count }, (_, index) => {
    const date = addDays(today, index);
    return {
      key: dayKey(date),
      label: index === 0 ? "Hoy" : index === 1 ? "Mañana" : shortDate(date),
    };
  });
}

function SlotGrid({
  slots,
  loading,
  value,
  onChange,
}: {
  slots: DeskSlot[];
  loading: boolean;
  value: string | null;
  onChange: (startsAt: string) => void;
}) {
  if (loading) {
    return (
      <p className="flex items-center gap-2 py-3 text-[13px] text-muted">
        <Spinner size={15} />
        Buscando horarios libres…
      </p>
    );
  }

  if (slots.length === 0) {
    return (
      <p className="py-3 text-[13px] text-muted">
        Elige un servicio, un profesional y una fecha para ver los horarios.
      </p>
    );
  }

  if (!slots.some((slot) => slot.available)) {
    return (
      <p className="py-3 text-[13px] text-muted">
        No hay horarios libres ese día. Prueba con otra fecha.
      </p>
    );
  }

  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {slots.map((slot) => (
        <button
          key={slot.label}
          type="button"
          disabled={!slot.available}
          aria-pressed={value === slot.startsAt}
          onClick={() => onChange(slot.startsAt)}
          className={cn(
            "sv-press flex min-h-11 items-center justify-center rounded-[12px] border text-[13px] font-semibold transition-colors",
            !slot.available && "border-line bg-disabled text-disabled-ink line-through",
            slot.available && value === slot.startsAt
              ? "border-navy bg-navy text-white"
              : slot.available && "border-line-2 bg-white text-navy",
          )}
        >
          {slot.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------ Agendar (crear) */

export function DeskBookingDialog({
  open,
  onClose,
  options,
  room,
}: {
  open: boolean;
  onClose: () => void;
  options: DeskBookingOptions;
  room?: { id: string; code: string; name: string; kind: RoomKind } | null;
}) {
  const router = useRouter();
  const toast = useToast();

  const days = useMemo(() => nextDays(DAYS_AHEAD), []);
  const services = useMemo(
    () =>
      room
        ? options.services.filter((service) => service.roomKind === room.kind)
        : options.services,
    [options.services, room],
  );

  const [query, setQuery] = useState("");
  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [patient, setPatient] = useState<PatientOption | null>(null);
  const [serviceId, setServiceId] = useState<string>("");
  const [professionalId, setProfessionalId] = useState<string>("");
  const [dateKey, setDateKey] = useState<string>(days[0]?.key ?? "");
  const [slots, setSlots] = useState<DeskSlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [startsAt, setStartsAt] = useState<string | null>(null);
  const [payment, setPayment] = useState<"AT_DESK" | "CASH" | "TERMINAL">(
    "AT_DESK",
  );
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [pending, startTransition] = useTransition();

  const service = services.find((s) => s.id === serviceId) ?? null;
  const professionals = service
    ? options.professionals.filter((p) => p.specialty === service.specialty)
    : [];

  // Búsqueda de paciente con una pequeña espera para no consultar por letra.
  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) return;
    const timer = setTimeout(async () => {
      const result = await findPatients(term);
      setSearching(false);
      setPatients(result.ok ? result.patients : []);
      if (!result.ok) setError(result.error);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  // Horarios disponibles del día elegido.
  useEffect(() => {
    if (!serviceId || !professionalId || !dateKey) return;
    let cancelled = false;
    void getDeskSlots({ serviceId, professionalId, dateKey }).then((result) => {
      if (cancelled) return;
      setLoadingSlots(false);
      setSlots(result.ok ? result.slots : []);
      if (!result.ok) setError(result.error);
    });
    return () => {
      cancelled = true;
    };
  }, [serviceId, professionalId, dateKey]);

  /** Cada cambio que invalida los horarios los vuelve a pedir. */
  const resetSlots = (willLoad: boolean) => {
    setSlots([]);
    setStartsAt(null);
    setLoadingSlots(willLoad);
  };

  const reset = () => {
    setQuery("");
    setPatients([]);
    setPatient(null);
    setServiceId("");
    setProfessionalId("");
    setDateKey(days[0]?.key ?? "");
    setSlots([]);
    setStartsAt(null);
    setPayment("AT_DESK");
    setError(null);
  };

  const close = () => {
    reset();
    onClose();
  };

  const onSubmit = () => {
    if (!patient || !service || !professionalId || !startsAt) return;
    setError(null);
    startTransition(async () => {
      const result = await deskBookAppointment({
        patientId: patient.id,
        serviceId: service.id,
        professionalId,
        startsAt,
        payment,
        roomId: room?.id,
      });
      if (result.ok) {
        toast.success(`Cita ${result.folio} agendada`);
        close();
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  };

  const ready = Boolean(patient && service && professionalId && startsAt);

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Agendar en nombre del paciente"
      subtitle={
        room
          ? `El espacio ${room.code} · ${room.name} queda preseleccionado.`
          : "Queda registrado que la cita se agendó desde recepción."
      }
      footer={
        <>
          <button
            type="button"
            onClick={close}
            className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onSubmit}
            disabled={!ready || pending}
            className="sv-btn sv-btn-primary h-11 min-h-11 px-4 text-[13px]"
          >
            {pending && <Spinner size={15} />}
            {pending ? "Agendando…" : "Agendar cita"}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {error && (
          <Notice tone="danger">
            <span role="alert">{error}</span>
          </Notice>
        )}

        <Field label="Paciente" required hint="Busca por nombre o expediente.">
          {patient ? (
            <div className="flex items-center gap-3 rounded-[14px] border border-blue bg-ice p-3">
              <Avatar
                initials={patient.initials}
                color={patient.avatarColor}
                size={36}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-bold text-navy">
                  {patient.name}
                </p>
                <p className="text-[12px] text-muted">{patient.folio}</p>
              </div>
              <button
                type="button"
                onClick={() => setPatient(null)}
                className="sv-btn sv-btn-secondary h-10 min-h-10 px-3 text-[12.5px]"
              >
                Cambiar
              </button>
            </div>
          ) : (
            <>
              <div className="relative">
                <span
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                >
                  <IconSearch size={17} />
                </span>
                <input
                  value={query}
                  onChange={(event) => {
                    const value = event.target.value;
                    setQuery(value);
                    const ready = value.trim().length >= 2;
                    setSearching(ready);
                    if (!ready) setPatients([]);
                  }}
                  placeholder="Mariana López o PAC-00482"
                  className="sv-input pl-10"
                  autoComplete="off"
                  aria-label="Buscar paciente"
                />
              </div>
              {searching && (
                <p className="mt-2 flex items-center gap-2 text-[12.5px] text-muted">
                  <Spinner size={13} />
                  Buscando…
                </p>
              )}
              {!searching && query.trim().length >= 2 && patients.length === 0 && (
                <p className="mt-2 text-[12.5px] text-muted">
                  No encontramos pacientes con ese criterio.
                </p>
              )}
              {patients.length > 0 && (
                <ul className="mt-2 divide-y divide-line overflow-hidden rounded-[14px] border border-line">
                  {patients.map((option) => (
                    <li key={option.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setPatient(option);
                          setPatients([]);
                          setQuery("");
                        }}
                        className="sv-press flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left hover:bg-bg"
                      >
                        <Avatar
                          initials={option.initials}
                          color={option.avatarColor}
                          size={30}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] font-semibold text-navy">
                            {option.name}
                          </span>
                          <span className="block text-[11.5px] text-muted">
                            {option.folio}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </Field>

        <Field label="Servicio" required>
          <select
            className="sv-input"
            value={serviceId}
            onChange={(event) => {
              setServiceId(event.target.value);
              setProfessionalId("");
              resetSlots(false);
            }}
          >
            <option value="">Elige el servicio</option>
            {services.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name} · {money(option.priceMXN)} ·{" "}
                {option.durationMin} min
              </option>
            ))}
          </select>
        </Field>

        <Field label="Profesional" required>
          <select
            className="sv-input"
            value={professionalId}
            disabled={!service}
            onChange={(event) => {
              setProfessionalId(event.target.value);
              resetSlots(Boolean(serviceId && event.target.value && dateKey));
            }}
          >
            <option value="">
              {service ? "Elige al profesional" : "Primero elige el servicio"}
            </option>
            {professionals.map((option) => (
              <option key={option.id} value={option.id}>
                {option.title} {option.name}
                {option.subspecialty ? ` · ${option.subspecialty}` : ""}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Fecha" required>
          <div className="sv-scroll-x flex gap-2 pb-1">
            {days.map((day) => (
              <button
                key={day.key}
                type="button"
                aria-pressed={dateKey === day.key}
                onClick={() => setDateKey(day.key)}
                className="sv-chip sv-press"
              >
                {day.label}
              </button>
            ))}
          </div>
        </Field>

        <Field label="Horario" required>
          <SlotGrid
            slots={slots}
            loading={loadingSlots}
            value={startsAt}
            onChange={setStartsAt}
          />
        </Field>

        <fieldset className="space-y-2">
          <legend className="pb-1.5 text-[12.5px] font-semibold text-ink-2">
            Forma de pago
          </legend>
          <RadioCard
            name="desk-payment"
            checked={payment === "AT_DESK"}
            onChange={() => setPayment("AT_DESK")}
            title="Pago en recepción"
            subtitle="La cita queda por confirmar y se cobra cuando el paciente llegue."
          />
          <RadioCard
            name="desk-payment"
            checked={payment === "CASH"}
            onChange={() => setPayment("CASH")}
            title="Cobrar ahora en efectivo"
            subtitle={
              service
                ? `Se registra el cobro de ${money(service.priceMXN)} y la cita queda confirmada.`
                : "Se registra el cobro y la cita queda confirmada."
            }
          />
          <RadioCard
            name="desk-payment"
            checked={payment === "TERMINAL"}
            onChange={() => setPayment("TERMINAL")}
            title="Cobrar ahora con terminal"
            subtitle={
              service
                ? `Se registra el cobro de ${money(service.priceMXN)} y la cita queda confirmada.`
                : "Se registra el cobro y la cita queda confirmada."
            }
          />
        </fieldset>

        {service && (
          <p className="text-[12.5px] text-muted">
            <Badge tone="blue">{SPECIALTY_SHORT[service.specialty]}</Badge>{" "}
            {service.name} · {money(service.priceMXN)}
          </p>
        )}
      </div>
    </Dialog>
  );
}

/** Botón que abre el diálogo de agendar. */
export function DeskBookingButton({
  options,
  room,
  label = "Agendar cita",
  variant = "primary",
}: {
  options: DeskBookingOptions;
  room?: { id: string; code: string; name: string; kind: RoomKind } | null;
  label?: string;
  variant?: "primary" | "secondary" | "special";
}) {
  const [open, setOpen] = useState(false);
  const variants = {
    primary: "sv-btn-primary",
    secondary: "sv-btn-secondary",
    special: "sv-btn-special",
  } as const;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn("sv-btn h-11 min-h-11 px-4 text-[13px]", variants[variant])}
      >
        <IconCalendarPlus size={17} />
        {label}
      </button>
      <DeskBookingDialog
        open={open}
        onClose={() => setOpen(false)}
        options={options}
        room={room}
      />
    </>
  );
}

/* ------------------------------------------------------------ Reagendar */

export function RescheduleDialog({
  open,
  onClose,
  appointment,
}: {
  open: boolean;
  onClose: () => void;
  appointment: {
    id: string;
    serviceId: string;
    professionalId: string;
    patientName: string;
    serviceName: string;
  };
}) {
  const router = useRouter();
  const toast = useToast();
  const days = useMemo(() => nextDays(DAYS_AHEAD), []);

  const [dateKey, setDateKey] = useState(days[0]?.key ?? "");
  const [slots, setSlots] = useState<DeskSlot[]>([]);
  const [startsAt, setStartsAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // `loading` se deriva comparando la petición en curso con la ya resuelta,
  // en vez de un setState síncrono dentro del efecto.
  const requestKey = `${open ? "abierto" : "cerrado"}|${dateKey}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const loading = open && loadedKey !== requestKey;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    void getDeskSlots({
      serviceId: appointment.serviceId,
      professionalId: appointment.professionalId,
      dateKey,
      excludeAppointmentId: appointment.id,
    }).then((result) => {
      if (cancelled) return;
      setSlots(result.ok ? result.slots : []);
      setStartsAt(null);
      setError(result.ok ? null : result.error);
      setLoadedKey(requestKey);
    });

    return () => {
      cancelled = true;
    };
  }, [
    open,
    dateKey,
    requestKey,
    appointment.id,
    appointment.serviceId,
    appointment.professionalId,
  ]);

  const onSubmit = () => {
    if (!startsAt) return;
    setError(null);
    startTransition(async () => {
      const result = await rescheduleAppointment({
        appointmentId: appointment.id,
        startsAt,
      });
      if (result.ok) {
        toast.success(result.message);
        onClose();
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Reagendar la cita"
      subtitle={`${appointment.patientName} · ${appointment.serviceName}`}
      width={520}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
          >
            Mantener la cita
          </button>
          <button
            type="button"
            onClick={onSubmit}
            disabled={!startsAt || pending || loading}
            className="sv-btn sv-btn-primary h-11 min-h-11 px-4 text-[13px]"
          >
            {pending && <Spinner size={15} />}
            {pending ? "Reagendando…" : "Reagendar"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {error && (
          <Notice tone="danger">
            <span role="alert">{error}</span>
          </Notice>
        )}

        <Field label="Nueva fecha" required>
          <div className="sv-scroll-x flex gap-2 pb-1">
            {days.map((day) => (
              <button
                key={day.key}
                type="button"
                aria-pressed={dateKey === day.key}
                onClick={() => setDateKey(day.key)}
                className="sv-chip sv-press"
              >
                {day.label}
              </button>
            ))}
          </div>
        </Field>

        <Field label="Nuevo horario" required>
          <SlotGrid
            slots={slots}
            loading={loading}
            value={startsAt}
            onChange={setStartsAt}
          />
        </Field>

        <p className="text-[12px] text-muted">
          Reagendar conserva el pago de la cita. El paciente recibe el aviso en
          su app y por correo.
        </p>
      </div>
    </Dialog>
  );
}

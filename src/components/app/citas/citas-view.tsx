"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { addDays, dayKey, dayMonth, startOfWeek } from "@/lib/format";
import { Card, EmptyState } from "@/components/ui/primitives";
import { SegmentedControl } from "@/components/ui/controls";
import { IconCalendar } from "@/components/ui/icons";
import { WeekStrip } from "@/components/app/citas/week-strip";
import {
  AppointmentCard,
  HistoryCard,
} from "@/components/app/citas/appointment-card";
import type { PatientAppointments } from "@/server/queries/citas";

type Tab = "upcoming" | "history";

/** Pantalla Mis citas: tira semanal + pestañas Próximas/Historial (§7.2). */
export function CitasView({ data }: { data: PatientAppointments }) {
  const [tab, setTab] = useState<Tab>("upcoming");
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const weekStart = useMemo(
    () => addDays(startOfWeek(new Date()), weekOffset * 7),
    [weekOffset],
  );
  const markedDays = useMemo(
    () => new Set(data.daysWithAppointments),
    [data.daysWithAppointments],
  );

  const list = tab === "upcoming" ? data.upcoming : data.history;
  const filtered = selectedKey
    ? list.filter((a) => dayKey(new Date(a.startsAt)) === selectedKey)
    : list;

  const rangeLabel = `${dayMonth(weekStart)} – ${dayMonth(addDays(weekStart, 6))}`;

  return (
    <div className="space-y-4 pb-6 pt-4">
      <header className="flex items-center justify-between gap-3 px-5">
        <h1 className="font-display text-[22px] font-bold leading-tight text-navy">
          Mis citas
        </h1>
        <Link
          href="/app/agendar"
          className="sv-btn sv-btn-primary h-11 min-h-11 px-4 text-[13px]"
        >
          Agendar
        </Link>
      </header>

      <div className="px-5">
        <WeekStrip
          weekStart={weekStart}
          markedDays={markedDays}
          selectedKey={selectedKey}
          onSelect={setSelectedKey}
          onPrevWeek={() => setWeekOffset((w) => w - 1)}
          onNextWeek={() => setWeekOffset((w) => w + 1)}
          rangeLabel={rangeLabel}
        />
      </div>

      <div className="px-5">
        <SegmentedControl
          ariaLabel="Filtro de citas"
          options={[
            { value: "upcoming", label: "Próximas" },
            { value: "history", label: "Historial" },
          ]}
          value={tab}
          onChange={(value) => setTab(value as Tab)}
        />
      </div>

      {selectedKey && (
        <div className="px-5">
          <button
            type="button"
            onClick={() => setSelectedKey(null)}
            className="sv-chip sv-press"
            data-active="true"
          >
            Día seleccionado · Ver todas
          </button>
        </div>
      )}

      <section className="space-y-3 px-5" aria-live="polite">
        {filtered.length === 0 ? (
          <Card>
            <EmptyState
              icon={<IconCalendar size={22} />}
              title={
                selectedKey
                  ? "No tienes citas ese día"
                  : tab === "upcoming"
                    ? "No tienes citas próximas"
                    : "Tu historial está vacío"
              }
              description={
                selectedKey
                  ? "Elige otro día de la semana o quita el filtro para ver todas tus citas."
                  : tab === "upcoming"
                    ? "Agenda con el área que necesites y te esperamos en la clínica."
                    : "Aquí aparecerán tus citas atendidas con su comprobante."
              }
              action={
                selectedKey ? (
                  <button
                    type="button"
                    onClick={() => setSelectedKey(null)}
                    className="sv-btn sv-btn-secondary"
                  >
                    Ver todas
                  </button>
                ) : tab === "upcoming" ? (
                  <Link href="/app/agendar" className="sv-btn sv-btn-primary">
                    Agendar cita
                  </Link>
                ) : undefined
              }
            />
          </Card>
        ) : (
          filtered.map((appointment) =>
            tab === "upcoming" ? (
              <AppointmentCard
                key={appointment.id}
                appointment={appointment}
                cancellationNotice={data.cancellationNotice}
                highlighted={
                  selectedKey !== null &&
                  dayKey(new Date(appointment.startsAt)) === selectedKey
                }
              />
            ) : (
              <HistoryCard key={appointment.id} appointment={appointment} />
            ),
          )
        )}
      </section>
    </div>
  );
}

import Link from "next/link";

import { cn } from "@/lib/cn";
import { parseHHMM } from "@/lib/format";
import { Badge, Card, EmptyState, ProgressBar } from "@/components/ui/primitives";
import { IconDoor, IconGrid } from "@/components/ui/icons";
import { AdminHeader, AdminSectionTitle } from "@/components/admin/page-header";
import { TimeTimeline } from "@/components/admin/consultorios/time-timeline";
import { RoomMaintenanceButton } from "@/components/admin/consultorios/room-maintenance";
import { DeskBookingButton } from "@/components/admin/recepcion/desk-booking";
import {
  canAdmin,
  getActiveBranch,
  getDeskBookingOptions,
  getProfessionalAvailability,
  getRoomsMap,
  requireAdminArea,
  ROOM_STATE_LABEL,
  type RoomCell,
  type RoomState,
} from "@/server/queries/admin";

export const dynamic = "force-dynamic";

const STATE_STYLE: Record<RoomState, string> = {
  OCCUPIED: "border-navy bg-navy text-white",
  SOON: "border-sky bg-sky text-navy",
  AVAILABLE: "border-green bg-white text-navy",
  MAINTENANCE: "border-line-2 bg-disabled text-disabled-ink",
};

const STATE_DOT: Record<RoomState, string> = {
  OCCUPIED: "bg-navy",
  SOON: "bg-sky",
  AVAILABLE: "border-2 border-green bg-white",
  MAINTENANCE: "bg-line-2",
};

/** Consultorios y disponibilidad (spec §9.3). */
export default async function ConsultoriosPage({
  searchParams,
}: {
  searchParams: Promise<{ fecha?: string; hora?: string; espacio?: string }>;
}) {
  const user = await requireAdminArea("consultorios");
  const params = await searchParams;
  const canWrite = canAdmin(user, "admin:write", "consultorios");

  const { active } = await getActiveBranch(user);
  const minute =
    params.hora && /^\d{2}:\d{2}$/.test(params.hora)
      ? parseHHMM(params.hora)
      : undefined;

  const [map, professionals, options] = await Promise.all([
    getRoomsMap({
      dateKey: params.fecha,
      minute,
      roomId: params.espacio,
      branchId: active?.id ?? null,
    }),
    getProfessionalAvailability({
      dateKey: params.fecha,
      minute,
      branchId: active?.id ?? null,
    }),
    getDeskBookingOptions(),
  ]);

  // Los consultorios van arriba; el resto de espacios, bajo la franja de
  // pasillo, como en el plano de la clínica (spec §9.3).
  const consultingRooms = map.rooms.filter((room) => room.code.startsWith("C"));
  const otherRooms = map.rooms.filter((room) => !room.code.startsWith("C"));

  const roomHref = (roomId: string | null) => {
    const query = new URLSearchParams();
    query.set("fecha", map.dateKey);
    query.set("hora", map.timeLabel);
    if (roomId) query.set("espacio", roomId);
    return `/admin/consultorios?${query.toString()}`;
  };

  const selected = map.selected;

  return (
    <div className="space-y-6">
      <AdminHeader
        eyebrow="Panel administrativo"
        title="Consultorios y disponibilidad"
        description={`${map.dateLabel} · estado de los espacios a las ${map.timeLabel}`}
      />

      <Card className="p-5">
        <TimeTimeline
          key={`${map.dateKey}-${map.minute}`}
          dateKey={map.dateKey}
          minute={map.minute}
          nowMinute={map.nowMinute}
          roomId={params.espacio}
        />
      </Card>

      <section aria-label="Leyenda de estados" className="flex flex-wrap gap-2">
        {(Object.keys(ROOM_STATE_LABEL) as RoomState[]).map((state) => (
          <span
            key={state}
            className="flex items-center gap-2 rounded-full border border-line bg-white px-3 py-1.5 text-[12.5px] font-semibold text-ink-2"
          >
            <span
              className={cn("h-2.5 w-2.5 rounded-full", STATE_DOT[state])}
              aria-hidden="true"
            />
            {ROOM_STATE_LABEL[state]}
            <span className="tabular-nums text-muted">{map.counts[state]}</span>
          </span>
        ))}
      </section>

      <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <Card className="p-5">
          <AdminSectionTitle
            title="Mapa de espacios"
            description="El estado se calcula con las citas del día y el estado manual del espacio."
          />

          <RoomGrid rooms={consultingRooms} roomHref={roomHref} selectedId={selected?.room.id ?? null} />

          <p className="sv-label my-4 rounded-[12px] bg-bg-2 px-3 py-2.5 text-center text-muted">
            Pasillo · Recepción y sala de espera
          </p>

          <RoomGrid rooms={otherRooms} roomHref={roomHref} selectedId={selected?.room.id ?? null} />
        </Card>

        <Card className="p-5">
          {selected ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="sv-label text-muted">
                    {selected.room.code} · {selected.room.kindLabel}
                  </p>
                  <h2 className="font-display text-[19px] font-bold text-navy">
                    {selected.room.name}
                  </h2>
                  <p className="mt-1 text-[12.5px] text-muted">
                    {selected.room.professionalName ??
                      "Sin profesional asignado a esta hora"}
                  </p>
                </div>
                <Badge tone={stateTone(selected.room.state)}>
                  {selected.room.stateLabel}
                </Badge>
              </div>

              <div className="mt-4">
                <p className="sv-label pb-2 text-muted">
                  Agenda del espacio · {map.dateLabel}
                </p>
                {selected.agenda.length === 0 ? (
                  <p className="text-[13px] text-muted">
                    Este espacio no tiene citas ese día.
                  </p>
                ) : (
                  <ul className="divide-y divide-line">
                    {selected.agenda.map((item) => (
                      <li key={item.id} className="flex gap-3 py-2.5">
                        <span className="w-[88px] shrink-0 text-[12.5px] font-bold tabular-nums text-navy">
                          {item.timeLabel}–{item.endLabel}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-semibold text-navy">
                            {item.patientName}
                          </span>
                          <span className="block truncate text-[11.5px] text-muted">
                            {item.serviceName} · {item.professionalName}
                          </span>
                        </span>
                        <Badge tone="neutral">{item.statusLabel}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {canWrite && (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
                  <DeskBookingButton
                    options={options}
                    room={{
                      id: selected.room.id,
                      code: selected.room.code,
                      name: selected.room.name,
                      kind: selected.room.kind,
                    }}
                    label="Asignar cita en este espacio"
                  />
                  <RoomMaintenanceButton
                    roomId={selected.room.id}
                    roomName={selected.room.name}
                    inMaintenance={selected.room.state === "MAINTENANCE"}
                  />
                </div>
              )}

              <Link
                href={roomHref(null)}
                scroll={false}
                className="mt-3 inline-block text-[12.5px] font-semibold text-blue"
              >
                Cerrar el detalle
              </Link>
            </>
          ) : (
            <EmptyState
              icon={<IconDoor size={22} />}
              title="Elige un espacio del mapa"
              description="Verás su agenda del día y podrás asignarle una cita o pasarlo a mantenimiento."
            />
          )}
        </Card>
      </div>

      <Card className="p-5">
        <AdminSectionTitle
          title="Disponibilidad de profesionales"
          description={`Estado a las ${map.timeLabel} y ocupación del día.`}
        />
        <div className="sv-scroll-x mt-4">
          <table className="sv-table min-w-[720px]">
            <caption className="sr-only">
              Profesionales con su especialidad, estado, próximo espacio libre y
              ocupación del día.
            </caption>
            <thead>
              <tr>
                <th scope="col">Profesional</th>
                <th scope="col">Especialidad</th>
                <th scope="col">Estado</th>
                <th scope="col">Próximo espacio libre</th>
                <th scope="col">Ocupación del día</th>
              </tr>
            </thead>
            <tbody>
              {professionals.map((pro) => (
                <tr key={pro.id}>
                  <th scope="row" className="text-left font-semibold text-navy">
                    {pro.title} {pro.name}
                  </th>
                  <td className="text-ink-2">
                    {pro.specialtyLabel}
                    {pro.subspecialty && (
                      <span className="block text-[11.5px] text-muted">
                        {pro.subspecialty}
                      </span>
                    )}
                  </td>
                  <td>
                    <Badge
                      tone={
                        pro.state === "AVAILABLE"
                          ? "green"
                          : pro.state === "IN_CONSULT"
                            ? "navy"
                            : "neutral"
                      }
                    >
                      {pro.stateLabel}
                    </Badge>
                  </td>
                  <td className="text-ink-2">{pro.nextFreeLabel}</td>
                  <td>
                    <div className="flex items-center gap-2">
                      <ProgressBar
                        value={pro.occupancyPct}
                        className="w-24"
                        label={`Ocupación de ${pro.name}`}
                      />
                      <span className="text-[12.5px] font-semibold tabular-nums text-navy">
                        {pro.occupancyPct} %
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function RoomGrid({
  rooms,
  roomHref,
  selectedId,
}: {
  rooms: RoomCell[];
  roomHref: (roomId: string | null) => string;
  selectedId: string | null;
}) {
  if (rooms.length === 0) {
    return (
      <EmptyState
        icon={<IconGrid size={22} />}
        title="Sin espacios registrados"
        description="Da de alta los consultorios en Usuarios y catálogos."
      />
    );
  }

  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {rooms.map((room) => (
        <li key={room.id}>
          <Link
            href={roomHref(room.id)}
            scroll={false}
            aria-current={selectedId === room.id ? "true" : undefined}
            className={cn(
              "sv-press flex min-h-[104px] flex-col rounded-[16px] border p-3 transition-colors",
              STATE_STYLE[room.state],
              selectedId === room.id && "ring-2 ring-blue ring-offset-2",
            )}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="font-display text-[15px] font-bold">
                {room.code}
              </span>
              <span
                className={cn(
                  "text-[10.5px] font-bold uppercase tracking-[.04em]",
                  room.state === "OCCUPIED" ? "text-sky" : "opacity-70",
                )}
              >
                {room.kindLabel}
              </span>
            </span>
            <span className="mt-0.5 text-[12.5px] font-semibold opacity-90">
              {room.name}
            </span>
            <span className="mt-auto pt-2 text-[12px]">
              {room.state === "MAINTENANCE" ? (
                <span className="font-semibold">Limpieza o mantenimiento</span>
              ) : room.occupantName ? (
                <>
                  <span className="block truncate font-semibold">
                    {room.occupantName}
                  </span>
                  <span
                    className={cn(
                      "block truncate",
                      room.state === "OCCUPIED" ? "text-sky" : "text-muted",
                    )}
                  >
                    {room.professionalName}
                    {room.state === "OCCUPIED" && room.untilLabel
                      ? ` · hasta ${room.untilLabel}`
                      : room.state === "SOON" && room.nextAtLabel
                        ? ` · ${room.nextAtLabel}`
                        : ""}
                  </span>
                </>
              ) : (
                <span className="font-semibold text-green">
                  Disponible
                  {room.nextAtLabel ? ` · siguiente ${room.nextAtLabel}` : ""}
                </span>
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function stateTone(state: RoomState) {
  if (state === "OCCUPIED") return "navy" as const;
  if (state === "SOON") return "blue" as const;
  if (state === "AVAILABLE") return "green" as const;
  return "neutral" as const;
}

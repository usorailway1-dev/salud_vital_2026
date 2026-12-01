"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { money } from "@/lib/format";
import {
  ROOM_KINDS,
  ROOM_KIND_LABEL,
  SPECIALTIES,
  SPECIALTY_LABEL,
  type RoomKind,
  type Specialty,
} from "@/lib/enums";
import { Badge, Card, Notice } from "@/components/ui/primitives";
import { Checkbox, Field, SubmitButton, Switch } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { IconPlus } from "@/components/ui/icons";
import { saveService } from "@/server/actions/configuracion";
import type { ServiceRow } from "@/server/queries/configuracion";

/**
 * Servicios y precios (spec §9.8).
 *
 * Lo que se toca aquí sale de inmediato en el asistente de Agendar: el
 * precio, la duración y los horarios ofrecidos son los que el paciente ve en
 * el paso 1 y el paso 2.
 */

/** La rejilla de horarios que se puede ofrecer, de 07:00 a 20:00 en punto y media. */
const HORARIOS = Array.from({ length: 27 }, (_, index) => {
  const minutos = 7 * 60 + index * 30;
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
});

export function ServicesTable({ services }: { services: ServiceRow[] }) {
  const [editing, setEditing] = useState<ServiceRow | "nuevo" | null>(null);

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <div>
          <h2 className="text-[15px] font-bold text-navy">Servicios y precios</h2>
          <p className="text-[12.5px] text-muted">
            Lo que el paciente ve al agendar, con su duración y su costo.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing("nuevo")}
          className="sv-btn sv-btn-primary h-10 min-h-10 px-3.5 text-[12.5px]"
        >
          <IconPlus size={16} />
          Nuevo servicio
        </button>
      </div>

      <div className="sv-scroll-x">
        <table className="w-full min-w-[880px]">
          <caption className="sr-only">
            Servicios con especialidad, precio, duración y horarios ofrecidos
          </caption>
          <thead>
            <tr className="bg-table-head">
              <th scope="col" className="sv-label px-5 py-2.5 text-left text-muted">
                Servicio
              </th>
              <th scope="col" className="sv-label px-3 py-2.5 text-left text-muted">
                Especialidad
              </th>
              <th scope="col" className="sv-label px-3 py-2.5 text-right text-muted">
                Precio
              </th>
              <th scope="col" className="sv-label px-3 py-2.5 text-right text-muted">
                Duración
              </th>
              <th scope="col" className="sv-label px-3 py-2.5 text-right text-muted">
                Horarios
              </th>
              <th scope="col" className="sv-label px-5 py-2.5 text-right text-muted">
                Editar
              </th>
            </tr>
          </thead>
          <tbody>
            {services.map((row) => (
              <tr key={row.id} className="border-t border-line">
                <td className="px-5 py-2.5">
                  <p className="text-[13.5px] font-semibold text-navy">{row.name}</p>
                  {/* Con el prefijo, porque varios servicios se llaman igual
                      que su tipo de espacio y la línea parecía repetida. */}
                  <p className="text-[12px] text-muted">
                    Espacio: {row.roomKindLabel}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {!row.active && <Badge tone="neutral">Fuera del catálogo</Badge>}
                    {row.requiresFasting && <Badge tone="orange">Requiere ayuno</Badge>}
                    {row.homeServiceSurcharge > 0 && (
                      <Badge tone="blue">
                        A domicilio +{money(row.homeServiceSurcharge)}
                      </Badge>
                    )}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-[12.5px] text-ink-2">
                  {row.specialtyLabel}
                </td>
                <td className="px-3 py-2.5 text-right text-[13px] font-semibold tabular-nums text-navy">
                  {money(row.priceMXN)}
                </td>
                <td className="px-3 py-2.5 text-right text-[12.5px] tabular-nums text-ink-2">
                  {row.durationMin} min
                </td>
                <td className="px-3 py-2.5 text-right text-[12.5px] tabular-nums text-ink-2">
                  {row.slotTimes.length}
                </td>
                <td className="px-5 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => setEditing(row)}
                    className="sv-btn sv-btn-secondary h-9 min-h-9 px-3 text-[12px]"
                  >
                    Editar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <ServiceDialog
          key={editing === "nuevo" ? "nuevo" : editing.id}
          row={editing === "nuevo" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </Card>
  );
}

function ServiceDialog({
  row,
  onClose,
}: {
  row: ServiceRow | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();

  const [name, setName] = useState(row?.name ?? "");
  const [description, setDescription] = useState(row?.description ?? "");
  const [specialty, setSpecialty] = useState<Specialty>(row?.specialty ?? "FISIO");
  const [price, setPrice] = useState(row ? String(row.priceMXN) : "");
  const [duration, setDuration] = useState(row ? String(row.durationMin) : "45");
  const [surcharge, setSurcharge] = useState(
    row ? String(row.homeServiceSurcharge) : "0",
  );
  const [roomKind, setRoomKind] = useState<RoomKind>(row?.roomKind ?? "FISIOTERAPIA");
  const [slots, setSlots] = useState<string[]>(row?.slotTimes ?? []);
  const [requiresFasting, setRequiresFasting] = useState(row?.requiresFasting ?? false);
  const [active, setActive] = useState(row?.active ?? true);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const toggleSlot = (hora: string) =>
    setSlots((current) =>
      current.includes(hora)
        ? current.filter((value) => value !== hora)
        : [...current, hora].sort(),
    );

  const guardar = () =>
    startTransition(async () => {
      setError(null);
      const result = await saveService({
        id: row?.id,
        name,
        description,
        specialty,
        priceMXN: Number(price),
        durationMin: Number(duration),
        requiresFasting,
        homeServiceSurcharge: Number(surcharge),
        roomKind,
        slotTimes: slots,
        active,
      });
      if (result.ok) {
        toast.success(result.created ? "Servicio creado" : "Servicio actualizado");
        onClose();
        router.refresh();
      } else {
        setError(result.error);
      }
    });

  return (
    <Dialog
      open
      onClose={onClose}
      title={row ? row.name : "Nuevo servicio"}
      subtitle="Lo que cambies aquí se ve de inmediato en el asistente de Agendar."
      width={720}
      footer={
        <>
          <button type="button" onClick={onClose} className="sv-btn sv-btn-secondary px-4">
            Cancelar
          </button>
          <SubmitButton
            type="button"
            onClick={guardar}
            pending={pending}
            pendingLabel="Guardando…"
            className="px-5"
          >
            Guardar
          </SubmitButton>
        </>
      }
    >
      <div className="space-y-4">
        {error && (
          <Notice tone="danger">
            <span role="alert">{error}</span>
          </Notice>
        )}

        {row && row.appointments > 0 && (
          <Notice tone="info">
            Este servicio ya tiene {row.appointments}{" "}
            {row.appointments === 1 ? "cita" : "citas"}. Cambiar el precio no
            toca lo ya cobrado; para retirarlo, apaga «Visible al agendar» en
            vez de borrarlo.
          </Notice>
        )}

        <Field label="Nombre">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            className="sv-input"
            placeholder="Sesión de fisioterapia"
          />
        </Field>

        <Field label="Descripción" hint="Una línea; la lee el paciente al elegir.">
          <input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={140}
            className="sv-input"
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Especialidad">
            <select
              value={specialty}
              onChange={(event) => setSpecialty(event.target.value as Specialty)}
              className="sv-input"
            >
              {SPECIALTIES.map((value) => (
                <option key={value} value={value}>
                  {SPECIALTY_LABEL[value]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Tipo de espacio" hint="Dónde se puede atender.">
            <select
              value={roomKind}
              onChange={(event) => setRoomKind(event.target.value as RoomKind)}
              className="sv-input"
            >
              {ROOM_KINDS.map((value) => (
                <option key={value} value={value}>
                  {ROOM_KIND_LABEL[value]}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Precio en pesos">
            <input
              inputMode="numeric"
              value={price}
              onChange={(event) =>
                setPrice(event.target.value.replace(/\D/g, "").slice(0, 6))
              }
              className="sv-input tabular-nums"
            />
          </Field>
          <Field label="Duración en minutos">
            <input
              inputMode="numeric"
              value={duration}
              onChange={(event) =>
                setDuration(event.target.value.replace(/\D/g, "").slice(0, 3))
              }
              className="sv-input tabular-nums"
            />
          </Field>
          <Field label="Cargo a domicilio" hint="0 si no aplica.">
            <input
              inputMode="numeric"
              value={surcharge}
              onChange={(event) =>
                setSurcharge(event.target.value.replace(/\D/g, "").slice(0, 5))
              }
              className="sv-input tabular-nums"
            />
          </Field>
        </div>

        <fieldset>
          <legend className="mb-1.5 block text-[12.5px] font-semibold text-ink-2">
            Horarios ofrecidos
          </legend>
          <div className="flex flex-wrap gap-1.5 rounded-[14px] bg-bg-2 p-3.5">
            {HORARIOS.map((hora) => {
              const elegido = slots.includes(hora);
              return (
                <button
                  key={hora}
                  type="button"
                  aria-pressed={elegido}
                  onClick={() => toggleSlot(hora)}
                  className={`h-9 rounded-full px-3 text-[12.5px] font-semibold tabular-nums transition-colors ${
                    elegido
                      ? "bg-navy text-white"
                      : "bg-white text-ink-2 hover:bg-ice"
                  }`}
                >
                  {hora}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-[11.5px] text-muted">
            {slots.length} elegidos. Son las horas de inicio que se le ofrecen
            al paciente, siempre que el profesional tenga agenda y haya espacio
            libre.
          </p>
        </fieldset>

        <div className="space-y-2.5 rounded-[14px] bg-bg-2 p-3.5">
          <Checkbox
            size={22}
            checked={requiresFasting}
            onChange={setRequiresFasting}
            label="Requiere ayuno"
            description="Se le avisa al paciente al confirmar la cita."
          />
          <Switch
            checked={active}
            onChange={setActive}
            label="Visible al agendar"
            description="Apágalo para retirarlo sin tocar las citas que ya existen."
          />
        </div>
      </div>
    </Dialog>
  );
}

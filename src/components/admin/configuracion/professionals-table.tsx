"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { SPECIALTIES, SPECIALTY_LABEL, type Specialty } from "@/lib/enums";
import { Badge, Card, EmptyState, Notice } from "@/components/ui/primitives";
import { Field, SubmitButton, Switch } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { IconPlus, IconStethoscope, IconX } from "@/components/ui/icons";
import {
  addScheduleBlock,
  removeScheduleBlock,
  saveProfessional,
} from "@/server/actions/configuracion";
import type {
  ProfessionalRow,
  ScheduleRow,
  StaffRow,
} from "@/server/queries/configuracion";

/**
 * Profesionales y sus horarios (spec §9.8).
 *
 * La ficha va aparte de la cuenta a propósito: una persona primero existe
 * como usuario con el rol de Profesional y después se le añade la parte
 * clínica —especialidad, cédula y agenda—, que es la que usan el buscador de
 * horarios y el expediente.
 */

export const DIAS = [
  "Domingo",
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
];

export function ProfessionalsTable({
  professionals,
  staff,
  branches,
}: {
  professionals: ProfessionalRow[];
  staff: StaffRow[];
  branches: { id: string; name: string }[];
}) {
  const [editing, setEditing] = useState<ProfessionalRow | "nuevo" | null>(null);
  const [schedule, setSchedule] = useState<ProfessionalRow | null>(null);

  // Para dar de alta hace falta una cuenta con rol Profesional y sin ficha.
  const candidatos = staff.filter(
    (row) => row.roles.includes("PROFESSIONAL") && row.professionalId === null,
  );

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <div>
          <h2 className="text-[15px] font-bold text-navy">Profesionales</h2>
          <p className="text-[12.5px] text-muted">
            Especialidad, cédula y horario de atención por sucursal.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing("nuevo")}
          disabled={candidatos.length === 0}
          className="sv-btn sv-btn-primary h-10 min-h-10 px-3.5 text-[12.5px] disabled:opacity-45"
          title={
            candidatos.length === 0
              ? "Primero crea una cuenta con el rol de Profesional"
              : undefined
          }
        >
          <IconPlus size={16} />
          Nueva ficha
        </button>
      </div>

      <div className="sv-scroll-x">
        <table className="w-full min-w-[860px]">
          <caption className="sr-only">
            Profesionales con su especialidad, cédula y horas por semana
          </caption>
          <thead>
            <tr className="bg-table-head">
              <th scope="col" className="sv-label px-5 py-2.5 text-left text-muted">
                Profesional
              </th>
              <th scope="col" className="sv-label px-3 py-2.5 text-left text-muted">
                Especialidad
              </th>
              <th scope="col" className="sv-label px-3 py-2.5 text-left text-muted">
                Cédula
              </th>
              <th scope="col" className="sv-label px-3 py-2.5 text-right text-muted">
                Horas / semana
              </th>
              <th scope="col" className="sv-label px-5 py-2.5 text-right text-muted">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody>
            {professionals.map((row) => (
              <tr key={row.id} className="border-t border-line">
                <td className="px-5 py-2.5">
                  <p className="text-[13.5px] font-semibold text-navy">
                    {row.title} {row.name}
                  </p>
                  <p className="text-[12px] text-muted">{row.email}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {!row.active && <Badge tone="neutral">Cuenta inactiva</Badge>}
                    {!row.chatEnabled && <Badge tone="orange">Sin chat</Badge>}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-[12.5px] text-ink-2">
                  {row.specialtyLabel}
                  {row.subspecialty && (
                    <span className="block text-[11.5px] text-muted">
                      {row.subspecialty}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-[12.5px] tabular-nums text-ink-2">
                  {row.cedula}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <span
                    className={`text-[13px] font-bold tabular-nums ${
                      row.weeklyHours === 0 ? "text-red" : "text-navy"
                    }`}
                  >
                    {row.weeklyHours}
                  </span>
                </td>
                <td className="px-5 py-2.5">
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setSchedule(row)}
                      className="sv-btn sv-btn-secondary h-9 min-h-9 px-3 text-[12px]"
                    >
                      Horario
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing(row)}
                      className="sv-btn sv-btn-secondary h-9 min-h-9 px-3 text-[12px]"
                    >
                      Editar
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <ProfessionalDialog
          key={editing === "nuevo" ? "nuevo" : editing.id}
          row={editing === "nuevo" ? null : editing}
          candidatos={candidatos}
          onClose={() => setEditing(null)}
        />
      )}

      {schedule && (
        <ScheduleDialog
          key={schedule.id}
          professional={schedule}
          branches={branches}
          onClose={() => setSchedule(null)}
        />
      )}
    </Card>
  );
}

function ProfessionalDialog({
  row,
  candidatos,
  onClose,
}: {
  row: ProfessionalRow | null;
  candidatos: StaffRow[];
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();

  const [userId, setUserId] = useState(row?.userId ?? candidatos[0]?.id ?? "");
  const [specialty, setSpecialty] = useState<Specialty>(row?.specialty ?? "FISIO");
  const [subspecialty, setSubspecialty] = useState(row?.subspecialty ?? "");
  const [title, setTitle] = useState(row?.title ?? "Lic.");
  const [cedula, setCedula] = useState(row?.cedula ?? "");
  const [bio, setBio] = useState(row?.bio ?? "");
  const [chatEnabled, setChatEnabled] = useState(row?.chatEnabled ?? true);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const guardar = () =>
    startTransition(async () => {
      setError(null);
      const result = await saveProfessional({
        id: row?.id,
        userId,
        specialty,
        subspecialty: subspecialty.trim() || null,
        title,
        cedula,
        bio: bio.trim() || null,
        chatEnabled,
      });
      if (result.ok) {
        toast.success(result.created ? "Ficha creada" : "Ficha actualizada");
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
      title={row ? `${row.title} ${row.name}` : "Nueva ficha de profesional"}
      subtitle="La especialidad decide a qué expediente tiene acceso y en qué agenda aparece."
      width={620}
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

        {!row && (
          <Field
            label="Cuenta"
            hint="Solo aparecen las cuentas con rol de Profesional que todavía no tienen ficha."
          >
            <select
              value={userId}
              onChange={(event) => setUserId(event.target.value)}
              className="sv-input"
            >
              {candidatos.map((candidato) => (
                <option key={candidato.id} value={candidato.id}>
                  {candidato.name} · {candidato.email}
                </option>
              ))}
            </select>
          </Field>
        )}

        <div className="grid gap-4 sm:grid-cols-[120px_minmax(0,1fr)]">
          <Field label="Título" hint="Dr., Lic., Mtra.">
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={12}
              className="sv-input"
            />
          </Field>
          <Field label="Cédula profesional">
            <input
              value={cedula}
              onChange={(event) => setCedula(event.target.value)}
              maxLength={20}
              className="sv-input tabular-nums"
              placeholder="12345678"
            />
          </Field>
        </div>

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
          <Field label="Subespecialidad" hint="Opcional.">
            <input
              value={subspecialty}
              onChange={(event) => setSubspecialty(event.target.value)}
              maxLength={80}
              className="sv-input"
              placeholder="Readaptación deportiva"
            />
          </Field>
        </div>

        <Field label="Presentación" hint="La ve el paciente al agendar. Opcional.">
          <textarea
            value={bio}
            onChange={(event) => setBio(event.target.value)}
            maxLength={400}
            rows={3}
            className="sv-input resize-none"
          />
        </Field>

        <div className="rounded-[14px] bg-bg-2 p-3.5">
          <Switch
            checked={chatEnabled}
            onChange={setChatEnabled}
            label="Chat con pacientes"
            description="Al apagarlo, sus pacientes dejan de ver la conversación en la app."
          />
        </div>
      </div>
    </Dialog>
  );
}

/** Agenda semanal: un bloque por franja y día (spec §9.8). */
function ScheduleDialog({
  professional,
  branches,
  onClose,
}: {
  professional: ProfessionalRow;
  branches: { id: string; name: string }[];
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();

  const [weekday, setWeekday] = useState(1);
  const [branchId, setBranchId] = useState(branches[0]?.id ?? "");
  const [start, setStart] = useState("08:00");
  const [end, setEnd] = useState("14:00");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const agregar = () =>
    startTransition(async () => {
      setError(null);
      const result = await addScheduleBlock({
        professionalId: professional.id,
        branchId,
        weekday,
        start,
        end,
      });
      if (result.ok) {
        toast.success("Horario agregado");
        router.refresh();
      } else {
        setError(result.error);
      }
    });

  const porDia = (dia: number): ScheduleRow[] =>
    professional.schedule.filter((block) => block.weekday === dia);

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Horario de ${professional.title} ${professional.name}`}
      subtitle="Es la agenda que el paciente ve al elegir día y hora. Sin bloques, no aparece como disponible."
      width={720}
      footer={
        <button type="button" onClick={onClose} className="sv-btn sv-btn-primary px-5">
          Listo
        </button>
      }
    >
      <div className="space-y-4">
        {error && (
          <Notice tone="danger">
            <span role="alert">{error}</span>
          </Notice>
        )}

        {/* Las columnas de hora llevan 135 px porque el `<input type="time">`
            nativo se pinta en el idioma del navegador, y en inglés añade el
            AM/PM: con menos, la hora sale cortada. */}
        <div className="grid items-end gap-3 rounded-[14px] bg-bg-2 p-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_135px_135px_auto]">
          <Field label="Día">
            <select
              value={weekday}
              onChange={(event) => setWeekday(Number(event.target.value))}
              className="sv-input"
            >
              {DIAS.map((dia, indice) => (
                <option key={dia} value={indice}>
                  {dia}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Sucursal">
            <select
              value={branchId}
              onChange={(event) => setBranchId(event.target.value)}
              className="sv-input"
            >
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Desde">
            <input
              type="time"
              value={start}
              onChange={(event) => setStart(event.target.value)}
              className="sv-input"
            />
          </Field>
          <Field label="Hasta">
            <input
              type="time"
              value={end}
              onChange={(event) => setEnd(event.target.value)}
              className="sv-input"
            />
          </Field>
          <SubmitButton
            type="button"
            onClick={agregar}
            pending={pending}
            pendingLabel="…"
            className="h-11 min-h-11 px-4 text-[13px]"
          >
            Agregar
          </SubmitButton>
        </div>

        {professional.schedule.length === 0 ? (
          <EmptyState
            icon={<IconStethoscope size={22} />}
            title="Sin horario de atención"
            description="Mientras no tenga bloques, no se le pueden agendar citas."
          />
        ) : (
          <ul role="list" aria-label="Horario semanal" className="space-y-2">
            {DIAS.map((dia, indice) => {
              const bloques = porDia(indice);
              if (bloques.length === 0) return null;
              return (
                <li
                  key={dia}
                  className="flex flex-wrap items-center gap-2 rounded-[14px] border border-line px-3.5 py-2.5"
                >
                  <span className="w-[86px] shrink-0 text-[12.5px] font-semibold text-navy">
                    {dia}
                  </span>
                  {bloques.map((block) => (
                    <BlockChip key={block.id} block={block} />
                  ))}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Dialog>
  );
}

function BlockChip({ block }: { block: ScheduleRow }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-ice py-1 pl-3 pr-1 text-[12.5px] font-semibold text-navy">
      <span className="tabular-nums">
        {block.start}–{block.end}
      </span>
      <span className="text-[11.5px] font-normal text-muted">
        {block.branchName}
      </span>
      <button
        type="button"
        disabled={pending}
        aria-label={`Quitar ${block.start} a ${block.end}`}
        onClick={() =>
          startTransition(async () => {
            const result = await removeScheduleBlock(block.id);
            if (result.ok) {
              toast.success("Horario quitado");
              router.refresh();
            } else {
              toast.error(result.error);
            }
          })
        }
        className="flex h-6 w-6 items-center justify-center rounded-full text-muted transition-colors hover:bg-white hover:text-red"
      >
        <IconX size={13} />
      </button>
    </span>
  );
}

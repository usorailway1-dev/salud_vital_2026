"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { ROOM_KINDS, ROOM_KIND_LABEL, type RoomKind } from "@/lib/enums";
import { Badge, Card, Notice } from "@/components/ui/primitives";
import { Field, SubmitButton } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { IconPlus } from "@/components/ui/icons";
import { saveBranch, saveRoom } from "@/server/actions/configuracion";
import type { BranchRow, RoomRow } from "@/server/queries/configuracion";

/**
 * Espacios y sucursales (spec §9.8).
 *
 * Van juntos porque un consultorio solo existe dentro de una sucursal, y lo
 * primero que se pregunta al dar uno de alta es de cuál.
 */
export function SpacesTab({
  rooms,
  branches,
  branchOptions,
}: {
  rooms: RoomRow[];
  branches: BranchRow[];
  branchOptions: { id: string; name: string }[];
}) {
  const [room, setRoom] = useState<RoomRow | "nuevo" | null>(null);
  const [branch, setBranch] = useState<BranchRow | "nueva" | null>(null);

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <div>
            <h2 className="text-[15px] font-bold text-navy">Sucursales</h2>
            <p className="text-[12.5px] text-muted">
              Dónde atiende la clínica. Cada consultorio pertenece a una.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setBranch("nueva")}
            className="sv-btn sv-btn-primary h-10 min-h-10 px-3.5 text-[12.5px]"
          >
            <IconPlus size={16} />
            Nueva sucursal
          </button>
        </div>

        <ul role="list" aria-label="Sucursales" className="divide-y divide-line">
          {branches.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
            >
              <div>
                <p className="text-[13.5px] font-semibold text-navy">{row.name}</p>
                <p className="text-[12px] text-muted">
                  {row.address} · {row.rooms}{" "}
                  {row.rooms === 1 ? "espacio" : "espacios"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBranch(row)}
                className="sv-btn sv-btn-secondary h-9 min-h-9 px-3 text-[12px]"
              >
                Editar
              </button>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <div>
            <h2 className="text-[15px] font-bold text-navy">
              Consultorios y espacios
            </h2>
            <p className="text-[12.5px] text-muted">
              El tipo decide qué servicios se pueden atender ahí.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRoom("nuevo")}
            className="sv-btn sv-btn-primary h-10 min-h-10 px-3.5 text-[12.5px]"
          >
            <IconPlus size={16} />
            Nuevo espacio
          </button>
        </div>

        <div className="sv-scroll-x">
          <table className="w-full min-w-[680px]">
            <caption className="sr-only">
              Espacios con su sucursal, tipo y estado
            </caption>
            <thead>
              <tr className="bg-table-head">
                <th scope="col" className="sv-label px-5 py-2.5 text-left text-muted">
                  Espacio
                </th>
                <th scope="col" className="sv-label px-3 py-2.5 text-left text-muted">
                  Sucursal
                </th>
                <th scope="col" className="sv-label px-3 py-2.5 text-left text-muted">
                  Tipo
                </th>
                <th scope="col" className="sv-label px-3 py-2.5 text-left text-muted">
                  Estado
                </th>
                <th scope="col" className="sv-label px-5 py-2.5 text-right text-muted">
                  Editar
                </th>
              </tr>
            </thead>
            <tbody>
              {rooms.map((row) => (
                <tr key={row.id} className="border-t border-line">
                  <td className="px-5 py-2.5">
                    <p className="text-[13.5px] font-semibold text-navy">
                      {row.name}
                    </p>
                    <p className="text-[12px] tabular-nums text-muted">{row.code}</p>
                  </td>
                  <td className="px-3 py-2.5 text-[12.5px] text-ink-2">
                    {row.branchName}
                  </td>
                  <td className="px-3 py-2.5 text-[12.5px] text-ink-2">
                    {row.kindLabel}
                  </td>
                  <td className="px-3 py-2.5">
                    {row.manualStatus === "MAINTENANCE" ? (
                      <Badge tone="orange">En mantenimiento</Badge>
                    ) : (
                      <Badge tone="green">Disponible</Badge>
                    )}
                  </td>
                  <td className="px-5 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => setRoom(row)}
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
      </Card>

      {room && (
        <RoomDialog
          key={room === "nuevo" ? "nuevo" : room.id}
          row={room === "nuevo" ? null : room}
          branchOptions={branchOptions}
          onClose={() => setRoom(null)}
        />
      )}

      {branch && (
        <BranchDialog
          key={branch === "nueva" ? "nueva" : branch.id}
          row={branch === "nueva" ? null : branch}
          onClose={() => setBranch(null)}
        />
      )}
    </div>
  );
}

function RoomDialog({
  row,
  branchOptions,
  onClose,
}: {
  row: RoomRow | null;
  branchOptions: { id: string; name: string }[];
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();

  const [branchId, setBranchId] = useState(row?.branchId ?? branchOptions[0]?.id ?? "");
  const [code, setCode] = useState(row?.code ?? "");
  const [name, setName] = useState(row?.name ?? "");
  const [kind, setKind] = useState<RoomKind>(row?.kind ?? "MEDICINA");
  const [maintenance, setMaintenance] = useState(row?.manualStatus === "MAINTENANCE");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const guardar = () =>
    startTransition(async () => {
      setError(null);
      const result = await saveRoom({
        id: row?.id,
        branchId,
        code,
        name,
        kind,
        manualStatus: maintenance ? "MAINTENANCE" : "AVAILABLE",
      });
      if (result.ok) {
        toast.success(result.created ? "Espacio creado" : "Espacio actualizado");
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
      title={row ? row.name : "Nuevo espacio"}
      subtitle="El mapa de consultorios y el buscador de horarios lo toman de aquí."
      width={560}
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

        <Field label="Sucursal">
          <select
            value={branchId}
            onChange={(event) => setBranchId(event.target.value)}
            className="sv-input"
          >
            {branchOptions.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </Field>

        <div className="grid gap-4 sm:grid-cols-[120px_minmax(0,1fr)]">
          <Field label="Código" hint="C-1, LAB…">
            <input
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              maxLength={12}
              className="sv-input tabular-nums"
            />
          </Field>
          <Field label="Nombre">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={60}
              className="sv-input"
              placeholder="Consultorio 1"
            />
          </Field>
        </div>

        <Field label="Tipo">
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value as RoomKind)}
            className="sv-input"
          >
            {ROOM_KINDS.map((value) => (
              <option key={value} value={value}>
                {ROOM_KIND_LABEL[value]}
              </option>
            ))}
          </select>
        </Field>

        <div className="rounded-[14px] bg-bg-2 p-3.5">
          <label className="flex cursor-pointer items-center justify-between gap-3">
            <span>
              <span className="block text-[13px] font-semibold text-navy">
                En mantenimiento
              </span>
              <span className="block text-[12px] text-muted">
                Deja de ofrecerse para citas nuevas sin tocar las ya agendadas.
              </span>
            </span>
            <input
              type="checkbox"
              checked={maintenance}
              onChange={(event) => setMaintenance(event.target.checked)}
              className="h-5 w-5 accent-[var(--color-navy)]"
            />
          </label>
        </div>
      </div>
    </Dialog>
  );
}

function BranchDialog({
  row,
  onClose,
}: {
  row: BranchRow | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();

  const [name, setName] = useState(row?.name ?? "");
  const [address, setAddress] = useState(row?.address ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const guardar = () =>
    startTransition(async () => {
      setError(null);
      const result = await saveBranch({ id: row?.id, name, address });
      if (result.ok) {
        toast.success(result.created ? "Sucursal creada" : "Sucursal actualizada");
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
      title={row ? row.name : "Nueva sucursal"}
      width={520}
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
        <Field label="Nombre">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={60}
            className="sv-input"
            placeholder="Sucursal Centro"
          />
        </Field>
        <Field label="Dirección">
          <input
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            maxLength={160}
            className="sv-input"
          />
        </Field>
      </div>
    </Dialog>
  );
}

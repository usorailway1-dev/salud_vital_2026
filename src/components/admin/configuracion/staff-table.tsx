"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { ROLES, ROLE_LABEL, type Role } from "@/lib/enums";
import { Avatar, Badge, Card, Notice } from "@/components/ui/primitives";
import { Checkbox, Field, SubmitButton, Switch } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { IconPlus } from "@/components/ui/icons";
import {
  resetStaffPassword,
  saveStaff,
  unlockStaff,
} from "@/server/actions/configuracion";
import type { StaffRow } from "@/server/queries/configuracion";

/**
 * Personal con acceso al sistema (spec §9.8).
 *
 * Solo aparece el personal: las cuentas de paciente nacen del registro de la
 * app y no se administran desde aquí.
 */

/** PATIENT se queda fuera: no es un rol que se asigne a mano. */
const ASIGNABLES: Role[] = ROLES.filter((role) => role !== "PATIENT");

export function StaffTable({
  staff,
  branches,
}: {
  staff: StaffRow[];
  branches: { id: string; name: string }[];
}) {
  const [editing, setEditing] = useState<StaffRow | "nuevo" | null>(null);
  const [resetting, setResetting] = useState<StaffRow | null>(null);

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <div>
          <h2 className="text-[15px] font-bold text-navy">
            Personal con acceso
          </h2>
          <p className="text-[12.5px] text-muted">
            Quién entra al panel y con qué permisos. Los pacientes se registran
            desde la app.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing("nuevo")}
          className="sv-btn sv-btn-primary h-10 min-h-10 px-3.5 text-[12.5px]"
        >
          <IconPlus size={16} />
          Nuevo usuario
        </button>
      </div>

      <div className="sv-scroll-x">
        <table className="w-full min-w-[820px]">
          <caption className="sr-only">
            Personal con su correo, roles, sucursales y estado
          </caption>
          <thead>
            <tr className="bg-table-head">
              <th scope="col" className="sv-label px-5 py-2.5 text-left text-muted">
                Persona
              </th>
              <th scope="col" className="sv-label px-3 py-2.5 text-left text-muted">
                Roles
              </th>
              <th scope="col" className="sv-label px-3 py-2.5 text-left text-muted">
                Sucursales
              </th>
              <th scope="col" className="sv-label px-3 py-2.5 text-left text-muted">
                Estado
              </th>
              <th scope="col" className="sv-label px-5 py-2.5 text-right text-muted">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody>
            {staff.map((row) => (
              <tr key={row.id} className="border-t border-line">
                <td className="px-5 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <Avatar
                      initials={row.initials}
                      color={row.avatarColor}
                      size={34}
                    />
                    <div>
                      <p className="text-[13.5px] font-semibold text-navy">
                        {row.name}
                      </p>
                      <p className="text-[12px] text-muted">{row.email}</p>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {row.roleLabels.map((label) => (
                      <Badge
                        key={label}
                        tone={label === "Superadministración" ? "navy" : "blue"}
                      >
                        {label}
                      </Badge>
                    ))}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-[12.5px] text-ink-2">
                  {row.branchLabel}
                </td>
                <td className="px-3 py-2.5">
                  {!row.active ? (
                    <Badge tone="neutral">Inactiva</Badge>
                  ) : row.locked ? (
                    <Badge tone="orange">Bloqueada</Badge>
                  ) : (
                    <Badge tone="green">Activa</Badge>
                  )}
                </td>
                <td className="px-5 py-2.5">
                  <div className="flex items-center justify-end gap-2">
                    {row.locked && <UnlockButton row={row} />}
                    <button
                      type="button"
                      onClick={() => setResetting(row)}
                      className="sv-btn sv-btn-secondary h-9 min-h-9 px-3 text-[12px]"
                    >
                      Contraseña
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
        <StaffDialog
          key={editing === "nuevo" ? "nuevo" : editing.id}
          row={editing === "nuevo" ? null : editing}
          branches={branches}
          onClose={() => setEditing(null)}
        />
      )}

      {resetting && (
        <PasswordDialog
          key={resetting.id}
          row={resetting}
          onClose={() => setResetting(null)}
        />
      )}
    </Card>
  );
}

function UnlockButton({ row }: { row: StaffRow }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  return (
    <SubmitButton
      type="button"
      variant="secondary"
      pending={pending}
      pendingLabel="…"
      className="h-9 min-h-9 px-3 text-[12px]"
      onClick={() =>
        startTransition(async () => {
          const result = await unlockStaff(row.id);
          if (result.ok) {
            toast.success("Cuenta desbloqueada");
            router.refresh();
          } else {
            toast.error(result.error);
          }
        })
      }
    >
      Desbloquear
    </SubmitButton>
  );
}

function StaffDialog({
  row,
  branches,
  onClose,
}: {
  row: StaffRow | null;
  branches: { id: string; name: string }[];
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();

  const [name, setName] = useState(row?.name ?? "");
  const [email, setEmail] = useState(row?.email ?? "");
  const [phone, setPhone] = useState(row?.phone ?? "");
  const [roles, setRoles] = useState<Role[]>(row?.roles ?? []);
  const [branchIds, setBranchIds] = useState<string[]>(row?.branchIds ?? []);
  const [active, setActive] = useState(row?.active ?? true);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const toggle = <T,>(list: T[], value: T): T[] =>
    list.includes(value) ? list.filter((item) => item !== value) : [...list, value];

  const guardar = () =>
    startTransition(async () => {
      setError(null);
      const result = await saveStaff({
        id: row?.id,
        name,
        email,
        phone: phone.trim() || null,
        roles,
        branchIds,
        active,
        password: row ? undefined : password,
      });
      if (result.ok) {
        toast.success(result.created ? "Usuario creado" : "Usuario actualizado");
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
      title={row ? row.name : "Nuevo usuario"}
      subtitle="Los roles deciden qué secciones del panel ve esta persona."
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

        <Field label="Nombre completo">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            className="sv-input"
            placeholder="Hugo Benítez"
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Correo">
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="sv-input"
              placeholder="nombre@saludvital.mx"
            />
          </Field>
          <Field label="Teléfono" hint="Opcional.">
            <input
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              maxLength={20}
              className="sv-input"
            />
          </Field>
        </div>

        {!row && (
          <Field
            label="Contraseña inicial"
            hint="Mínimo 8 caracteres. Se la puedes cambiar después desde «Contraseña»."
          >
            <input
              type="text"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="sv-input"
            />
          </Field>
        )}

        <fieldset>
          <legend className="mb-1.5 block text-[12.5px] font-semibold text-ink-2">
            Roles
          </legend>
          <div className="grid gap-1.5 rounded-[14px] bg-bg-2 p-3.5 sm:grid-cols-2">
            {ASIGNABLES.map((role) => (
              <Checkbox
                key={role}
                size={22}
                checked={roles.includes(role)}
                onChange={() => setRoles((current) => toggle(current, role))}
                label={ROLE_LABEL[role]}
              />
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-1.5 block text-[12.5px] font-semibold text-ink-2">
            Sucursales
          </legend>
          <div className="space-y-1.5 rounded-[14px] bg-bg-2 p-3.5">
            {branches.map((branch) => (
              <Checkbox
                key={branch.id}
                size={22}
                checked={branchIds.includes(branch.id)}
                onChange={() =>
                  setBranchIds((current) => toggle(current, branch.id))
                }
                label={branch.name}
              />
            ))}
            <p className="text-[11.5px] text-muted">
              Sin marcar ninguna, ve todas las sucursales.
            </p>
          </div>
        </fieldset>

        <div className="rounded-[14px] bg-bg-2 p-3.5">
          <Switch
            checked={active}
            onChange={setActive}
            label="Cuenta activa"
            description="Al apagarla, la persona deja de poder entrar sin perder su historial."
          />
        </div>
      </div>
    </Dialog>
  );
}

function PasswordDialog({ row, onClose }: { row: StaffRow; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const guardar = () =>
    startTransition(async () => {
      setError(null);
      const result = await resetStaffPassword({ userId: row.id, password });
      if (result.ok) {
        toast.success("Contraseña cambiada · se cerraron sus sesiones");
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
      title={`Contraseña de ${row.name}`}
      subtitle="Al cambiarla se cierran todas sus sesiones abiertas y se libera el bloqueo por intentos fallidos."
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
            pendingLabel="Cambiando…"
            className="px-5"
          >
            Cambiar contraseña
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
        <Field label="Contraseña nueva" hint="Mínimo 8 caracteres.">
          <input
            type="text"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="sv-input"
          />
        </Field>
      </div>
    </Dialog>
  );
}

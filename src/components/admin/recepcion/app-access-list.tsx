"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Avatar, Notice } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/sheet";
import { Field, SubmitButton } from "@/components/ui/controls";
import { useToast } from "@/components/ui/toast";
import { IconAlert, IconCheck, IconUser } from "@/components/ui/icons";
import { invitePatientToApp } from "@/server/actions/pacientes";
import type { PatientWithoutAccess } from "@/server/queries/pacientes";

/**
 * Expedientes abiertos en mostrador sin correo (spec §9.5).
 *
 * Es el pendiente que deja el alta rápida: el expediente existe y funciona,
 * pero el paciente no puede entrar a la app hasta que alguien capture su
 * correo. Aparece en Recepción porque editar los datos de filiación es suyo,
 * no del consultorio (`can()` sobre el recurso `patient`).
 */
export function AppAccessList({ rows }: { rows: PatientWithoutAccess[] }) {
  const [elegido, setElegido] = useState<PatientWithoutAccess | null>(null);

  /*
   * La lista puede quedarse vacía mientras el diálogo sigue abierto —es justo
   * lo que pasa al resolver el último pendiente—, así que el diálogo se dibuja
   * fuera de ella. Si saliéramos antes con `return null`, la contraseña
   * temporal desaparecería de la pantalla sin que nadie la hubiera copiado.
   */
  return (
    <>
      {rows.length > 0 && (
        <ul role="list" className="space-y-2">
          {rows.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-center gap-3 rounded-[14px] border border-line bg-white p-3"
            >
              <Avatar initials={row.initials} color={row.avatarColor} size={34} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-bold text-navy">
                  {row.name}
                </p>
                <p className="text-[11.5px] text-muted">
                  {row.folio} · {row.registeredLabel}
                  {row.phone ? ` · ${row.phone}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setElegido(row)}
                className="sv-btn sv-btn-secondary h-10 min-h-10 shrink-0 px-3 text-[12.5px]"
              >
                Dar acceso
              </button>
            </li>
          ))}
        </ul>
      )}

      {elegido && (
        <InviteDialog patient={elegido} onClose={() => setElegido(null)} />
      )}
    </>
  );
}

function InviteDialog({
  patient,
  onClose,
}: {
  patient: PatientWithoutAccess;
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [clave, setClave] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const cerrar = () => {
    onClose();
    if (clave) router.refresh();
  };

  const enviar = () =>
    startTransition(async () => {
      setError(null);
      const result = await invitePatientToApp({
        patientId: patient.id,
        email,
      });
      if (result.ok) {
        setClave(result.temporaryPassword);
        toast.success(result.message);
      } else {
        setError(result.error);
      }
    });

  return (
    <Dialog
      open
      onClose={cerrar}
      title={clave ? "Acceso listo" : "Dar acceso a la app"}
      subtitle={`${patient.name} · ${patient.folio}`}
      width={520}
      footer={
        clave ? (
          <button
            type="button"
            onClick={cerrar}
            className="sv-btn sv-btn-primary px-5"
          >
            Listo
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={cerrar}
              disabled={pending}
              className="sv-btn sv-btn-secondary px-4"
            >
              Cancelar
            </button>
            <SubmitButton
              type="button"
              onClick={enviar}
              pending={pending}
              pendingLabel="Guardando…"
              className="px-5"
            >
              Dar acceso
            </SubmitButton>
          </>
        )
      }
    >
      {clave ? (
        <div className="space-y-3">
          <Notice tone="success" icon={<IconCheck size={16} />}>
            {patient.name} ya puede entrar con {email.trim().toLowerCase()}.
          </Notice>
          <div className="rounded-[14px] border border-line bg-bg p-4">
            <p className="text-[13px] font-bold text-navy">
              Contraseña temporal
            </p>
            <p className="mt-0.5 text-[12.5px] text-muted">
              Dictásela ahora: no se vuelve a mostrar. También va por correo.
            </p>
            <code className="mt-2.5 block select-all rounded-[12px] border border-line-2 bg-white px-3 py-2.5 text-center font-mono text-[17px] font-bold tracking-wide text-navy">
              {clave}
            </code>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {error && (
            <Notice tone="danger" icon={<IconAlert size={16} />}>
              <span role="alert">{error}</span>
            </Notice>
          )}
          <Notice tone="info" icon={<IconUser size={16} />}>
            Este expediente se abrió sin correo. Al capturarlo se crea su acceso
            y se genera una contraseña temporal.
          </Notice>
          <Field label="Correo del paciente" required>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="off"
              className="sv-input"
              placeholder="paciente@correo.com"
            />
          </Field>
        </div>
      )}
    </Dialog>
  );
}

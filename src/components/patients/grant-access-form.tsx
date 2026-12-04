"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { cn } from "@/lib/cn";
import { Notice } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/sheet";
import { Field, SubmitButton } from "@/components/ui/controls";
import { useToast } from "@/components/ui/toast";
import {
  IconAlert,
  IconCheck,
  IconClipboard,
  IconUser,
} from "@/components/ui/icons";
import { invitePatientToApp } from "@/server/actions/pacientes";

/**
 * Captura el correo que faltó en el alta y abre el acceso del paciente.
 *
 * Vive en tres sitios —el resumen del alta, la lista de expedientes del
 * profesional y los pendientes de recepción— porque el correo aparece en
 * cualquiera de los tres momentos: al instante, en la siguiente visita, o
 * cuando el mostrador repasa lo que quedó a medias.
 *
 * El botón va dentro del formulario y no en el pie del diálogo: así el mismo
 * componente sirve suelto o dentro de otra pantalla, sin repartir estado.
 */
export function GrantAccessForm({
  patientId,
  patientName,
  onGranted,
}: {
  patientId: string;
  patientName: string;
  onGranted?: () => void;
}) {
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [clave, setClave] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const enviar = () =>
    startTransition(async () => {
      setError(null);
      const result = await invitePatientToApp({ patientId, email });
      if (result.ok) {
        setClave(result.temporaryPassword);
        toast.success(result.message);
        onGranted?.();
      } else {
        setError(result.error);
      }
    });

  if (clave) {
    return (
      <div className="space-y-3">
        <Notice tone="success" icon={<IconCheck size={16} />}>
          {patientName} ya puede entrar con {email.trim().toLowerCase()}.
        </Notice>
        <div className="rounded-[14px] border border-line bg-bg p-4">
          <p className="text-[13px] font-bold text-navy">Contraseña temporal</p>
          <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">
            Dictásela ahora: no se vuelve a mostrar. También se la enviamos por
            correo.
          </p>
          <ClaveTemporal valor={clave} />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <Notice tone="danger" icon={<IconAlert size={16} />}>
          <span role="alert">{error}</span>
        </Notice>
      )}
      <Notice tone="info" icon={<IconUser size={16} />}>
        Este expediente se abrió sin correo. Al capturarlo se crea el acceso del
        paciente y se genera una contraseña temporal.
      </Notice>
      <Field label="Correo del paciente" required>
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !pending) enviar();
          }}
          autoComplete="off"
          className="sv-input"
          placeholder="paciente@correo.com"
        />
      </Field>
      <SubmitButton
        type="button"
        onClick={enviar}
        pending={pending}
        pendingLabel="Guardando…"
        className="px-5"
      >
        Dar acceso
      </SubmitButton>
    </div>
  );
}

/** Diálogo suelto para la lista de recepción y la del profesional. */
export function GrantAccessDialog({
  patient,
  onClose,
}: {
  patient: { id: string; name: string; folio: string };
  onClose: () => void;
}) {
  const router = useRouter();
  const [listo, setListo] = useState(false);

  const cerrar = () => {
    onClose();
    if (listo) router.refresh();
  };

  return (
    <Dialog
      open
      onClose={cerrar}
      title="Dar acceso a la app"
      subtitle={`${patient.name} · ${patient.folio}`}
      width={520}
      footer={
        <button
          type="button"
          onClick={cerrar}
          className={cn(
            "sv-btn px-5",
            listo ? "sv-btn-primary" : "sv-btn-secondary",
          )}
        >
          {listo ? "Listo" : "Cancelar"}
        </button>
      }
    >
      <GrantAccessForm
        patientId={patient.id}
        patientName={patient.name}
        onGranted={() => setListo(true)}
      />
    </Dialog>
  );
}

export function ClaveTemporal({ valor }: { valor: string }) {
  const toast = useToast();
  const [copiado, setCopiado] = useState(false);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      // Sin portapapeles —navegador viejo o sin HTTPS— la contraseña sigue
      // a la vista, que es lo que de verdad importa.
      toast.error("No se pudo copiar. Anótala de la pantalla.");
    }
  };

  return (
    <div className="mt-2.5 flex items-center gap-2">
      <code className="flex-1 select-all rounded-[12px] border border-line-2 bg-white px-3 py-2.5 font-mono text-[16px] font-bold tracking-wide text-navy">
        {valor}
      </code>
      <button
        type="button"
        onClick={copiar}
        className={cn(
          "sv-press flex h-11 min-h-11 shrink-0 items-center gap-1.5 rounded-[12px] border px-3 text-[12.5px] font-semibold",
          copiado
            ? "border-green bg-green-bg text-green"
            : "border-line-2 bg-white text-navy",
        )}
      >
        {copiado ? <IconCheck size={15} /> : <IconClipboard size={15} />}
        {copiado ? "Copiada" : "Copiar"}
      </button>
    </div>
  );
}

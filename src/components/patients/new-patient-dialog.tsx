"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { cn } from "@/lib/cn";
import { SEXES, SEX_LABEL } from "@/lib/enums";
import { DUPLICATE_REASON_LABEL } from "@/lib/patients";
import { Avatar, Badge, Notice, Spinner } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/sheet";
import { Checkbox, Field, SubmitButton } from "@/components/ui/controls";
import { useToast } from "@/components/ui/toast";
import {
  IconAlert,
  IconCheck,
  IconClipboard,
  IconInfo,
  IconUser,
} from "@/components/ui/icons";
import { createPatient, lookForDuplicates } from "@/server/actions/pacientes";
import type { PatientMatch } from "@/server/queries/pacientes";

/**
 * Alta de un paciente nuevo (spec §5, §9.5).
 *
 * Lo usan recepción y el portal del profesional sin cambiar nada: el servidor
 * decide quién puede, y lo único que varía es si al terminar se ofrece abrir
 * el expediente —cosa que recepción no puede hacer.
 */

type Estado = "FORM" | "HECHO";

type Resultado = {
  patientId: string;
  folio: string;
  name: string;
  temporaryPassword: string | null;
  canSignIn: boolean;
};

const HOY = () => new Date().toISOString().slice(0, 10);

export function NewPatientDialog({
  open,
  onClose,
  recordHrefBase,
}: {
  open: boolean;
  onClose: () => void;
  /** Si se indica, al terminar se ofrece abrir el expediente ahí. */
  recordHrefBase?: string;
}) {
  const router = useRouter();
  const toast = useToast();

  const [estado, setEstado] = useState<Estado>("FORM");
  const [resultado, setResultado] = useState<Resultado | null>(null);

  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [sex, setSex] = useState<(typeof SEXES)[number]>("F");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [allergies, setAllergies] = useState("");
  const [address, setAddress] = useState("");
  const [emergencyContact, setEmergencyContact] = useState("");
  const [privacy, setPrivacy] = useState(false);

  const [matches, setMatches] = useState<PatientMatch[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Cada búsqueda lleva número: si una lenta contesta después de otra más
  // nueva, se descarta en vez de pisar el aviso con datos viejos.
  const consulta = useRef(0);

  const limpiar = () => {
    setName("");
    setBirthDate("");
    setSex("F");
    setPhone("");
    setEmail("");
    setAllergies("");
    setAddress("");
    setEmergencyContact("");
    setPrivacy(false);
    setMatches([]);
    setError(null);
  };

  const cerrar = () => {
    onClose();
    // El refresco solo hace falta si se llegó a crear algo.
    if (estado === "HECHO") router.refresh();
    setEstado("FORM");
    setResultado(null);
    limpiar();
  };

  const termino = name.trim();
  // Con menos de cinco letras cualquier búsqueda devolvería media clínica.
  // Es una condición derivada, no un estado: así el efecto no tiene que
  // vaciar la lista y provocar un render en cascada.
  const buscaDuplicados = estado === "FORM" && termino.length >= 5;

  useEffect(() => {
    if (!buscaDuplicados) return;

    const turno = ++consulta.current;
    const timer = setTimeout(async () => {
      setBuscando(true);
      const result = await lookForDuplicates({ name: termino, email, phone });
      if (turno !== consulta.current) return;
      setBuscando(false);
      setMatches(result.ok ? result.matches : []);
    }, 400);

    return () => clearTimeout(timer);
  }, [termino, email, phone, buscaDuplicados]);

  const guardar = () =>
    startTransition(async () => {
      setError(null);
      const result = await createPatient({
        name,
        birthDate,
        sex,
        phone,
        email,
        allergies,
        address,
        emergencyContact,
        privacyAccepted: privacy,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      setResultado({
        patientId: result.patientId,
        folio: result.folio,
        name: result.name,
        temporaryPassword: result.temporaryPassword,
        canSignIn: result.canSignIn,
      });
      setEstado("HECHO");
      toast.success(result.message);
    });

  if (estado === "HECHO" && resultado) {
    return (
      <Dialog
        open={open}
        onClose={cerrar}
        title="Expediente abierto"
        subtitle={`${resultado.name} · ${resultado.folio}`}
        width={560}
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setEstado("FORM");
                setResultado(null);
                limpiar();
                router.refresh();
              }}
              className="sv-btn sv-btn-secondary px-4"
            >
              Dar de alta a otro
            </button>
            {recordHrefBase ? (
              <Link
                href={`${recordHrefBase}/${resultado.patientId}`}
                className="sv-btn sv-btn-primary px-5"
                onClick={cerrar}
              >
                Abrir expediente
              </Link>
            ) : (
              <button
                type="button"
                onClick={cerrar}
                className="sv-btn sv-btn-primary px-5"
              >
                Listo
              </button>
            )}
          </>
        }
      >
        <ResumenDelAlta resultado={resultado} />
      </Dialog>
    );
  }

  return (
    <Dialog
      open={open}
      onClose={cerrar}
      title="Nuevo paciente"
      subtitle="Abre el expediente con los datos de filiación. Lo clínico se captura después, en la consulta."
      width={660}
      footer={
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
            onClick={guardar}
            pending={pending}
            pendingLabel="Abriendo…"
            className="px-5"
          >
            Abrir expediente
          </SubmitButton>
        </>
      }
    >
      <div className="space-y-4">
        {error && (
          <Notice tone="danger" icon={<IconAlert size={16} />}>
            <span role="alert">{error}</span>
          </Notice>
        )}

        <Field label="Nombre completo" required>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            autoComplete="off"
            className="sv-input"
            placeholder="Mariana López Herrera"
          />
        </Field>

        <PosiblesDuplicados
          matches={buscaDuplicados ? matches : []}
          buscando={buscando}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Fecha de nacimiento" required>
            <input
              type="date"
              value={birthDate}
              max={HOY()}
              onChange={(event) => setBirthDate(event.target.value)}
              className="sv-input"
            />
          </Field>
          <Field label="Sexo" required>
            <select
              value={sex}
              onChange={(event) =>
                setSex(event.target.value as (typeof SEXES)[number])
              }
              className="sv-input"
            >
              {SEXES.map((value) => (
                <option key={value} value={value}>
                  {SEX_LABEL[value]}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Teléfono" hint="10 dígitos. Opcional.">
            <input
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              inputMode="tel"
              maxLength={20}
              className="sv-input"
              placeholder="8112345678"
            />
          </Field>
          <Field
            label="Correo"
            hint="Opcional. Es lo que le da acceso a la app."
          >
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

        {!email.trim() && (
          <Notice tone="info" icon={<IconInfo size={16} />}>
            Sin correo el expediente se abre igual, pero el paciente todavía no
            podrá entrar a la app. Se le puede capturar después.
          </Notice>
        )}

        <Field label="Alergias" hint="Si no refiere ninguna, déjalo vacío.">
          <input
            value={allergies}
            onChange={(event) => setAllergies(event.target.value)}
            maxLength={300}
            className="sv-input"
            placeholder="Penicilina, mariscos…"
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Dirección" hint="Opcional.">
            <input
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              maxLength={200}
              className="sv-input"
            />
          </Field>
          <Field label="Contacto de emergencia" hint="Nombre y teléfono.">
            <input
              value={emergencyContact}
              onChange={(event) => setEmergencyContact(event.target.value)}
              maxLength={120}
              className="sv-input"
              placeholder="Roberto López · 8119876543"
            />
          </Field>
        </div>

        {/*
          Datos de salud son datos personales sensibles: sin consentimiento
          expreso no se abre el expediente (LFPDPPP, spec §13). Queda guardado
          en `Consent`, igual que cuando el paciente se registra solo.
        */}
        <div className="rounded-[14px] bg-bg-2 p-3.5">
          <Checkbox
            checked={privacy}
            onChange={setPrivacy}
            label="El paciente aceptó el aviso de privacidad"
            description="Queda registrado con fecha. Es obligatorio para tratar sus datos de salud."
          />
        </div>
      </div>
    </Dialog>
  );
}

/* ----------------------------------------------------- Posibles duplicados */

function PosiblesDuplicados({
  matches,
  buscando,
}: {
  matches: PatientMatch[];
  buscando: boolean;
}) {
  if (buscando && matches.length === 0) {
    return (
      <p className="flex items-center gap-2 text-[12.5px] text-muted">
        <Spinner size={13} />
        Buscando expedientes parecidos…
      </p>
    );
  }

  if (matches.length === 0) return null;

  return (
    <Notice
      tone="warn"
      icon={<IconAlert size={16} />}
      title={
        matches.length === 1
          ? "Ya hay un expediente parecido"
          : `Ya hay ${matches.length} expedientes parecidos`
      }
    >
      <p className="mb-2">
        Compruébalo antes de seguir: abrir uno repetido parte el historial en
        dos.
      </p>
      <ul role="list" className="space-y-1.5">
        {matches.map((match) => (
          <li
            key={match.id}
            className="flex items-center gap-2.5 rounded-[12px] bg-white/70 px-2.5 py-2"
          >
            <Avatar
              initials={match.initials}
              color={match.avatarColor}
              size={28}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold text-navy">
                {match.name}
              </span>
              <span className="block text-[11.5px] text-muted">
                {match.folio} · {match.detail}
                {match.email ? ` · ${match.email}` : ""}
              </span>
            </span>
            {/* Navy y no naranja: el aviso ya es naranja y un badge del
                mismo tinte encima se pierde. */}
            <Badge tone="navy">{DUPLICATE_REASON_LABEL[match.reason]}</Badge>
          </li>
        ))}
      </ul>
    </Notice>
  );
}

/* ------------------------------------------------------- Resumen del alta */

function ResumenDelAlta({ resultado }: { resultado: Resultado }) {
  return (
    <div className="space-y-4">
      <div className="rounded-[14px] bg-green-bg p-4 text-center">
        <p className="sv-label text-green">Folio del expediente</p>
        <p className="font-display text-[26px] font-bold leading-tight text-navy">
          {resultado.folio}
        </p>
      </div>

      {resultado.temporaryPassword ? (
        <div className="rounded-[14px] border border-line bg-bg p-4">
          <p className="text-[13px] font-bold text-navy">
            Contraseña temporal
          </p>
          <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">
            Dictásela al paciente o imprímesela. No se vuelve a mostrar: si se
            pierde, tendrá que recuperarla desde «¿Olvidaste tu contraseña?».
          </p>
          <ClaveTemporal valor={resultado.temporaryPassword} />
          <p className="mt-2 text-[12px] text-muted">
            También se la enviamos por correo. Pídele que la cambie desde su
            perfil al entrar.
          </p>
        </div>
      ) : (
        <Notice tone="info" icon={<IconUser size={16} />}>
          El expediente quedó abierto sin correo, así que el paciente todavía no
          puede entrar a la app. Cuando traiga uno, captúraselo desde su
          expediente para darle acceso.
        </Notice>
      )}
    </div>
  );
}

function ClaveTemporal({ valor }: { valor: string }) {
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

/* --------------------------------------------------------------- Disparador */

export function NewPatientButton({
  recordHrefBase,
  label = "Nuevo paciente",
  variant = "primary",
}: {
  recordHrefBase?: string;
  label?: string;
  variant?: "primary" | "secondary";
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "sv-btn h-11 min-h-11 px-4 text-[13px]",
          variant === "primary" ? "sv-btn-primary" : "sv-btn-secondary",
        )}
      >
        <IconUser size={17} />
        {label}
      </button>
      <NewPatientDialog
        open={open}
        onClose={() => setOpen(false)}
        recordHrefBase={recordHrefBase}
      />
    </>
  );
}

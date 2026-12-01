"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { money, time } from "@/lib/format";
import { SPECIALTY_SHORT } from "@/lib/enums";
import { Badge, Card, Notice, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useShake } from "@/components/ui/controls";
import {
  IconBanknote,
  IconCamera,
  IconCheck,
  IconCreditCard,
  IconDownload,
  IconQr,
  IconX,
} from "@/components/ui/icons";
import { QrCamera } from "@/components/admin/recepcion/qr-camera";
import {
  checkInByFolio,
  checkInByToken,
  type CheckInSummary,
} from "@/server/actions/appointments";
import { recordDeskPaymentByFolio } from "@/server/actions/admin";

/**
 * Estación de llegada de recepción (spec §9.5).
 *
 * Dos caminos hacia el mismo check-in: la cámara leyendo el QR firmado del
 * paciente y la captura del folio (compatible con lectores USB que escriben
 * el folio y pulsan Enter). Si la cita debe pagarse, el cobro se registra
 * aquí mismo.
 */
export function CheckInStation() {
  const router = useRouter();
  const toast = useToast();
  const shake = useShake();
  const folioRef = useRef<HTMLInputElement>(null);

  const [cameraOn, setCameraOn] = useState(false);
  const [folio, setFolio] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<
    | { summary: CheckInSummary; appointmentId: string | null; paid: boolean }
    | null
  >(null);
  const [pending, startTransition] = useTransition();
  const [charging, startCharge] = useTransition();
  const lastScan = useRef<string>("");

  const handle = (
    run: () => Promise<
      | { ok: true; summary: CheckInSummary }
      | { ok: false; error: string }
    >,
  ) => {
    setError(null);
    startTransition(async () => {
      const response = await run();
      if (response.ok) {
        setResult({
          summary: response.summary,
          appointmentId: null,
          paid: !response.summary.mustPay,
        });
        setFolio("");
        setCameraOn(false);
        toast.success(`Llegada registrada · ${response.summary.patientName}`);
        router.refresh();
      } else {
        setResult(null);
        setError(response.error);
        shake.trigger();
      }
      folioRef.current?.focus();
    });
  };

  const onDecode = (text: string) => {
    // La cámara dispara varias lecturas del mismo código: solo la primera.
    if (text === lastScan.current || pending) return;
    lastScan.current = text;
    handle(() => checkInByToken(text));
  };

  const onSubmitFolio = (event: React.FormEvent) => {
    event.preventDefault();
    const value = folio.trim();
    if (value.length < 3) {
      setError("Escribe el folio de la cita (C-1030) o del paciente (PAC-00482).");
      shake.trigger();
      return;
    }
    handle(() => checkInByFolio(value));
  };

  const onCharge = (method: "CASH" | "TERMINAL") => {
    if (!result) return;
    startCharge(async () => {
      // El cobro se resuelve por folio de cita: recepción ya la validó.
      const response = await recordDeskPaymentByFolio({
        appointmentFolio: result.summary.appointmentFolio,
        method,
      });
      if (response.ok) {
        setResult((current) =>
          current
            ? {
                ...current,
                paid: true,
                appointmentId: response.appointmentId,
                summary: { ...current.summary, mustPay: false },
              }
            : current,
        );
        toast.success(
          `Cobro de ${money(response.amount)} registrado en ${method === "CASH" ? "efectivo" : "terminal"}`,
        );
        router.refresh();
      } else {
        setError(response.error);
        toast.error(response.error);
      }
    });
  };

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-display text-[17px] font-bold text-navy">
          <IconQr size={19} />
          Llegada del paciente
        </h2>
        <button
          type="button"
          onClick={() => setCameraOn((v) => !v)}
          className="sv-btn sv-btn-special h-10 min-h-10 px-3 text-[12.5px]"
          aria-pressed={cameraOn}
        >
          {cameraOn ? <IconX size={16} /> : <IconCamera size={16} />}
          {cameraOn ? "Apagar la cámara" : "Leer QR con la cámara"}
        </button>
      </div>

      <p className="mt-1 text-[12.5px] text-muted">
        Escanea el QR de la app o captura el folio. El lector USB funciona
        igual: apunta al campo y deja que escriba.
      </p>

      {cameraOn && (
        <div className="mt-4">
          <QrCamera
            active={cameraOn}
            onDecode={onDecode}
            onError={(message) => {
              setCameraOn(false);
              setError(message);
            }}
          />
          <p className="mt-2 text-center text-[12px] text-muted">
            Coloca el código dentro del recuadro.
          </p>
        </div>
      )}

      <form onSubmit={onSubmitFolio} className={`mt-4 flex gap-2 ${shake.className}`}>
        <div className="min-w-0 flex-1">
          <label htmlFor="folio-llegada" className="sr-only">
            Folio de la cita o del expediente
          </label>
          <input
            id="folio-llegada"
            ref={folioRef}
            value={folio}
            onChange={(event) => setFolio(event.target.value.toUpperCase())}
            placeholder="C-1030 o PAC-00482"
            autoComplete="off"
            autoFocus
            inputMode="text"
            className="sv-input font-semibold tracking-wide"
          />
        </div>
        <button
          type="submit"
          disabled={pending}
          className="sv-btn sv-btn-primary shrink-0 px-5 text-[13px]"
        >
          {pending && <Spinner size={15} />}
          {pending ? "Validando…" : "Registrar llegada"}
        </button>
      </form>

      {error && (
        <Notice tone="danger" className="mt-3">
          <span role="alert">{error}</span>
        </Notice>
      )}

      {result && (
        <div className="mt-4 animate-[var(--animate-pop)] rounded-[18px] border border-green-bg bg-green-bg/60 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[.04em] text-green">
                <IconCheck size={15} strokeWidth={2.4} />
                Asistencia confirmada
              </p>
              <p className="mt-1 font-display text-[19px] font-bold leading-tight text-navy">
                {result.summary.patientName}
              </p>
              <p className="text-[12.5px] text-muted">
                {result.summary.patientFolio} · Cita{" "}
                {result.summary.appointmentFolio}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setResult(null);
                lastScan.current = "";
                folioRef.current?.focus();
              }}
              className="sv-tap sv-press flex items-center justify-center rounded-full text-muted"
              aria-label="Cerrar la ficha de llegada"
            >
              <IconX size={18} />
            </button>
          </div>

          <dl className="mt-3 grid gap-x-4 gap-y-2 text-[13px] sm:grid-cols-2">
            <div>
              <dt className="sv-label text-muted">Servicio</dt>
              <dd className="font-semibold text-navy">
                {result.summary.serviceName}
                {/* En casi todos los servicios el nombre y el área coinciden
                    ("Fisioterapia"); el badge solo aporta cuando difieren. */}
                {SPECIALTY_SHORT[result.summary.specialty] !==
                  result.summary.serviceName && (
                  <>
                    {" "}
                    <Badge tone="blue">
                      {SPECIALTY_SHORT[result.summary.specialty]}
                    </Badge>
                  </>
                )}
              </dd>
            </div>
            <div>
              <dt className="sv-label text-muted">Hora</dt>
              <dd className="font-semibold text-navy">
                {time(new Date(result.summary.startsAt))}
              </dd>
            </div>
            <div>
              <dt className="sv-label text-muted">Profesional</dt>
              <dd className="text-ink-2">{result.summary.professionalName}</dd>
            </div>
            <div>
              <dt className="sv-label text-muted">Consultorio</dt>
              <dd className="text-ink-2">
                {result.summary.roomName ?? "Por asignar"}
              </dd>
            </div>
          </dl>

          {result.summary.mustPay ? (
            <div className="mt-3 rounded-[14px] border border-orange-bg bg-orange-bg p-3">
              <p className="text-[13px] font-bold text-orange-dark">
                Debe pagar {money(result.summary.amountDue)} en recepción
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onCharge("CASH")}
                  disabled={charging}
                  className="sv-btn sv-btn-primary h-11 min-h-11 px-4 text-[13px]"
                >
                  {charging ? <Spinner size={15} /> : <IconBanknote size={16} />}
                  Cobrar en efectivo
                </button>
                <button
                  type="button"
                  onClick={() => onCharge("TERMINAL")}
                  disabled={charging}
                  className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
                >
                  {charging ? <Spinner size={15} /> : <IconCreditCard size={16} />}
                  Cobrar con terminal
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Badge tone="green">Sin adeudo</Badge>
              {result.appointmentId && (
                <a
                  href={`/api/documentos?tipo=comprobante&id=${result.appointmentId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="sv-btn sv-btn-secondary h-10 min-h-10 px-3 text-[12.5px]"
                >
                  <IconDownload size={16} />
                  Descargar comprobante
                </a>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

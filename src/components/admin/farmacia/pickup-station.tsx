"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { Card, Notice, Spinner } from "@/components/ui/primitives";
import { useShake } from "@/components/ui/controls";
import { useToast } from "@/components/ui/toast";
import { IconCamera, IconCheck, IconQr, IconX } from "@/components/ui/icons";
import { QrCamera } from "@/components/admin/recepcion/qr-camera";
import { pickUpOrder } from "@/server/actions/farmacia";

/**
 * Entrega del pick-up en el mostrador (spec §9.5 y §9.6).
 *
 * Dos caminos al mismo sitio, igual que la estación de llegada: la cámara
 * leyendo el QR firmado del pedido y la captura del folio, que también
 * funciona con un lector USB. El QR va ligado al `qrNonce` del pedido, así
 * que una captura de pantalla de otro pedido no sirve.
 */
export function PickupStation() {
  const router = useRouter();
  const toast = useToast();
  const shake = useShake();
  const folioRef = useRef<HTMLInputElement>(null);
  const lastScan = useRef("");

  const [cameraOn, setCameraOn] = useState(false);
  const [folio, setFolio] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [delivered, setDelivered] = useState<{
    folio: string;
    patientName: string;
  } | null>(null);
  const [pending, startTransition] = useTransition();

  const handle = (input: { token?: string; folio?: string }) =>
    startTransition(async () => {
      setError(null);
      const result = await pickUpOrder(input);
      if (result.ok) {
        setDelivered({ folio: result.folio, patientName: result.patientName });
        setFolio("");
        setCameraOn(false);
        toast.success(`${result.folio} entregado a ${result.patientName}`);
        router.refresh();
      } else {
        setDelivered(null);
        setError(result.error);
        shake.trigger();
      }
      folioRef.current?.focus();
    });

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-display text-[17px] font-bold text-navy">
          <IconQr size={19} />
          Entrega de pick-up
        </h2>
        <button
          type="button"
          onClick={() => setCameraOn((value) => !value)}
          aria-pressed={cameraOn}
          className="sv-btn sv-btn-special h-10 min-h-10 px-3 text-[12.5px]"
        >
          {cameraOn ? <IconX size={16} /> : <IconCamera size={16} />}
          {cameraOn ? "Apagar la cámara" : "Leer QR con la cámara"}
        </button>
      </div>

      <p className="mt-1 text-[12.5px] text-muted">
        Escanea el QR del pedido o captura su folio. Solo se entregan los
        pedidos que ya están listos para recoger.
      </p>

      {cameraOn && (
        <div className="mt-4">
          <QrCamera
            active={cameraOn}
            onDecode={(text) => {
              // La cámara dispara varias lecturas del mismo código: solo la
              // primera.
              if (text === lastScan.current || pending) return;
              lastScan.current = text;
              handle({ token: text });
            }}
            onError={(message) => {
              setCameraOn(false);
              setError(message);
            }}
          />
        </div>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          const value = folio.trim();
          if (value.length < 3) {
            setError("Escribe el folio del pedido (F-2040).");
            shake.trigger();
            return;
          }
          handle({ folio: value });
        }}
        className={`mt-4 flex gap-2 ${shake.className}`}
      >
        <div className="min-w-0 flex-1">
          <label htmlFor="folio-pedido" className="sr-only">
            Folio del pedido
          </label>
          <input
            id="folio-pedido"
            ref={folioRef}
            value={folio}
            onChange={(event) => setFolio(event.target.value.toUpperCase())}
            placeholder="F-2040"
            autoComplete="off"
            className="sv-input font-semibold tracking-wide"
          />
        </div>
        <button
          type="submit"
          disabled={pending}
          className="sv-btn sv-btn-primary shrink-0 px-5 text-[13px]"
        >
          {pending && <Spinner size={15} />}
          {pending ? "Validando…" : "Entregar"}
        </button>
      </form>

      {error && (
        <Notice tone="danger" className="mt-3">
          <span role="alert">{error}</span>
        </Notice>
      )}

      {delivered && (
        <div className="mt-3 flex items-center gap-2.5 rounded-[14px] bg-green-bg px-3.5 py-3 text-green">
          <IconCheck size={18} strokeWidth={2.4} />
          <p className="text-[13px] font-semibold">
            {delivered.folio} entregado a {delivered.patientName}
          </p>
        </div>
      )}
    </Card>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { money } from "@/lib/format";
import { Badge, Card, Notice } from "@/components/ui/primitives";
import { Field, SubmitButton } from "@/components/ui/controls";
import { useToast } from "@/components/ui/toast";
import { IconFile, IconLock } from "@/components/ui/icons";
import { quoteSpecialRequest } from "@/server/actions/farmacia";
import type { DeskRequestDTO } from "@/server/queries/farmacia";

const STATUS: Record<
  DeskRequestDTO["status"],
  { label: string; tone: "orange" | "blue" | "green" | "red" | "neutral" }
> = {
  SENT: { label: "Espera cotización", tone: "orange" },
  QUOTED: { label: "Cotizada", tone: "blue" },
  ACCEPTED: { label: "Aceptada", tone: "green" },
  REJECTED: { label: "Rechazada", tone: "neutral" },
  EXPIRED: { label: "Vencida", tone: "neutral" },
};

/**
 * Solicitud especial en la bandeja de farmacia (spec §6.3, §9.6).
 *
 * La receta adjunta se muestra porque el propio paciente la adjuntó a esta
 * solicitud: es lo único clínico que llega al panel, y no abre la puerta al
 * resto del expediente (spec §4.2 regla 7).
 */
export function RequestCard({
  request,
  canWrite,
}: {
  request: DeskRequestDTO;
  canWrite: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [price, setPrice] = useState("");
  const [availability, setAvailability] = useState("Disponible con proveedor");
  const [delivery, setDelivery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const status = STATUS[request.status];

  const quote = () =>
    startTransition(async () => {
      setError(null);
      const result = await quoteSpecialRequest({
        requestId: request.id,
        price: Number(price),
        availability,
        delivery,
      });
      if (result.ok) {
        toast.success(`Cotización enviada · ${result.patientFirstName} ya la ve en su app`);
        router.refresh();
      } else {
        setError(result.error);
      }
    });

  return (
    <Card as="article" className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[15px] font-bold leading-tight text-navy">
            {request.description}
          </h3>
          <p className="mt-0.5 text-[13px] text-ink-2">
            {request.patientName}{" "}
            <span className="text-muted">
              · {request.qty} {request.qty === 1 ? "pieza" : "piezas"} ·{" "}
              {request.urgencyLabel.toLowerCase()} · {request.sinceLabel}
            </span>
          </p>
        </div>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>

      {request.prescription ? (
        <div className="mt-3 rounded-[14px] border border-line bg-bg-2 p-3">
          <p className="flex items-center gap-1.5 text-[12.5px] font-bold text-navy">
            <IconFile size={14} />
            Receta adjunta · {request.prescription.professionalName} ·{" "}
            {request.prescription.issuedLabel}
          </p>
          <ul role="list" className="mt-1.5 space-y-0.5">
            {request.prescription.drugs.map((drug, index) => (
              <li key={`${request.id}-${index}`} className="text-[12.5px] text-ink-2">
                {drug.drug}
                {drug.dose && ` · ${drug.dose}`}
                {drug.frequency && ` · ${drug.frequency}`}
                {drug.duration && ` · ${drug.duration}`}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-2.5 flex items-center gap-1.5 text-[12.5px] text-muted">
          <IconLock size={13} />
          Sin receta adjunta
        </p>
      )}

      {request.quote && (
        <dl className="mt-3 grid gap-x-5 gap-y-1.5 border-t border-line pt-3 text-[13px] sm:grid-cols-3">
          <div>
            <dt className="sv-label text-muted">Precio</dt>
            <dd className="font-bold tabular-nums text-navy">
              {money(request.quote.price)}
            </dd>
          </div>
          <div>
            <dt className="sv-label text-muted">Disponibilidad</dt>
            <dd className="text-ink-2">{request.quote.availability}</dd>
          </div>
          <div>
            <dt className="sv-label text-muted">Entrega</dt>
            <dd className="text-ink-2">{request.quote.delivery}</dd>
          </div>
        </dl>
      )}

      {canWrite && request.status === "SENT" && (
        <div className="mt-3 space-y-3 border-t border-line pt-3">
          {error && (
            <Notice tone="danger">
              <span role="alert">{error}</span>
            </Notice>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Precio en pesos">
              <input
                inputMode="numeric"
                value={price}
                onChange={(event) =>
                  setPrice(event.target.value.replace(/\D/g, "").slice(0, 6))
                }
                aria-label={`Precio para ${request.description}`}
                className="sv-input tabular-nums"
                placeholder="612"
              />
            </Field>
            <Field label="Disponibilidad">
              <input
                value={availability}
                onChange={(event) => setAvailability(event.target.value)}
                maxLength={80}
                aria-label={`Disponibilidad para ${request.description}`}
                className="sv-input"
              />
            </Field>
            <Field label="Entrega estimada">
              <input
                value={delivery}
                onChange={(event) => setDelivery(event.target.value)}
                maxLength={80}
                aria-label={`Entrega estimada para ${request.description}`}
                className="sv-input"
                placeholder="Mañana antes de las 14:00"
              />
            </Field>
          </div>

          <SubmitButton
            type="button"
            onClick={quote}
            pending={pending}
            pendingLabel="Enviando…"
            className="h-11 min-h-11 px-4 text-[13px]"
          >
            Enviar cotización
          </SubmitButton>
        </div>
      )}
    </Card>
  );
}

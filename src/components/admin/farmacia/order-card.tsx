"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { money } from "@/lib/format";
import { Badge, Card } from "@/components/ui/primitives";
import { ConfirmSheet } from "@/components/ui/sheet";
import { Field } from "@/components/ui/controls";
import { useToast } from "@/components/ui/toast";
import { IconHome, IconQr } from "@/components/ui/icons";
import {
  advancePharmacyOrder,
  cancelPharmacyOrder,
} from "@/server/actions/farmacia";
import type { DeskOrderDTO } from "@/server/queries/farmacia";

/**
 * Pedido en la cola del mostrador (spec §9.6).
 *
 * El botón dice a dónde va el pedido, pero el destino lo calcula el servidor
 * a partir del estado real y de la forma de entrega: desde aquí solo se pide
 * "avanza una etapa".
 */
export function OrderCard({
  order,
  canWrite,
}: {
  order: DeskOrderDTO;
  canWrite: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();

  const advance = () =>
    startTransition(async () => {
      const result = await advancePharmacyOrder(order.id);
      if (result.ok) {
        toast.success(`${order.folio} · ${result.statusLabel}`);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });

  const cancel = () =>
    startTransition(async () => {
      const result = await cancelPharmacyOrder({ orderId: order.id, reason });
      if (result.ok) {
        setCancelling(false);
        setReason("");
        toast.success(`${order.folio} cancelado · existencias devueltas`);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });

  const closed =
    order.status === "PICKED_UP" ||
    order.status === "DELIVERED" ||
    order.status === "CANCELLED";

  return (
    <Card as="article" className="p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-[14px] font-bold leading-tight text-navy">
            {order.folio}
          </h4>
          <p className="mt-0.5 truncate text-[12.5px] text-ink-2">
            {order.patientName}
          </p>
        </div>
        <Badge tone={order.status === "CANCELLED" ? "red" : closed ? "green" : "blue"}>
          {order.statusLabel}
        </Badge>
      </div>

      <p className="mt-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-muted">
        {order.fulfillment === "PICKUP" ? <IconQr size={13} /> : <IconHome size={13} />}
        {order.fulfillmentLabel}
        <span className="font-normal">· {order.sinceLabel}</span>
      </p>

      <ul role="list" className="mt-2 space-y-0.5">
        {order.lines.map((line, index) => (
          <li key={`${order.id}-${index}`} className="text-[12.5px] text-ink-2">
            {line.qty} × {line.name}
          </li>
        ))}
      </ul>

      {order.fulfillment === "HOME" && order.address && (
        <p className="mt-2 rounded-[10px] bg-bg-2 px-2.5 py-1.5 text-[12px] text-muted">
          {order.address}
          {order.deliveryWindow && ` · ${order.deliveryWindow}`}
        </p>
      )}

      <p className="mt-2 text-right font-display text-[15px] font-bold tabular-nums text-navy">
        {money(order.total)}
      </p>

      {canWrite && !closed && (
        <div className="mt-2.5 flex flex-wrap gap-2 border-t border-line pt-2.5">
          {order.nextLabel && (
            <button
              type="button"
              disabled={pending}
              onClick={advance}
              className="sv-btn sv-btn-primary h-10 min-h-10 flex-1 px-3 text-[12.5px]"
            >
              {order.nextLabel}
            </button>
          )}
          <button
            type="button"
            onClick={() => setCancelling(true)}
            className="sv-btn sv-btn-secondary h-10 min-h-10 px-3 text-[12.5px]"
          >
            Cancelar
          </button>
        </div>
      )}

      <ConfirmSheet
        open={cancelling}
        onClose={() => setCancelling(false)}
        title={`Cancelar el pedido ${order.folio}`}
        confirmLabel="Cancelar el pedido"
        cancelLabel="Mantenerlo"
        pending={pending}
        onConfirm={cancel}
        body={
          <div className="space-y-3">
            <p>
              Se avisa a {order.patientName} y los productos vuelven a las
              existencias del catálogo. El cobro se reembolsa aparte.
            </p>
            <Field label="Motivo" hint="Se lo contamos tal cual al paciente">
              <input
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={140}
                className="sv-input"
                placeholder="Por ejemplo: sin existencia del proveedor"
              />
            </Field>
          </div>
        }
      />
    </Card>
  );
}

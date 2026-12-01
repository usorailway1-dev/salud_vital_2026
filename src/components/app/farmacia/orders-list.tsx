"use client";

import { useState } from "react";

import { money } from "@/lib/format";
import { Badge, Card } from "@/components/ui/primitives";
import { BottomSheet } from "@/components/ui/sheet";
import { IconQr } from "@/components/ui/icons";
import type { PatientOrderDTO } from "@/server/queries/farmacia";

/** Colores del estado del pedido: verde al cerrarse, naranja mientras avanza. */
const TONES = {
  PLACED: "neutral",
  PAID: "blue",
  PREPARING: "orange",
  READY_FOR_PICKUP: "green",
  OUT_FOR_DELIVERY: "orange",
  DELIVERED: "green",
  PICKED_UP: "green",
  CANCELLED: "red",
} as const;

/**
 * "Mis pedidos" (spec §7.9, sección añadida): historial con su estado y, en
 * los pick-up todavía abiertos, el QR con el que se recogen.
 */
export function OrdersList({ orders }: { orders: PatientOrderDTO[] }) {
  const [qrOrder, setQrOrder] = useState<PatientOrderDTO | null>(null);

  if (orders.length === 0) return null;

  return (
    <section aria-labelledby="mis-pedidos">
      <h2 id="mis-pedidos" className="sv-label mb-2.5 px-0.5 text-muted">
        Mis pedidos
      </h2>

      <ul role="list" aria-label="Mis pedidos de farmacia" className="space-y-3">
        {orders.map((order) => (
          <li key={order.id}>
            <Card as="article" className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-[14px] font-bold leading-tight text-navy">
                    {order.folio}
                  </h3>
                  <p className="mt-0.5 text-[12px] text-muted">
                    {order.createdAtLabel} · {order.fulfillmentLabel}
                  </p>
                </div>
                <Badge tone={TONES[order.status]}>{order.statusLabel}</Badge>
              </div>

              <ul role="list" className="mt-2.5 space-y-0.5">
                {order.lines.map((line, index) => (
                  <li
                    key={`${order.id}-${index}`}
                    className="flex items-baseline justify-between gap-3 text-[12.5px]"
                  >
                    <span className="min-w-0 text-ink-2">
                      {line.qty} × {line.name}
                    </span>
                    <span className="shrink-0 tabular-nums text-muted">
                      {money(line.unitPrice * line.qty)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
                <span className="text-[12.5px] text-muted">
                  {order.fulfillment === "HOME"
                    ? (order.deliveryWindow ?? order.address ?? "Envío a domicilio")
                    : "Mostrador de farmacia"}
                </span>
                <span className="font-display text-[16px] font-bold tabular-nums text-navy">
                  {money(order.total)}
                </span>
              </div>

              {order.qrDataUrl && (
                <button
                  type="button"
                  onClick={() => setQrOrder(order)}
                  className="sv-btn sv-btn-secondary mt-3 h-11 min-h-11 w-full text-[13px]"
                >
                  <IconQr size={17} />
                  Mostrar el QR de recolección
                </button>
              )}
            </Card>
          </li>
        ))}
      </ul>

      <BottomSheet
        open={qrOrder !== null}
        onClose={() => setQrOrder(null)}
        title={qrOrder ? `Pedido ${qrOrder.folio}` : undefined}
        subtitle="Muéstralo en el mostrador de farmacia"
      >
        {qrOrder?.qrDataUrl && (
          <div className="space-y-3 pb-2 text-center">
            {/* El QR se genera en el servidor y va firmado: no es solo el folio. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={qrOrder.qrDataUrl}
              alt={`Código QR del pedido ${qrOrder.folio}`}
              className="mx-auto h-56 w-56 rounded-[18px] border border-line bg-white p-3"
            />
            <p className="text-[12.5px] text-muted">
              {qrOrder.statusLabel}. El personal de farmacia lo escanea y tu
              pedido queda como recogido.
            </p>
          </div>
        )}
      </BottomSheet>
    </section>
  );
}

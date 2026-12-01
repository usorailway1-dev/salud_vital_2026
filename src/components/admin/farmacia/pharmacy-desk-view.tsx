"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Card, EmptyState } from "@/components/ui/primitives";
import { SegmentedControl } from "@/components/ui/controls";
import { IconPill } from "@/components/ui/icons";
import { useLiveEvents } from "@/components/use-live-events";
import { InventoryTable } from "@/components/admin/farmacia/inventory-table";
import { OrderCard } from "@/components/admin/farmacia/order-card";
import { PickupStation } from "@/components/admin/farmacia/pickup-station";
import { RequestCard } from "@/components/admin/farmacia/request-card";
import { QUEUE_COLUMNS } from "@/lib/pharmacy-order";
import type { PharmacyDesk } from "@/server/queries/farmacia";

type Tab = "pedidos" | "solicitudes" | "catalogo";

/**
 * Mostrador de farmacia (spec §9.6): cola de pedidos por estado, bandeja de
 * solicitudes especiales y catálogo con existencias.
 *
 * Las tres secciones son pestañas y no páginas distintas porque el mismo
 * turno salta entre ellas todo el día; cambiar de pestaña no debe costar una
 * recarga.
 */
export function PharmacyDeskView({
  desk,
  canWrite,
}: {
  desk: PharmacyDesk;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("pedidos");

  // Un pedido pagado desde la app entra a la cola sin que nadie recargue.
  useLiveEvents((event) => {
    if (event.event.type === "order:status" || event.event.type === "ops:activity") {
      router.refresh();
    }
  });

  const pendingRequests = desk.requests.filter(
    (request) => request.status === "SENT",
  );

  return (
    <div className="space-y-4">
      <SegmentedControl
        ariaLabel="Secciones de farmacia"
        className="max-w-[460px]"
        value={tab}
        onChange={setTab}
        options={[
          { value: "pedidos", label: `Pedidos (${desk.orders.length})` },
          {
            value: "solicitudes",
            label: `Solicitudes (${pendingRequests.length})`,
          },
          { value: "catalogo", label: "Catálogo" },
        ]}
      />

      {tab === "pedidos" && (
        <div className="space-y-4">
          {canWrite && <PickupStation />}

          <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-4">
            {QUEUE_COLUMNS.map((column) => {
              const orders = desk.orders.filter((order) =>
                column.statuses.includes(order.status),
              );
              return (
                <section key={column.key} aria-labelledby={`cola-${column.key}`}>
                  <h3
                    id={`cola-${column.key}`}
                    className="sv-label mb-2 px-0.5 text-muted"
                  >
                    {column.title} ({orders.length})
                  </h3>
                  {orders.length === 0 ? (
                    <p className="rounded-[14px] border border-dashed border-line-2 px-3 py-6 text-center text-[12.5px] text-muted">
                      Nada aquí
                    </p>
                  ) : (
                    <ul
                      role="list"
                      aria-label={`Pedidos: ${column.title}`}
                      className="space-y-3"
                    >
                      {orders.map((order) => (
                        <li key={order.id}>
                          <OrderCard order={order} canWrite={canWrite} />
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      )}

      {tab === "solicitudes" &&
        (desk.requests.length === 0 ? (
          <Card>
            <EmptyState
              icon={<IconPill size={22} />}
              title="Sin solicitudes especiales"
              description="Cuando un paciente pida algo que no está en el catálogo aparecerá aquí para cotizarlo."
            />
          </Card>
        ) : (
          <ul
            role="list"
            aria-label="Solicitudes especiales"
            className="space-y-3"
          >
            {desk.requests.map((request) => (
              <li key={request.id}>
                <RequestCard request={request} canWrite={canWrite} />
              </li>
            ))}
          </ul>
        ))}

      {tab === "catalogo" && (
        <InventoryTable inventory={desk.inventory} canWrite={canWrite} />
      )}
    </div>
  );
}

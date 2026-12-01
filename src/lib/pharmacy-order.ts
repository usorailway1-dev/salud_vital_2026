import {
  type Fulfillment,
  type PharmacyOrderStatus,
} from "@/lib/enums";

/**
 * Máquina de estados del pedido de farmacia (spec §6.4), sin nada de Prisma
 * ni de React.
 *
 * Vive en `lib/` y no junto al cargador porque la comparten tres sitios: la
 * server action que mueve la cola, el cargador que calcula el botón de cada
 * tarjeta y el mostrador del panel, que es un componente de cliente y no
 * puede importar nada marcado como `server-only`.
 */

export const FULFILLMENT_LABEL: Record<Fulfillment, string> = {
  PICKUP: "Pick-up en clínica",
  HOME: "Envío a domicilio",
};

/** Siguiente estado según la forma de entrega; `null` si ya no avanza. */
export function nextOrderStatus(
  status: PharmacyOrderStatus,
  fulfillment: Fulfillment,
): PharmacyOrderStatus | null {
  switch (status) {
    case "PLACED":
    case "PAID":
      return "PREPARING";
    case "PREPARING":
      return fulfillment === "PICKUP" ? "READY_FOR_PICKUP" : "OUT_FOR_DELIVERY";
    case "READY_FOR_PICKUP":
      return "PICKED_UP";
    case "OUT_FOR_DELIVERY":
      return "DELIVERED";
    default:
      return null;
  }
}

/** Texto del botón que avanza la cola, por estado de destino. */
export const ADVANCE_LABEL: Record<string, string> = {
  PREPARING: "Comenzar preparación",
  READY_FOR_PICKUP: "Marcar listo para recoger",
  OUT_FOR_DELIVERY: "Marcar en camino",
  PICKED_UP: "Marcar recogido",
  DELIVERED: "Marcar entregado",
};

/** Columnas de la cola de pedidos del panel (spec §9.6). */
export const QUEUE_COLUMNS: {
  key: string;
  title: string;
  statuses: PharmacyOrderStatus[];
}[] = [
  { key: "pagado", title: "Pagados", statuses: ["PLACED", "PAID"] },
  { key: "preparando", title: "En preparación", statuses: ["PREPARING"] },
  {
    key: "listo",
    title: "Listos o en camino",
    statuses: ["READY_FOR_PICKUP", "OUT_FOR_DELIVERY"],
  },
  { key: "entregado", title: "Entregados", statuses: ["PICKED_UP", "DELIVERED"] },
];

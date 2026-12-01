"use client";

import { money } from "@/lib/format";
import { Badge } from "@/components/ui/primitives";
import { Stepper } from "@/components/ui/controls";
import { IconPill, IconPlus } from "@/components/ui/icons";
import type { ProductDTO } from "@/server/queries/farmacia";

/**
 * Tarjeta del catálogo (spec §7.9): empaque, badge de receta, nombre,
 * presentación, precio y el **+** que se convierte en contador −/n/+.
 *
 * Sin existencia el botón cambia a "Sin stock · Solicitar" y abre la
 * solicitud especial ya precargada con el nombre del producto.
 */
export function ProductCard({
  product,
  qty,
  onAdd,
  onQty,
  onRequest,
}: {
  product: ProductDTO;
  /** Cuántas unidades lleva ya en el carrito; 0 si ninguna. */
  qty: number;
  onAdd: () => void;
  onQty: (qty: number) => void;
  onRequest: () => void;
}) {
  const soldOut = product.stock <= 0;

  return (
    <article className="sv-card flex h-full flex-col overflow-hidden">
      <div className="relative h-24 bg-bg-2">
        {product.imageUrl ? (
          // El empaque se sirve por `/api/archivos` con URL firmada.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={product.imageUrl}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : (
          <span
            className="flex h-full w-full items-center justify-center text-line-2"
            aria-hidden="true"
          >
            <IconPill size={28} />
          </span>
        )}

        {product.requiresPrescription && (
          <Badge tone="orange" className="absolute left-2 top-2">
            Requiere receta
          </Badge>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-0.5 p-3">
        <h3 className="text-[13.5px] font-bold leading-tight text-navy">
          {product.name}
        </h3>
        <p className="text-[11.5px] leading-snug text-muted">
          {product.presentation}
        </p>

        <div className="mt-auto flex items-end justify-between gap-2 pt-2.5">
          <span className="font-display text-[16px] font-bold tabular-nums text-navy">
            {money(product.priceMXN)}
          </span>

          {soldOut ? null : qty > 0 ? (
            <Stepper
              value={qty}
              onChange={onQty}
              max={Math.min(20, product.stock)}
              ariaLabel={`Cantidad de ${product.name}`}
            />
          ) : (
            <button
              type="button"
              onClick={onAdd}
              aria-label={`Agregar ${product.name} al carrito`}
              className="sv-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy text-white"
            >
              <IconPlus size={18} strokeWidth={2.4} />
            </button>
          )}
        </div>

        {soldOut && (
          <button
            type="button"
            onClick={onRequest}
            className="sv-press mt-2 flex min-h-11 w-full items-center justify-center rounded-[12px] border border-dashed border-line-2 bg-bg-2 text-[12.5px] font-semibold text-ink-2"
          >
            Sin stock · Solicitar
          </button>
        )}
      </div>
    </article>
  );
}

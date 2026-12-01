"use client";

import { money } from "@/lib/format";
import { IconPill } from "@/components/ui/icons";

/**
 * Barra flotante del carrito (spec §7.9): cantidad con rebote al cambiar,
 * "Ver pedido" y total.
 *
 * Va justo encima de la barra inferior de 84 px, dentro del mismo ancho
 * máximo de la app. El rebote se consigue remontando el número con su propia
 * llave: así la animación vuelve a dispararse en cada cambio.
 */
export function CartBar({
  count,
  total,
  onOpen,
}: {
  count: number;
  total: number;
  onOpen: () => void;
}) {
  if (count === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-[84px] left-1/2 z-30 w-full max-w-[480px] -translate-x-1/2 px-4 pb-3">
      <button
        type="button"
        onClick={onOpen}
        className="sv-press pointer-events-auto flex min-h-[56px] w-full items-center gap-3 rounded-[18px] bg-navy px-4 text-white shadow-[0_8px_28px_rgba(14,59,82,.3)]"
      >
        <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15">
          <IconPill size={18} />
          <span
            key={count}
            className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 animate-[var(--animate-bounce-count)] items-center justify-center rounded-full bg-white px-1 text-[11px] font-bold tabular-nums text-navy"
          >
            {count}
          </span>
        </span>

        <span className="flex-1 text-left">
          <span className="block text-[14px] font-bold leading-tight">
            Ver pedido
          </span>
          <span className="block text-[11.5px] text-sky">
            {count === 1 ? "1 producto" : `${count} productos`}
          </span>
        </span>

        <span className="font-display text-[17px] font-bold tabular-nums">
          {money(total)}
        </span>
      </button>
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import type { ProductCategory } from "@/lib/enums";
import { Card, EmptyState, Notice } from "@/components/ui/primitives";
import { FilterChips } from "@/components/ui/controls";
import { useToast } from "@/components/ui/toast";
import { IconFile, IconSearch } from "@/components/ui/icons";
import { useLiveEvents } from "@/components/use-live-events";
import { CartBar } from "@/components/app/farmacia/cart-bar";
import { OrderSheet } from "@/components/app/farmacia/order-sheet";
import { OrdersList } from "@/components/app/farmacia/orders-list";
import { ProductCard } from "@/components/app/farmacia/product-card";
import { SpecialRequestCard } from "@/components/app/farmacia/special-request-card";
import { SpecialRequestSheet } from "@/components/app/farmacia/special-request-sheet";
import {
  addToCart,
  fillFromPrescription,
  respondToQuote,
  setCartQty,
} from "@/server/actions/farmacia";
import type {
  CartLineDTO,
  PatientOrderDTO,
  PharmacyHome,
} from "@/server/queries/farmacia";

/**
 * Farmacia del paciente (spec §7.9): buscador, solicitud especial, catálogo
 * por categoría, carrito flotante, pedido e historial.
 *
 * El carrito vive en estado local y se actualiza con lo que devuelven las
 * acciones, no con una recarga: así el contador rebota en el mismo gesto. El
 * servidor sigue siendo la fuente de verdad —cada acción devuelve el carrito
 * completo tal como quedó guardado—, de modo que lo que se pinta nunca es una
 * suposición del cliente.
 */
export function FarmaciaView({
  data,
  orders,
}: {
  data: PharmacyHome;
  orders: PatientOrderDTO[];
}) {
  const router = useRouter();
  const toast = useToast();

  const [cart, setCart] = useState<CartLineDTO[]>(data.cart);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<ProductCategory | "TODOS">("TODOS");
  const [requestFor, setRequestFor] = useState<string | null>(null);
  const [orderOpen, setOrderOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  // Cuando farmacia cotiza o mueve un pedido, el evento solo avisa del cambio:
  // los datos se vuelven a pedir al servidor.
  useLiveEvents((event) => {
    if (event.event.type === "order:status") router.refresh();
  });

  const qtyOf = (productId: string) =>
    cart.find((line) => line.productId === productId)?.qty ?? 0;

  const lineOf = (productId: string) =>
    cart.find((line) => line.productId === productId) ?? null;

  /**
   * Cada cambio del carrito toma un turno, y la respuesta del servidor solo
   * se aplica si al llegar sigue siendo el último.
   *
   * Sin esto, una contestación que tarda un poco más de la cuenta pisa lo que
   * el paciente acabó de tocar: baja de 2 a 1, llega la respuesta del «2» y el
   * contador vuelve a 2 solo.
   */
  const turno = useRef(0);

  const run = (
    action: () => Promise<{ ok: true; cart: CartLineDTO[] } | { ok: false; error: string }>,
    opciones: { optimista?: CartLineDTO[]; alLograrlo?: () => void } = {},
  ) => {
    const mio = ++turno.current;
    const previo = cart;
    if (opciones.optimista) setCart(opciones.optimista);

    startTransition(async () => {
      const result = await action();
      if (mio !== turno.current) return;
      if (result.ok) {
        setCart(result.cart);
        opciones.alLograrlo?.();
      } else {
        toast.error(result.error);
        if (opciones.optimista) setCart(previo);
      }
    });
  };

  /**
   * El contador se mueve en el mismo gesto y el servidor confirma después.
   *
   * No es solo estética: el `Stepper` calcula el siguiente número a partir del
   * que tiene pintado, así que si esperáramos la respuesta, dos toques
   * seguidos mandarían dos veces la misma cantidad.
   */
  const changeQty = (line: CartLineDTO, qty: number) =>
    run(() => setCartQty({ cartItemId: line.id, qty }), {
      optimista:
        qty === 0
          ? cart.filter((item) => item.id !== line.id)
          : cart.map((item) => (item.id === line.id ? { ...item, qty } : item)),
    });

  const term = query.trim().toLowerCase();
  const products = data.products.filter((product) => {
    if (category !== "TODOS" && product.category !== category) return false;
    if (!term) return true;
    return (
      product.name.toLowerCase().includes(term) ||
      product.presentation.toLowerCase().includes(term) ||
      product.categoryLabel.toLowerCase().includes(term)
    );
  });

  // La tarjeta de solicitud especial muestra la que sigue viva: primero la que
  // espera respuesta del paciente, luego la que espera a farmacia.
  const liveRequest =
    data.requests.find((request) => request.status === "QUOTED") ??
    data.requests.find((request) => request.status === "SENT") ??
    null;

  const count = cart.reduce((sum, line) => sum + line.qty, 0);
  const total = cart.reduce((sum, line) => sum + line.unitPrice * line.qty, 0);

  const prefill = data.prescriptions.find(
    (prescription) => prescription.id === data.prefillPrescriptionId,
  );

  const surtir = () => {
    if (!prefill) return;
    const mio = ++turno.current;
    startTransition(async () => {
      const result = await fillFromPrescription(prefill.id);
      if (mio !== turno.current) return;
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setCart(result.cart);
      if (result.added === 0 && result.missing.length > 0) {
        toast.error("Ninguno de esos medicamentos está en el catálogo ahora.");
      } else {
        toast.success(
          result.added === 1
            ? "1 medicamento agregado a tu pedido"
            : `${result.added} medicamentos agregados a tu pedido`,
        );
      }
      if (result.missing.length > 0) setRequestFor(result.missing[0]);
    });
  };

  return (
    <div className="space-y-5 px-5 pb-8 pt-4">
      {prefill && (
        <Notice tone="info" title="Tu receta está lista para surtir" icon={<IconFile size={17} />}>
          {prefill.attachLabel.replace("Adjuntar receta", "Receta")}.{" "}
          <button
            type="button"
            onClick={surtir}
            disabled={pending}
            className="font-semibold underline underline-offset-2"
          >
            Agregar sus medicamentos al pedido
          </button>
        </Notice>
      )}

      <div className="relative">
        <span
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
          aria-hidden="true"
        >
          <IconSearch size={17} />
        </span>
        <label htmlFor="buscar-farmacia" className="sr-only">
          Buscar medicamento o sustancia
        </label>
        <input
          id="buscar-farmacia"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Medicamento o sustancia"
          className="sv-input pl-10"
        />
      </div>

      <SpecialRequestCard
        request={liveRequest}
        pending={pending}
        onOpen={() => setRequestFor("")}
        onRespond={(accept) => {
          if (!liveRequest) return;
          run(() => respondToQuote({ requestId: liveRequest.id, accept }), {
            alLograrlo: () => {
              toast.success(
                accept ? "Agregado a tu pedido" : "Cotización rechazada",
              );
              router.refresh();
            },
          });
        }}
      />

      <div>
        <FilterChips
          ariaLabel="Filtrar el catálogo por categoría"
          value={category}
          onChange={setCategory}
          options={data.categories}
        />

        {products.length === 0 ? (
          <Card className="mt-3">
            <EmptyState
              title="No encontramos ese medicamento"
              description="Prueba con otro nombre o pídelo como solicitud especial: te cotizamos disponibilidad y entrega."
              action={
                <button
                  type="button"
                  onClick={() => setRequestFor(query.trim())}
                  className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
                >
                  Pedir cotización
                </button>
              }
            />
          </Card>
        ) : (
          <ul role="list" aria-label="Catálogo de farmacia" className="mt-3 grid grid-cols-2 gap-3">
            {products.map((product) => (
              <li key={product.id} className="flex">
                <ProductCard
                  product={product}
                  qty={qtyOf(product.id)}
                  onAdd={() => run(() => addToCart({ productId: product.id }))}
                  onQty={(qty) => {
                    const line = lineOf(product.id);
                    if (line) changeQty(line, qty);
                  }}
                  onRequest={() =>
                    setRequestFor(`${product.name} · ${product.presentation}`)
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      <OrdersList orders={orders} />

      <CartBar count={count} total={total} onOpen={() => setOrderOpen(true)} />

      {/* La llave remonta la hoja: así el nombre precargado entra limpio cada
          vez que se abre desde un producto distinto. */}
      {requestFor !== null && (
        <SpecialRequestSheet
          key={requestFor}
          open
          onClose={() => setRequestFor(null)}
          prescriptions={data.prescriptions}
          prefillDescription={requestFor}
          onSent={() => {
            setRequestFor(null);
            toast.success("Solicitud enviada · farmacia te cotiza en breve");
            router.refresh();
          }}
        />
      )}

      {orderOpen && (
        <OrderSheet
          open
          onClose={() => setOrderOpen(false)}
          cart={cart}
          data={data}
          onCart={setCart}
          onPlaced={() => {
            setCart([]);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

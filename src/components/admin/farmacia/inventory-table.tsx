"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { money } from "@/lib/format";
import {
  PRODUCT_CATEGORIES,
  PRODUCT_CATEGORY_LABEL,
  type ProductCategory,
} from "@/lib/enums";
import { Badge, Card, Notice } from "@/components/ui/primitives";
import { Checkbox, Field, SubmitButton } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { IconPlus } from "@/components/ui/icons";
import { savePharmacyProduct } from "@/server/actions/farmacia";
import type { InventoryRowDTO } from "@/server/queries/farmacia";

/**
 * Catálogo e inventario (spec §9.6).
 *
 * El precio y las existencias se editan en la propia fila, porque es lo que
 * se toca a diario; el alta completa y la baja viven en el diálogo, que es
 * donde hace falta ver todos los campos juntos.
 */
export function InventoryTable({
  inventory,
  canWrite,
}: {
  inventory: InventoryRowDTO[];
  canWrite: boolean;
}) {
  const [editing, setEditing] = useState<InventoryRowDTO | "nuevo" | null>(null);

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <div>
          <h2 className="text-[15px] font-bold text-navy">Catálogo e inventario</h2>
          <p className="text-[12.5px] text-muted">
            Lo que aparece en la app del paciente, con sus existencias.
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => setEditing("nuevo")}
            className="sv-btn sv-btn-primary h-10 min-h-10 px-3.5 text-[12.5px]"
          >
            <IconPlus size={16} />
            Nuevo producto
          </button>
        )}
      </div>

      <div className="sv-scroll-x">
        <table className="w-full min-w-[640px]">
          <caption className="sr-only">
            Productos de farmacia con precio, existencias y categoría
          </caption>
          <thead>
            <tr className="bg-table-head">
              <th scope="col" className="sv-label px-5 py-2.5 text-left text-muted">
                Producto
              </th>
              <th scope="col" className="sv-label px-3 py-2.5 text-left text-muted">
                Categoría
              </th>
              <th scope="col" className="sv-label px-3 py-2.5 text-right text-muted">
                Precio
              </th>
              <th scope="col" className="sv-label px-3 py-2.5 text-right text-muted">
                Existencias
              </th>
              <th scope="col" className="sv-label px-5 py-2.5 text-right text-muted">
                {canWrite ? "Editar" : "Estado"}
              </th>
            </tr>
          </thead>
          <tbody>
            {inventory.map((row) => (
              <tr key={row.id} className="border-t border-line">
                <td className="px-5 py-2.5">
                  <p className="text-[13.5px] font-semibold text-navy">
                    {row.name}
                  </p>
                  <p className="text-[12px] text-muted">{row.presentation}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {row.requiresPrescription && (
                      <Badge tone="orange">Requiere receta</Badge>
                    )}
                    {!row.active && <Badge tone="neutral">Fuera del catálogo</Badge>}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-[12.5px] text-ink-2">
                  {row.categoryLabel}
                </td>
                <td className="px-3 py-2.5 text-right text-[13px] font-semibold tabular-nums text-navy">
                  {money(row.priceMXN)}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <span
                    className={`text-[13px] font-bold tabular-nums ${
                      row.stock === 0 ? "text-red" : "text-navy"
                    }`}
                  >
                    {row.stock}
                  </span>
                </td>
                <td className="px-5 py-2.5 text-right">
                  {canWrite ? (
                    <button
                      type="button"
                      onClick={() => setEditing(row)}
                      className="sv-btn sv-btn-secondary h-9 min-h-9 px-3 text-[12px]"
                    >
                      Editar
                    </button>
                  ) : (
                    <span className="text-[12.5px] text-muted">
                      {row.stock === 0 ? "Sin existencia" : "Disponible"}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <ProductDialog
          // La llave remonta el formulario al cambiar de producto: sin ella se
          // quedarían los valores del anterior.
          key={editing === "nuevo" ? "nuevo" : editing.id}
          row={editing === "nuevo" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </Card>
  );
}

function ProductDialog({
  row,
  onClose,
}: {
  row: InventoryRowDTO | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();

  const [name, setName] = useState(row?.name ?? "");
  const [presentation, setPresentation] = useState(row?.presentation ?? "");
  const [price, setPrice] = useState(row ? String(row.priceMXN) : "");
  const [stock, setStock] = useState(row ? String(row.stock) : "0");
  const [category, setCategory] = useState<ProductCategory>(
    row?.category ?? "OTROS",
  );
  const [requiresPrescription, setRequiresPrescription] = useState(
    row?.requiresPrescription ?? false,
  );
  const [active, setActive] = useState(row?.active ?? true);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      setError(null);
      const result = await savePharmacyProduct({
        id: row?.id,
        name,
        presentation,
        priceMXN: Number(price),
        stock: Number(stock),
        category,
        requiresPrescription,
        active,
      });
      if (result.ok) {
        toast.success(result.created ? "Producto agregado" : "Producto actualizado");
        onClose();
        router.refresh();
      } else {
        setError(result.error);
      }
    });

  return (
    <Dialog
      open
      onClose={onClose}
      title={row ? row.name : "Nuevo producto"}
      subtitle="Lo que cambies aquí se ve de inmediato en la app del paciente."
      width={560}
      footer={
        <>
          <button type="button" onClick={onClose} className="sv-btn sv-btn-secondary px-4">
            Cancelar
          </button>
          <SubmitButton
            type="button"
            onClick={save}
            pending={pending}
            pendingLabel="Guardando…"
            className="px-5"
          >
            Guardar
          </SubmitButton>
        </>
      }
    >
      <div className="space-y-4">
        {error && (
          <Notice tone="danger">
            <span role="alert">{error}</span>
          </Notice>
        )}

        <Field label="Nombre">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            className="sv-input"
            placeholder="Naproxeno"
          />
        </Field>

        <Field label="Presentación">
          <input
            value={presentation}
            onChange={(event) => setPresentation(event.target.value)}
            maxLength={80}
            className="sv-input"
            placeholder="250 mg · 30 tabletas"
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Precio en pesos">
            <input
              inputMode="numeric"
              value={price}
              onChange={(event) =>
                setPrice(event.target.value.replace(/\D/g, "").slice(0, 6))
              }
              className="sv-input tabular-nums"
            />
          </Field>
          <Field label="Existencias">
            <input
              inputMode="numeric"
              value={stock}
              onChange={(event) =>
                setStock(event.target.value.replace(/\D/g, "").slice(0, 4))
              }
              className="sv-input tabular-nums"
            />
          </Field>
          <Field label="Categoría">
            <select
              value={category}
              onChange={(event) =>
                setCategory(event.target.value as ProductCategory)
              }
              className="sv-input"
            >
              {PRODUCT_CATEGORIES.map((value) => (
                <option key={value} value={value}>
                  {PRODUCT_CATEGORY_LABEL[value]}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="space-y-2.5 rounded-[14px] bg-bg-2 p-3.5">
          <Checkbox
            size={22}
            checked={requiresPrescription}
            onChange={setRequiresPrescription}
            label="Requiere receta"
            description="El paciente no podrá pagarlo sin adjuntar una receta vigente."
          />
          <Checkbox
            size={22}
            checked={active}
            onChange={setActive}
            label="Visible en el catálogo"
            description="Apágalo para retirarlo de la app sin borrar su historial."
          />
        </div>
      </div>
    </Dialog>
  );
}

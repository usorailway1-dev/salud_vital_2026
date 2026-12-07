"use client";

import Image from "next/image";
import { useMemo, useState } from "react";

import { cn } from "@/lib/cn";
import { normalizeForSearch } from "@/lib/patients";
import { EXERCISE_REGIONS, EXERCISE_REGION_LABEL } from "@/lib/exercise-region";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/sheet";
import { IconCheck, IconDumbbell, IconSearch } from "@/components/ui/icons";
import type { ExerciseCatalogItem } from "@/server/queries/pro";

/**
 * Buscador del catálogo de ejercicios (spec §8.2).
 *
 * El catálogo pasó de cinco ejercicios a casi trescientos al importar el de
 * PROET, y un `<select>` con trescientas opciones no se puede recorrer. Aquí
 * se busca por nombre, se filtra por zona del cuerpo y se añaden varios de una
 * vez, que es como se arma una rutina de verdad.
 */
export function ExercisePicker({
  catalog,
  usados,
  onClose,
  onAdd,
}: {
  catalog: ExerciseCatalogItem[];
  /** Ya están en la rutina; se marcan para no repetirlos sin querer. */
  usados: Set<string>;
  onClose: () => void;
  onAdd: (ids: string[]) => void;
}) {
  const [term, setTerm] = useState("");
  const [region, setRegion] = useState<string>("TODAS");
  const [elegidos, setElegidos] = useState<string[]>([]);

  const zonas = useMemo(() => {
    const presentes = new Set(catalog.map((item) => item.region ?? "GENERAL"));
    return EXERCISE_REGIONS.filter((zona) => presentes.has(zona));
  }, [catalog]);

  const visibles = useMemo(() => {
    const needle = normalizeForSearch(term);
    return catalog.filter((item) => {
      if (region !== "TODAS" && (item.region ?? "GENERAL") !== region) {
        return false;
      }
      if (!needle) return true;
      return normalizeForSearch(item.name).includes(needle);
    });
  }, [catalog, term, region]);

  const alternar = (id: string) =>
    setElegidos((current) =>
      current.includes(id)
        ? current.filter((x) => x !== id)
        : [...current, id],
    );

  const confirmar = () => {
    onAdd(elegidos);
    onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="Agregar ejercicios"
      subtitle={`${catalog.length} ejercicios en el catálogo`}
      width={760}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="sv-btn sv-btn-secondary px-4"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={confirmar}
            disabled={elegidos.length === 0}
            className="sv-btn sv-btn-primary px-5 disabled:opacity-50"
          >
            {elegidos.length === 0
              ? "Agregar"
              : `Agregar ${elegidos.length}`}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="relative">
          <span
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
            aria-hidden="true"
          >
            <IconSearch size={18} />
          </span>
          <input
            type="search"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="Busca por nombre: cuello, rodilla, puente…"
            aria-label="Buscar en el catálogo de ejercicios"
            className="sv-input pl-11"
          />
        </div>

        <div
          role="group"
          aria-label="Filtrar por zona del cuerpo"
          className="flex flex-wrap gap-1.5"
        >
          <ZonaChip
            activa={region === "TODAS"}
            onClick={() => setRegion("TODAS")}
          >
            Todas
          </ZonaChip>
          {zonas.map((zona) => (
            <ZonaChip
              key={zona}
              activa={region === zona}
              onClick={() => setRegion(zona)}
            >
              {EXERCISE_REGION_LABEL[zona]}
            </ZonaChip>
          ))}
        </div>

        <p className="text-[12px] text-muted" role="status">
          {visibles.length === catalog.length
            ? `${catalog.length} ejercicios`
            : `${visibles.length} de ${catalog.length}`}
        </p>

        {visibles.length === 0 ? (
          <EmptyState
            icon={<IconDumbbell size={22} />}
            title="Ningún ejercicio con ese criterio"
            description="Prueba con otra palabra o quita el filtro de zona."
          />
        ) : (
          <ul
            role="list"
            aria-label="Ejercicios del catálogo"
            className="max-h-[46vh] space-y-1.5 overflow-y-auto pr-1"
          >
            {visibles.map((item) => {
              const marcado = elegidos.includes(item.id);
              const yaEsta = usados.has(item.id);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => alternar(item.id)}
                    aria-pressed={marcado}
                    className={cn(
                      "sv-press flex w-full items-center gap-3 rounded-[14px] border p-2 text-left transition-colors",
                      marcado
                        ? "border-navy bg-ice"
                        : "border-line bg-white hover:bg-bg",
                    )}
                  >
                    <span className="relative flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-bg-2 text-muted">
                      {item.imageUrl ? (
                        <Image
                          src={item.imageUrl}
                          alt=""
                          width={64}
                          height={48}
                          unoptimized
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <IconDumbbell size={18} />
                      )}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-semibold text-navy">
                        {item.name}
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span className="text-[11.5px] text-muted">
                          {item.regionLabel}
                        </span>
                        {yaEsta && <Badge tone="blue">Ya en la rutina</Badge>}
                        {item.mediaProvisional && (
                          <Badge tone="orange">Ilustración sin validar</Badge>
                        )}
                      </span>
                    </span>

                    <span
                      className={cn(
                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2",
                        marcado
                          ? "border-navy bg-navy text-white"
                          : "border-line-2 bg-white",
                      )}
                      aria-hidden="true"
                    >
                      {marcado && <IconCheck size={15} strokeWidth={2.6} />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Dialog>
  );
}

function ZonaChip({
  activa,
  onClick,
  children,
}: {
  activa: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activa}
      className={cn(
        "sv-press rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors",
        activa
          ? "border-navy bg-navy text-white"
          : "border-line-2 bg-white text-ink-2",
      )}
    >
      {children}
    </button>
  );
}

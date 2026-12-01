"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import { cn } from "@/lib/cn";
import { Avatar, Spinner } from "@/components/ui/primitives";
import { IconSearch } from "@/components/ui/icons";
import { searchMyPatients } from "@/server/actions/clinical";
import type { PatientHit } from "@/server/queries/pro";

/**
 * Buscador de paciente o folio de expediente (spec §8.1).
 *
 * La consulta se resuelve en el servidor con `searchMyPatients`, que limita el
 * resultado a los pacientes con relación de atención. El cliente nunca filtra
 * una lista completa de pacientes.
 */
export function PatientSearch({
  placeholder = "Busca por nombre o folio de expediente",
  className,
}: {
  placeholder?: string;
  className?: string;
}) {
  const inputId = useId();
  const listId = useId();
  const [term, setTerm] = useState("");
  // El resultado guarda la consulta que lo produjo; así sabemos si sigue
  // vigente sin tener que limpiarlo desde el efecto.
  const [result, setResult] = useState<{
    query: string;
    hits: PatientHit[];
  } | null>(null);
  const [pending, startTransition] = useTransition();
  const boxRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const query = term.trim();
  const current = result?.query === query ? result : null;
  const hits = current?.hits ?? [];
  const searched = current !== null;

  // Rebote de 300 ms para no disparar una consulta por tecla.
  useEffect(() => {
    const needle = term.trim();
    if (needle.length < 2) return;
    const timer = setTimeout(() => {
      startTransition(async () => {
        const response = await searchMyPatients(needle);
        setResult({ query: needle, hits: response.ok ? response.hits : [] });
        setOpen(true);
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [term]);

  // Cerrar el panel al hacer clic fuera.
  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  return (
    <div ref={boxRef} className={cn("relative", className)}>
      <label htmlFor={inputId} className="sr-only">
        Buscar paciente o folio de expediente
      </label>
      <div className="relative">
        <span
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
          aria-hidden="true"
        >
          <IconSearch size={18} />
        </span>
        <input
          id={inputId}
          type="search"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          onFocus={() => hits.length > 0 && setOpen(true)}
          placeholder={placeholder}
          className="sv-input pl-11 pr-11"
        />
        {pending && (
          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-blue">
            <Spinner size={16} />
          </span>
        )}
      </div>

      {open && searched && (
        <div
          id={listId}
          role="listbox"
          aria-label="Resultados de la búsqueda"
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-20 animate-[var(--animate-enter)] overflow-hidden rounded-[16px] border border-line bg-white shadow-[0_12px_36px_rgba(14,59,82,.16)]"
        >
          {hits.length === 0 ? (
            <p className="px-4 py-4 text-[13px] text-muted">
              No encontramos pacientes con ese criterio entre quienes atiendes.
            </p>
          ) : (
            <ul className="max-h-[320px] overflow-y-auto">
              {hits.map((hit) => (
                <li key={hit.id}>
                  <Link
                    href={`/pro/pacientes/${hit.id}`}
                    role="option"
                    aria-selected="false"
                    onClick={() => setOpen(false)}
                    className="flex min-h-[56px] items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0 hover:bg-bg"
                  >
                    <Avatar
                      initials={hit.initials}
                      color={hit.avatarColor}
                      size={34}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-bold text-navy">
                        {hit.name}
                      </span>
                      <span className="block truncate text-[12px] text-muted">
                        {hit.folio} · {hit.detail}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

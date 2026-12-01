"use client";

import { useId, useMemo, useState } from "react";

import { Card, EmptyState } from "@/components/ui/primitives";
import { FilterChips } from "@/components/ui/controls";
import { IconFile, IconSearch } from "@/components/ui/icons";
import { DownloadButton } from "@/components/app/salud/download-button";
import type {
  MedicalDocument,
  MedicalDocumentFilter,
} from "@/server/queries/salud";

type Filter = "TODOS" | MedicalDocumentFilter;

const FILTERS: { value: Filter; label: string }[] = [
  { value: "TODOS", label: "Todos" },
  { value: "RECETAS", label: "Recetas" },
  { value: "INDICACIONES", label: "Indicaciones" },
  { value: "CLINICOS", label: "Documentos clínicos" },
];

/** Buscador, filtros y lista de documentos PDF (spec §7.8). */
export function MedicinaDocuments({
  documents,
}: {
  documents: MedicalDocument[];
}) {
  const searchId = useId();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("TODOS");

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return documents.filter((doc) => {
      if (filter !== "TODOS" && doc.filter !== filter) return false;
      if (!needle) return true;
      return needle
        .split(/\s+/)
        .every((word) => doc.searchText.includes(word));
    });
  }, [documents, filter, query]);

  const counts = useMemo(() => {
    const map = new Map<Filter, number>([["TODOS", documents.length]]);
    for (const doc of documents) {
      map.set(doc.filter, (map.get(doc.filter) ?? 0) + 1);
    }
    return map;
  }, [documents]);

  return (
    <section className="space-y-3" aria-label="Documentos de tu expediente">
      <div className="relative">
        <label htmlFor={searchId} className="sr-only">
          Buscar por médico, estudio o fecha
        </label>
        <IconSearch
          size={18}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
        />
        <input
          id={searchId}
          type="search"
          inputMode="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Busca por médico, estudio o fecha"
          className="sv-input pl-10"
        />
      </div>

      <FilterChips
        ariaLabel="Tipo de documento"
        options={FILTERS.map((f) => ({
          value: f.value,
          label: f.label,
          count: counts.get(f.value) ?? 0,
        }))}
        value={filter}
        onChange={setFilter}
      />

      <div aria-live="polite" className="space-y-2.5">
        {results.length === 0 ? (
          <Card>
            <EmptyState
              icon={<IconFile size={22} />}
              title="No encontramos documentos con ese criterio."
              description="Prueba con el nombre del médico, el estudio o la fecha, o quita los filtros."
              action={
                query || filter !== "TODOS" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setFilter("TODOS");
                    }}
                    className="sv-btn sv-btn-secondary"
                  >
                    Ver todos los documentos
                  </button>
                ) : undefined
              }
            />
          </Card>
        ) : (
          <ul className="space-y-2.5">
            {results.map((doc) => (
              <li key={doc.id}>
                <Card className="flex items-center gap-3 p-3.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-red-bg text-red">
                    <IconFile size={19} />
                  </span>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-semibold text-navy">
                      {doc.title}
                    </p>
                    <p className="truncate text-[12px] text-muted">
                      {doc.authorName} · {doc.dateLabel}
                    </p>
                    <p className="sv-label mt-1 text-blue">{doc.kindLabel}</p>
                  </div>

                  <DownloadButton
                    url={doc.downloadUrl}
                    filename={doc.downloadName}
                    label={doc.title}
                  />
                </Card>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

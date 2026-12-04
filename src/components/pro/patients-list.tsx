"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";

import { shortDateTime } from "@/lib/format";
import { Avatar, EmptyState } from "@/components/ui/primitives";
import { IconSearch, IconUsers } from "@/components/ui/icons";
import { GrantAccessDialog } from "@/components/patients/grant-access-form";
import type { PatientListItem } from "@/server/queries/pro";

/**
 * Buscador de expedientes (spec §8).
 * La lista llega del servidor ya limitada a los pacientes con relación de
 * atención; aquí solo se filtra lo que el profesional ya puede ver.
 */
export function PatientsList({ patients }: { patients: PatientListItem[] }) {
  const inputId = useId();
  const [term, setTerm] = useState("");
  const [sinAcceso, setSinAcceso] = useState<PatientListItem | null>(null);

  const filtered = useMemo(() => {
    const needle = term.trim().toLocaleLowerCase("es-MX");
    if (needle.length === 0) return patients;
    return patients.filter(
      (p) =>
        p.name.toLocaleLowerCase("es-MX").includes(needle) ||
        p.folio.toLocaleLowerCase("es-MX").includes(needle),
    );
  }, [patients, term]);

  if (patients.length === 0) {
    return (
      <EmptyState
        icon={<IconUsers size={22} />}
        title="Todavía no tienes expedientes"
        description="Los expedientes aparecen cuando agendas una cita con un paciente o cuando aceptas una referencia interna."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="relative max-w-[420px]">
        <label htmlFor={inputId} className="sr-only">
          Buscar por nombre o folio de expediente
        </label>
        <span
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
          aria-hidden="true"
        >
          <IconSearch size={18} />
        </span>
        <input
          id={inputId}
          type="search"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder="Busca por nombre o folio de expediente"
          className="sv-input pl-11"
        />
      </div>

      <p className="text-[12.5px] text-muted" role="status">
        {filtered.length === patients.length
          ? `${patients.length} ${patients.length === 1 ? "expediente" : "expedientes"}`
          : `${filtered.length} de ${patients.length} expedientes`}
      </p>

      {filtered.length === 0 ? (
        <EmptyState
          title="No encontramos expedientes con ese criterio"
          description="Revisa el nombre o el folio e inténtalo de nuevo."
        />
      ) : (
        <ul className="sv-card divide-y divide-line overflow-hidden" role="list">
          {filtered.map((patient) => (
            <li
              key={patient.id}
              className="flex flex-wrap items-center gap-2 pr-3 transition-colors hover:bg-bg"
            >
              <Link
                href={`/pro/pacientes/${patient.id}`}
                className="flex min-w-0 flex-1 flex-wrap items-center gap-3 px-4 py-3.5"
              >
                <Avatar
                  initials={patient.initials}
                  color={patient.avatarColor}
                  size={40}
                />
                <span className="min-w-[180px] flex-1">
                  <span className="block text-[14px] font-bold text-navy">
                    {patient.name}
                  </span>
                  <span className="block text-[12px] text-muted">
                    {patient.folio} · {patient.detail}
                  </span>
                </span>
                <span className="text-[12px] text-muted">
                  {patient.nextVisit
                    ? `Próxima cita · ${shortDateTime(new Date(patient.nextVisit))}`
                    : patient.lastVisit
                      ? `Última visita · ${shortDateTime(new Date(patient.lastVisit))}`
                      : "Sin visitas registradas"}
                </span>
              </Link>

              {/*
                Fuera del enlace, no dentro: un botón anidado en un enlace no
                es HTML válido y el teclado se lo salta.
              */}
              {patient.needsAppAccess && (
                <button
                  type="button"
                  onClick={() => setSinAcceso(patient)}
                  className="sv-btn sv-btn-secondary h-10 min-h-10 shrink-0 px-3 text-[12px]"
                >
                  Dar acceso a la app
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {sinAcceso && (
        <GrantAccessDialog
          patient={sinAcceso}
          onClose={() => setSinAcceso(null)}
        />
      )}
    </div>
  );
}

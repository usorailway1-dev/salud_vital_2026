"use client";

import { useState } from "react";

import { Avatar } from "@/components/ui/primitives";
import { GrantAccessDialog } from "@/components/patients/grant-access-form";
import type { PatientWithoutAccess } from "@/server/queries/pacientes";

/**
 * Expedientes abiertos en mostrador sin correo (spec §9.5).
 *
 * Es el pendiente que deja el alta rápida: el expediente existe y funciona,
 * pero el paciente no puede entrar a la app hasta que alguien capture su
 * correo. Aquí lo ve recepción; quien hizo el alta lo ve además en su propia
 * lista de expedientes.
 */
export function AppAccessList({ rows }: { rows: PatientWithoutAccess[] }) {
  const [elegido, setElegido] = useState<PatientWithoutAccess | null>(null);

  /*
   * La lista puede quedarse vacía mientras el diálogo sigue abierto —es justo
   * lo que pasa al resolver el último pendiente—, así que el diálogo se dibuja
   * fuera de ella. Si saliéramos antes con `return null`, la contraseña
   * temporal desaparecería de la pantalla sin que nadie la hubiera copiado.
   */
  return (
    <>
      {rows.length > 0 && (
        <ul role="list" className="space-y-2">
          {rows.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-center gap-3 rounded-[14px] border border-line bg-white p-3"
            >
              <Avatar initials={row.initials} color={row.avatarColor} size={34} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-bold text-navy">
                  {row.name}
                </p>
                <p className="text-[11.5px] text-muted">
                  {row.folio} · {row.registeredLabel}
                  {row.phone ? ` · ${row.phone}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setElegido(row)}
                className="sv-btn sv-btn-secondary h-10 min-h-10 shrink-0 px-3 text-[12.5px]"
              >
                Dar acceso
              </button>
            </li>
          ))}
        </ul>
      )}

      {elegido && (
        <GrantAccessDialog
          patient={elegido}
          onClose={() => setElegido(null)}
        />
      )}
    </>
  );
}

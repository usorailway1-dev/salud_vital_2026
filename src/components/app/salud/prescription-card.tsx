import Link from "next/link";

import { ChevronMotif } from "@/components/ui/primitives";
import { IconFile, IconPill } from "@/components/ui/icons";
import type { ActivePrescription } from "@/server/queries/salud";

/**
 * Tarjeta navy "Receta vigente" de Medicina y especialidades (spec §7.8).
 * "Surtir en farmacia" lleva a Farmacia con la receta preseleccionada.
 */
export function PrescriptionCard({
  prescription,
}: {
  prescription: ActivePrescription;
}) {
  return (
    <section
      aria-labelledby="receta-vigente"
      className="relative overflow-hidden rounded-[22px] bg-navy p-5 text-white"
    >
      <ChevronMotif className="absolute -right-6 -top-4 h-[150px] w-[112px] opacity-45" />

      <div className="relative">
        <p className="sv-label flex items-center gap-1.5 text-sky">
          <IconFile size={14} />
          Receta vigente
        </p>

        <h2
          id="receta-vigente"
          className="mt-1.5 font-display text-[19px] font-bold leading-tight"
        >
          {prescription.professionalName}
        </h2>
        <p className="text-[12.5px] text-sky">{prescription.specialtyLabel}</p>

        <p className="mt-2.5 text-[13px] text-white/90">
          {prescription.summary}
        </p>

        <div className="mt-4 flex gap-2">
          <Link
            href={`/app/salud/medicina/receta/${prescription.id}`}
            className="sv-btn h-11 min-h-11 flex-1 bg-white px-3 text-[13px] text-navy"
          >
            Ver receta
          </Link>
          <Link
            href={`/app/farmacia?receta=${prescription.id}`}
            className="sv-btn h-11 min-h-11 flex-1 border border-white/45 px-3 text-[13px] text-white"
          >
            <IconPill size={16} />
            Surtir en farmacia
          </Link>
        </div>
      </div>
    </section>
  );
}

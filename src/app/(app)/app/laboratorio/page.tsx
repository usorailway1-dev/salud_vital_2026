import Link from "next/link";

import { requirePatient } from "@/lib/auth";
import { IconCalendarPlus } from "@/components/ui/icons";
import { FarmaciaLabSwitch } from "@/components/app/salud/farmacia-lab-switch";
import { LabView } from "@/components/app/laboratorio/lab-view";
import { getPatientLab } from "@/server/queries/laboratorio";

export const dynamic = "force-dynamic";

/** Laboratorio del paciente (spec §7.10). */
export default async function LaboratorioPage() {
  const { patientId } = await requirePatient();
  const data = await getPatientLab(patientId);

  return (
    <div className="pb-2">
      <header className="space-y-3 px-5 pt-4">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="sv-label text-muted">Salud Vital</p>
            <h1 className="font-display text-[26px] font-bold leading-tight text-navy">
              Laboratorio
            </h1>
            <p className="mt-0.5 text-[12.5px] text-muted">
              Sigue tus estudios y consulta tus resultados.
            </p>
          </div>

          {/* La toma de muestra se agenda como cualquier otro servicio (§7.3). */}
          <Link
            href="/app/agendar?servicio=laboratorio"
            className="sv-btn sv-btn-secondary h-11 min-h-11 shrink-0 px-3 text-[12.5px]"
          >
            <IconCalendarPlus size={16} />
            Agendar estudio
          </Link>
        </div>
        <FarmaciaLabSwitch active="LAB" />
      </header>

      <LabView data={data} />
    </div>
  );
}

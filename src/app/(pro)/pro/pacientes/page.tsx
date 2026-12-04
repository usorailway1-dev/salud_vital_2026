import { requireProfessional } from "@/lib/auth";
import { SPECIALTY_LABEL } from "@/lib/enums";
import { PatientsList } from "@/components/pro/patients-list";
import { NewPatientButton } from "@/components/patients/new-patient-dialog";
import { listMyPatients } from "@/server/queries/pro";

export const dynamic = "force-dynamic";

/** Expedientes del profesional (spec §8). */
export default async function PacientesPage() {
  const { user, professional } = await requireProfessional();
  const patients = await listMyPatients(user);

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-[26px] font-bold leading-tight text-navy">
            Expedientes
          </h1>
          <p className="max-w-[60ch] text-[13px] text-muted">
            Pacientes de {SPECIALTY_LABEL[professional.specialty]} con los que
            tienes relación de atención: una cita registrada, una referencia
            interna aceptada o un alta que hiciste tú.
          </p>
        </div>
        <NewPatientButton recordHrefBase="/pro/pacientes" />
      </header>

      <PatientsList patients={patients} />
    </div>
  );
}

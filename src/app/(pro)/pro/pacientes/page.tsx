import { requireProfessional } from "@/lib/auth";
import { SPECIALTY_LABEL } from "@/lib/enums";
import { PatientsList } from "@/components/pro/patients-list";
import { listMyPatients } from "@/server/queries/pro";

export const dynamic = "force-dynamic";

/** Expedientes del profesional (spec §8). */
export default async function PacientesPage() {
  const { user, professional } = await requireProfessional();
  const patients = await listMyPatients(user);

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <header>
        <h1 className="font-display text-[26px] font-bold leading-tight text-navy">
          Expedientes
        </h1>
        <p className="text-[13px] text-muted">
          Pacientes de {SPECIALTY_LABEL[professional.specialty]} con los que
          tienes relación de atención: una cita registrada o una referencia
          interna aceptada.
        </p>
      </header>

      <PatientsList patients={patients} />
    </div>
  );
}

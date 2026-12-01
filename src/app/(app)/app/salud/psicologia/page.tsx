import { requirePatient } from "@/lib/auth";
import { AreaHeader } from "@/components/app/salud/area-header";
import { PsicologiaView } from "@/components/app/psicologia/psicologia-view";
import { getPsicoPatientPage } from "@/server/queries/psicologia";

export const dynamic = "force-dynamic";

/**
 * Psicología (spec §7.7). No lleva botón de chat: el prototipo lo deja
 * apagado para esta área y el servidor lo respeta (spec §7.12).
 */
export default async function PsicologiaPage() {
  const { patientId } = await requirePatient();
  const data = await getPsicoPatientPage(patientId);

  return (
    <div className="pb-2">
      <AreaHeader
        title="Psicología"
        subtitle={
          data.therapistName
            ? `Tu espacio con ${data.therapistName}`
            : "Tu espacio de terapia"
        }
      />
      <PsicologiaView data={data} />
    </div>
  );
}

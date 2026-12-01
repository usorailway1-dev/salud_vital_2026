import { requirePatient } from "@/lib/auth";
import { getPatientAppointments } from "@/server/queries/citas";
import { CitasView } from "@/components/app/citas/citas-view";

export const dynamic = "force-dynamic";

/** Mis citas (spec §7.2). */
export default async function CitasPage() {
  const { patientId } = await requirePatient();
  const data = await getPatientAppointments(patientId);

  return <CitasView data={data} />;
}

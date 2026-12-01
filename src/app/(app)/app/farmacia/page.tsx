import { requirePatient } from "@/lib/auth";
import { FarmaciaLabSwitch } from "@/components/app/salud/farmacia-lab-switch";
import { FarmaciaView } from "@/components/app/farmacia/farmacia-view";
import { getPatientOrders, getPharmacyHome } from "@/server/queries/farmacia";

export const dynamic = "force-dynamic";

/** Farmacia del paciente (spec §7.9). */
export default async function FarmaciaPage({
  searchParams,
}: {
  searchParams: Promise<{ receta?: string }>;
}) {
  const { patientId } = await requirePatient();
  const { receta } = await searchParams;

  // "Surtir en farmacia" llega con la receta en la URL; el cargador solo la
  // reconoce si de verdad es una receta vigente del paciente de la sesión.
  const [data, orders] = await Promise.all([
    getPharmacyHome(patientId, { prescriptionId: receta ?? null }),
    getPatientOrders(patientId),
  ]);

  return (
    <div className="pb-2">
      <header className="space-y-3 px-5 pt-4">
        <div>
          <p className="sv-label text-muted">Salud Vital</p>
          <h1 className="font-display text-[26px] font-bold leading-tight text-navy">
            Farmacia
          </h1>
          <p className="mt-0.5 text-[12.5px] text-muted">
            Medicamentos de la clínica con recolección o envío a domicilio
          </p>
        </div>
        <FarmaciaLabSwitch active="FARMACIA" />
      </header>

      <FarmaciaView data={data} orders={orders} />
    </div>
  );
}

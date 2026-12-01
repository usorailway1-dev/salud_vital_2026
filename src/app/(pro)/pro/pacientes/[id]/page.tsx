import Link from "next/link";

import { requireProfessional } from "@/lib/auth";
import { EmptyState } from "@/components/ui/primitives";
import { IconLock } from "@/components/ui/icons";
import { RecordWorkspace } from "@/components/pro/record/record-workspace";
import { getRecordPage } from "@/server/queries/pro";

export const dynamic = "force-dynamic";

/**
 * Expediente clínico (spec §8.2).
 *
 * `getRecordPage` resuelve los permisos con `checkClinicalAccess`: devuelve
 * `null` si el profesional no tiene ningún derecho sobre este paciente, y el
 * contenido propio solo cuando su área y la relación de atención lo permiten.
 */
export default async function ExpedientePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { user } = await requireProfessional();
  const data = await getRecordPage(user, id);

  if (!data) {
    return (
      <div className="mx-auto max-w-[620px] pt-10">
        <div className="sv-card">
          <EmptyState
            icon={<IconLock size={22} />}
            title="Sin acceso a este expediente"
            description="No tienes una relación de atención con este paciente ni una referencia interna vigente. Pide una referencia al área tratante o agenda una cita."
            action={
              <Link
                href="/pro/pacientes"
                className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
              >
                Volver a Expedientes
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  return <RecordWorkspace data={data} />;
}

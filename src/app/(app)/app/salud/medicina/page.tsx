import { Suspense } from "react";

import { requirePatient } from "@/lib/auth";
import { CardSkeleton, Skeleton } from "@/components/ui/primitives";
import { AreaHeader } from "@/components/app/salud/area-header";
import { MedicinaDocuments } from "@/components/app/salud/medicina-documents";
import { PrescriptionCard } from "@/components/app/salud/prescription-card";
import {
  getActivePrescription,
  getMedicalDocuments,
} from "@/server/queries/salud";

export const dynamic = "force-dynamic";

/** Medicina y especialidades (spec §7.8). */
export default async function MedicinaPage() {
  const { patientId } = await requirePatient();

  return (
    <div className="pb-8">
      <AreaHeader
        title="Medicina y especialidades"
        subtitle="Recetas, indicaciones y documentos clínicos"
      />

      <div className="space-y-4 px-5 pt-4">
        <Suspense fallback={<Skeleton className="h-[186px] rounded-[22px]" />}>
          <ActivePrescription patientId={patientId} />
        </Suspense>

        <Suspense fallback={<DocumentsFallback />}>
          <Documents patientId={patientId} />
        </Suspense>
      </div>
    </div>
  );
}

async function ActivePrescription({ patientId }: { patientId: string }) {
  const prescription = await getActivePrescription(patientId);
  if (!prescription) return null;
  return <PrescriptionCard prescription={prescription} />;
}

async function Documents({ patientId }: { patientId: string }) {
  const documents = await getMedicalDocuments(patientId);
  return <MedicinaDocuments documents={documents} />;
}

function DocumentsFallback() {
  return (
    <div className="space-y-3" aria-hidden="true">
      <Skeleton className="h-11 w-full rounded-[14px]" />
      <Skeleton className="h-8 w-2/3 rounded-full" />
      {[0, 1, 2].map((i) => (
        <CardSkeleton key={i} lines={2} />
      ))}
    </div>
  );
}

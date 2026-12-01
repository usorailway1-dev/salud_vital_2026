import Link from "next/link";
import { Suspense } from "react";

import { requirePatient } from "@/lib/auth";
import { Card, EmptyState } from "@/components/ui/primitives";
import { IconDumbbell } from "@/components/ui/icons";
import { AreaHeader } from "@/components/app/salud/area-header";
import { FisioChatButton } from "@/components/app/fisioterapia/chat-button";
import { NextSession } from "@/components/app/fisioterapia/next-session";
import { RoutineBoard } from "@/components/app/fisioterapia/routine-board";
import {
  NextSessionSkeleton,
  RoutineSkeleton,
} from "@/components/app/fisioterapia/skeletons";
import { getTodayRoutine } from "@/server/queries/fisioterapia";

export const dynamic = "force-dynamic";

/** Fisioterapia (spec §7.5). */
export default async function FisioterapiaPage() {
  const { user, patientId } = await requirePatient();

  return (
    <div className="pb-8">
      <AreaHeader
        title="Fisioterapia"
        subtitle="Tu rutina de hoy y el avance de tu programa"
        action={
          <Suspense fallback={null}>
            <FisioChatButton patientId={patientId} userId={user.id} />
          </Suspense>
        }
      />

      <div className="space-y-4 px-5 pt-4">
        <Suspense fallback={<RoutineSkeleton />}>
          <Routine patientId={patientId} />
        </Suspense>

        <Suspense fallback={<NextSessionSkeleton />}>
          <NextSession patientId={patientId} userId={user.id} />
        </Suspense>
      </div>
    </div>
  );
}

async function Routine({ patientId }: { patientId: string }) {
  const routine = await getTodayRoutine(patientId);

  if (!routine || routine.total === 0) {
    return (
      <Card>
        <EmptyState
          icon={<IconDumbbell size={22} />}
          title="Todavía no tienes una rutina asignada"
          description="Tu fisioterapeuta la cargará después de tu valoración. En cuanto esté, la verás aquí con el video de cada ejercicio."
          action={
            <Link href="/app/agendar" className="sv-btn sv-btn-primary">
              Agendar una valoración
            </Link>
          }
        />
      </Card>
    );
  }

  return <RoutineBoard routine={routine} />;
}

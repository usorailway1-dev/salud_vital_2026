import { redirect } from "next/navigation";

import { requirePatient } from "@/lib/auth";
import { AreaHeader } from "@/components/app/salud/area-header";
import { Card, EmptyState } from "@/components/ui/primitives";
import { IconChat } from "@/components/ui/icons";
import { StartThread } from "@/components/chat/start-thread";
import {
  getLatestThreadId,
  getStartableProfessionals,
} from "@/server/queries/chat";

export const dynamic = "force-dynamic";

/**
 * Entrada al chat sin conversación elegida (spec §7.11).
 *
 * Si ya hay alguna, se abre la más reciente: es lo que el paciente espera al
 * tocar "Mensajes". Si no, se ofrece empezar una con quien lo atiende.
 */
export default async function ChatIndexPage() {
  const { patientId } = await requirePatient();

  const latest = await getLatestThreadId(patientId);
  if (latest) redirect(`/app/chat/${latest}`);

  const disponibles = await getStartableProfessionals(patientId);

  return (
    <div className="pb-8">
      <AreaHeader
        title="Mensajes"
        subtitle="Escribe a los profesionales que te atienden"
      />

      <div className="px-5 pt-4">
        {disponibles.length === 0 ? (
          <Card>
            <EmptyState
              icon={<IconChat size={22} />}
              title="Todavía no puedes escribir a nadie"
              description="El chat se abre con los profesionales que ya te atienden. Agenda una consulta para empezar."
            />
          </Card>
        ) : (
          <StartThread professionals={disponibles} />
        )}
      </div>
    </div>
  );
}

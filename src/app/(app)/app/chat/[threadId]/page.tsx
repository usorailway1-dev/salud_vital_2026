import { notFound } from "next/navigation";

import { requirePatient } from "@/lib/auth";
import { Conversation } from "@/components/chat/conversation";
import { getChatScreen, getPatientThreadChips } from "@/server/queries/chat";

export const dynamic = "force-dynamic";

/**
 * Chat del paciente con un profesional (spec §7.11).
 *
 * Un hilo ajeno, inexistente o con el chat apagado responde 404: el cargador
 * devuelve `null` en los tres casos para no revelar cuál de ellos es.
 */
export default async function ChatPage({
  params,
}: {
  params: Promise<{ threadId: string }>;
}) {
  const { threadId } = await params;
  const { user, patientId } = await requirePatient();

  const [data, chips] = await Promise.all([
    getChatScreen(user, threadId),
    getPatientThreadChips(patientId, user.id),
  ]);

  if (!data) notFound();

  return (
    <Conversation
      data={data}
      backHref="/app/salud"
      backLabel="Volver a Mi salud"
      chips={chips}
      chipHrefBase="/app/chat"
      // El shell del paciente reserva 84 px para la barra inferior fija.
      className="h-[calc(100dvh-84px)]"
    />
  );
}

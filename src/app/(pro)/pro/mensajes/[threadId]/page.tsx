import { notFound } from "next/navigation";

import { requireProfessional } from "@/lib/auth";
import { Conversation } from "@/components/chat/conversation";
import { getChatScreen } from "@/server/queries/chat";

export const dynamic = "force-dynamic";

/**
 * Conversación con un paciente desde el portal profesional (spec §8.1).
 * Usa el mismo componente que la app del paciente; lo único propio es el
 * acceso directo al expediente desde el encabezado.
 */
export default async function ProChatPage({
  params,
}: {
  params: Promise<{ threadId: string }>;
}) {
  const { threadId } = await params;
  const { user } = await requireProfessional();

  const data = await getChatScreen(user, threadId);
  if (!data) notFound();

  return (
    <div className="mx-auto max-w-[760px] overflow-hidden rounded-[18px] border border-line shadow-[0_1px_2px_rgba(14,59,82,.06)]">
      <Conversation
        data={data}
        backHref="/pro/mensajes"
        backLabel="Volver a Mensajes"
        recordHref={`/pro/pacientes/${data.header.patientId}`}
        // El shell profesional ya reserva su propio relleno vertical.
        className="h-[calc(100dvh-140px)] min-h-[520px]"
      />
    </div>
  );
}

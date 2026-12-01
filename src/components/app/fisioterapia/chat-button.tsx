import Link from "next/link";

import { IconChat } from "@/components/ui/icons";
import { getFisioChat } from "@/server/queries/fisioterapia";

/**
 * Botón de chat del encabezado, con punto cuando hay mensajes sin leer
 * (spec §7.5). La conversación vive en `/app/chat/[threadId]`; mientras el
 * paciente no tenga hilo abierto, el botón no se muestra.
 */
export async function FisioChatButton({
  patientId,
  userId,
}: {
  patientId: string;
  userId: string;
}) {
  const chat = await getFisioChat(patientId, userId);
  if (!chat) return null;

  const unreadLabel =
    chat.unread === 1 ? "1 mensaje sin leer" : `${chat.unread} mensajes sin leer`;

  return (
    <Link
      href={`/app/chat/${chat.threadId}`}
      aria-label={
        chat.unread > 0
          ? `Chat con ${chat.professionalName}, ${unreadLabel}`
          : `Chat con ${chat.professionalName}`
      }
      className="sv-tap sv-press relative -mr-2.5 flex items-center justify-center rounded-full text-navy"
    >
      <IconChat size={22} />
      {chat.unread > 0 && (
        <span
          className="absolute right-2.5 top-2.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-red"
          aria-hidden="true"
        />
      )}
    </Link>
  );
}

import Link from "next/link";

import { requireProfessional } from "@/lib/auth";
import { Avatar, EmptyState, Notice } from "@/components/ui/primitives";
import { IconChat, IconLock } from "@/components/ui/icons";
import { getChatInbox, isChatEnabledFor } from "@/server/queries/chat";

export const dynamic = "force-dynamic";

/**
 * Bandeja de conversaciones del profesional (spec §8.1).
 *
 * Psicología trae el chat apagado por decisión del prototipo (spec §7.11);
 * en ese caso la bandeja explica por qué está vacía en vez de mentir con un
 * "no tienes conversaciones".
 */
export default async function MensajesPage() {
  const { user } = await requireProfessional();

  const habilitado = await isChatEnabledFor(user);
  const threads = habilitado ? await getChatInbox(user) : [];
  const unread = threads.reduce((total, t) => total + t.unread, 0);

  return (
    <div className="mx-auto max-w-[760px] space-y-5">
      <header>
        <h1 className="font-display text-[26px] font-bold leading-tight text-navy">
          Mensajes
        </h1>
        <p className="text-[13px] text-muted">
          {unread > 0
            ? `${unread} ${unread === 1 ? "mensaje sin leer" : "mensajes sin leer"} de tus pacientes`
            : "No tienes mensajes sin leer"}
        </p>
      </header>

      {!habilitado ? (
        <Notice
          tone="info"
          icon={<IconLock size={17} />}
          title="El chat está desactivado para tu área"
        >
          Tu perfil tiene el chat apagado, como pide la configuración de
          Psicología. El seguimiento entre sesiones se hace por el buzón del
          expediente. Configuración puede encenderlo si la clínica lo decide.
        </Notice>
      ) : threads.length === 0 ? (
        <EmptyState
          icon={<IconChat size={22} />}
          title="Aún no tienes conversaciones"
          description="Cuando un paciente te escriba desde la app, su conversación aparecerá en esta bandeja."
        />
      ) : (
        <ul className="sv-card divide-y divide-line overflow-hidden" role="list">
          {threads.map((thread) => (
            <li key={thread.id}>
              <Link
                href={`/pro/mensajes/${thread.id}`}
                className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-bg"
                aria-label={`Conversación con ${thread.patientName}${
                  thread.unread > 0 ? `, ${thread.unread} sin leer` : ""
                }`}
              >
                <Avatar
                  initials={thread.initials}
                  color={thread.avatarColor}
                  size={40}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-bold text-navy">
                    {thread.patientName}
                  </span>
                  <span className="block truncate text-[12.5px] text-muted">
                    {thread.lastMessage}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  {thread.lastAtLabel && (
                    <span className="block text-[11.5px] text-muted">
                      {thread.lastAtLabel}
                    </span>
                  )}
                  {thread.unread > 0 && (
                    <span className="sv-badge mt-1 bg-navy text-white">
                      {thread.unread}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

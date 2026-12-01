import Link from "next/link";

import { Badge, Card, EmptyState } from "@/components/ui/primitives";
import { IconCalendar, IconMapPin } from "@/components/ui/icons";
import {
  getFisioChat,
  getNextFisioSession,
} from "@/server/queries/fisioterapia";

/**
 * Tarjeta "Próxima sesión" con su estado y los botones Gestionar cita y
 * Escribir a {nombre} (spec §7.5).
 */
export async function NextSession({
  patientId,
  userId,
}: {
  patientId: string;
  userId: string;
}) {
  const [session, chat] = await Promise.all([
    getNextFisioSession(patientId),
    getFisioChat(patientId, userId),
  ]);

  const writeButton = chat ? (
    <Link
      href={`/app/chat/${chat.threadId}`}
      className="sv-btn sv-btn-primary h-11 min-h-11 flex-1 px-3 text-[13px]"
    >
      Escribir a {chat.professionalFirstName}
    </Link>
  ) : null;

  if (!session) {
    return (
      <Card>
        <EmptyState
          icon={<IconCalendar size={22} />}
          title="No tienes una sesión programada"
          description="Agenda tu siguiente sesión de Fisioterapia para continuar con tu programa."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link href="/app/agendar" className="sv-btn sv-btn-primary">
                Agendar sesión
              </Link>
              {chat && (
                <Link
                  href={`/app/chat/${chat.threadId}`}
                  className="sv-btn sv-btn-secondary"
                >
                  Escribir a {chat.professionalFirstName}
                </Link>
              )}
            </div>
          }
        />
      </Card>
    );
  }

  return (
    <Card className="p-4" as="section">
      <div className="flex items-start gap-3.5">
        <div
          className="flex h-[58px] w-[52px] shrink-0 flex-col items-center justify-center rounded-[14px] bg-ice text-blue"
          aria-hidden="true"
        >
          <span className="sv-label leading-none">{session.monthLabel}</span>
          <span className="font-display text-[22px] font-bold leading-tight">
            {session.dayLabel}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <p className="sv-label text-muted">Próxima sesión</p>
          <h2 className="mt-0.5 font-display text-[17px] font-bold leading-tight text-navy">
            {session.whenLabel}
          </h2>
          <p className="mt-0.5 text-[13px] text-ink-2">
            {session.serviceName} · {session.professionalName}
          </p>
          {session.roomName && (
            <p className="mt-0.5 flex items-center gap-1 text-[12.5px] text-muted">
              <IconMapPin size={14} />
              {session.roomName}
              {session.sessionLabel && ` · ${session.sessionLabel}`}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <Badge tone={session.statusTone}>{session.statusLabel}</Badge>
          <span className="text-[11px] font-semibold text-muted">
            {session.paymentLabel}
          </span>
        </div>
      </div>

      <div className="mt-3.5 flex gap-2">
        <Link
          href="/app/citas"
          className="sv-btn sv-btn-secondary h-11 min-h-11 flex-1 px-3 text-[13px]"
        >
          Gestionar cita
        </Link>
        {writeButton}
      </div>
    </Card>
  );
}

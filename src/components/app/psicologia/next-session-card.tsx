import Link from "next/link";

import { Badge, Card, EmptyState } from "@/components/ui/primitives";
import { IconCalendar, IconMapPin } from "@/components/ui/icons";
import type { NextSessionDTO } from "@/server/queries/psicologia";

/** Tarjeta de próxima sesión con el botón Gestionar (spec §7.7). */
export function NextSessionCard({ session }: { session: NextSessionDTO | null }) {
  if (!session) {
    return (
      <Card>
        <EmptyState
          icon={<IconCalendar size={22} />}
          title="No tienes una sesión programada"
          description="Agenda tu siguiente sesión para continuar con tu proceso."
          action={
            <Link href="/app/agendar" className="sv-btn sv-btn-primary">
              Agendar sesión
            </Link>
          }
        />
      </Card>
    );
  }

  // "hoy", "mañana" o "mié 25 nov": como encabezado empieza con mayúscula.
  const whenLabel =
    session.relativeLabel.charAt(0).toUpperCase() +
    session.relativeLabel.slice(1);

  return (
    <Card as="section" className="p-4">
      <div className="flex items-start gap-3.5">
        <div
          className="flex h-[58px] w-[52px] shrink-0 flex-col items-center justify-center rounded-[14px] bg-orange-bg text-orange"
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
            {whenLabel} · {session.timeLabel}
          </h2>
          <p className="mt-0.5 text-[13px] text-ink-2">
            {session.professionalName}
          </p>
          {session.roomName && (
            <p className="mt-0.5 flex items-center gap-1 text-[12.5px] text-muted">
              <IconMapPin size={14} />
              {session.roomName}
              {session.sessionLabel && ` · ${session.sessionLabel}`}
            </p>
          )}
        </div>

        <Badge tone={session.statusTone}>{session.statusLabel}</Badge>
      </div>

      <Link
        href="/app/citas"
        className="sv-btn sv-btn-secondary mt-3.5 h-11 min-h-11 w-full px-3 text-[13px]"
      >
        Gestionar
      </Link>
    </Card>
  );
}

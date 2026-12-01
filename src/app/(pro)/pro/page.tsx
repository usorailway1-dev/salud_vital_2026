import Link from "next/link";

import { requireProfessional } from "@/lib/auth";
import { longDate, minutesInDay } from "@/lib/format";
import { Card, CardTitle } from "@/components/ui/primitives";
import { PatientSearch } from "@/components/pro/patient-search";
import { AgendaKpis } from "@/components/pro/agenda-kpis";
import { AgendaToday } from "@/components/pro/agenda-today";
import { ReferralInbox, ReferralsSent } from "@/components/pro/referral-lists";
import {
  getProKpis,
  getReferralsInbox,
  getReferralsSent,
  getTodayAgenda,
} from "@/server/queries/pro";

export const dynamic = "force-dynamic";

/** Saludo según la hora de la clínica (spec §8.1). */
function greeting(now: Date): string {
  const hour = Math.floor(minutesInDay(now) / 60);
  if (hour < 12) return "Buenos días";
  if (hour < 19) return "Buenas tardes";
  return "Buenas noches";
}

/** Agenda del día del profesional (spec §8.1). */
export default async function AgendaPage() {
  const { user } = await requireProfessional();
  const now = new Date();

  const [kpis, agenda, inbox, sent] = await Promise.all([
    getProKpis(user, now),
    getTodayAgenda(user, now),
    getReferralsInbox(user),
    getReferralsSent(user),
  ]);

  const firstName = user.name.split(" ")[0];

  return (
    <div className="mx-auto max-w-[1180px] space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[12.5px] text-muted">{longDate(now)}</p>
          <h1 className="font-display text-[26px] font-bold leading-tight text-navy">
            {greeting(now)}, {firstName}
          </h1>
        </div>
        <PatientSearch className="w-full max-w-[380px]" />
      </header>

      <AgendaKpis kpis={kpis} />

      <Card as="section" className="overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5">
          <CardTitle>Agenda de hoy</CardTitle>
          <span className="sv-badge bg-bg-2 text-muted">
            <span
              className="inline-block h-1.5 w-1.5 rounded-full bg-green animate-[var(--animate-live-pulse)]"
              aria-hidden="true"
            />
            Se actualiza en vivo
          </span>
        </div>
        <AgendaToday rows={agenda} />
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <section aria-labelledby="referencias-recibidas" className="space-y-3">
          <h2
            id="referencias-recibidas"
            className="text-[17px] font-bold text-navy"
          >
            Referencias recibidas
          </h2>
          <ReferralInbox items={inbox} />
        </section>

        <section aria-labelledby="referencias-enviadas" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2
              id="referencias-enviadas"
              className="text-[17px] font-bold text-navy"
            >
              Referencias enviadas
            </h2>
            <Link
              href="/pro/interconsultas"
              className="text-[12.5px] font-semibold text-blue hover:underline"
            >
              Ver todas
            </Link>
          </div>
          <ReferralsSent items={sent.slice(0, 5)} />
        </section>
      </div>
    </div>
  );
}

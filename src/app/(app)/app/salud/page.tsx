import Link from "next/link";
import { Suspense } from "react";

import { requirePatient } from "@/lib/auth";
import {
  IconChevronRight,
  IconHeart,
  IconLock,
  IconShield,
  IconUser,
} from "@/components/ui/icons";
import { Card, CardSkeleton, EmptyState } from "@/components/ui/primitives";
import { AreaCards } from "@/components/app/salud/area-cards";
import { ReferralRequest } from "@/components/app/salud/referral-request";
import { getHealthAreas, getPendingReferrals } from "@/server/queries/salud";

export const dynamic = "force-dynamic";

/** Mi salud (spec §7.4). */
export default async function SaludPage() {
  const { patientId } = await requirePatient();

  return (
    <div className="space-y-4 px-5 pb-8 pt-4">
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="sv-label text-muted">Tu información clínica</p>
          <h1 className="font-display text-[26px] font-bold leading-tight text-navy">
            Mi salud
          </h1>
        </div>
        <Link
          href="/app/perfil"
          aria-label="Tu perfil"
          className="sv-tap sv-press -mr-2.5 flex shrink-0 items-center justify-center rounded-full text-navy"
        >
          <IconUser size={22} />
        </Link>
      </header>

      <Suspense fallback={null}>
        <PendingReferrals patientId={patientId} />
      </Suspense>

      <Suspense fallback={<AreasFallback />}>
        <Areas patientId={patientId} />
      </Suspense>

      {/* Nota al pie con candado (spec §7.4). */}
      <p className="flex gap-2.5 rounded-[14px] bg-bg-2 p-3.5 text-[12.5px] leading-relaxed text-ink-2">
        <IconLock size={16} className="mt-px shrink-0 text-muted" />
        <span>
          Cada área guarda tu información por separado. Un profesional solo ve
          el expediente de su especialidad; para compartir algo entre áreas
          necesitamos tu autorización expresa, y tus notas de Psicología nunca
          se comparten.
        </span>
      </p>

      <Link
        href="/app/privacidad"
        className="sv-card sv-press flex items-center gap-3 p-4 transition-colors hover:bg-bg"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ice text-blue">
          <IconShield size={21} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-[15.5px] font-bold text-navy">
            Privacidad
          </span>
          <span className="block text-[12.5px] text-muted">
            Consentimientos, referencias activas y quién ha visto tu información
          </span>
        </span>
        <IconChevronRight size={18} className="shrink-0 text-line-2" />
      </Link>
    </div>
  );
}

async function PendingReferrals({ patientId }: { patientId: string }) {
  const referrals = await getPendingReferrals(patientId);
  if (referrals.length === 0) return null;

  return (
    <div className="space-y-3">
      {referrals.map((referral) => (
        <ReferralRequest key={referral.id} referral={referral} />
      ))}
    </div>
  );
}

async function Areas({ patientId }: { patientId: string }) {
  const areas = await getHealthAreas(patientId);

  if (areas.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<IconHeart size={22} />}
          title="Todavía no tienes áreas activas"
          description="En cuanto tengas tu primera consulta, aquí verás el seguimiento de cada área por separado."
          action={
            <Link href="/app/agendar" className="sv-btn sv-btn-primary">
              Agendar una cita
            </Link>
          }
        />
      </Card>
    );
  }

  return <AreaCards areas={areas} />;
}

function AreasFallback() {
  return (
    <div className="space-y-3" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <CardSkeleton key={i} lines={2} />
      ))}
    </div>
  );
}

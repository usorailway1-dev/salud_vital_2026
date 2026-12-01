import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";

import { requirePatient } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { longDate } from "@/lib/format";
import { IconBell } from "@/components/ui/icons";
import { getUnreadCount } from "@/server/queries/home";
import { AccountSheet } from "@/components/app/home/account-sheet";
import { Promotions } from "@/components/app/home/promotions";
import { NextAppointment } from "@/components/app/home/next-appointment";
import { QuickActions } from "@/components/app/home/quick-actions";
import { Evolution } from "@/components/app/home/evolution";
import { Updates } from "@/components/app/home/updates";
import {
  EvolutionSkeleton,
  NextAppointmentSkeleton,
  PromoSkeleton,
  UpdatesSkeleton,
} from "@/components/app/home/skeletons";

export const dynamic = "force-dynamic";

/** Inicio de la app del paciente (spec §7.1). */
export default async function HomePage() {
  const { user, patientId } = await requirePatient();
  const [unread, patient] = await Promise.all([
    getUnreadCount(user.id),
    prisma.patient.findUnique({
      where: { id: patientId },
      select: { folio: true },
    }),
  ]);
  const firstName = user.name.split(" ")[0];

  return (
    <div className="space-y-5 pb-6 pt-4">
      <header className="flex items-center gap-3 px-5">
        <Image
          src="/brand/isotipo.svg"
          alt="Salud Vital"
          width={38}
          height={38}
          priority
          className="h-[38px] w-[38px]"
        />
        <div className="min-w-0 flex-1">
          {/* La spec pide "Miércoles 18 de noviembre"; `es-MX` intercala una
              coma tras el día de la semana, así que la quitamos aquí. */}
          <p className="text-[12px] text-muted">
            {longDate(new Date()).replace(",", "")}
          </p>
          <h1 className="font-display text-[22px] font-bold leading-tight text-navy">
            Hola, {firstName}
          </h1>
        </div>
        <Link
          href="/app/notificaciones"
          aria-label={
            unread > 0
              ? `Centro de notificaciones, ${unread} sin leer`
              : "Centro de notificaciones"
          }
          className="sv-tap sv-press relative flex items-center justify-center rounded-full text-navy"
        >
          <IconBell size={22} />
          {unread > 0 && (
            <span
              className="absolute right-2.5 top-2.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-red"
              aria-hidden="true"
            />
          )}
        </Link>
        <AccountSheet
          name={user.name}
          initials={user.initials}
          avatarColor={user.avatarColor}
          folio={patient?.folio ?? "—"}
        />
      </header>

      <Suspense fallback={<PromoSkeleton />}>
        <Promotions patientId={patientId} />
      </Suspense>

      <Suspense fallback={<NextAppointmentSkeleton />}>
        <NextAppointment patientId={patientId} />
      </Suspense>

      <QuickActions />

      <Suspense fallback={<EvolutionSkeleton />}>
        <Evolution patientId={patientId} />
      </Suspense>

      <Suspense fallback={<UpdatesSkeleton />}>
        <Updates userId={user.id} />
      </Suspense>
    </div>
  );
}

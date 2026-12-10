import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { getCurrentUser, homePathFor, SIN_ACCESO } from "@/lib/auth";
import { SPECIALTY_LABEL } from "@/lib/enums";
import { ProSidebar } from "@/components/pro/sidebar";
import { getProShell } from "@/server/queries/pro";

export const dynamic = "force-dynamic";

/**
 * Shell del Portal profesional (spec §3.3, §8).
 * Sidebar navy de ~240 px en escritorio que colapsa a barra superior en
 * pantallas angostas. Solo entran usuarios con ficha de profesional.
 */
export default async function ProLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.professional) redirect(homePathFor(user) ?? SIN_ACCESO);

  const shell = await getProShell(user);

  return (
    <div className="min-h-dvh bg-bg lg:flex lg:items-start">
      <ProSidebar
        user={{
          name: user.name,
          initials: user.initials,
          avatarColor: user.avatarColor,
          title: user.professional.title,
          specialtyLabel: SPECIALTY_LABEL[user.professional.specialty],
          subspecialty: user.professional.subspecialty,
        }}
        pendingReferrals={shell.pendingReferrals}
        unreadMessages={shell.unreadMessages}
        recentPatients={shell.recentPatients}
      />
      <main className="min-w-0 flex-1 px-4 pb-12 pt-5 lg:px-8 lg:pt-7">
        {children}
      </main>
    </div>
  );
}

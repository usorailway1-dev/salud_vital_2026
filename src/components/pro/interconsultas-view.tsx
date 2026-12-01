"use client";

import { useState } from "react";

import { SegmentedControl } from "@/components/ui/controls";
import { ReferralInbox, ReferralsSent } from "@/components/pro/referral-lists";
import type { ReferralCard } from "@/server/queries/pro";

type Tab = "recibidas" | "enviadas";

/** Bandeja de interconsultas: recibidas y enviadas (spec §8.1). */
export function InterconsultasView({
  inbox,
  sent,
}: {
  inbox: ReferralCard[];
  sent: ReferralCard[];
}) {
  const [tab, setTab] = useState<Tab>("recibidas");

  return (
    <div className="space-y-4">
      <SegmentedControl<Tab>
        ariaLabel="Tipo de referencia"
        className="max-w-[360px]"
        value={tab}
        onChange={setTab}
        options={[
          { value: "recibidas", label: `Recibidas (${inbox.length})` },
          { value: "enviadas", label: `Enviadas (${sent.length})` },
        ]}
      />

      {tab === "recibidas" ? (
        <ReferralInbox items={inbox} />
      ) : (
        <ReferralsSent items={sent} />
      )}
    </div>
  );
}

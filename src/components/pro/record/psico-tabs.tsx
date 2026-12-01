"use client";

import { InboxPanel } from "@/components/pro/record/psico/inbox-panel";

/**
 * Buzón de Psicología dentro del expediente (spec §8.2).
 * Todo lo de esta área es invisible para las demás.
 */
export function PsicoTabs({
  patientId,
  patientFirstName,
}: {
  patientId: string;
  patientFirstName: string;
}) {
  return (
    <InboxPanel patientId={patientId} patientFirstName={patientFirstName} />
  );
}

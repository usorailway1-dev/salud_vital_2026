"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { shortDate } from "@/lib/format";
import { REFERRAL_STATUS_LABEL, type ReferralStatus } from "@/lib/enums";
import { Avatar, Badge, EmptyState, Spinner } from "@/components/ui/primitives";
import type { BadgeTone } from "@/components/ui/primitives";
import { ConfirmSheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { IconArrowRightLeft, IconEye, IconLock } from "@/components/ui/icons";
import { SharedBundleDialog } from "@/components/pro/shared-bundle-dialog";
import { acceptReferral, revokeReferral } from "@/server/actions/referrals";
import type { ReferralCard } from "@/server/queries/pro";

/** Tono del badge por estado de la referencia (spec §6.2). */
const STATUS_TONE: Record<ReferralStatus, BadgeTone> = {
  AWAITING_PATIENT: "orange",
  AUTHORIZED: "green",
  DECLINED: "neutral",
  ACCEPTED: "blue",
  SCHEDULED: "navy",
  EXPIRED: "neutral",
  REVOKED: "red",
};

/* ------------------------------------------------ Referencias recibidas */

export function ReferralInbox({ items }: { items: ReferralCard[] }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [acting, setActing] = useState<string | null>(null);
  const [viewing, setViewing] = useState<ReferralCard | null>(null);

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<IconArrowRightLeft size={22} />}
        title="Sin referencias recibidas"
        description="Cuando otra área te refiera a un paciente, la verás aquí con el motivo y la información que el paciente autorice compartir."
      />
    );
  }

  const onAccept = (referral: ReferralCard) => {
    setActing(referral.id);
    startTransition(async () => {
      const result = await acceptReferral(referral.id);
      setActing(null);
      if (result.ok) {
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <>
      <ul className="space-y-3">
        {items.map((referral) => {
          const awaiting = referral.status === "AWAITING_PATIENT";
          return (
            <li
              key={referral.id}
              className="sv-card animate-[var(--animate-enter)] p-4"
            >
              <div className="flex flex-wrap items-start gap-3">
                <Avatar
                  initials={referral.initials}
                  color={referral.avatarColor}
                  size={40}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[14.5px] font-bold text-navy">
                    {referral.patientName}
                  </p>
                  <p className="text-[12px] text-muted">
                    {referral.patientFolio} · {referral.fromSpecialtyLabel} →{" "}
                    {referral.toSpecialtyLabel} · {referral.counterpartName}
                  </p>
                </div>
                <Badge tone={STATUS_TONE[referral.status]}>
                  {REFERRAL_STATUS_LABEL[referral.status]}
                </Badge>
              </div>

              <p className="mt-3 text-[13.5px] leading-relaxed text-ink-2">
                {referral.reason}
              </p>

              {referral.sharedLabels.length > 0 && (
                <p className="mt-1.5 text-[12.5px] text-muted">
                  Comparte: {referral.sharedLabels.join(" · ")}
                </p>
              )}
              <p className="mt-0.5 text-[11.5px] text-muted">
                Creada el {shortDate(new Date(referral.createdAt))} · vigencia{" "}
                {referral.validityLabel}
              </p>

              {awaiting && (
                <p className="mt-2.5 flex items-start gap-2 rounded-[12px] bg-orange-bg px-3 py-2.5 text-[12.5px] text-orange-dark">
                  <span className="mt-px shrink-0" aria-hidden="true">
                    <IconLock size={15} />
                  </span>
                  Verás la información clínica cuando el paciente autorice la
                  referencia. Por ahora solo se muestran el nombre, el área de
                  origen y el motivo.
                </p>
              )}

              <div className="mt-3 flex flex-wrap gap-2">
                {referral.status === "AUTHORIZED" && (
                  <button
                    type="button"
                    onClick={() => onAccept(referral)}
                    disabled={pending}
                    className="sv-btn sv-btn-primary h-11 min-h-11 px-4 text-[13px]"
                  >
                    {pending && acting === referral.id && <Spinner size={15} />}
                    Aceptar y agendar
                  </button>
                )}
                {referral.readable && (
                  <button
                    type="button"
                    onClick={() => setViewing(referral)}
                    className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
                  >
                    <IconEye size={16} />
                    Ver lo compartido
                  </button>
                )}
                <Link
                  href={`/pro/pacientes/${referral.patientId}`}
                  className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
                >
                  Abrir expediente
                </Link>
              </div>

              {referral.status === "ACCEPTED" && (
                <p className="mt-2.5 text-[12.5px] font-semibold text-green">
                  Aceptada · el paciente recibió opciones de horario
                </p>
              )}
            </li>
          );
        })}
      </ul>

      <SharedBundleDialog
        open={viewing !== null}
        referralId={viewing?.id ?? null}
        patientName={viewing?.patientName}
        onClose={() => setViewing(null)}
      />
    </>
  );
}

/* -------------------------------------------------- Referencias enviadas */

export function ReferralsSent({ items }: { items: ReferralCard[] }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [revoking, setRevoking] = useState<ReferralCard | null>(null);

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<IconArrowRightLeft size={22} />}
        title="Aún no envías referencias"
        description="Desde el expediente de un paciente puedes crear una referencia interna y elegir exactamente qué información compartir."
      />
    );
  }

  const onRevoke = () => {
    if (!revoking) return;
    const id = revoking.id;
    startTransition(async () => {
      const result = await revokeReferral(id);
      if (result.ok) {
        setRevoking(null);
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <>
      <ul className="space-y-2.5">
        {items.map((referral) => {
          const active = ["AUTHORIZED", "ACCEPTED", "SCHEDULED"].includes(
            referral.status,
          );
          return (
            <li key={referral.id} className="sv-card p-4">
              <div className="flex flex-wrap items-start gap-3">
                <Avatar
                  initials={referral.initials}
                  color={referral.avatarColor}
                  size={36}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-bold text-navy">
                    {referral.patientName} → {referral.toSpecialtyLabel}
                  </p>
                  <p className="text-[12px] text-muted">
                    {referral.counterpartName} · vigencia{" "}
                    {referral.validityLabel}
                    {referral.expiresAt
                      ? ` · hasta el ${shortDate(new Date(referral.expiresAt))}`
                      : ""}
                  </p>
                </div>
                <Badge tone={STATUS_TONE[referral.status]}>
                  {REFERRAL_STATUS_LABEL[referral.status]}
                </Badge>
              </div>

              <p className="mt-2 text-[13px] leading-relaxed text-ink-2">
                {referral.reason}
              </p>
              {referral.sharedLabels.length > 0 && (
                <p className="mt-1 text-[12px] text-muted">
                  Comparte: {referral.sharedLabels.join(" · ")}
                </p>
              )}

              {active && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link
                    href={`/pro/pacientes/${referral.patientId}`}
                    className="sv-btn sv-btn-secondary h-10 min-h-10 px-3.5 text-[12.5px]"
                  >
                    Abrir expediente
                  </Link>
                  <button
                    type="button"
                    onClick={() => setRevoking(referral)}
                    className="sv-btn sv-btn-danger h-10 min-h-10 px-3.5 text-[12.5px]"
                  >
                    Revocar acceso
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <ConfirmSheet
        open={revoking !== null}
        onClose={() => setRevoking(null)}
        title="¿Revocar esta referencia?"
        body={
          <p>
            {revoking?.counterpartName} dejará de ver la información compartida
            de {revoking?.patientName} de inmediato. Para volver a compartirla
            tendrás que crear una referencia nueva y el paciente deberá
            autorizarla otra vez.
          </p>
        }
        confirmLabel="Sí, revocar acceso"
        cancelLabel="Mantener el acceso"
        onConfirm={onRevoke}
        pending={pending}
      />
    </>
  );
}

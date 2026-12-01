"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Spinner } from "@/components/ui/primitives";
import { ConfirmSheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { decideReferral, revokeReferral } from "@/server/actions/referrals";

/**
 * Acciones del paciente sobre una referencia desde Privacidad (spec §4.2
 * regla 6): revocar el acceso en cualquier momento o autorizar una que dejó
 * en pausa.
 */
export function PrivacyReferralActions({
  referralId,
  title,
  canRevoke,
  canAuthorize,
}: {
  referralId: string;
  title: string;
  canRevoke: boolean;
  canAuthorize: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!canRevoke && !canAuthorize) return null;

  const onRevoke = () => {
    startTransition(async () => {
      const result = await revokeReferral(referralId);
      if (result.ok) {
        setSheetOpen(false);
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  const onAuthorize = () => {
    startTransition(async () => {
      const result = await decideReferral(referralId, "AUTHORIZE");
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
      <div className="mt-3 flex gap-2 border-t border-line pt-3">
        {canAuthorize && (
          <button
            type="button"
            onClick={onAuthorize}
            disabled={pending}
            className="sv-btn sv-btn-primary h-11 min-h-11 flex-1 px-3 text-[13px]"
          >
            {pending && <Spinner size={15} />}
            {pending ? "Autorizando…" : "Autorizar"}
          </button>
        )}
        {canRevoke && (
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="sv-btn sv-btn-danger h-11 min-h-11 flex-1 px-3 text-[13px]"
          >
            Revocar acceso
          </button>
        )}
      </div>

      <ConfirmSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="¿Revocar este acceso?"
        body={
          <>
            <p>
              {title}. Al revocar, el profesional deja de ver la información
              compartida de inmediato y no podrá volver a consultarla sin una
              nueva autorización tuya.
            </p>
            <p className="mt-2">
              Tu expediente no se borra: solo se retira el acceso compartido.
            </p>
          </>
        }
        confirmLabel="Sí, revocar acceso"
        cancelLabel="Mantener el acceso"
        onConfirm={onRevoke}
        pending={pending}
      />
    </>
  );
}

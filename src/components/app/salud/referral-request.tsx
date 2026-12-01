"use client";

import { useState, useTransition } from "react";

import { cn } from "@/lib/cn";
import { ChevronMotif, Spinner } from "@/components/ui/primitives";
import { IconArrowRightLeft, IconCheck, IconLock } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { decideReferral } from "@/server/actions/referrals";
import type { PendingReferral } from "@/server/queries/salud";

/**
 * Solicitud de referencia interna que espera la decisión del paciente
 * (spec §6.2 paso 2, §7.4). Tarjeta navy con **Autorizar** / **Ahora no**.
 */
export function ReferralRequest({ referral }: { referral: PendingReferral }) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [decision, setDecision] = useState<"AUTHORIZE" | "DECLINE" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const decide = (choice: "AUTHORIZE" | "DECLINE") => {
    setError(null);
    setDecision(choice);
    startTransition(async () => {
      const result = await decideReferral(referral.id, choice);
      if (!result.ok) {
        setDecision(null);
        setError(result.error);
        toast.error(result.error);
      }
      // En el camino feliz no hace falta nada más: la server action refresca
      // la ruta y el servidor devuelve esta misma tarjeta ya en modo
      // resultado (`referral.outcome`).
    });
  };

  // Resultado: verde al autorizar, gris al posponer (spec §7.4).
  const outcome =
    referral.outcome ??
    (pending && decision
      ? {
          decision: decision === "AUTHORIZE" ? ("AUTHORIZED" as const) : ("DECLINED" as const),
          message: "Guardando tu decisión…",
        }
      : null);

  if (outcome) {
    const authorized = outcome.decision === "AUTHORIZED";
    return (
      <div
        role="status"
        className={cn(
          "animate-[var(--animate-enter)] flex items-start gap-2.5 rounded-[18px] p-4 text-[13px] font-semibold",
          authorized ? "bg-green-bg text-green" : "bg-bg-2 text-ink-2",
        )}
      >
        <span className="mt-px shrink-0">
          {authorized ? <IconCheck size={18} strokeWidth={2.4} /> : <IconLock size={18} />}
        </span>
        <p className="leading-relaxed">{outcome.message}</p>
      </div>
    );
  }

  const shared = referral.items.join(", ");
  const destination = referral.toProfessionalName
    ? `${referral.toProfessionalName} (${referral.toSpecialtyLabel})`
    : `el área de ${referral.toSpecialtyLabel}`;

  return (
    <section
      aria-labelledby={`referencia-${referral.id}`}
      className="relative overflow-hidden rounded-[22px] bg-navy p-5 text-white"
    >
      <ChevronMotif className="absolute -right-6 -top-4 h-[150px] w-[112px] opacity-45" />

      <div className="relative">
        <p className="sv-label flex items-center gap-1.5 text-sky">
          <IconArrowRightLeft size={14} />
          Autorización pendiente
        </p>

        <h2
          id={`referencia-${referral.id}`}
          className="mt-1.5 font-display text-[19px] font-bold leading-tight"
        >
          {referral.title}
        </h2>

        <p className="mt-2.5 max-w-[42ch] text-[13px] leading-relaxed text-white/90">
          {referral.fromProfessionalName} ({referral.fromSpecialtyLabel})
          solicita compartir {shared ? `${shared.toLowerCase()} ` : "tu información "}
          con {destination} por el motivo «{referral.reason}».
        </p>

        <p className="mt-2 text-[12.5px] leading-relaxed text-sky">
          El acceso sería de solo lectura, únicamente a lo que autorices y por{" "}
          {referral.validityLabel.toLowerCase()}. Queda registro de cada
          consulta.
        </p>

        <p className="mt-3 flex items-center gap-1.5 rounded-[12px] bg-white/10 px-3 py-2 text-[12.5px] font-semibold">
          <IconLock size={14} />
          Tus notas de Psicología no se comparten
        </p>

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-[12px] bg-red-bg px-3 py-2 text-[12.5px] font-semibold text-red"
          >
            {error}
          </p>
        )}

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => decide("AUTHORIZE")}
            disabled={pending}
            className="sv-btn h-11 min-h-11 flex-1 bg-white px-3 text-[13px] text-navy disabled:opacity-60"
          >
            {pending && decision === "AUTHORIZE" && <Spinner size={15} />}
            {pending && decision === "AUTHORIZE" ? "Autorizando…" : "Autorizar"}
          </button>
          <button
            type="button"
            onClick={() => decide("DECLINE")}
            disabled={pending}
            className="sv-btn h-11 min-h-11 flex-1 border border-white/45 px-3 text-[13px] text-white disabled:opacity-60"
          >
            {pending && decision === "DECLINE" ? "Guardando…" : "Ahora no"}
          </button>
        </div>
      </div>
    </section>
  );
}

"use client";

import { useState } from "react";

import { cn } from "@/lib/cn";
import { shortDate } from "@/lib/format";
import { useShake } from "@/components/ui/controls";
import { IconEye, IconLock, IconStethoscope } from "@/components/ui/icons";
import { SharedBundleDialog } from "@/components/pro/shared-bundle-dialog";
import type { SpecialtyCardDTO } from "@/server/queries/pro";

/**
 * Expediente por especialidad con sus tres modos visuales (spec §8.2):
 * propia (navy), compartida por referencia (`ice` con ojo) y bloqueada
 * (gris con borde punteado y candado, que se sacude al hacer clic).
 */
export function SpecialtyCards({
  cards,
  patientName,
}: {
  cards: SpecialtyCardDTO[];
  patientName: string;
}) {
  const [viewing, setViewing] = useState<SpecialtyCardDTO | null>(null);

  return (
    <>
      <section aria-labelledby="expediente-por-area" className="space-y-2.5">
        <h2 id="expediente-por-area" className="sv-label text-muted">
          Expediente por especialidad
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map((card) =>
            card.mode === "OWN" ? (
              <OwnCard key={card.specialty} card={card} />
            ) : card.mode === "SHARED" ? (
              <SharedCard
                key={card.specialty}
                card={card}
                onOpen={() => setViewing(card)}
              />
            ) : (
              <LockedCard key={card.specialty} card={card} />
            ),
          )}
        </div>
      </section>

      <SharedBundleDialog
        open={viewing !== null}
        referralId={viewing?.referralId ?? null}
        patientName={patientName}
        onClose={() => setViewing(null)}
      />
    </>
  );
}

function OwnCard({ card }: { card: SpecialtyCardDTO }) {
  return (
    <article className="rounded-[18px] bg-navy p-4 text-white">
      <div className="flex items-center gap-2.5">
        <span
          className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-white/15 text-sky"
          aria-hidden="true"
        >
          <IconStethoscope size={18} />
        </span>
        <h3 className="font-display text-[15.5px] font-bold">{card.label}</h3>
      </div>
      <p className="mt-2.5 text-[12.5px] font-semibold text-sky">
        Tu área · acceso completo
      </p>
      <p className="mt-0.5 text-[12px] text-sky/80">
        Puedes consultar, escribir y firmar en este expediente.
      </p>
    </article>
  );
}

function SharedCard({
  card,
  onOpen,
}: {
  card: SpecialtyCardDTO;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Ver lo compartido del expediente de ${card.label}`}
      className="sv-press rounded-[18px] border border-sky/60 bg-ice p-4 text-left transition-colors hover:border-blue"
    >
      <div className="flex items-center gap-2.5">
        <span
          className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-white text-blue"
          aria-hidden="true"
        >
          <IconEye size={18} />
        </span>
        <h3 className="font-display text-[15.5px] font-bold text-navy">
          {card.label}
        </h3>
      </div>
      <p className="mt-2.5 text-[12.5px] font-semibold text-blue">
        Compartido por referencia · lectura
      </p>
      {card.sharedSummary && (
        <p className="mt-0.5 text-[12px] text-ink-2">{card.sharedSummary}</p>
      )}
      {card.sharedAt && (
        <p className="mt-0.5 text-[11.5px] text-muted">
          Compartido el {shortDate(new Date(card.sharedAt))} · vigencia{" "}
          {card.validityDays !== null
            ? `${card.validityDays} días`
            : "hasta el alta"}
        </p>
      )}
    </button>
  );
}

function LockedCard({ card }: { card: SpecialtyCardDTO }) {
  const shake = useShake();
  const [revealed, setRevealed] = useState(false);

  return (
    <article
      className={cn(
        "rounded-[18px] border border-dashed border-line-2 bg-bg-2 p-4",
        shake.className,
      )}
    >
      <button
        type="button"
        onClick={() => {
          setRevealed(true);
          shake.trigger();
        }}
        aria-label={`Expediente de ${card.label} sin acceso`}
        className="w-full text-left"
      >
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-white text-disabled-ink"
            aria-hidden="true"
          >
            <IconLock size={18} />
          </span>
          <h3 className="font-display text-[15.5px] font-bold text-disabled-ink">
            {card.label}
          </h3>
        </div>
        <p className="mt-2.5 text-[12.5px] font-semibold text-disabled-ink">
          Sin acceso
        </p>
      </button>

      {revealed && card.message && (
        <p
          role="alert"
          className="mt-2 animate-[var(--animate-enter)] rounded-[12px] bg-white px-3 py-2.5 text-[12.5px] leading-relaxed text-ink-2"
        >
          {card.message}
        </p>
      )}
    </article>
  );
}

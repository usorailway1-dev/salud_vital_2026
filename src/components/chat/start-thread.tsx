"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Avatar, Card, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconChat } from "@/components/ui/icons";
import { startThread } from "@/server/actions/chat";
import type { StartableProfessional } from "@/server/queries/chat";

/**
 * Abrir una conversación nueva (spec §7.11). Solo aparecen los profesionales
 * que ya atienden al paciente y tienen el chat habilitado; el servidor lo
 * vuelve a comprobar antes de crear el hilo.
 */
export function StartThread({
  professionals,
}: {
  professionals: StartableProfessional[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [abriendo, setAbriendo] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const abrir = (professionalId: string) => {
    setAbriendo(professionalId);
    startTransition(async () => {
      const result = await startThread(professionalId);
      if (result.ok) {
        router.push(`/app/chat/${result.threadId}`);
      } else {
        setAbriendo(null);
        toast.error(result.error);
      }
    });
  };

  return (
    <Card as="section" className="overflow-hidden">
      <h2 className="border-b border-line p-4 text-[15px] font-bold text-navy">
        Empieza una conversación
      </h2>
      <ul className="divide-y divide-line" role="list">
        {professionals.map((pro) => (
          <li key={pro.id}>
            <button
              type="button"
              disabled={abriendo !== null}
              onClick={() => abrir(pro.id)}
              className="sv-press flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-bg disabled:opacity-60"
            >
              <Avatar initials={pro.initials} color={pro.avatarColor} size={40} />
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-bold text-navy">
                  {pro.name}
                </span>
                <span className="block text-[12.5px] text-muted">
                  {pro.specialtyLabel}
                </span>
              </span>
              <span className="shrink-0 text-muted">
                {abriendo === pro.id ? <Spinner size={18} /> : <IconChat size={19} />}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

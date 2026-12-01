"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Notice } from "@/components/ui/primitives";
import { IconLock } from "@/components/ui/icons";
import { NextSessionCard } from "@/components/app/psicologia/next-session-card";
import { MoodPicker } from "@/components/app/psicologia/mood-picker";
import { Inbox, type InboxFilter } from "@/components/app/psicologia/inbox";
import { ResourceSheet } from "@/components/app/psicologia/resource-sheet";
import { openResource } from "@/server/actions/psicologia";
import type {
  PsicoPatientPage,
  TherapyResourceDTO,
} from "@/server/queries/psicologia";

/**
 * Psicología del paciente (spec §7.7): próxima sesión, registro de ánimo y
 * buzón de la terapeuta.
 *
 * El estado abierto es el **identificador** del recurso, no una copia: así el
 * detalle siempre pinta la versión recién llegada del servidor y no una
 * fotografía vieja de cuando se abrió la hoja.
 */
export function PsicologiaView({ data }: { data: PsicoPatientPage }) {
  const router = useRouter();
  const [filter, setFilter] = useState<InboxFilter>("todos");
  const [openId, setOpenId] = useState<string | null>(null);

  const open = (resource: TherapyResourceDTO) => {
    setOpenId(resource.id);
    // Abrirlo lo marca como leído; el punto naranja se va al refrescar.
    if (!resource.read) {
      void openResource(resource.id).then(() => router.refresh());
    }
  };

  const current = data.resources.find((item) => item.id === openId) ?? null;

  return (
    <div className="space-y-4 px-5 pb-8 pt-4">
      <NextSessionCard session={data.nextSession} />

      <MoodPicker
        todayMood={data.todayMood}
        moodDays={data.moodDays}
        therapistName={data.therapistName}
      />

      <Inbox
        resources={data.resources}
        unreadCount={data.unreadCount}
        filter={filter}
        onFilterChange={setFilter}
        onOpen={open}
      />

      {/* Regla de privacidad reforzada aquí (spec §4.2 regla 4). */}
      <Notice tone="warn" icon={<IconLock size={17} />}>
        Tus notas, respuestas y registros de ánimo de Psicología nunca se
        comparten con otra área, ni siquiera mediante una referencia interna.
      </Notice>

      {current && (
        <ResourceSheet
          key={current.id}
          resource={current}
          therapistName={data.therapistName}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  );
}

"use client";

import { useCallback } from "react";

import { cn } from "@/lib/cn";
import {
  Badge,
  Card,
  CardSkeleton,
  EmptyState,
  Notice,
} from "@/components/ui/primitives";
import { IconLock, IconSparkle } from "@/components/ui/icons";
import { useRemote } from "@/components/pro/record/use-remote";
import { MoodTrend } from "@/components/pro/record/psico/mood-trend";
import { ResourceComposer } from "@/components/pro/record/psico/resource-composer";
import { loadPsicoInbox } from "@/server/actions/psicologia";
import type { PsicoInbox } from "@/server/queries/psicologia";

/**
 * Buzón de Psicología dentro del expediente (spec §8.2): tendencia de ánimo,
 * envío de recursos y lo que el paciente ya contestó.
 */
export function InboxPanel({
  patientId,
  patientFirstName,
}: {
  patientId: string;
  patientFirstName: string;
}) {
  const load = useCallback(async () => {
    const result = await loadPsicoInbox(patientId);
    return result.ok
      ? ({ ok: true, value: result.inbox } as const)
      : ({ ok: false, error: result.error } as const);
  }, [patientId]);

  const { data, error, loading, reload } = useRemote<PsicoInbox>(load);

  if (loading) return <CardSkeleton lines={6} />;
  if (error) return <Notice tone="warn">{error}</Notice>;
  if (!data) return null;

  return (
    <div className="space-y-4">
      <Notice tone="info" icon={<IconLock size={17} />}>
        Todo lo de esta pestaña —ánimo, recursos y respuestas— es invisible
        para las demás áreas y nunca puede incluirse en una referencia interna.
      </Notice>

      <MoodTrend mood={data.mood} patientFirstName={patientFirstName} />

      <ResourceComposer
        patientId={patientId}
        patientFirstName={patientFirstName}
        onSent={reload}
      />

      <SentList inbox={data} patientFirstName={patientFirstName} />
    </div>
  );
}

/** Lo ya enviado, con el estado de lectura y la respuesta del paciente. */
function SentList({
  inbox,
  patientFirstName,
}: {
  inbox: PsicoInbox;
  patientFirstName: string;
}) {
  return (
    <Card as="section" className="p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[15px] font-bold text-navy">Enviado al buzón</h3>
        <p className="text-[12px] text-muted">
          {inbox.unreadCount} sin abrir · {inbox.pendingCount} actividades
          pendientes
        </p>
      </div>

      {inbox.resources.length === 0 ? (
        <EmptyState
          icon={<IconSparkle size={22} />}
          title="Todavía no has enviado nada"
          description={`Lo que envíes aparecerá aquí con el estado de lectura de ${patientFirstName}.`}
        />
      ) : (
        <ul role="list" className="mt-3 divide-y divide-line">
          {inbox.resources.map((resource) => (
            <li key={resource.id} className="py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="sv-label text-muted">{resource.typeLabel}</p>
                  <p className="mt-0.5 text-[14px] font-bold text-navy">
                    {resource.title}
                  </p>
                  <p
                    className={cn(
                      "mt-0.5 text-[12px]",
                      resource.completed ? "text-green" : "text-muted",
                    )}
                  >
                    {resource.meta}
                  </p>
                </div>

                <Badge
                  tone={
                    resource.completed
                      ? "green"
                      : resource.read
                        ? "neutral"
                        : "orange"
                  }
                >
                  {resource.completed
                    ? "Completada"
                    : resource.read
                      ? "Leída"
                      : "Sin abrir"}
                </Badge>
              </div>

              {resource.response && (
                <blockquote className="mt-2.5 rounded-[12px] border-l-[3px] border-orange bg-orange-bg px-3.5 py-2.5">
                  <p className="sv-label text-orange-dark">
                    Respuesta de {patientFirstName}
                  </p>
                  <p className="mt-1 whitespace-pre-line text-[13px] leading-relaxed text-ink-2">
                    {resource.response}
                  </p>
                </blockquote>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

"use client";

import { useRouter } from "next/navigation";

import { Card, EmptyState, Notice } from "@/components/ui/primitives";
import { IconCheck, IconFlask } from "@/components/ui/icons";
import { useLiveEvents } from "@/components/use-live-events";
import { InProgressCard } from "@/components/app/laboratorio/in-progress-card";
import { ResultCard } from "@/components/app/laboratorio/result-card";
import type { PatientLabScreen } from "@/server/queries/laboratorio";

/**
 * Laboratorio del paciente (spec §7.10): banner de resultado nuevo, estudios
 * en proceso con su barra de etapas y resultados listos.
 *
 * Cuando el laboratorio publica algo, el evento `lab:ready` solo avisa de que
 * hubo un cambio; los datos se vuelven a pedir al servidor, que es quien
 * comprueba de quién es cada estudio.
 */
export function LabView({ data }: { data: PatientLabScreen }) {
  const router = useRouter();

  useLiveEvents((event) => {
    if (event.event.type === "lab:ready") router.refresh();
  });

  const vacio = data.inProgress.length === 0 && data.results.length === 0;

  return (
    <div className="space-y-5 px-5 pb-8 pt-4">
      {data.banner && (
        <Notice tone="success" icon={<IconCheck size={17} />}>
          {data.banner}
        </Notice>
      )}

      {vacio && (
        <Card>
          <EmptyState
            icon={<IconFlask size={22} />}
            title="Todavía no tienes estudios"
            description="Cuando agendes una toma de muestra o tu médico ordene un estudio, lo seguirás desde aquí."
          />
        </Card>
      )}

      {data.inProgress.length > 0 && (
        <section aria-labelledby="lab-en-proceso">
          <h2
            id="lab-en-proceso"
            className="sv-label mb-2.5 px-0.5 text-muted"
          >
            En proceso
          </h2>
          <ul role="list" aria-label="Estudios en proceso" className="space-y-3">
            {data.inProgress.map((study) => (
              <li key={study.id}>
                <InProgressCard study={study} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.results.length > 0 && (
        <section aria-labelledby="lab-resultados">
          <h2
            id="lab-resultados"
            className="sv-label mb-2.5 px-0.5 text-muted"
          >
            Resultados
          </h2>
          <ul
            role="list"
            aria-label="Resultados de laboratorio"
            className="space-y-3"
          >
            {data.results.map((study) => (
              <li key={study.id}>
                <ResultCard study={study} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

"use client";

import { BarChart } from "@/components/ui/charts";
import { Card, EmptyState } from "@/components/ui/primitives";
import { IconActivity } from "@/components/ui/icons";
import type { PsicoMoodTrend } from "@/server/queries/psicologia";

/**
 * Tendencia de ánimo de las últimas dos semanas (spec §8.2), lo que la
 * psicóloga mira antes de empezar la sesión.
 *
 * Las barras van en azul y solo el registro más reciente se resalta en el
 * naranja del área: con catorce barras naranjas no se distinguiría nada.
 *
 * No se escribe el valor encima de cada barra —caben catorce en 320 px y
 * "Muy bien" se encimaría—; la lectura día por día va en la descripción que
 * anuncia el lector de pantalla.
 */
export function MoodTrend({
  mood,
  patientFirstName,
}: {
  mood: PsicoMoodTrend;
  patientFirstName: string;
}) {
  return (
    <Card as="section" className="p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[15px] font-bold text-navy">Tendencia de ánimo</h3>
        <p className="text-[12px] text-muted">
          {mood.registeredDays} de {mood.totalDays} días registrados
        </p>
      </div>

      {mood.values.length === 0 ? (
        <EmptyState
          icon={<IconActivity size={22} />}
          title="Sin registros todavía"
          description={`${patientFirstName} aún no registra su ánimo en la app.`}
        />
      ) : (
        <>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-5 gap-y-1">
            <p className="text-[13px] text-ink-2">
              Hoy:{" "}
              <span className="font-bold text-navy">
                {mood.todayLevelLabel ?? "sin registro"}
              </span>
            </p>
            {mood.averageLabel && (
              <p className="text-[13px] text-ink-2">
                Promedio:{" "}
                <span className="font-bold text-navy">{mood.averageLabel}</span>
              </p>
            )}
          </div>

          <BarChart
            className="mt-2"
            values={mood.values}
            labels={mood.labels}
            description={mood.description}
            color="#A9C6EE"
            highlightColor="#B4540A"
          />
        </>
      )}
    </Card>
  );
}

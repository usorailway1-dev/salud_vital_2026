import { Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { IconActivity } from "@/components/ui/icons";
import { getEvolution } from "@/server/queries/home";
import { EvolutionTabs } from "@/components/app/home/evolution-tabs";

/** "Tu evolución": dolor, peso y bienestar de las últimas 6 semanas (§7.1). */
export async function Evolution({ patientId }: { patientId: string }) {
  const metrics = await getEvolution(patientId);

  return (
    <section className="px-5">
      <Card className="p-4">
        <CardTitle>Tu evolución</CardTitle>
        {metrics.length === 0 ? (
          <EmptyState
            icon={<IconActivity size={22} />}
            title="Aún no hay mediciones"
            description="Cuando tu equipo registre tu dolor, peso o bienestar, verás aquí tu avance semana a semana."
          />
        ) : (
          <EvolutionTabs metrics={metrics} />
        )}
      </Card>
    </section>
  );
}

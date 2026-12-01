import { LAB_STAGE_LABEL } from "@/lib/enums";
import { Notice } from "@/components/ui/primitives";
import { IconInfo } from "@/components/ui/icons";
import { AdminHeader, KpiCard } from "@/components/admin/page-header";
import { LabQueueView } from "@/components/admin/laboratorio/lab-queue-view";
import { canAdmin, requireAdminArea } from "@/server/queries/admin";
import { getLabQueue } from "@/server/queries/laboratorio";

export const dynamic = "force-dynamic";

/** Laboratorio (spec §9.7): cola por etapa, captura de valores y publicación. */
export default async function LaboratorioPage() {
  const user = await requireAdminArea("laboratorio");
  const canWrite = canAdmin(user, "admin:write", "laboratorio");
  const queue = await getLabQueue();

  return (
    <div className="space-y-6">
      <AdminHeader
        eyebrow="Panel administrativo"
        title="Laboratorio"
        description="Estudios por etapa: muestra, análisis, validación y listo. Aquí solo se ve paciente, folio, estudio y valores."
      />

      {!canWrite && (
        <Notice tone="info" icon={<IconInfo size={17} />}>
          Tienes acceso de solo lectura. El registro de muestras, la captura de
          valores y la publicación los realiza el personal de laboratorio.
        </Notice>
      )}

      <section
        aria-label="Estudios por etapa"
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <KpiCard
          label={LAB_STAGE_LABEL.SAMPLE}
          value={String(queue.counts.SAMPLE)}
          tone="orange"
          hint="Esperan toma de muestra"
        />
        <KpiCard
          label={LAB_STAGE_LABEL.ANALYSIS}
          value={String(queue.counts.ANALYSIS)}
          tone="blue"
          hint="En proceso en el laboratorio"
        />
        <KpiCard
          label={LAB_STAGE_LABEL.VALIDATION}
          value={String(queue.counts.VALIDATION)}
          tone="navy"
          hint="Listos para validar y publicar"
        />
        <KpiCard
          label={LAB_STAGE_LABEL.READY}
          value={String(queue.counts.READY)}
          tone="green"
          hint={`${queue.pendingToOpen} sin abrir por el paciente`}
        />
      </section>

      <Notice tone="info" icon={<IconInfo size={17} />}>
        El equipo también puede publicar resultados de forma automática con{" "}
        <code>POST /api/lab/results</code>, autenticado con la clave de API.
      </Notice>

      <LabQueueView queue={queue} canWrite={canWrite} />
    </div>
  );
}

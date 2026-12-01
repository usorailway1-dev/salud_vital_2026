import { requireProfessional } from "@/lib/auth";
import { Notice } from "@/components/ui/primitives";
import { IconShield } from "@/components/ui/icons";
import { InterconsultasView } from "@/components/pro/interconsultas-view";
import { getReferralsInbox, getReferralsSent } from "@/server/queries/pro";

export const dynamic = "force-dynamic";

/** Interconsultas: referencias recibidas y enviadas (spec §6.2, §8.1). */
export default async function InterconsultasPage() {
  const { user } = await requireProfessional();

  const [inbox, sent] = await Promise.all([
    getReferralsInbox(user),
    getReferralsSent(user),
  ]);

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <header>
        <h1 className="font-display text-[26px] font-bold leading-tight text-navy">
          Interconsultas
        </h1>
        <p className="text-[13px] text-muted">
          Referencias internas entre áreas. El acceso a la información
          compartida se activa solo cuando el paciente lo autoriza y es de solo
          lectura.
        </p>
      </header>

      <Notice tone="info" icon={<IconShield size={17} />}>
        Cada consulta a la información compartida queda registrada en la
        bitácora de accesos del paciente. Las notas de Psicología están
        protegidas y no forman parte de las referencias internas.
      </Notice>

      <InterconsultasView inbox={inbox} sent={sent} />
    </div>
  );
}

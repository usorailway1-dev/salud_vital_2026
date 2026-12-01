import { requirePatient } from "@/lib/auth";
import {
  Badge,
  Card,
  CardTitle,
  EmptyState,
  Notice,
} from "@/components/ui/primitives";
import {
  IconArrowRightLeft,
  IconBrain,
  IconEye,
  IconLock,
  IconShield,
} from "@/components/ui/icons";
import { AreaHeader } from "@/components/app/salud/area-header";
import { PrivacyNotice } from "@/components/app/salud/privacy-notice";
import { PrivacyReferralActions } from "@/components/app/salud/privacy-referral-actions";
import { getPrivacyOverview } from "@/server/queries/salud";

export const dynamic = "force-dynamic";

const STATUS_BADGE = {
  green: "green",
  orange: "orange",
  red: "red",
  neutral: "neutral",
} as const;

/** Privacidad (spec §7.4, §4.2, §13). */
export default async function PrivacidadPage() {
  const { patientId } = await requirePatient();
  const { consents, referrals, accessLogs } = await getPrivacyOverview(patientId);

  const activeReferrals = referrals.filter((r) =>
    ["AUTHORIZED", "ACCEPTED", "SCHEDULED", "AWAITING_PATIENT"].includes(
      r.status,
    ),
  );
  const pastReferrals = referrals.filter((r) => !activeReferrals.includes(r));

  return (
    <div className="pb-8">
      <AreaHeader
        title="Privacidad"
        subtitle="Tú decides qué se comparte y con quién"
      />

      <div className="space-y-4 px-5 pt-4">
        <Notice
          tone="info"
          title="Cómo protegemos tu información"
          icon={<IconShield size={17} />}
        >
          Cada área clínica guarda tu expediente por separado y solo ve lo suyo.
          Para que otra área consulte algo tuyo necesitamos tu autorización
          expresa: el acceso es de solo lectura, se limita a lo que apruebas,
          tiene fecha de vencimiento y queda registrado.
        </Notice>

        <Notice tone="warn" icon={<IconBrain size={17} />}>
          <strong className="font-bold">Psicología nunca se comparte.</strong>{" "}
          Tus notas de terapia, tus respuestas a las actividades y tus registros
          de ánimo no pueden incluirse en ninguna referencia interna, ni aunque
          tú quisieras autorizarlo: el sistema lo impide.
        </Notice>

        {/* ------------------------------------------- Referencias internas */}
        <section aria-labelledby="referencias" className="space-y-2.5">
          <CardTitle className="px-0.5">
            <span id="referencias">Referencias internas</span>
          </CardTitle>

          {referrals.length === 0 ? (
            <Card>
              <EmptyState
                icon={<IconArrowRightLeft size={22} />}
                title="No tienes referencias internas"
                description="Cuando un profesional necesite compartir algo de tu expediente con otra área, te pediremos autorización aquí."
              />
            </Card>
          ) : (
            <ul className="space-y-2.5">
              {[...activeReferrals, ...pastReferrals].map((referral) => (
                <li key={referral.id}>
                  <Card className="p-4">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-bold leading-snug text-navy">
                          {referral.title}
                        </p>
                        <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">
                          {referral.reason}
                        </p>
                      </div>
                      <Badge tone={STATUS_BADGE[referral.statusTone]}>
                        {referral.statusLabel}
                      </Badge>
                    </div>

                    {referral.items.length > 0 && (
                      <div className="mt-3">
                        <p className="sv-label text-muted">Se comparte</p>
                        <ul className="mt-1 flex flex-wrap gap-1.5">
                          {referral.items.map((item) => (
                            <li
                              key={item}
                              className="rounded-[8px] bg-ice px-2 py-1 text-[11.5px] font-semibold text-blue"
                            >
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <p className="mt-3 flex items-start gap-1.5 text-[12px] leading-relaxed text-ink-2">
                      <IconLock size={14} className="mt-px shrink-0 text-muted" />
                      {referral.vigencyLabel}
                    </p>

                    <PrivacyReferralActions
                      referralId={referral.id}
                      title={referral.title}
                      canRevoke={referral.canRevoke}
                      canAuthorize={referral.canAuthorize}
                    />
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* ------------------------------------------------ Consentimientos */}
        <section aria-labelledby="consentimientos" className="space-y-2.5">
          <CardTitle className="px-0.5">
            <span id="consentimientos">Consentimientos otorgados</span>
          </CardTitle>

          {consents.length === 0 ? (
            <Card>
              <EmptyState
                icon={<IconShield size={22} />}
                title="Sin consentimientos registrados"
                description="Aquí aparecerá cada autorización que nos otorgues, con la fecha en que la diste."
              />
            </Card>
          ) : (
            <Card>
              <ul className="divide-y divide-line">
                {consents.map((consent) => (
                  <li
                    key={consent.id}
                    className="flex items-start gap-3 px-4 py-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-semibold text-navy">
                        {consent.title}
                      </p>
                      <p className="truncate text-[12px] text-muted">
                        {consent.description}
                      </p>
                      <p className="mt-0.5 text-[12px] text-muted">
                        {consent.grantedLabel}
                      </p>
                    </div>
                    <Badge tone={consent.active ? "green" : "neutral"}>
                      {consent.active ? "Vigente" : "Revocado"}
                    </Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </section>

        {/* -------------------------------------------- Bitácora de accesos */}
        <section aria-labelledby="accesos" className="space-y-2.5">
          <CardTitle className="px-0.5">
            <span id="accesos">Quién ha visto tu información</span>
          </CardTitle>
          <p className="px-0.5 text-[12.5px] leading-relaxed text-muted">
            Registramos cada consulta a la información que compartiste por una
            referencia interna, como lo exige la NOM-024-SSA3-2012.
          </p>

          {accessLogs.length === 0 ? (
            <Card>
              <EmptyState
                icon={<IconEye size={22} />}
                title="Nadie ha consultado tu información compartida"
                description="En cuanto un profesional abra algo que compartiste por una referencia, verás aquí quién fue, qué revisó y cuándo."
              />
            </Card>
          ) : (
            <Card>
              <ul className="divide-y divide-line">
                {accessLogs.map((log) => (
                  <li key={log.id} className="px-4 py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-navy">
                          {log.actorName}
                        </p>
                        <p className="text-[12px] text-muted">{log.actorRole}</p>
                      </div>
                      <p className="shrink-0 text-[12px] tabular-nums text-muted">
                        {log.whenLabel}
                      </p>
                    </div>
                    <p className="mt-1 text-[12.5px] text-ink-2">
                      Consultó: {log.what}
                    </p>
                    {log.viaLabel && (
                      <p className="mt-0.5 text-[12px] text-muted">
                        {log.viaLabel}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </section>

        <PrivacyNotice />

        <p className="text-center text-[11.5px] leading-relaxed text-muted">
          ¿Dudas sobre tus datos? Escribe a privacidad@saludvital.mx. Desde{" "}
          <span className="font-semibold">Perfil</span> puedes exportarlos o
          solicitar su cancelación.
        </p>
      </div>
    </div>
  );
}

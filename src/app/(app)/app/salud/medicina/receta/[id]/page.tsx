import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { requirePatient } from "@/lib/auth";
import { Badge, Card, Notice } from "@/components/ui/primitives";
import { IconAlert, IconPill, IconShield } from "@/components/ui/icons";
import { AreaHeader } from "@/components/app/salud/area-header";
import { DownloadButton } from "@/components/app/salud/download-button";
import { getPrescriptionDetail } from "@/server/queries/salud";

export const dynamic = "force-dynamic";

/** Visor de receta (spec §7.8, §13). */
export default async function RecetaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { patientId } = await requirePatient();

  // La consulta filtra por paciente: una receta ajena simplemente no existe.
  const receta = await getPrescriptionDetail(patientId, id);
  if (!receta) notFound();

  return (
    <div className="pb-8">
      <AreaHeader
        title="Receta médica"
        subtitle={receta.folio}
        backHref="/app/salud/medicina"
        backLabel="Volver a Medicina y especialidades"
      />

      <div className="space-y-4 px-5 pt-4">
        <Card className="overflow-hidden">
          {/* Membrete (spec §13: nombre del médico, cédula e institución). */}
          <div className="flex items-start gap-3 border-b border-line bg-table-head px-4 py-4">
            <Image
              src="/brand/logo.svg"
              alt="Salud Vital, Unidad de atención médica"
              width={150}
              height={34}
              priority
              className="h-[34px] w-auto"
            />
            <div className="ml-auto text-right">
              <p className="sv-label text-muted">Folio</p>
              <p className="text-[13px] font-bold tabular-nums text-navy">
                {receta.folio}
              </p>
            </div>
          </div>

          <div className="border-b border-line px-4 py-4">
            <p className="font-display text-[16px] font-bold leading-tight text-navy">
              {receta.professionalName}
            </p>
            <p className="text-[12.5px] text-muted">{receta.specialtyLabel}</p>
            <p className="mt-1 text-[12px] text-muted">
              Cédula profesional {receta.cedula}
            </p>
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-b border-line px-4 py-4">
            <div className="col-span-2">
              <dt className="sv-label text-muted">Paciente</dt>
              <dd className="text-[13.5px] font-semibold text-navy">
                {receta.patientName} · {receta.patientFolio}
              </dd>
            </div>
            <div>
              <dt className="sv-label text-muted">Fecha de emisión</dt>
              <dd className="text-[13px] text-ink-2">{receta.issuedLabel}</dd>
            </div>
            <div>
              <dt className="sv-label text-muted">Vigente hasta</dt>
              <dd className="text-[13px] text-ink-2">
                {receta.validUntilLabel}
              </dd>
            </div>
          </dl>

          <div className="px-4 py-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[15px] font-bold text-navy">Medicamentos</h2>
              <Badge tone={receta.expired ? "neutral" : "green"}>
                {receta.expired ? "Vencida" : "Vigente"}
              </Badge>
            </div>

            {receta.items.length === 0 ? (
              <p className="mt-2 text-[13px] text-muted">
                Esta receta no tiene medicamentos capturados.
              </p>
            ) : (
              <ol className="mt-3 space-y-3">
                {receta.items.map((item, index) => (
                  <li key={`${item.drug}-${index}`} className="flex gap-3">
                    <span
                      className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ice text-[12px] font-bold text-blue"
                      aria-hidden="true"
                    >
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-semibold text-navy">
                        {item.drug}
                      </p>
                      <p className="text-[12.5px] leading-relaxed text-ink-2">
                        {[item.dose, item.frequency, item.duration]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {item.notes && (
                        <p className="mt-0.5 text-[12px] text-muted">
                          {item.notes}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {receta.indications && (
            <div className="border-t border-line px-4 py-4">
              <h2 className="text-[15px] font-bold text-navy">Indicaciones</h2>
              <p className="mt-1.5 whitespace-pre-line text-[13px] leading-relaxed text-ink-2">
                {receta.indications}
              </p>
            </div>
          )}

          {/* Firma interna verificable: hash + sello de tiempo (spec §13). */}
          <div className="flex items-start gap-2.5 border-t border-line bg-green-bg px-4 py-3.5 text-green">
            <IconShield size={18} className="mt-px shrink-0" />
            <div className="min-w-0">
              <p className="text-[13px] font-bold">
                Firma electrónica verificada
              </p>
              <p className="break-all text-[11.5px] leading-relaxed opacity-90">
                Sello interno {receta.signatureHash.slice(0, 32)}
              </p>
            </div>
          </div>
        </Card>

        {receta.expired && (
          <Notice tone="warn" icon={<IconAlert size={17} />}>
            Esta receta ya venció. Agenda una consulta si necesitas que te la
            renueven.
          </Notice>
        )}

        <div className="flex gap-2">
          <DownloadButton
            url={`/api/documentos?tipo=receta&id=${receta.id}`}
            filename={`receta-${receta.patientFolio}.pdf`}
            label="la receta"
            variant="button"
            className="flex-1"
          />
          {!receta.expired && (
            <Link
              href={`/app/farmacia?receta=${receta.id}`}
              className="sv-btn sv-btn-secondary flex-1"
            >
              <IconPill size={17} />
              Surtir en farmacia
            </Link>
          )}
        </div>

        <p className="text-center text-[11.5px] leading-relaxed text-muted">
          Los medicamentos controlados no se incluyen en la receta digital;
          pídelos impresos en la consulta.
        </p>
      </div>
    </div>
  );
}

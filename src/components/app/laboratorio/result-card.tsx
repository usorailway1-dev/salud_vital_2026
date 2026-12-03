"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { cn } from "@/lib/cn";
import { Badge, Card } from "@/components/ui/primitives";
import { IconChevronDown, IconFile, IconFlask } from "@/components/ui/icons";
import { DownloadButton } from "@/components/app/salud/download-button";
import { LAB_FLAG_TONE } from "@/lib/lab-flag";
import { markLabStudySeen } from "@/server/actions/laboratorio";
import type { LabResultStudy } from "@/server/queries/laboratorio";

/**
 * Resultado listo: badge NUEVO, "Ver resumen" con los valores y su bandera, y
 * la descarga del PDF (spec §7.10).
 *
 * Desplegar el resumen marca el estudio como visto, igual que descargarlo: en
 * cuanto el paciente ve los valores, el aviso ya cumplió su función y el
 * badge sobra (spec §6.5).
 */
export function ResultCard({ study }: { study: LabResultStudy }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // El badge se apaga al abrir, sin esperar a que el servidor conteste.
  const [isNew, setIsNew] = useState(study.isNew);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && isNew) {
      setIsNew(false);
      void markLabStudySeen(study.id).then(() => router.refresh());
    }
  };

  // El servidor marca el estudio como visto al servir cualquier descarga; esto
  // solo adelanta el apagado del badge para que no parezca que no pasó nada.
  const alDescargar = () => setIsNew(false);

  const tieneArchivos = study.documents.length > 0;

  return (
    <Card as="article" className="p-4">
      <div className="flex items-center gap-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-green-bg text-green"
          aria-hidden="true"
        >
          <IconFlask size={19} />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[14.5px] font-bold leading-tight text-navy">
              {study.name}
            </h3>
            {isNew && <Badge tone="green">NUEVO</Badge>}
          </div>
          <p className="mt-0.5 text-[12px] text-muted">
            Validado {study.dateLabel}
          </p>
        </div>

        <DownloadButton
          url={study.downloadUrl}
          filename={study.downloadName}
          // Cuando el laboratorio adjuntó su informe hay dos PDF distintos, y
          // decir "el resultado" a los dos deja al lector de pantalla sin
          // manera de distinguirlos.
          label={
            tieneArchivos
              ? `el resumen de ${study.name}`
              : `el resultado de ${study.name}`
          }
          onDownloaded={alDescargar}
        />
      </div>

      {tieneArchivos && (
        <section className="mt-3">
          <h4 className="sv-label mb-1.5 text-muted">Del laboratorio</h4>
          <ul
            role="list"
            aria-label={`Documentos de ${study.name}`}
            className="space-y-2"
          >
            {study.documents.map((doc) => (
              <li
                key={doc.id}
                className="flex items-center gap-2.5 rounded-[14px] border border-line bg-bg px-3 py-2.5"
              >
                <span
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]",
                    doc.isImage ? "bg-ice text-blue" : "bg-green-bg text-green",
                  )}
                  aria-hidden="true"
                >
                  <IconFile size={17} />
                </span>
                <div className="min-w-0 flex-1">
                  {/*
                    Dos líneas en vez de recortar: "Informe de Química
                    sanguínea 24 elementos" y "Informe de Química sanguínea
                    ampliada" se ven idénticos cortados, y el paciente no
                    tendría cómo distinguirlos.
                  */}
                  <p className="line-clamp-2 text-[13.5px] font-semibold text-navy">
                    {doc.title}
                  </p>
                  <p className="text-[11.5px] text-muted">
                    {doc.kindLabel} · {doc.sizeLabel}
                  </p>
                </div>
                <DownloadButton
                  url={doc.downloadUrl}
                  filename={doc.downloadName}
                  label={doc.title}
                  onDownloaded={alDescargar}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="sv-press mt-3 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-[12px] border border-line-2 bg-white text-[13px] font-semibold text-navy"
      >
        {open ? "Ocultar resumen" : "Ver resumen"}
        <IconChevronDown
          size={16}
          className={cn("transition-transform", open && "rotate-180")}
        />
      </button>

      {open && (
        <div className="animate-[var(--animate-enter)]">
          {study.values.length === 0 ? (
            <p className="mt-3 text-[12.5px] text-muted">
              Este estudio no trae valores desglosados. Descarga el PDF para
              verlo completo.
            </p>
          ) : (
            <>
              <table className="mt-3 w-full">
                <caption className="sr-only">
                  Valores de {study.name} con su rango de referencia
                </caption>
                <thead>
                  <tr className="border-b border-line">
                    <th scope="col" className="sv-label py-1.5 text-left text-muted">
                      Analito
                    </th>
                    <th scope="col" className="sv-label py-1.5 text-right text-muted">
                      Valor
                    </th>
                    <th scope="col" className="sv-label py-1.5 text-right text-muted">
                      Referencia
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {study.values.map((row) => (
                    <tr key={row.analyte} className="border-b border-line last:border-0">
                      <td className="py-2 text-[13px] font-semibold text-navy">
                        {row.analyte}
                      </td>
                      <td className="py-2 text-right">
                        <span className="text-[13px] font-bold tabular-nums text-navy">
                          {row.value}
                          {row.unit && (
                            <span className="ml-1 text-[11px] font-semibold text-muted">
                              {row.unit}
                            </span>
                          )}
                        </span>
                        <Badge
                          tone={LAB_FLAG_TONE[row.flag]}
                          className="ml-2 align-middle"
                        >
                          {row.flagLabel}
                        </Badge>
                      </td>
                      <td className="py-2 text-right text-[12px] tabular-nums text-muted">
                        {row.refRange || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <p className="mt-3 rounded-[12px] bg-ice px-3.5 py-2.5 text-[12.5px] leading-relaxed text-navy">
                Tu médico revisará estos valores en tu próxima consulta.
              </p>
            </>
          )}
        </div>
      )}
    </Card>
  );
}

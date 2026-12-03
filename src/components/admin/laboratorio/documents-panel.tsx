"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";

import { cn } from "@/lib/cn";
import { fileSize } from "@/lib/format";
import {
  LAB_DOCUMENT_ACCEPT,
  MAX_LAB_DOCUMENTS,
  patientCanSeeLabDocument,
} from "@/lib/lab-documents";
import type { LabStage } from "@/lib/enums";
import { Checkbox, SubmitButton } from "@/components/ui/controls";
import { Spinner } from "@/components/ui/primitives";
import { ConfirmSheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { IconFile, IconTrash, IconUpload } from "@/components/ui/icons";
import {
  deleteLabDocument,
  setLabDocumentVisibility,
  uploadLabDocuments,
} from "@/server/actions/laboratorio";
import type { LabDocumentAdminRow } from "@/server/queries/laboratorio";

/**
 * Archivos del estudio dentro de la tarjeta de la cola (spec §9.6).
 *
 * El laboratorio adjunta aquí el informe que sale del analizador. Mientras el
 * estudio no esté validado el paciente no ve nada, así que subir un borrador
 * en "En análisis" es seguro; la leyenda lo dice en la propia pantalla para
 * que nadie tenga que acordarse de la regla.
 */
export function DocumentsPanel({
  studyId,
  studyName,
  patientName,
  stage,
  documents,
  canWrite,
}: {
  studyId: string;
  studyName: string;
  patientName: string;
  stage: LabStage;
  documents: LabDocumentAdminRow[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [visible, setVisible] = useState(true);
  const [dragging, setDragging] = useState(false);
  // Plegado por defecto: la cola trae decenas de estudios y una zona de
  // arrastre abierta en cada tarjeta la vuelve imposible de recorrer.
  const [abierto, setAbierto] = useState(false);
  const [pending, startTransition] = useTransition();

  const lleno = documents.length >= MAX_LAB_DOCUMENTS;

  const agregar = (incoming: FileList | null) => {
    if (!incoming) return;
    setFiles((current) => [...current, ...Array.from(incoming)]);
  };

  const enviar = (event: React.FormEvent) => {
    event.preventDefault();
    if (files.length === 0) {
      toast.error("Elige al menos un archivo.");
      return;
    }

    const data = new FormData();
    data.set("studyId", studyId);
    data.set("visibleToPatient", String(visible));
    for (const file of files) data.append("files", file);

    startTransition(async () => {
      const result = await uploadLabDocuments(data);
      if (result.ok) {
        setFiles([]);
        setAbierto(false);
        if (inputRef.current) inputRef.current.value = "";
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <section className="mt-3.5 border-t border-line pt-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-[13.5px] font-bold text-navy">
          Archivos del estudio
        </h4>
        <p className="text-[12px] text-muted">
          {documents.length === 0
            ? "Ninguno adjunto"
            : `${documents.length} de ${MAX_LAB_DOCUMENTS}`}
        </p>
      </div>

      {documents.length > 0 && (
        <ul role="list" aria-label={`Archivos de ${studyName}`} className="mt-2.5 space-y-2">
          {documents.map((doc) => (
            <DocumentRow
              key={doc.id}
              doc={doc}
              stage={stage}
              studyName={studyName}
              patientName={patientName}
              canWrite={canWrite}
            />
          ))}
        </ul>
      )}

      {canWrite && !abierto && (
        <button
          type="button"
          onClick={() => setAbierto(true)}
          disabled={lleno}
          aria-expanded={false}
          className="sv-btn sv-btn-secondary mt-2.5 h-11 min-h-11 px-4 text-[13px]"
        >
          <IconUpload size={16} />
          {lleno
            ? `Máximo de ${MAX_LAB_DOCUMENTS} archivos`
            : documents.length === 0
              ? "Adjuntar informe"
              : "Adjuntar otro archivo"}
        </button>
      )}

      {canWrite && abierto && (
        <form onSubmit={enviar} className="mt-3 space-y-3">
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              if (!lleno) agregar(event.dataTransfer.files);
            }}
            className={cn(
              "rounded-[14px] border-2 border-dashed p-4 text-center transition-colors",
              dragging ? "border-blue bg-ice" : "border-line-2 bg-bg",
              lleno && "opacity-60",
            )}
          >
            <span
              className="mx-auto mb-1.5 flex h-9 w-9 items-center justify-center rounded-full bg-white text-blue"
              aria-hidden="true"
            >
              <IconUpload size={17} />
            </span>
            <p className="text-[13px] font-semibold text-navy">
              {lleno
                ? "Este estudio ya llegó al máximo de archivos"
                : "Arrastra el informe del laboratorio"}
            </p>
            <p className="mt-0.5 text-[11.5px] text-muted">
              PDF, JPG, PNG o WebP de hasta 15 MB
            </p>
            <label
              htmlFor={inputId}
              className={cn(
                "sv-btn sv-btn-secondary mt-2.5 inline-flex h-10 min-h-10 cursor-pointer px-3.5 text-[12.5px]",
                lleno && "pointer-events-none",
              )}
            >
              Elegir archivos
            </label>
            <input
              id={inputId}
              ref={inputRef}
              type="file"
              multiple
              disabled={lleno}
              accept={LAB_DOCUMENT_ACCEPT}
              onChange={(event) => agregar(event.target.files)}
              className="sr-only"
            />
          </div>

          {files.length > 0 && (
            <ul role="list" aria-label="Archivos por adjuntar" className="space-y-1.5">
              {files.map((file, index) => (
                <li
                  key={`${file.name}-${index}`}
                  className="flex items-center gap-2 rounded-[12px] border border-line bg-white px-3 py-2"
                >
                  <span className="text-muted" aria-hidden="true">
                    <IconFile size={16} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[12.5px] text-navy">
                    {file.name}
                  </span>
                  <span className="shrink-0 text-[11.5px] tabular-nums text-muted">
                    {fileSize(file.size)}
                  </span>
                  <button
                    type="button"
                    aria-label={`Quitar ${file.name} de la lista`}
                    onClick={() =>
                      setFiles((current) => current.filter((_, i) => i !== index))
                    }
                    className="sv-press shrink-0 rounded-full p-1.5 text-red"
                  >
                    <IconTrash size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <Checkbox
            checked={visible}
            onChange={setVisible}
            label="Visible para el paciente"
            description={
              stage === "READY"
                ? "Aparecerá en su app en cuanto lo subas."
                : "Aparecerá en su app cuando valides y publiques el estudio."
            }
          />

          <div className="flex flex-wrap gap-2">
            <SubmitButton pending={pending} pendingLabel="Subiendo…">
              Adjuntar al estudio
            </SubmitButton>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setAbierto(false);
                setFiles([]);
                if (inputRef.current) inputRef.current.value = "";
              }}
              className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function DocumentRow({
  doc,
  stage,
  studyName,
  patientName,
  canWrite,
}: {
  doc: LabDocumentAdminRow;
  stage: LabStage;
  studyName: string;
  patientName: string;
  canWrite: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  // Lo que de verdad ve el paciente: la casilla sola no basta si el estudio
  // todavía no se publicó.
  const loVeElPaciente = patientCanSeeLabDocument({
    stage,
    visibleToPatient: doc.visibleToPatient,
  });

  const alternar = () =>
    startTransition(async () => {
      const result = await setLabDocumentVisibility({
        documentId: doc.id,
        visible: !doc.visibleToPatient,
      });
      if (result.ok) {
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });

  const borrar = () =>
    startTransition(async () => {
      const result = await deleteLabDocument(doc.id);
      if (result.ok) {
        setConfirming(false);
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });

  return (
    <li className="rounded-[14px] border border-line bg-white p-3">
      <div className="flex items-start gap-2.5">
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
          <p className="truncate text-[13px] font-bold text-navy">{doc.title}</p>
          <p className="mt-0.5 text-[11.5px] text-muted">
            {doc.kindLabel} · {doc.sizeLabel} · {doc.uploadedByName} ·{" "}
            {doc.uploadedLabel}
          </p>
        </div>

        {/*
          Solo para laboratorio. Dirección entra a esta pantalla de lectura,
          pero el contenido de un informe es clínico y `/api/documentos` se lo
          niega (spec §4.2 regla 7): dibujar el enlace sería ofrecerle algo que
          termina en un 403.
        */}
        {canWrite && (
          <a
            href={doc.downloadUrl}
            target="_blank"
            rel="noreferrer"
            className="sv-press shrink-0 rounded-full border border-line-2 px-3 py-1.5 text-[12px] font-semibold text-navy"
          >
            Abrir
          </a>
        )}
      </div>

      {canWrite && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={alternar}
            disabled={pending}
            aria-pressed={doc.visibleToPatient}
            className={cn(
              "sv-badge sv-press",
              loVeElPaciente
                ? "bg-green-bg text-green"
                : doc.visibleToPatient
                  ? "bg-ice text-blue"
                  : "bg-bg-2 text-muted",
            )}
          >
            {pending && <Spinner size={11} />}
            {loVeElPaciente
              ? "Visible para el paciente"
              : doc.visibleToPatient
                ? "Visible al publicar"
                : "Solo laboratorio"}
          </button>

          <button
            type="button"
            onClick={() => setConfirming(true)}
            disabled={pending}
            className="sv-press flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[12px] font-semibold text-red"
          >
            <IconTrash size={13} />
            Quitar
          </button>
        </div>
      )}

      <ConfirmSheet
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Quitar el archivo"
        tone="danger"
        confirmLabel="Quitar"
        cancelLabel="Conservarlo"
        pending={pending}
        onConfirm={borrar}
        body={
          <>
            <p>
              Se eliminará “{doc.title}” de {studyName}, de {patientName}. No se
              puede deshacer.
            </p>
            {/*
              El aviso mira la etapa, no la casilla: si el archivo estuvo
              visible y después se marcó como interno, el paciente ya pudo
              descargarlo y ocultarlo ahora no deshace nada. No guardamos
              "estuvo visible alguna vez", así que avisamos de más antes que
              de menos.
            */}
            {stage === "READY" && (
              <p className="mt-2">
                Este estudio ya está publicado: el paciente pudo haberlo abierto
                o descargado.
              </p>
            )}
          </>
        }
      />
    </li>
  );
}

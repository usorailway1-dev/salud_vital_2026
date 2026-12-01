"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";

import { cn } from "@/lib/cn";
import { shortDate } from "@/lib/format";
import { DOCUMENT_KIND_LABEL, type DocumentKind } from "@/lib/enums";
import { Checkbox, Field, SubmitButton } from "@/components/ui/controls";
import { Card, EmptyState, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconFile, IconTrash, IconUpload } from "@/components/ui/icons";
import { setDocumentVisibility, uploadDocuments } from "@/server/actions/clinical";
import type { DocumentDTO } from "@/server/queries/pro";

/** Tipos que el profesional puede subir a mano (los PDF emitidos se crean solos). */
const UPLOAD_KINDS: DocumentKind[] = [
  "CLINICAL_DOC",
  "PHOTO",
  "CONSENT",
  "IMAGING",
  "LAB_REPORT",
];

/** Documentos y fotos del expediente (spec §8.2). */
export function TabDocuments({
  patientId,
  documents,
}: {
  patientId: string;
  documents: DocumentDTO[];
}) {
  const router = useRouter();
  const toast = useToast();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [kind, setKind] = useState<DocumentKind>("CLINICAL_DOC");
  const [title, setTitle] = useState("");
  const [visible, setVisible] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [pending, startTransition] = useTransition();

  const previews = useMemo(
    () =>
      files.map((file) => ({
        name: file.name,
        size: file.size,
        isImage: file.type.startsWith("image/"),
        url: file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
      })),
    [files],
  );

  // Liberamos las URL temporales de la vista previa.
  useEffect(() => {
    return () => {
      for (const preview of previews) {
        if (preview.url) URL.revokeObjectURL(preview.url);
      }
    };
  }, [previews]);

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    setFiles((current) => [...current, ...Array.from(incoming)]);
  };

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (files.length === 0) {
      toast.error("Elige al menos un archivo.");
      return;
    }
    const data = new FormData();
    data.set("patientId", patientId);
    data.set("kind", kind);
    data.set("visibleToPatient", String(visible));
    data.set("title", title);
    for (const file of files) data.append("files", file);

    startTransition(async () => {
      const result = await uploadDocuments(data);
      if (result.ok) {
        setFiles([]);
        setTitle("");
        if (inputRef.current) inputRef.current.value = "";
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <div className="space-y-5">
      <Card as="section" className="p-4">
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <h3 className="text-[15px] font-bold text-navy">
              Subir documento o foto
            </h3>
            <p className="text-[12.5px] text-muted">
              Arrastra uno o varios archivos, o selecciónalos. Se aceptan JPG,
              PNG, PDF y MP4 de hasta 15 MB.
            </p>
          </div>

          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              addFiles(event.dataTransfer.files);
            }}
            className={cn(
              "rounded-[16px] border-2 border-dashed p-5 text-center transition-colors",
              dragging ? "border-blue bg-ice" : "border-line-2 bg-bg",
            )}
          >
            <span
              className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-white text-blue"
              aria-hidden="true"
            >
              <IconUpload size={20} />
            </span>
            <p className="text-[13.5px] font-semibold text-navy">
              Arrastra tus archivos aquí
            </p>
            <label
              htmlFor={inputId}
              className="sv-btn sv-btn-secondary mt-3 inline-flex h-11 min-h-11 cursor-pointer px-4 text-[13px]"
            >
              Elegir archivos
            </label>
            <input
              id={inputId}
              ref={inputRef}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,application/pdf,video/mp4,video/webm"
              onChange={(event) => addFiles(event.target.files)}
              className="sr-only"
            />
          </div>

          {previews.length > 0 && (
            <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4" role="list">
              {previews.map((preview, index) => (
                <li
                  key={`${preview.name}-${index}`}
                  className="relative overflow-hidden rounded-[14px] border border-line bg-white"
                >
                  {preview.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={preview.url}
                      alt={`Vista previa de ${preview.name}`}
                      className="h-24 w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-24 items-center justify-center bg-bg text-muted">
                      <IconFile size={24} />
                    </div>
                  )}
                  <p className="truncate px-2 py-1.5 text-[11.5px] text-ink-2">
                    {preview.name}
                  </p>
                  <button
                    type="button"
                    aria-label={`Quitar ${preview.name}`}
                    onClick={() =>
                      setFiles((current) =>
                        current.filter((_, i) => i !== index),
                      )
                    }
                    className="sv-press absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-red shadow-sm"
                  >
                    <IconTrash size={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Tipo de documento">
              <select
                className="sv-input"
                value={kind}
                onChange={(event) => setKind(event.target.value as DocumentKind)}
              >
                {UPLOAD_KINDS.map((option) => (
                  <option key={option} value={option}>
                    {DOCUMENT_KIND_LABEL[option]}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Título"
              hint="Si subes varios archivos se usa el nombre de cada uno."
            >
              <input
                type="text"
                className="sv-input"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Valoración postural"
              />
            </Field>
          </div>

          <Checkbox
            checked={visible}
            onChange={setVisible}
            label="Visible para el paciente en su app"
            description="Si lo desactivas, el documento queda solo para el equipo clínico."
          />

          <SubmitButton pending={pending} pendingLabel="Subiendo…">
            Agregar al expediente
          </SubmitButton>
        </form>
      </Card>

      <section aria-labelledby="documentos-expediente" className="space-y-3">
        <h3
          id="documentos-expediente"
          className="text-[15px] font-bold text-navy"
        >
          Documentos del expediente
        </h3>

        {documents.length === 0 ? (
          <Card>
            <EmptyState
              icon={<IconFile size={22} />}
              title="Sin documentos"
              description="Sube la valoración, las fotografías clínicas o el consentimiento informado."
            />
          </Card>
        ) : (
          <ul
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"
            role="list"
          >
            {documents.map((doc) => (
              <DocumentCard key={doc.id} doc={doc} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function DocumentCard({ doc }: { doc: DocumentDTO }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  const toggle = () => {
    startTransition(async () => {
      const result = await setDocumentVisibility(doc.id, !doc.visibleToPatient);
      if (result.ok) {
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <li className="sv-card overflow-hidden">
      {doc.isImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={doc.url}
          alt={doc.title}
          className="h-32 w-full object-cover"
        />
      ) : (
        <div className="flex h-32 items-center justify-center bg-bg text-muted">
          <IconFile size={28} />
        </div>
      )}
      <div className="space-y-1.5 p-3.5">
        <span className="sv-badge bg-ice text-blue">{doc.kindLabel}</span>
        <p className="truncate text-[13.5px] font-bold text-navy">{doc.title}</p>
        <p className="text-[11.5px] text-muted">
          {shortDate(new Date(doc.issuedAt))}
        </p>
        <div className="flex items-center justify-between gap-2 pt-1">
          <a
            href={doc.url}
            target="_blank"
            rel="noreferrer"
            className="text-[12.5px] font-semibold text-blue hover:underline"
          >
            Abrir
          </a>
          <button
            type="button"
            onClick={toggle}
            disabled={pending}
            aria-pressed={doc.visibleToPatient}
            className={cn(
              "sv-badge sv-press",
              doc.visibleToPatient
                ? "bg-green-bg text-green"
                : "bg-bg-2 text-muted",
            )}
          >
            {pending && <Spinner size={11} />}
            {doc.visibleToPatient
              ? "Visible para el paciente"
              : "Solo equipo clínico"}
          </button>
        </div>
      </div>
    </li>
  );
}

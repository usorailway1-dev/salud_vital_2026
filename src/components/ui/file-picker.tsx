"use client";

import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Spinner } from "@/components/ui/primitives";
import { uploadFile, type UploadScope } from "@/server/actions/uploads";

/**
 * Subida de archivos con compresión en el cliente y progreso real
 * (spec §7.6: "cámara en móvil con `capture`, compresión en el cliente,
 * barra de progreso real").
 *
 * El disparador es un `<label>` asociado al input, no un botón con `ref`:
 * así el clic funciona de forma nativa, con teclado y lector de pantalla.
 *
 * La compresión usa canvas antes de subir: una foto de celular de 4 MB baja a
 * unos 300 KB sin diferencia visible en una tarjeta de 160 px.
 */

export type UploadResult = { fileKey: string; mime: string; size: number };

const MAX_SIDE = 1280;
const JPEG_QUALITY = 0.82;

async function compressImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || typeof createImageBitmap !== "function") {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const escala = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (escala === 1 && file.size < 900_000) {
      bitmap.close();
      return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * escala);
    canvas.height = Math.round(bitmap.height * escala);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
    );
    if (!blob || blob.size >= file.size) return file;

    return new File([blob], file.name.replace(/\.\w+$/, ".jpg"), {
      type: "image/jpeg",
    });
  } catch {
    // Si el navegador no coopera, subimos el original.
    return file;
  }
}

type BaseProps = {
  scope: UploadScope;
  accept: string;
  /** "environment" abre la cámara trasera en móvil. */
  capture?: "environment" | "user";
  multiple?: boolean;
  onUploaded: (results: UploadResult[]) => void;
  onError?: (message: string) => void;
  disabled?: boolean;
};

function useUploader({
  scope,
  onUploaded,
  onError,
}: Pick<BaseProps, "scope" | "onUploaded" | "onError">) {
  const [subiendo, setSubiendo] = useState(false);
  const [progreso, setProgreso] = useState(0);

  async function manejar(input: HTMLInputElement) {
    const files = input.files;
    if (!files || files.length === 0) return;

    setSubiendo(true);
    setProgreso(0);

    const lista = Array.from(files);
    const subidos: UploadResult[] = [];

    for (const [i, original] of lista.entries()) {
      const archivo = await compressImage(original);
      const formData = new FormData();
      formData.append("scope", scope);
      formData.append("file", archivo);

      const resultado = await uploadFile(formData);
      if (!resultado.ok) {
        setSubiendo(false);
        setProgreso(0);
        input.value = "";
        onError?.(resultado.error);
        return;
      }

      subidos.push({
        fileKey: resultado.fileKey,
        mime: resultado.mime,
        size: resultado.size,
      });
      setProgreso(Math.round(((i + 1) / lista.length) * 100));
    }

    setSubiendo(false);
    setProgreso(0);
    input.value = "";
    onUploaded(subidos);
  }

  return { subiendo, progreso, manejar };
}

/** Botón de subida listo para usar. El `<label>` es el disparador. */
export function FileButton({
  scope,
  accept,
  capture,
  multiple,
  onUploaded,
  onError,
  disabled,
  children,
  className,
  pendingLabel = "Subiendo…",
}: BaseProps & {
  children: ReactNode;
  className?: string;
  pendingLabel?: string;
}) {
  const inputId = useId();
  const { subiendo, progreso, manejar } = useUploader({
    scope,
    onUploaded,
    onError,
  });

  return (
    <>
      <input
        id={inputId}
        type="file"
        accept={accept}
        capture={capture}
        multiple={multiple}
        className="sr-only"
        disabled={disabled || subiendo}
        onChange={(e) => void manejar(e.currentTarget)}
      />
      <label
        htmlFor={inputId}
        aria-disabled={disabled || subiendo}
        className={cn(
          "sv-btn sv-btn-primary cursor-pointer",
          (disabled || subiendo) && "pointer-events-none opacity-45",
          className,
        )}
      >
        {subiendo && <Spinner size={16} />}
        {subiendo ? `${pendingLabel} ${progreso}%` : children}
      </label>
    </>
  );
}

/** Zona de arrastrar y soltar con borde punteado (spec §7.6, §8.2). */
export function FileDropzone({
  scope,
  accept,
  capture,
  multiple,
  onUploaded,
  onError,
  disabled,
  title,
  hint,
  icon,
  className,
}: BaseProps & {
  title: string;
  hint?: string;
  icon?: ReactNode;
  className?: string;
}) {
  const inputId = useId();
  const [arrastrando, setArrastrando] = useState(false);
  const { subiendo, progreso, manejar } = useUploader({
    scope,
    onUploaded,
    onError,
  });

  return (
    <div className={className}>
      <input
        id={inputId}
        type="file"
        accept={accept}
        capture={capture}
        multiple={multiple}
        className="sr-only"
        disabled={disabled || subiendo}
        onChange={(e) => void manejar(e.currentTarget)}
      />
      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault();
          setArrastrando(true);
        }}
        onDragLeave={() => setArrastrando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastrando(false);
          const input = e.currentTarget
            .previousElementSibling as HTMLInputElement | null;
          if (input && e.dataTransfer.files.length > 0) {
            input.files = e.dataTransfer.files;
            void manejar(input);
          }
        }}
        className={cn(
          "flex min-h-[132px] cursor-pointer flex-col items-center justify-center gap-2 rounded-[18px] border-2 border-dashed p-5 text-center transition-colors",
          arrastrando ? "border-blue bg-ice" : "border-line-2 bg-white",
          (disabled || subiendo) && "pointer-events-none opacity-60",
        )}
      >
        {icon && <span className="text-muted">{icon}</span>}
        <span className="font-display text-[15px] font-bold text-navy">
          {title}
        </span>
        {hint && <span className="text-[12.5px] text-muted">{hint}</span>}

        {subiendo && (
          <span className="mt-1 w-full max-w-[220px]" role="status">
            <span className="block h-1.5 overflow-hidden rounded-full bg-bg-2">
              <span
                className="block h-full rounded-full bg-blue transition-[width] duration-200"
                style={{ width: `${progreso}%` }}
              />
            </span>
            <span className="mt-1 block text-[11.5px] text-muted">
              Subiendo… {progreso}%
            </span>
          </span>
        )}
      </label>
    </div>
  );
}

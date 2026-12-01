"use client";

import { useId, useRef, useState } from "react";

import { cn } from "@/lib/cn";
import { Spinner } from "@/components/ui/primitives";
import { IconPaperclip, IconSend, IconX } from "@/components/ui/icons";
import { uploadFile } from "@/server/actions/uploads";

/**
 * Barra de redacción del chat (spec §7.11): adjuntar, escribir y enviar,
 * con respuestas rápidas por área.
 *
 * El adjunto se sube **antes** de mandar el mensaje: así el envío lleva solo
 * la clave del archivo y la burbuja optimista aparece al instante.
 */

const ACCEPTED = "image/jpeg,image/png,image/webp,application/pdf";
const MAX_SIDE = 1280;
const JPEG_QUALITY = 0.82;

export type Draft = {
  text: string;
  attachmentKey: string | null;
  attachmentMime: string | null;
  attachmentName: string | null;
};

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
    return file;
  }
}

export function Composer({
  quickReplies,
  onSend,
  onTyping,
  onError,
  disabled,
  placeholder = "Escribe un mensaje…",
}: {
  quickReplies: string[];
  onSend: (draft: Draft) => void;
  onTyping: () => void;
  onError: (message: string) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const inputId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const [subiendo, setSubiendo] = useState(false);
  const [adjunto, setAdjunto] = useState<{
    key: string;
    mime: string;
    name: string;
  } | null>(null);

  const puedeEnviar = (text.trim().length > 0 || adjunto !== null) && !subiendo;

  const enviar = () => {
    if (!puedeEnviar) return;
    onSend({
      text: text.trim(),
      attachmentKey: adjunto?.key ?? null,
      attachmentMime: adjunto?.mime ?? null,
      attachmentName: adjunto?.name ?? null,
    });
    setText("");
    setAdjunto(null);
    textareaRef.current?.focus();
  };

  const adjuntar = async (input: HTMLInputElement) => {
    const original = input.files?.[0];
    input.value = "";
    if (!original) return;

    setSubiendo(true);
    const archivo = await compressImage(original);
    const formData = new FormData();
    formData.append("scope", "CHAT");
    formData.append("file", archivo);

    const resultado = await uploadFile(formData);
    setSubiendo(false);

    if (!resultado.ok) {
      onError(resultado.error);
      return;
    }
    setAdjunto({
      key: resultado.fileKey,
      mime: resultado.mime,
      name: original.name,
    });
  };

  return (
    <div className="border-t border-line bg-white px-4 pb-4 pt-3">
      {quickReplies.length > 0 && !adjunto && (
        <div className="sv-scroll-x mb-2.5 flex gap-2">
          {quickReplies.map((reply) => (
            <button
              key={reply}
              type="button"
              disabled={disabled}
              onClick={() => onSend({
                text: reply,
                attachmentKey: null,
                attachmentMime: null,
                attachmentName: null,
              })}
              className="sv-chip sv-press whitespace-nowrap"
            >
              {reply}
            </button>
          ))}
        </div>
      )}

      {adjunto && (
        <p className="mb-2.5 flex items-center gap-2 rounded-[11px] bg-ice px-3 py-2 text-[12.5px] font-semibold text-navy">
          <IconPaperclip size={14} />
          <span className="min-w-0 flex-1 truncate">{adjunto.name}</span>
          <button
            type="button"
            onClick={() => setAdjunto(null)}
            aria-label={`Quitar el adjunto ${adjunto.name}`}
            className="sv-press shrink-0 text-muted"
          >
            <IconX size={15} />
          </button>
        </p>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          enviar();
        }}
        className="flex items-end gap-2"
      >
        <input
          id={inputId}
          type="file"
          accept={ACCEPTED}
          className="sr-only"
          disabled={disabled || subiendo}
          onChange={(event) => void adjuntar(event.currentTarget)}
        />
        <label
          htmlFor={inputId}
          aria-label="Adjuntar una foto o un archivo"
          className={cn(
            "sv-tap sv-press flex shrink-0 cursor-pointer items-center justify-center rounded-full text-muted hover:text-navy",
            (disabled || subiendo) && "pointer-events-none opacity-50",
          )}
        >
          {subiendo ? <Spinner size={18} /> : <IconPaperclip size={20} />}
        </label>

        <label htmlFor={`${inputId}-texto`} className="sr-only">
          Mensaje
        </label>
        <textarea
          id={`${inputId}-texto`}
          ref={textareaRef}
          rows={1}
          value={text}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(event) => {
            setText(event.target.value);
            onTyping();
          }}
          onKeyDown={(event) => {
            // Enter envía; Mayús+Enter hace salto de línea.
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              enviar();
            }
          }}
          className="sv-input max-h-[120px] min-h-11 flex-1 resize-none py-2.5"
        />

        <button
          type="submit"
          disabled={!puedeEnviar || disabled}
          aria-label="Enviar mensaje"
          className={cn(
            "sv-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors",
            puedeEnviar && !disabled
              ? "bg-navy text-white"
              : "bg-bg-2 text-muted",
          )}
        >
          <IconSend size={18} />
        </button>
      </form>
    </div>
  );
}

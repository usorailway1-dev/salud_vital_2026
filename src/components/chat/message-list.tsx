"use client";

import { cn } from "@/lib/cn";
import { Spinner } from "@/components/ui/primitives";
import {
  IconAlert,
  IconCheck,
  IconFile,
  IconPlay,
  IconRefresh,
} from "@/components/ui/icons";
import type { ChatMessageDTO } from "@/server/queries/chat";

/**
 * Historial de la conversación (spec §7.11).
 *
 * `role="log"` con `aria-live="polite"` para que un lector de pantalla anuncie
 * los mensajes que llegan sin interrumpir lo que esté leyendo.
 */

export type PendingMessage = {
  tempId: string;
  text: string | null;
  attachmentName: string | null;
  failed: boolean;
};

export function MessageList({
  messages,
  pending,
  typingName,
  hasMore,
  loadingMore,
  onLoadMore,
  onRetry,
  onDiscard,
  listRef,
}: {
  messages: ChatMessageDTO[];
  pending: PendingMessage[];
  /** Nombre de quien escribe, o `null`. */
  typingName: string | null;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onRetry: (tempId: string) => void;
  onDiscard: (tempId: string) => void;
  listRef: React.Ref<HTMLDivElement>;
}) {
  // El último mensaje propio ya leído es el que lleva la palomita doble:
  // repetirla en todas las burbujas es ruido.
  const lastReadMine = [...messages]
    .reverse()
    .find((m) => m.mine && m.readAtIso !== null)?.id;

  // El separador de día se calcula antes de pintar: mutar una variable
  // dentro del `map` dependería del orden de ejecución del render.
  const conDia = messages.map((message, index) => ({
    message,
    showDay: index === 0 || message.dayKey !== messages[index - 1].dayKey,
  }));

  return (
    <div
      ref={listRef}
      role="log"
      aria-live="polite"
      aria-label="Historial de la conversación"
      className="flex-1 space-y-2.5 overflow-y-auto px-4 py-4"
    >
      {hasMore && (
        <div className="flex justify-center pb-1">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="sv-btn sv-btn-secondary h-10 min-h-10 px-4 text-[12.5px]"
          >
            {loadingMore ? <Spinner size={14} /> : null}
            {loadingMore ? "Cargando…" : "Ver mensajes anteriores"}
          </button>
        </div>
      )}

      {conDia.map(({ message, showDay }) => (
        <div key={message.id}>
          {showDay && <DaySeparator label={message.dayLabel} />}
          <Bubble message={message} showRead={message.id === lastReadMine} />
        </div>
      ))}

      {pending.map((item) => (
        <PendingBubble
          key={item.tempId}
          item={item}
          onRetry={() => onRetry(item.tempId)}
          onDiscard={() => onDiscard(item.tempId)}
        />
      ))}

      {typingName && (
        <p className="flex items-center gap-1.5 pl-1 text-[12px] italic text-muted">
          <span className="flex gap-1" aria-hidden="true">
            <Dot delay="0ms" />
            <Dot delay="150ms" />
            <Dot delay="300ms" />
          </span>
          {typingName} está escribiendo…
        </p>
      )}
    </div>
  );
}

function Dot({ delay }: { delay: string }) {
  return (
    <span
      className="inline-block h-1.5 w-1.5 rounded-full bg-muted animate-[var(--animate-typing)]"
      style={{ animationDelay: delay }}
    />
  );
}

function DaySeparator({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3 py-2">
      <span className="h-px flex-1 bg-line" aria-hidden="true" />
      <span className="text-[11.5px] font-semibold uppercase tracking-[.05em] text-muted">
        {label}
      </span>
      <span className="h-px flex-1 bg-line" aria-hidden="true" />
    </div>
  );
}

function Bubble({
  message,
  showRead,
}: {
  message: ChatMessageDTO;
  showRead: boolean;
}) {
  if (message.kind === "SYSTEM") {
    return (
      <p className="mx-auto max-w-[340px] rounded-[12px] bg-bg-2 px-3 py-2 text-center text-[12px] text-muted">
        {message.text}
      </p>
    );
  }

  const mine = message.mine;

  return (
    <div className={cn("flex", mine ? "justify-end" : "justify-start")}>
      <div className={cn("max-w-[78%]", mine ? "items-end" : "items-start")}>
        <div
          className={cn(
            "rounded-[16px] px-3.5 py-2.5 text-[13.5px] leading-relaxed",
            mine
              ? "rounded-br-[6px] bg-navy text-white"
              : "rounded-bl-[6px] border border-line bg-white text-ink-2",
          )}
        >
          {message.kind === "EXERCISE_CARD" && message.exercise ? (
            <ExerciseCard
              exercise={message.exercise}
              mine={mine}
              text={message.text}
            />
          ) : (
            <>
              {message.attachment && (
                <Attachment attachment={message.attachment} mine={mine} />
              )}
              {message.text && (
                <p className={cn(message.attachment && "mt-2")}>
                  {message.text}
                </p>
              )}
            </>
          )}
        </div>

        <p
          className={cn(
            "mt-1 flex items-center gap-1 px-1 text-[11px] text-muted",
            mine ? "justify-end" : "justify-start",
          )}
        >
          <span>{message.timeLabel}</span>
          {mine && showRead && (
            <span className="flex items-center gap-0.5 font-semibold text-blue">
              <IconCheck size={12} />
              Leído
            </span>
          )}
        </p>
      </div>
    </div>
  );
}

function Attachment({
  attachment,
  mine,
}: {
  attachment: NonNullable<ChatMessageDTO["attachment"]>;
  mine: boolean;
}) {
  if (attachment.isImage) {
    return (
      <a href={attachment.url} target="_blank" rel="noreferrer" className="block">
        {/* Adjunto servido por `/api/archivos` con URL firmada. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={attachment.url}
          alt={`${attachment.label} compartida en el chat`}
          className="max-h-[260px] w-full rounded-[11px] object-cover"
        />
      </a>
    );
  }

  return (
    <a
      href={attachment.url}
      target="_blank"
      rel="noreferrer"
      className={cn(
        "flex items-center gap-2 rounded-[11px] px-2.5 py-2 text-[12.5px] font-semibold underline-offset-2 hover:underline",
        mine ? "bg-white/12 text-white" : "bg-bg-2 text-navy",
      )}
    >
      <IconFile size={16} />
      {attachment.label}
    </a>
  );
}

function ExerciseCard({
  exercise,
  text,
  mine,
}: {
  exercise: NonNullable<ChatMessageDTO["exercise"]>;
  text: string | null;
  mine: boolean;
}) {
  return (
    <div>
      {text && <p className="mb-2">{text}</p>}
      <div
        className={cn(
          "rounded-[12px] p-2.5",
          mine ? "bg-white/12" : "bg-ice",
        )}
      >
        <p
          className={cn(
            "flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[.04em]",
            mine ? "text-white/80" : "text-blue",
          )}
        >
          <IconPlay size={13} />
          Ejercicio asignado
        </p>
        <p className="mt-1 text-[13.5px] font-bold">{exercise.name}</p>
        <p className={cn("text-[12px]", mine ? "text-white/75" : "text-muted")}>
          {exercise.durationLabel} · {exercise.instructions}
        </p>
      </div>
    </div>
  );
}

/** Burbuja optimista: se ve enviada antes de que el servidor confirme. */
function PendingBubble({
  item,
  onRetry,
  onDiscard,
}: {
  item: PendingMessage;
  onRetry: () => void;
  onDiscard: () => void;
}) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[78%]">
        <div
          className={cn(
            "rounded-[16px] rounded-br-[6px] px-3.5 py-2.5 text-[13.5px] leading-relaxed",
            item.failed
              ? "border border-red bg-red-bg text-ink-2"
              : "bg-navy text-white opacity-70",
          )}
        >
          {item.attachmentName && (
            <p className="flex items-center gap-1.5 text-[12.5px] font-semibold">
              <IconFile size={15} />
              {item.attachmentName}
            </p>
          )}
          {item.text && (
            <p className={cn(item.attachmentName && "mt-1.5")}>{item.text}</p>
          )}
        </div>

        {item.failed ? (
          <p className="mt-1 flex items-center justify-end gap-2 px-1 text-[11px] text-red">
            <IconAlert size={12} />
            No se envió
            <button
              type="button"
              onClick={onRetry}
              className="sv-press inline-flex items-center gap-1 font-bold underline underline-offset-2"
            >
              <IconRefresh size={12} />
              Reintentar
            </button>
            <button
              type="button"
              onClick={onDiscard}
              className="sv-press font-semibold text-muted underline underline-offset-2"
            >
              Descartar
            </button>
          </p>
        ) : (
          <p className="mt-1 px-1 text-right text-[11px] text-muted">
            Enviando…
          </p>
        )}
      </div>
    </div>
  );
}

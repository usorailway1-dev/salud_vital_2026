"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { cn } from "@/lib/cn";
import { Avatar } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconChevronLeft, IconFile, IconInfo } from "@/components/ui/icons";
import { useLiveEvents } from "@/components/use-live-events";
import { Composer, type Draft } from "@/components/chat/composer";
import { MessageList, type PendingMessage } from "@/components/chat/message-list";
import {
  loadOlderMessages,
  markThreadRead,
  notifyTyping,
  pullThreadUpdates,
  sendChatMessage,
} from "@/server/actions/chat";
import type {
  ChatMessageDTO,
  ChatScreenData,
  ChatThreadChip,
} from "@/server/queries/chat";

/**
 * Conversación completa, la misma para el paciente (§7.11) y para el
 * profesional (§8.1). Lo único que cambia es el encabezado.
 *
 * El tiempo real funciona en dos tiempos: el evento SSE solo avisa de que
 * *algo* pasó en el hilo, y entonces se piden las novedades desde la última
 * marca de tiempo. Así el canal no transporta contenido clínico y una
 * reconexión perdida no deja huecos en el historial.
 */

/** Cada cuánto se refresca aunque no llegue ningún evento. */
const RESPALDO_MS = 20_000;
/** Cuánto dura visible el "escribiendo…" sin nuevos avisos. */
const TYPING_MS = 3_500;
/** Mínimo entre dos avisos de "escribiendo…" al servidor. */
const TYPING_THROTTLE_MS = 2_500;

let tempSeq = 0;

export function Conversation({
  data,
  backHref,
  backLabel,
  chips = [],
  chipHrefBase,
  recordHref = null,
  className,
}: {
  data: ChatScreenData;
  backHref: string;
  backLabel: string;
  /** Conversaciones del paciente, una por profesional tratante. */
  chips?: ChatThreadChip[];
  chipHrefBase?: string;
  /** Enlace al expediente, solo en la vista del profesional. */
  recordHref?: string | null;
  /** Alto del contenedor: cada shell descuenta lo suyo (nav o barra). */
  className?: string;
}) {
  const toast = useToast();
  const threadId = data.header.threadId;

  const [messages, setMessages] = useState<ChatMessageDTO[]>(data.messages);
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [cursor, setCursor] = useState<string | null>(data.nextCursor);
  const [loadingMore, setLoadingMore] = useState(false);
  const [presence, setPresence] = useState({
    online: data.header.online,
    label: data.header.presenceLabel,
  });
  const [typing, setTyping] = useState(false);

  // Marca de agua del último refresco. En una ref porque cambia en cada
  // vuelta y no debe provocar un render por sí misma.
  const sinceRef = useRef(data.nowIso);
  const pullingRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const typingSentAtRef = useRef(0);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Mezcla sin duplicar: el mismo mensaje puede llegar por dos caminos. */
  const merge = useCallback((incoming: ChatMessageDTO[]) => {
    if (incoming.length === 0) return;
    setMessages((current) => {
      const byId = new Map(current.map((m) => [m.id, m]));
      for (const message of incoming) byId.set(message.id, message);
      return [...byId.values()].sort((a, b) =>
        a.sentAtIso === b.sentAtIso
          ? a.id.localeCompare(b.id)
          : a.sentAtIso.localeCompare(b.sentAtIso),
      );
    });
  }, []);

  const pull = useCallback(async () => {
    if (pullingRef.current) return;
    pullingRef.current = true;

    try {
      const result = await pullThreadUpdates(threadId, sinceRef.current);
      if (!result.ok) return;

      sinceRef.current = result.nowIso;
      merge(result.messages);
      setPresence({ online: result.online, label: result.presenceLabel });

      if (result.readIds.length > 0) {
        const leidos = new Set(result.readIds);
        setMessages((current) =>
          current.map((m) =>
            m.mine && m.readAtIso === null && leidos.has(m.id)
              ? { ...m, readAtIso: result.nowIso }
              : m,
          ),
        );
      }

      // Si llegó algo del otro lado y la pantalla está abierta, queda leído.
      if (result.messages.some((m) => !m.mine)) {
        setTyping(false);
        await markThreadRead(threadId);
      }
    } finally {
      pullingRef.current = false;
    }
  }, [threadId, merge]);

  // Al abrir: lo recibido queda leído y el contador del encabezado baja.
  useEffect(() => {
    void markThreadRead(threadId);
  }, [threadId]);

  // Eventos del hilo. El SSE solo dispara el refresco; el contenido viene
  // por la acción, que vuelve a comprobar el permiso.
  useLiveEvents((event) => {
    const payload = event.event as { type: string; threadId?: string };
    if (payload.threadId !== threadId) return;

    if (payload.type === "chat:typing") {
      setTyping(true);
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      typingTimerRef.current = setTimeout(() => setTyping(false), TYPING_MS);
      return;
    }

    if (payload.type === "chat:message") void pull();
  });

  // Red de seguridad: si el canal se cayó sin avisar, esto lo tapa.
  useEffect(() => {
    const id = setInterval(() => void pull(), RESPALDO_MS);
    return () => clearInterval(id);
  }, [pull]);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    };
  }, []);

  // Seguir el final de la conversación al llegar o enviar algo.
  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [messages, pending, typing]);

  // ------------------------------------------------------------- Enviar

  const entregar = useCallback(
    async (tempId: string, draft: Draft) => {
      const result = await sendChatMessage({
        threadId,
        text: draft.text,
        attachmentKey: draft.attachmentKey,
        attachmentMime: draft.attachmentMime,
      });

      if (result.ok) {
        merge([result.message]);
        sinceRef.current = result.message.sentAtIso;
        setPending((current) => current.filter((p) => p.tempId !== tempId));
        return;
      }

      // Se queda en pantalla marcado como fallido, con botón de reintento.
      setPending((current) =>
        current.map((p) => (p.tempId === tempId ? { ...p, failed: true } : p)),
      );
      toast.error(result.error);
    },
    [threadId, merge, toast],
  );

  // Los borradores fallidos se guardan para poder reintentarlos tal cual.
  const draftsRef = useRef(new Map<string, Draft>());

  const onSend = useCallback(
    (draft: Draft) => {
      const tempId = `temp-${(tempSeq += 1)}`;
      draftsRef.current.set(tempId, draft);
      setPending((current) => [
        ...current,
        {
          tempId,
          text: draft.text || null,
          attachmentName: draft.attachmentName,
          failed: false,
        },
      ]);
      void entregar(tempId, draft);
    },
    [entregar],
  );

  const onRetry = useCallback(
    (tempId: string) => {
      const draft = draftsRef.current.get(tempId);
      if (!draft) return;
      setPending((current) =>
        current.map((p) => (p.tempId === tempId ? { ...p, failed: false } : p)),
      );
      void entregar(tempId, draft);
    },
    [entregar],
  );

  const onDiscard = useCallback((tempId: string) => {
    draftsRef.current.delete(tempId);
    setPending((current) => current.filter((p) => p.tempId !== tempId));
  }, []);

  const onTyping = useCallback(() => {
    const ahora = Date.now();
    if (ahora - typingSentAtRef.current < TYPING_THROTTLE_MS) return;
    typingSentAtRef.current = ahora;
    void notifyTyping(threadId);
  }, [threadId]);

  const onLoadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);

    const node = scrollRef.current;
    const alturaPrevia = node?.scrollHeight ?? 0;

    const result = await loadOlderMessages(threadId, cursor);
    if (result.ok) {
      merge(result.messages);
      setCursor(result.nextCursor);
      // Mantener la vista donde estaba, no saltar al final.
      requestAnimationFrame(() => {
        if (node) node.scrollTop = node.scrollHeight - alturaPrevia;
      });
    } else {
      toast.error(result.error);
    }
    setLoadingMore(false);
  }, [threadId, cursor, loadingMore, merge, toast]);

  // ----------------------------------------------------------- Pantalla

  const { header } = data;

  return (
    <div className={cn("flex min-h-0 flex-col bg-bg", className)}>
      {/* ------------------------------------------------- Encabezado */}
      <header className="shrink-0 border-b border-line bg-white px-4 py-3">
        <div className="flex items-center gap-3">
          <Link
            href={backHref}
            aria-label={backLabel}
            className="sv-tap sv-press -ml-2.5 flex shrink-0 items-center justify-center rounded-full text-navy"
          >
            <IconChevronLeft size={22} />
          </Link>

          <Avatar
            initials={header.initials}
            color={header.avatarColor}
            size={40}
            presence={presence.online ? "online" : undefined}
          />

          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-[15.5px] font-bold leading-tight text-navy">
              {header.name}
            </p>
            <p className="truncate text-[12px] text-muted">
              {header.contextLabel} ·{" "}
              <span className={cn(presence.online && "font-semibold text-green")}>
                {presence.label}
              </span>
            </p>
          </div>

          {recordHref && (
            <Link
              href={recordHref}
              className="sv-btn sv-btn-secondary h-10 min-h-10 shrink-0 px-3 text-[12.5px]"
            >
              <IconFile size={15} />
              Expediente
            </Link>
          )}
        </div>

        {chips.length > 1 && chipHrefBase && (
          <nav aria-label="Tus conversaciones" className="sv-scroll-x mt-2.5 flex gap-2">
            {chips.map((chip) => {
              const activo = chip.id === threadId;
              return (
                <Link
                  key={chip.id}
                  href={`${chipHrefBase}/${chip.id}`}
                  aria-current={activo ? "page" : undefined}
                  className={cn(
                    "sv-chip sv-press whitespace-nowrap",
                    activo && "border-navy bg-navy text-white",
                  )}
                >
                  {chip.label}
                  {chip.unread > 0 && !activo && (
                    <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red px-1 text-[10px] font-bold text-white">
                      {chip.unread}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        )}
      </header>

      {/* --------------------------------------------------- Historial */}
      <MessageList
        listRef={scrollRef}
        messages={messages}
        pending={pending}
        typingName={typing ? header.shortName : null}
        hasMore={cursor !== null}
        loadingMore={loadingMore}
        onLoadMore={() => void onLoadMore()}
        onRetry={onRetry}
        onDiscard={onDiscard}
      />

      {/* ------------------------------------------- Aviso de urgencias */}
      <p className="shrink-0 border-t border-line bg-orange-bg px-4 py-2 text-[11.5px] leading-snug text-orange-dark">
        <IconInfo size={13} className="mr-1 inline-block align-[-2px]" />
        El chat no es para urgencias. Si es una emergencia llama al{" "}
        <a href="tel:911" className="font-bold underline underline-offset-2">
          911
        </a>{" "}
        o a la clínica al{" "}
        <a href="tel:+528112345678" className="font-bold underline underline-offset-2">
          81 1234 5678
        </a>
        .
      </p>

      {/* --------------------------------------------------- Redacción */}
      <Composer
        quickReplies={data.quickReplies}
        onSend={onSend}
        onTyping={onTyping}
        onError={(message) => toast.error(message)}
        placeholder={
          data.viewer === "PATIENT"
            ? "Escribe un mensaje…"
            : `Responder a ${header.shortName}…`
        }
      />
    </div>
  );
}

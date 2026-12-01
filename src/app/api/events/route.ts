import { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { subscribe, type EventChannel } from "@/lib/events";

export const dynamic = "force-dynamic";

/**
 * Canal SSE por usuario (spec §10, §11).
 *
 * Cada usuario escucha su canal personal más los canales que le corresponden
 * por rol: su expediente (paciente), su agenda (profesional) y `ops` para
 * recepción y dirección.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return new Response("No autorizado", { status: 401 });
  }

  const channels: EventChannel[] = [`user:${user.id}`];
  if (user.patientId) channels.push(`patient:${user.patientId}`);
  if (user.professional) channels.push(`professional:${user.professional.id}`);
  if (
    user.roles.some((r) =>
      ["RECEPTION", "DIRECTOR", "SUPERADMIN", "MARKETING"].includes(r),
    )
  ) {
    channels.push("ops");
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;

      const send = (data: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(data));
        } catch {
          closed = true;
        }
      };

      send(`retry: 3000\n\n`);
      send(`event: ready\ndata: ${JSON.stringify({ channels })}\n\n`);

      const unsubscribe = subscribe(channels, (envelope) => {
        send(
          `event: ${envelope.event.type}\ndata: ${JSON.stringify(envelope)}\n\n`,
        );
      });

      // Latido para mantener viva la conexión detrás de proxies.
      const heartbeat = setInterval(() => send(`: ping\n\n`), 25_000);

      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          /* ya cerrado */
        }
      };

      request.signal.addEventListener("abort", cleanup);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

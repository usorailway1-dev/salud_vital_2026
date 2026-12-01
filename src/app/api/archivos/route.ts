import { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readSignedUrlToken, storage } from "@/lib/storage";

export const dynamic = "force-dynamic";

const MIME_BY_EXT: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

/**
 * Descarga con URL firmada de corta duración (spec §12).
 * La firma prueba que el enlace lo generó el servidor para este usuario,
 * y además exigimos sesión activa: los archivos nunca son públicos.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return new Response("No autorizado", { status: 401 });

  const token = request.nextUrl.searchParams.get("t");
  if (!token) return new Response("Falta el token", { status: 400 });

  const key = readSignedUrlToken(token);
  if (!key) {
    return new Response("El enlace venció. Vuelve a abrir el documento.", {
      status: 410,
    });
  }

  try {
    const data = await storage.get(key);
    const ext = key.slice(key.lastIndexOf(".")).toLowerCase();
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": MIME_BY_EXT[ext] ?? "application/octet-stream",
        "Content-Length": String(data.byteLength),
        "Cache-Control": "private, no-store",
        "Content-Disposition": `inline; filename="${key.split("/").pop()}"`,
      },
    });
  } catch {
    return new Response("No encontramos el archivo", { status: 404 });
  }
}

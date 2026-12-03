import "server-only";

import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createSignedToken, verifySignedToken } from "@/lib/crypto";

/**
 * Almacenamiento de archivos detrás de un adaptador (spec §2, §12).
 *
 * `LocalStorage` guarda bajo `./storage` (fuera de `public/`, así que no hay
 * acceso directo por URL). Toda descarga pasa por `/api/archivos/[...key]`
 * con una URL firmada de 5 minutos y verificación de permisos.
 */

const SCOPE = "file";
const SIGNED_URL_TTL_MS = 5 * 60 * 1000;

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "video/mp4",
  "video/webm",
]);

export interface StorageAdapter {
  put(key: string, data: Buffer, mime: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  exists(key: string): Promise<boolean>;
  /** Borra el archivo. No falla si ya no está: borrar dos veces da lo mismo. */
  remove(key: string): Promise<void>;
}

class LocalStorage implements StorageAdapter {
  private root = path.resolve(
    process.cwd(),
    process.env.STORAGE_LOCAL_DIR ?? "./storage",
  );

  private resolve(key: string): string {
    const safe = path
      .normalize(key)
      .replace(/^(\.\.(\/|\\|$))+/, "")
      .replace(/^[/\\]+/, "");
    const full = path.resolve(this.root, safe);
    if (!full.startsWith(this.root)) {
      throw new Error("Ruta de archivo inválida.");
    }
    return full;
  }

  async put(key: string, data: Buffer) {
    const full = this.resolve(key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, data);
  }

  async get(key: string) {
    return readFile(this.resolve(key));
  }

  async exists(key: string) {
    try {
      await readFile(this.resolve(key));
      return true;
    } catch {
      return false;
    }
  }

  async remove(key: string) {
    await rm(this.resolve(key), { force: true });
  }
}

export const storage: StorageAdapter = new LocalStorage();

/** Clave determinista y sin colisiones para un archivo nuevo. */
export function buildKey(parts: {
  scope: string;
  ownerId: string;
  filename: string;
}): string {
  const ext = path.extname(parts.filename).toLowerCase().slice(0, 8) || ".bin";
  const stamp = Date.now().toString(36);
  const rand = createHash("sha1")
    .update(`${parts.filename}${stamp}${Math.random()}`)
    .digest("hex")
    .slice(0, 10);
  return `${parts.scope}/${parts.ownerId}/${stamp}-${rand}${ext}`;
}

/** URL firmada de corta duración para descargar un archivo. */
export function signedUrl(key: string): string {
  const token = createSignedToken(
    Buffer.from(key).toString("base64url"),
    SIGNED_URL_TTL_MS,
    SCOPE,
  );
  return `/api/archivos?t=${encodeURIComponent(token)}`;
}

export function readSignedUrlToken(token: string): string | null {
  const result = verifySignedToken(token, SCOPE);
  if (!result.ok) return null;
  return Buffer.from(result.payload, "base64url").toString("utf8");
}

export function validateUpload(file: { size: number; type: string }):
  | { ok: true }
  | { ok: false; error: string } {
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: `El archivo supera el límite de ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB.`,
    };
  }
  if (!ALLOWED_MIME.has(file.type)) {
    return { ok: false, error: "Formato no permitido. Usa JPG, PNG, PDF o MP4." };
  }
  return { ok: true };
}

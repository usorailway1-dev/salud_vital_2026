import type { LabStage } from "@/lib/enums";

/**
 * Reglas de los archivos que el laboratorio adjunta a un estudio
 * (spec §9.6 "adjuntar PDF", §7.10 la vista del paciente).
 *
 * Todo aquí es puro: lo importan tanto el servidor (que decide de verdad) como
 * los componentes de cliente (que solo dibujan lo mismo que ya se decidió).
 */

/** Lo que un laboratorio entrega: el informe en PDF, o la foto de una placa. */
export const LAB_DOCUMENT_MIMES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type LabDocumentMime = (typeof LAB_DOCUMENT_MIMES)[number];

/** Para el atributo `accept` del input de archivos. */
export const LAB_DOCUMENT_ACCEPT = LAB_DOCUMENT_MIMES.join(",");

/**
 * Tope por estudio. No es una restricción técnica: un estudio con cincuenta
 * archivos casi siempre significa que alguien se equivocó de estudio, y es
 * mejor avisarlo que dejar al paciente frente a una lista inmanejable.
 */
export const MAX_LAB_DOCUMENTS = 12;

export function isLabDocumentMime(mime: string): mime is LabDocumentMime {
  return (LAB_DOCUMENT_MIMES as readonly string[]).includes(mime);
}

export function isImageMime(mime: string): boolean {
  return mime.startsWith("image/");
}

/**
 * **La regla que importa.** Un archivo llega al paciente solo si el estudio ya
 * está validado *y* además se marcó como visible.
 *
 * El laboratorio adjunta el informe mientras el estudio está en `ANALYSIS` o
 * `VALIDATION` —es justo cuando sale del analizador—, así que sin la condición
 * de la etapa el paciente vería un borrador sin firmar antes de que nadie lo
 * revisara. La casilla por sí sola no alcanza: describe la intención, no el
 * momento.
 */
export function patientCanSeeLabDocument(document: {
  stage: LabStage;
  visibleToPatient: boolean;
}): boolean {
  return document.stage === "READY" && document.visibleToPatient;
}

/**
 * Título a partir del nombre del archivo, que es lo que el laboratorio
 * reconoce. Quita la ruta que mandan algunos navegadores y la extensión, que
 * ya se muestra aparte como tipo.
 */
export function labDocumentTitle(filename: string, fallback = "Documento"): string {
  const base = filename.split(/[\\/]/).pop() ?? "";
  const sinExtension = base.replace(/\.[A-Za-z0-9]{1,8}$/, "");
  const limpio = sinExtension.replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
  if (!limpio) return fallback;
  return limpio.length > 120 ? `${limpio.slice(0, 119).trimEnd()}…` : limpio;
}

/** Extensión que corresponde al tipo guardado, para nombrar la descarga. */
export function extensionFor(mime: string): string {
  switch (mime) {
    case "application/pdf":
      return "pdf";
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    default:
      return "bin";
  }
}

/** Acentos y eñes del español, para nombrar archivos sin romper encabezados. */
const SIN_ACENTO: Record<string, string> = {
  á: "a", é: "e", í: "i", ó: "o", ú: "u", ü: "u", ñ: "n",
  Á: "A", É: "E", Í: "I", Ó: "O", Ú: "U", Ü: "U", Ñ: "N",
};

/**
 * Nombre con el que se descarga.
 *
 * Solo ASCII: `Content-Disposition` es un encabezado HTTP, y una "ó" ahí llega
 * como bytes sueltos que cada navegador interpreta a su manera.
 */
export function labDocumentFilename(title: string, mime: string): string {
  let base = title;
  for (const [acentuada, llana] of Object.entries(SIN_ACENTO)) {
    base = base.split(acentuada).join(llana);
  }

  const limpio =
    base
      .replace(/[^A-Za-z0-9 .-]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^[-.]+|[-.]+$/g, "")
      .slice(0, 80) || "documento";
  return `${limpio}.${extensionFor(mime)}`;
}

/** Etiqueta corta del tipo, para la tarjeta. */
export function labDocumentKindLabel(mime: string): string {
  return isImageMime(mime) ? "Imagen" : "PDF";
}

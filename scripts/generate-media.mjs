/**
 * Genera los archivos multimedia de demostración que viven en `storage/`.
 *
 *   node scripts/generate-media.mjs
 *
 * Son **marcadores de posición** hechos con ffmpeg, no material clínico real:
 * los videos de ejercicio deben reemplazarse por las grabaciones de la clínica
 * y las fotos de platillos por fotografía de referencia del área de Nutrición.
 * Se generan de verdad (y no se sustituyen por un ícono) para que el
 * reproductor de video, la compresión de imágenes y las URLs firmadas se
 * ejerciten con archivos auténticos.
 */

import { execFile } from "node:child_process";
import { mkdir, access, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const outDir = path.join(root, "storage", "seed");

const NAVY = "0x0E3B52";
const SKY = "0xA9C6EE";

/** Videos de ejercicio: fondo navy con una barra que recorre la escena. */
const VIDEOS = [
  { name: "puente-de-gluteo", seconds: 45, speed: 150 },
  { name: "gato-camello", seconds: 40, speed: 95 },
  { name: "bird-dog", seconds: 65, speed: 120 },
  { name: "plancha-frontal", seconds: 50, speed: 70 },
  { name: "estiramiento-isquiotibiales", seconds: 35, speed: 85 },
];

/** Imágenes de platillos y productos: degradados con la paleta del sistema. */
const IMAGES = [
  { name: "comida-desayuno", from: "0xF6C177", to: "0xE08A3C" },
  { name: "comida-colacion", from: "0xA7D7C5", to: "0x0F7A5E" },
  { name: "comida-comida", from: "0xF2B5A0", to: "0xB4540A" },
  { name: "comida-cena", from: "0xA9C6EE", to: "0x2F5BA8" },
  { name: "plato-avena", from: "0xEBD9B4", to: "0xC9A227" },
  { name: "plato-yogur", from: "0xF3F0E7", to: "0xC9D6E6" },
  { name: "plato-pechuga", from: "0xE8C9A0", to: "0xA9743C" },
  { name: "plato-manzana", from: "0xF2A6A0", to: "0xB42318" },
  { name: "plato-atun", from: "0xC9D6E6", to: "0x55677A" },
  { name: "plato-huevos", from: "0xF7D774", to: "0xC98A27" },
  { name: "plato-pepino", from: "0xBFE3B4", to: "0x4C8C3F" },
  { name: "plato-pescado", from: "0xD6E4F0", to: "0x2F5BA8" },
  { name: "plato-licuado", from: "0xF5E6A8", to: "0xD9B44A" },
  { name: "plato-sopa", from: "0xF2C9A0", to: "0xA9743C" },
  { name: "producto-naproxeno", from: "0xEAF1FB", to: "0x2F5BA8" },
  { name: "producto-omeprazol", from: "0xE3F4EE", to: "0x0F7A5E" },
  { name: "producto-vitamina-d3", from: "0xFDF0E3", to: "0xB4540A" },
  { name: "producto-paracetamol", from: "0xEAF1FB", to: "0x0E3B52" },
  { name: "producto-suero-oral", from: "0xE9EFF6", to: "0x1C5470" },
  { name: "producto-pregabalina", from: "0xFDECEA", to: "0xB42318" },
];

/**
 * Documentos del expediente de demostración. Son PDF de una página con un
 * sello de marcador de posición: el material clínico real lo sube la clínica.
 */
const PDFS = [
  { name: "valoracion-postural", title: "Valoracion postural inicial" },
  { name: "consentimiento-fisio", title: "Consentimiento informado de fisioterapia" },
  { name: "receta-lumbalgia", title: "Receta medica - lumbalgia" },
  { name: "indicaciones-postural", title: "Indicaciones de cuidado postural" },
  { name: "valoracion-ortopedica", title: "Valoracion ortopedica" },
  { name: "rx-lumbar", title: "Reporte de radiografia de columna lumbar" },
  { name: "receta-suplementacion", title: "Receta de suplementacion" },
  { name: "constancia-incapacidad", title: "Constancia de incapacidad" },
  { name: "higiene-sueno", title: "Guia de higiene del sueno" },
  { name: "quimica-sanguinea", title: "Quimica sanguinea 24 elementos" },
  { name: "biometria-hematica", title: "Biometria hematica" },
  { name: "vitamina-d", title: "Vitamina D (25-OH)" },
];

/** Fotografías clínicas del expediente de Fisioterapia. */
const CLINICAL_PHOTOS = [
  { name: "foto-lateral", from: "0xD6E4F0", to: "0x1C5470" },
  { name: "foto-frontal", from: "0xE9EFF6", to: "0x0E3B52" },
];

/** Escribe un PDF mínimo pero válido, de una página, sin dependencias. */
function buildPdf(title) {
  const escape = (text) => text.replace(/([\\()])/g, "\\$1");
  const content = `BT /F1 20 Tf 60 700 Td (${escape("Salud Vital")}) Tj ET
BT /F1 9 Tf 60 684 Td (${escape("UNIDAD DE ATENCION MEDICA")}) Tj ET
BT /F1 14 Tf 60 640 Td (${escape(title)}) Tj ET
BT /F1 10 Tf 60 612 Td (${escape("Documento de demostracion. Reemplazar por el archivo clinico real.")}) Tj ET`;

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  return Buffer.from(pdf, "latin1");
}

async function makePdf({ name, title }) {
  const out = path.join(outDir, `${name}.pdf`);
  if (await exists(out)) return `· ${name}.pdf (ya existía)`;
  await writeFile(out, buildPdf(title));
  return `✔ ${name}.pdf`;
}

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function makeVideo({ name, seconds, speed }) {
  const out = path.join(outDir, `${name}.mp4`);
  if (await exists(out)) return `· ${name}.mp4 (ya existía)`;

  const duration = Math.max(6, Math.min(seconds, 12));
  await run("ffmpeg", [
    "-y",
    "-f",
    "lavfi",
    "-i",
    `color=c=${NAVY}:s=720x406:d=${duration}:r=24`,
    "-vf",
    [
      `drawbox=x='-160+mod(t*${speed}\\,880)':y=120:w=150:h=166:color=${SKY}@0.85:t=fill`,
      `drawbox=x=0:y=380:w='iw*mod(t\\,${duration})/${duration}':h=6:color=${SKY}@0.95:t=fill`,
    ].join(","),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    out,
  ]);
  return `✔ ${name}.mp4`;
}

async function makeImage({ name, from, to }) {
  const out = path.join(outDir, `${name}.jpg`);
  if (await exists(out)) return `· ${name}.jpg (ya existía)`;

  await run("ffmpeg", [
    "-y",
    "-f",
    "lavfi",
    "-i",
    `gradients=s=640x480:c0=${from}:c1=${to}:type=radial:d=1`,
    "-frames:v",
    "1",
    "-q:v",
    "4",
    out,
  ]);
  return `✔ ${name}.jpg`;
}

async function main() {
  await mkdir(outDir, { recursive: true });

  console.info(`Generando multimedia de demostración en ${outDir}\n`);

  for (const video of VIDEOS) {
    console.info(await makeVideo(video));
  }
  for (const image of [...IMAGES, ...CLINICAL_PHOTOS]) {
    console.info(await makeImage(image));
  }
  for (const pdf of PDFS) {
    console.info(await makePdf(pdf));
  }

  console.info("\n✔ Listo. Son marcadores de posición: reemplázalos por el material real de la clínica.");
}

main().catch((error) => {
  console.error("\nNo se pudo generar el multimedia. ¿Está ffmpeg en el PATH?");
  console.error(error.stderr ?? error.message);
  process.exit(1);
});

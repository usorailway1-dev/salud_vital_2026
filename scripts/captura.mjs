/**
 * Capturas de pantalla contra el servidor de desarrollo, para revisar a ojo
 * una pantalla sin tener que recorrerla a mano.
 *
 *   node scripts/captura.mjs <correo> <ruta> [...rutas]
 *
 * Las imágenes quedan en `capturas/`. Es una herramienta de desarrollo: no
 * entra en el flujo de pruebas ni en el build.
 */

import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = process.env.BASE_URL ?? "http://localhost:3020";
const PASSWORD = "SaludVital2026";

const [correo, ...rutas] = process.argv.slice(2);
if (!correo || rutas.length === 0) {
  console.error("Uso: node scripts/captura.mjs <correo> <ruta> [...rutas]");
  process.exit(1);
}

const salida = path.join(root, "capturas");
mkdirSync(salida, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  locale: "es-MX",
  timezoneId: "America/Mexico_City",
  viewport: process.env.ANCHO
    ? { width: Number(process.env.ANCHO), height: 980 }
    : { width: 420, height: 920 },
});
const page = await context.newPage();

await page.goto(`${BASE}/login`);
await page.getByLabel("Correo o teléfono").fill(correo);
await page.getByLabel("Contraseña").fill(PASSWORD);
await page.getByRole("button", { name: "Entrar" }).click();
await page.waitForURL((url) => !url.pathname.startsWith("/login"));

for (const ruta of rutas) {
  // Sintaxis: "/camino[>Texto del enlace][#Texto de la pestaña]".
  // El ">" sirve para llegar a páginas cuyo identificador no conoces de
  // antemano, como el expediente de un paciente.
  const [sinPestana, pestana] = ruta.split("#");
  const [camino, enlace] = sinPestana.split(">");

  await page.goto(`${BASE}${camino}`);
  if (enlace) {
    await page.getByRole("link", { name: new RegExp(enlace) }).first().click();
    await page.waitForURL((url) => !url.pathname.endsWith(camino));
  }
  if (pestana) {
    await page.getByRole("tab", { name: pestana }).click();
  }
  await page.waitForLoadState("load");

  // Las pestañas que piden sus datos a una acción muestran un esqueleto
  // mientras cargan; sin esto la captura saldría en blanco.
  await page
    .locator(".animate-pulse")
    .first()
    .waitFor({ state: "detached", timeout: 15_000 })
    .catch(() => {});

  const nombre =
    (camino.replace(/\//g, "-").replace(/^-/, "") || "inicio") +
    (enlace ? `-${enlace.toLowerCase().replace(/\s+/g, "-")}` : "") +
    (pestana ? `-${pestana.toLowerCase().replace(/\s+/g, "-")}` : "");
  const destino = path.join(salida, `${nombre}.png`);
  await page.screenshot({ path: destino, fullPage: true });
  console.info(`· ${destino}`);
}

await browser.close();

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

export type Fixtures = {
  mariana: { id: string; folio: string };
  otroPaciente: { id: string; folio: string };
  registros: { fisio: string; nutri: string; psico: string; medicina: string };
  instrucciones: { fisio: string; nutri: string; psico: string };
  recetaId: string;
  estudioListoId: string;
  estudioDeOtroId: string | null;
  referenciaPendienteId: string;
  /** Paciente sin ninguna cita de Fisioterapia (criterio §17.9). */
  pacienteSinFisio: { email: string; nombre: string };
};

/**
 * Lee las fixtures en el momento de usarlas, no al importar el archivo:
 * cada `resembrar()` las vuelve a escribir con identificadores nuevos.
 */
export function fixtures(): Fixtures {
  return JSON.parse(
    readFileSync(path.join(__dirname, "fixtures.json"), "utf8"),
  ) as Fixtures;
}

/** Utilidades compartidas por las pruebas de extremo a extremo. */

/**
 * Devuelve la base de pruebas a su estado inicial.
 *
 * Cada archivo de pruebas la llama en su `beforeAll`: los flujos agendan,
 * cancelan y confirman citas, así que sin esto el orden de ejecución
 * cambiaría lo que ve el archivo siguiente.
 */
export function resembrar() {
  const root = path.resolve(__dirname, "..", "..");
  const env = { ...process.env, DATABASE_URL: "file:./e2e.db" };
  const run = (args: string[]) =>
    execFileSync("npx", args, {
      cwd: root,
      env,
      stdio: "ignore",
      shell: process.platform === "win32",
    });

  run(["tsx", "prisma/seed.ts"]);
  // El seed recrea todo con cuid nuevos, así que las fixtures se rehacen.
  run(["tsx", "tests/e2e/dump-fixtures.mts"]);
}

export const PASSWORD = "SaludVital2026";

export const CUENTAS = {
  paciente: "mariana@example.com",
  fisio: "andres.rivas@saludvital.mx",
  nutri: "paula.medina@saludvital.mx",
  psico: "laura.castillo@saludvital.mx",
  medico: "jorge.salinas@saludvital.mx",
  recepcion: "recepcion@saludvital.mx",
  direccion: "direccion@saludvital.mx",
  laboratorio: "laboratorio@saludvital.mx",
  marketing: "marketing@saludvital.mx",
  farmacia: "farmacia@saludvital.mx",
  superadmin: "admin@saludvital.mx",
} as const;

export async function iniciarSesion(
  page: Page,
  correo: string,
  destino?: string | RegExp,
) {
  await page.goto("/login");
  await page.getByLabel("Correo o teléfono").fill(correo);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();

  if (destino) {
    await page.waitForURL(destino);
  } else {
    await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  }
}

export async function cerrarSesion(page: Page) {
  await page.context().clearCookies();
}

/** Espera a que aparezca un toast con el texto indicado. */
export async function esperarToast(page: Page, texto: string | RegExp) {
  await expect(page.getByRole("status").filter({ hasText: texto })).toBeVisible({
    timeout: 8_000,
  });
}

/**
 * Primer horario **libre** del paso 2 de Agendar.
 * Los ocupados se renderizan igual pero deshabilitados, así que no sirve
 * quedarse con el primero de la cuadrícula.
 */
export function primerHorarioLibre(page: Page) {
  return page
    .getByRole("radiogroup", { name: "Horario disponible" })
    .locator('[role="radio"]:not([disabled])')
    .first();
}

/**
 * Hace clic y comprueba el efecto, reintentando si hace falta.
 *
 * Con React Server Components el botón existe en el HTML antes de que React
 * hidrate, así que un clic muy temprano se pierde sin error. Reintentar es la
 * forma idiomática de esperar a la hidratación sin `waitForTimeout`
 * (y sin `networkidle`, que nunca se cumple porque la app mantiene abierto el
 * canal SSE).
 */
export async function clicConEfecto(
  accion: () => Promise<void>,
  comprobacion: () => Promise<void>,
  opciones: { timeout?: number } = {},
) {
  await expect(async () => {
    await accion();
    await comprobacion();
  }).toPass({ timeout: opciones.timeout ?? 25_000, intervals: [400, 800, 1500] });
}

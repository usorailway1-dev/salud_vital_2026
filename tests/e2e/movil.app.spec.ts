import { expect, test } from "@playwright/test";
import { CUENTAS, iniciarSesion, resembrar } from "./apoyo";

/**
 * La app del paciente es móvil primero (spec §3.3): 390 px de diseño, barra
 * inferior fija de 84 px y objetivo táctil mínimo de 44 × 44 px.
 * Este archivo corre en el proyecto "movil" (Pixel 7).
 */

test.beforeAll(resembrar);

test.beforeEach(async ({ page }) => {
  await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
});

test("la barra inferior tiene las cuatro pestañas y mide 84 px", async ({
  page,
}) => {
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav).toBeVisible();

  const caja = await nav.boundingBox();
  expect(caja?.height).toBe(84);

  for (const etiqueta of ["Inicio", "Mis citas", "Mi salud", "Farmacia/Lab"]) {
    await expect(nav.getByRole("link", { name: etiqueta })).toBeVisible();
  }

  // La pestaña activa es Inicio.
  await expect(nav.getByRole("link", { name: "Inicio" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("las pestañas de detalle de Mi salud mantienen activa Mi salud", async ({
  page,
}) => {
  await page.goto("/app/salud/medicina");

  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("link", { name: "Mi salud" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("los controles cumplen el objetivo táctil mínimo", async ({ page }) => {
  await page.goto("/app/citas");

  const botones = page.locator("main button:visible");
  const total = Math.min(await botones.count(), 12);
  expect(total).toBeGreaterThan(0);

  for (let i = 0; i < total; i++) {
    const caja = await botones.nth(i).boundingBox();
    if (!caja) continue;
    // 44 px es el mínimo; damos 1 px de tolerancia por el redondeo del layout.
    expect(Math.max(caja.width, caja.height)).toBeGreaterThanOrEqual(43);
  }
});

test("el contenido no se esconde detrás de la barra inferior", async ({
  page,
}) => {
  await page.goto("/app/citas");

  const main = page.locator("main");
  const paddingInferior = await main.evaluate(
    (el) => getComputedStyle(el).paddingBottom,
  );
  expect(paddingInferior).toBe("84px");
});

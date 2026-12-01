import { expect, test } from "@playwright/test";
import { CUENTAS, iniciarSesion, PASSWORD } from "./apoyo";

/** Autenticación y redirección por rol (spec §2, §13). */

test("cada rol aterriza en su propia entrada", async ({ page }) => {
  const destinos: [string, RegExp][] = [
    [CUENTAS.paciente, /\/app$/],
    [CUENTAS.fisio, /\/pro$/],
    [CUENTAS.recepcion, /\/admin\/recepcion$/],
    [CUENTAS.direccion, /\/admin\/operacion$/],
  ];

  for (const [correo, destino] of destinos) {
    await page.context().clearCookies();
    await iniciarSesion(page, correo, destino);
    await expect(page).toHaveURL(destino);
  }
});

test("rechaza credenciales incorrectas sin revelar si la cuenta existe", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("Correo o teléfono").fill(CUENTAS.paciente);
  await page.getByLabel("Contraseña").fill("contraseña-equivocada");
  await page.getByRole("button", { name: "Entrar" }).click();

  const mensaje = page.getByText("Correo o contraseña incorrectos.");
  await expect(mensaje).toBeVisible();

  // El mismo mensaje para una cuenta inexistente.
  await page.getByLabel("Correo o teléfono").fill("nadie@example.com");
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("Correo o contraseña incorrectos.")).toBeVisible();
});

test("sin sesión, la raíz manda a iniciar sesión", async ({ page }) => {
  await page.context().clearCookies();
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});

test("el paciente no entra al portal profesional ni al panel", async ({
  page,
}) => {
  await iniciarSesion(page, CUENTAS.paciente, /\/app$/);

  await page.goto("/pro");
  await expect(page).not.toHaveURL(/\/pro$/);

  await page.goto("/admin/finanzas");
  await expect(page).not.toHaveURL(/\/admin\/finanzas$/);
});

test("el paciente cierra sesión desde el avatar de Inicio", async ({ page }) => {
  await iniciarSesion(page, CUENTAS.paciente, /\/app$/);

  // Un toque desde la pestaña de Inicio: la hoja dice de quién es la sesión…
  await page.getByRole("button", { name: /Tu cuenta/ }).click();
  await expect(page.getByText("Expediente PAC-00482")).toBeVisible();

  // …y cerrarla pide confirmación antes de hacerlo.
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page.getByText("¿Cerrar sesión?")).toBeVisible();

  await page.getByRole("button", { name: "Sí, cerrar sesión" }).click();
  await page.waitForURL(/\/login/);

  // La sesión queda cerrada de verdad, no solo en la interfaz.
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login/);
});

import { expect, test } from "@playwright/test";
import {
  clicConEfecto,
  CUENTAS,
  iniciarSesion,
  primerHorarioLibre,
  resembrar,
} from "./apoyo";

/**
 * Criterios de aceptación §17.1 (mostrar QR y llegada) y §17.2 (confirmar y
 * cancelar cita con saldo a favor).
 */

test.beforeAll(resembrar);

test.beforeEach(async ({ page }) => {
  await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
});

test("Inicio muestra la próxima cita con su hora y forma de pago", async ({
  page,
}) => {
  await expect(page.getByRole("heading", { name: /Hola, Mariana/ })).toBeVisible();

  await expect(page.getByText("Próxima cita · mañana")).toBeVisible();
  await expect(page.getByText("Fisioterapia · 10:30")).toBeVisible();
  await expect(page.getByText("Lic. Andrés Rivas")).toBeVisible();
  await expect(page.getByText("Pagada", { exact: true })).toBeVisible();
});

test("el QR de llegada se genera y el check-in llega en vivo", async ({
  page,
}) => {
  const sheet = page.getByRole("dialog");

  await clicConEfecto(
    () => page.getByRole("button", { name: /QR de llegada/ }).click(),
    () => expect(sheet).toBeVisible(),
  );

  // QR real, no un marcador de posición.
  await expect(sheet.locator("img").first()).toHaveAttribute(
    "src",
    /^data:image\/png;base64,/,
  );

  // Folio legible del prototipo.
  await expect(sheet.getByText("PAC-00482 · C-1030")).toBeVisible();

  // Recepción escanea: el sheet cambia sin recargar la página (SSE).
  await sheet.getByRole("button", { name: "Simular escaneo" }).click();

  await expect(sheet.getByText("¡Asistencia confirmada!")).toBeVisible({
    timeout: 20_000,
  });
  await expect(
    sheet.getByText(/Toma asiento, te llamarán al Consultorio 3/),
  ).toBeVisible();

  await sheet.getByRole("button", { name: "Listo" }).click();
  await expect(sheet).toBeHidden();
});

test("confirmar una cita pendiente la deja como Confirmada", async ({ page }) => {
  await page.goto("/app/citas");

  const tarjeta = page
    .locator("article")
    .filter({ hasText: "Nutrición · 17:00" })
    .first();
  await expect(tarjeta.getByText("Por confirmar")).toBeVisible();

  await clicConEfecto(
    () => tarjeta.getByRole("button", { name: "Confirmar" }).click(),
    () => expect(tarjeta.getByText("Confirmada")).toBeVisible({ timeout: 3_000 }),
  );

  await expect(tarjeta.getByRole("button", { name: "Confirmar" })).toBeHidden();
});

test("cancelar con más de 24 h genera saldo a favor y lo ofrece al agendar", async ({
  page,
}) => {
  await page.goto("/app/citas");

  const tarjeta = page
    .locator("article")
    .filter({ hasText: "Psicología · 12:00" })
    .first();
  const sheet = page.getByRole("dialog");

  await clicConEfecto(
    () => tarjeta.getByRole("button", { name: "Cancelar" }).click(),
    () => expect(sheet).toBeVisible(),
  );

  await expect(sheet.getByText("¿Cancelar tu cita de Psicología?")).toBeVisible();
  await expect(sheet.getByText(/24 horas/)).toBeVisible();

  await sheet.getByRole("button", { name: "Sí, cancelar cita" }).click();

  await expect(
    page.getByText("Cita cancelada. El monto quedó como saldo a favor"),
  ).toBeVisible({ timeout: 15_000 });
  await expect(tarjeta.getByText("Cancelada")).toBeVisible();

  // El saldo queda disponible en el paso de pago.
  await page.goto("/app/agendar?servicio=psicologia");
  await clicConEfecto(
    () => page.getByRole("button", { name: "Continuar" }).click(),
    () => expect(page.getByText("Paso 2 de 3")).toBeVisible({ timeout: 3_000 }),
  );
  await primerHorarioLibre(page).click();
  await page.getByRole("button", { name: "Continuar" }).click();

  await expect(page.getByText(/Aplicar mi saldo a favor/)).toBeVisible({
    timeout: 20_000,
  });
});

test("mantener la cita no la cancela", async ({ page }) => {
  await page.goto("/app/citas");

  const tarjeta = page
    .locator("article")
    .filter({ hasText: "Nutrición · 17:00" })
    .first();
  const sheet = page.getByRole("dialog");

  await clicConEfecto(
    () => tarjeta.getByRole("button", { name: "Cancelar" }).click(),
    () => expect(sheet).toBeVisible(),
  );

  await sheet.getByRole("button", { name: "Mantener cita" }).click();

  await expect(sheet).toBeHidden();
  await expect(tarjeta.getByText("Cancelada")).toBeHidden();
});

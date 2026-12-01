import path from "node:path";
import { expect, test } from "@playwright/test";
import {
  clicConEfecto,
  CUENTAS,
  esperarToast,
  fixtures,
  iniciarSesion,
  resembrar,
} from "./apoyo";

/**
 * Nutrición (spec §7.6 y §8.2) y el criterio de aceptación §17.5:
 * subir una foto real, verla "Pendiente de revisión", que la nutrióloga la
 * revise con retroalimentación y que el paciente la vea "Revisada".
 */

const FOTO = path.resolve(
  __dirname,
  "..",
  "..",
  "storage",
  "seed",
  "comida-comida.jpg",
);

test.describe("pantalla del paciente", () => {
  test.beforeAll(resembrar);

  test.beforeEach(async ({ page }) => {
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
    await page.goto("/app/salud/nutricion");
  });

  test("el plan muestra la meta diaria y el menú del día elegido", async ({
    page,
  }) => {
    await expect(page.getByRole("heading", { name: "Nutrición" })).toBeVisible();
    await expect(page.getByText("Plan semana 6 · Lic. Paula Medina")).toBeVisible();
    await expect(
      page.getByText("Meta diaria 1,650 kcal · Proteína 110 g · Agua 2 L"),
    ).toBeVisible();

    // El menú cambia con el selector L–D.
    await page.getByRole("tab", { name: "Miércoles" }).click();
    await expect(page.getByText(/^Miércoles/)).toBeVisible();
    await expect(page.getByText(/kcal programadas para este día/)).toBeVisible();
  });

  test("Avances grafica el peso y acepta el registro de hoy", async ({
    page,
  }) => {
    await page.getByRole("tab", { name: "Avances" }).click();

    await expect(page.getByRole("heading", { name: "Tu peso" })).toBeVisible();
    await expect(page.getByRole("img", { name: /Peso de las últimas/ })).toBeVisible();

    await page.getByLabel("Peso de hoy (kg)").fill("77.1");
    await clicConEfecto(
      () => page.getByRole("button", { name: "Guardar" }).click(),
      () => esperarToast(page, /Peso registrado/),
    );
  });

  test("rechaza un peso que se aleja demasiado del último registro", async ({
    page,
  }) => {
    await page.getByRole("tab", { name: "Avances" }).click();

    await page.getByLabel("Peso de hoy (kg)").fill("120");
    await page.getByRole("button", { name: "Guardar" }).click();

    await expect(
      page.getByText(/se aleja mucho de tu último registro/),
    ).toBeVisible();
  });
});

/**
 * Criterio §17.5 completo. Va en su propio bloque porque consume el estado:
 * la foto subida queda pendiente y luego revisada.
 */
test.describe("§17.5 · foto de comida de punta a punta", () => {
  test.beforeAll(resembrar);

  test("subir, revisar y ver la retroalimentación", async ({ page }) => {
    // --------------------------------------------- 1. El paciente la sube
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
    await page.goto("/app/salud/nutricion");
    await page.getByRole("tab", { name: "Mi diario" }).click();

    await page.getByLabel("Tipo de comida").selectOption("COMIDA");
    await page.locator('input[type="file"]').first().setInputFiles(FOTO);

    await esperarToast(page, /Foto enviada/);
    await expect(
      page.getByText("Pendiente de revisión").first(),
    ).toBeVisible({ timeout: 15_000 });

    // ------------------------------------- 2. La nutrióloga la revisa
    await page.context().clearCookies();
    await iniciarSesion(page, CUENTAS.nutri, /\/pro/);
    await page.goto(`/pro/pacientes/${fixtures().mariana.id}`);
    await page.getByRole("tab", { name: "Diario" }).click();

    const tarjeta = page
      .getByRole("listitem")
      .filter({ hasText: "Comida" })
      .filter({ has: page.getByRole("button", { name: "Marcar revisada" }) })
      .first();

    await tarjeta
      .getByRole("textbox")
      .fill("Buena porción de proteína; agrega una verdura cruda.");

    await clicConEfecto(
      () => tarjeta.getByRole("button", { name: "Marcar revisada" }).click(),
      () => esperarToast(page, /Revisada/),
    );

    // ------------------------------------- 3. El paciente la ve revisada
    await page.context().clearCookies();
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
    await page.goto("/app/salud/nutricion");
    await page.getByRole("tab", { name: "Mi diario" }).click();

    await expect(page.getByText("Revisada").first()).toBeVisible();
    await expect(
      page.getByText("Buena porción de proteína; agrega una verdura cruda."),
    ).toBeVisible();
  });
});

test.describe("expediente de la nutrióloga", () => {
  test.beforeAll(resembrar);

  test.beforeEach(async ({ page }) => {
    await iniciarSesion(page, CUENTAS.nutri, /\/pro/);
    await page.goto(`/pro/pacientes/${fixtures().mariana.id}`);
  });

  test("publica el plan y el paciente lo ve actualizado", async ({ page }) => {
    await page.getByRole("tab", { name: "Plan alimenticio" }).click();

    await expect(
      page.getByRole("heading", { name: "Metas diarias del plan" }),
    ).toBeVisible();

    await page.getByLabel("Kilocalorías al día").fill("1700");
    await page.getByRole("tab", { name: "Lunes" }).click();
    await page
      .getByLabel("Platillo de Desayuno el Lunes")
      .fill("Omelette de claras con espinaca");

    // La confirmación vive dentro del formulario: el contenedor de avisos
    // también es `role="status"`, así que hay que acotar la búsqueda.
    await clicConEfecto(
      () =>
        page.getByRole("button", { name: /Publicar en la app de/ }).click(),
      () =>
        expect(
          page
            .getByRole("tabpanel")
            .getByText("Plan publicado · notificación enviada"),
        ).toBeVisible({ timeout: 5_000 }),
    );

    await page.context().clearCookies();
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
    await page.goto("/app/salud/nutricion");
    await page.getByRole("tab", { name: "Lunes" }).click();

    await expect(page.getByText("Omelette de claras con espinaca")).toBeVisible();
    await expect(page.getByText(/Meta diaria 1,700 kcal/)).toBeVisible();
  });

  test("guarda la medición de consulta y aparece en el historial", async ({
    page,
  }) => {
    await page.getByRole("tab", { name: "Mediciones" }).click();

    await expect(
      page.getByRole("heading", { name: "Medición de la consulta" }),
    ).toBeVisible();

    await page.getByLabel("Peso (kg)").fill("76.8");
    await page.getByLabel("Cintura (cm)").fill("85");

    await clicConEfecto(
      () => page.getByRole("button", { name: "Guardar medición" }).click(),
      () => esperarToast(page, /Medición guardada/),
    );

    const historial = page.getByRole("table", {
      name: /Mediciones corporales/,
    });
    await expect(historial.getByText("76.8 kg").first()).toBeVisible();
    await expect(historial.getByText("Consulta").first()).toBeVisible();
  });

  test("un fisioterapeuta no ve las pestañas de Nutrición", async ({ page }) => {
    await page.context().clearCookies();
    await iniciarSesion(page, CUENTAS.fisio, /\/pro/);
    await page.goto(`/pro/pacientes/${fixtures().mariana.id}`);

    await expect(
      page.getByRole("tab", { name: "Ejercicios asignados" }),
    ).toBeVisible();
    await expect(
      page.getByRole("tab", { name: "Plan alimenticio" }),
    ).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Mediciones" })).toHaveCount(0);
  });
});

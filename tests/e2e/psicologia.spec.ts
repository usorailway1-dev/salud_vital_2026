import { expect, test, type Page } from "@playwright/test";
import {
  clicConEfecto,
  CUENTAS,
  esperarToast,
  fixtures,
  iniciarSesion,
  resembrar,
} from "./apoyo";

/**
 * Psicología (spec §7.7 y §8.2): registro de ánimo, buzón con sus variantes
 * de recurso, y el lado de la psicóloga —tendencia, envío y las respuestas
 * que solo ella puede leer—.
 */

/** Abre un recurso del buzón y devuelve la hoja ya visible. */
async function abrirRecurso(page: Page, titulo: RegExp) {
  const sheet = page.getByRole("dialog");
  await clicConEfecto(
    () => page.getByRole("button", { name: titulo }).first().click(),
    () => expect(sheet).toBeVisible({ timeout: 4_000 }),
  );
  return sheet;
}

/** Entra al expediente de Mariana y abre la pestaña Buzón. */
async function abrirBuzonDelExpediente(page: Page) {
  await page.goto(`/pro/pacientes/${fixtures().mariana.id}`);
  await page.getByRole("tab", { name: "Buzón" }).click();

  const panel = page.getByRole("tabpanel");
  // La pestaña pide sus datos a una acción; antes se ve el esqueleto.
  await expect(panel.getByText("Tendencia de ánimo")).toBeVisible({
    timeout: 15_000,
  });
  return panel;
}

test.describe("Psicología del paciente", () => {
  test.beforeEach(async ({ page }) => {
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
    await page.goto("/app/salud/psicologia");
  });

  test.describe("lectura", () => {
    test.beforeAll(resembrar);

    test("trae la próxima sesión, el buzón y el aviso de privacidad", async ({
      page,
    }) => {
      await expect(
        page.getByRole("heading", { name: "Psicología" }),
      ).toBeVisible();
      await expect(
        page.getByText("Tu espacio con Mtra. Laura Castillo"),
      ).toBeVisible();

      // Próxima sesión con su estado y el botón Gestionar (spec §7.7).
      await expect(page.getByText("Próxima sesión")).toBeVisible();
      await expect(page.getByText("Sala 2 · Sesión 7")).toBeVisible();
      await expect(page.getByRole("link", { name: "Gestionar" })).toBeVisible();

      // Buzón: dos sin leer de los cuatro recursos del escenario.
      await expect(page.getByText("2 sin leer")).toBeVisible();
      await expect(
        page.getByRole("button", { name: /Respiración 4-7-8/ }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: /Guía de higiene del sueño/ }),
      ).toBeVisible();

      // La regla que no se negocia (spec §4.2 regla 4).
      await expect(
        page.getByText(/nunca se comparten con otra área/),
      ).toBeVisible();
    });

    test("los filtros dejan solo el tipo elegido", async ({ page }) => {
      await clicConEfecto(
        () => page.getByRole("button", { name: /^Reflexiones/ }).click(),
        () =>
          expect(
            page.getByRole("button", { name: /Respiración 4-7-8/ }),
          ).toHaveCount(0, { timeout: 4_000 }),
      );

      await expect(
        page.getByRole("button", { name: /Avanzar no es lo mismo/ }),
      ).toBeVisible();
    });
  });

  test.describe("escritura", () => {
    test.beforeAll(resembrar);

    // Las pruebas de este bloque comparten una sola siembra y corren en
    // orden, así que esta va primero: es la única que cuenta los sin leer.
    test("abrir un recurso lo marca como leído", async ({ page }) => {
      await expect(page.getByText("2 sin leer")).toBeVisible();

      const sheet = await abrirRecurso(page, /Registro de pensamientos/);
      await sheet.getByRole("button", { name: "Cerrar" }).click();

      await expect(page.getByText("1 sin leer")).toBeVisible({
        timeout: 10_000,
      });
    });

    test("registrar el ánimo confirma con el nombre de la psicóloga", async ({
      page,
    }) => {
      const bien = page.getByRole("button", { name: "Bien", exact: true });

      await clicConEfecto(
        () => bien.click(),
        () =>
          expect(page.getByText(/^Registrado\./)).toBeVisible({
            timeout: 4_000,
          }),
      );

      await expect(
        page.getByText(
          "Registrado. Mtra. Laura Castillo podrá ver tu tendencia antes de la sesión.",
        ),
      ).toBeVisible();
      await expect(bien).toHaveAttribute("aria-pressed", "true");

      // Un registro por día y editable: otra cara sustituye el valor.
      const muyBien = page.getByRole("button", { name: "Muy bien", exact: true });
      await muyBien.click();
      await expect(muyBien).toHaveAttribute("aria-pressed", "true");
      await expect(bien).toHaveAttribute("aria-pressed", "false");
    });

    test("el ejercicio trae la guía 4-7-8 y 'Lo practiqué' lo completa", async ({
      page,
    }) => {
      const sheet = await abrirRecurso(page, /Respiración 4-7-8/);

      await expect(
        sheet.getByRole("region", {
          name: "Guía del ejercicio de respiración 4-7-8",
        }),
      ).toBeVisible();
      await expect(sheet.getByText("Ciclo 1 de 4")).toBeVisible();
      await expect(sheet.getByRole("button", { name: "Iniciar" })).toBeVisible();

      await sheet.getByRole("button", { name: "Lo practiqué" }).click();
      await esperarToast(page, "Registramos tu práctica");

      // Al completarlo, los metadatos de la fila pasan a "Completada".
      await expect(
        page.getByRole("button", { name: /Respiración 4-7-8[\s\S]*Completada/ }),
      ).toBeVisible();
    });

    test("la reflexión entra y sale de favoritos", async ({ page }) => {
      // En el escenario esta reflexión ya viene guardada (spec §15).
      const sheet = await abrirRecurso(page, /Avanzar no es lo mismo/);

      await sheet.getByRole("button", { name: "Quitar de favoritos" }).click();
      await esperarToast(page, "Quitada de favoritos");

      await sheet.getByRole("button", { name: "Guardar en favoritos" }).click();
      await esperarToast(page, "Guardada en favoritos");
      await expect(
        sheet.getByRole("button", { name: "Quitar de favoritos" }),
      ).toBeVisible();
    });
  });
});

/**
 * Criterio completo: Mariana contesta la actividad desde su buzón y Laura lee
 * la respuesta en el expediente.
 */
test.describe("actividad contestada", () => {
  test.beforeAll(resembrar);

  test("la respuesta del paciente llega al buzón de la psicóloga", async ({
    page,
  }) => {
    // -------------------------------------------- Mariana la contesta
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
    await page.goto("/app/salud/psicologia");

    const sheet = await abrirRecurso(page, /Registro de pensamientos/);
    await expect(sheet.getByText(/^Entrega /)).toBeVisible();
    await sheet
      .getByLabel("Tu respuesta")
      .fill("Noté que el pensamiento aparece al final del día.");
    await sheet.getByRole("button", { name: "Marcar como completada" }).click();
    await esperarToast(page, "Actividad marcada como completada");

    // --------------------------------------------- Laura la lee después
    await page.context().clearCookies();
    await iniciarSesion(page, CUENTAS.psico, /\/pro/);
    const panel = await abrirBuzonDelExpediente(page);

    await expect(panel.getByText("Respuesta de Mariana")).toBeVisible();
    await expect(
      panel.getByText("Noté que el pensamiento aparece al final del día."),
    ).toBeVisible();
    await expect(
      panel.getByRole("listitem").filter({ hasText: "Registro de pensamientos" }),
    ).toContainText("Completada");
  });
});

test.describe("buzón de la psicóloga", () => {
  test.beforeAll(resembrar);

  test("Laura envía una reflexión y Mariana la recibe", async ({ page }) => {
    await iniciarSesion(page, CUENTAS.psico, /\/pro/);
    const panel = await abrirBuzonDelExpediente(page);

    await expect(panel.getByText("Enviar al buzón de Mariana")).toBeVisible();

    await clicConEfecto(
      async () => {
        await panel.getByLabel("Título").fill("Una semana a la vez");
        await panel
          .getByLabel("Contenido")
          .fill(
            "Volvamos a lo que funcionó el lunes y dejemos lo demás para la sesión.",
          );
        await panel.getByRole("button", { name: "Enviar a la app" }).click();
      },
      () =>
        // El `role="status"` del formulario, no el toast: los dos coinciden.
        expect(
          panel.getByText("Enviado · Mariana lo verá en su buzón de Psicología"),
        ).toBeVisible({ timeout: 10_000 }),
    );

    await expect(
      panel.getByRole("listitem").filter({ hasText: "Una semana a la vez" }),
    ).toContainText("Sin abrir");

    // ------------------------------------------ Mariana lo ve en su buzón
    await page.context().clearCookies();
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
    await page.goto("/app/salud/psicologia");

    await expect(
      page.getByRole("button", { name: /Una semana a la vez/ }),
    ).toBeVisible();
    await expect(page.getByText("3 sin leer")).toBeVisible();
  });

  test("un fisioterapeuta no tiene pestaña de Buzón", async ({ page }) => {
    await iniciarSesion(page, CUENTAS.fisio, /\/pro/);
    await page.goto(`/pro/pacientes/${fixtures().mariana.id}`);

    await expect(
      page.getByRole("tab", { name: "Ejercicios asignados" }),
    ).toBeVisible();
    await expect(page.getByRole("tab", { name: "Buzón" })).toHaveCount(0);
  });
});

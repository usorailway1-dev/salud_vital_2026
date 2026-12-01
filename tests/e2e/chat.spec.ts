import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { clicConEfecto, CUENTAS, iniciarSesion, resembrar } from "./apoyo";

/**
 * Chat paciente ↔ profesional (spec §7.11 y §8.1): historial con separadores
 * de día, adjuntos, envío, confirmación de lectura, tiempo real y el chat
 * apagado de Psicología.
 */

const FOTO = path.resolve(
  __dirname,
  "..",
  "..",
  "storage",
  "seed",
  "comida-cena.jpg",
);

/** Abre la conversación de Fisioterapia desde el encabezado del área. */
async function abrirChatFisio(page: Page) {
  await page.goto("/app/salud/fisioterapia");
  await page.getByRole("link", { name: /Chat con Lic\. Andrés Rivas/ }).click();
  await page.waitForURL(/\/app\/chat\//);
}

test.describe("conversación del paciente", () => {
  test.beforeAll(resembrar);

  test.beforeEach(async ({ page }) => {
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
  });

  test("el historial trae los mensajes, la tarjeta de ejercicio y el aviso de urgencias", async ({
    page,
  }) => {
    await abrirChatFisio(page);

    const log = page.getByRole("log", { name: "Historial de la conversación" });
    await expect(
      log.getByText("¿cómo amaneciste de la espalda hoy?"),
    ).toBeVisible();
    await expect(log.getByText(/el dolor bajó bastante/)).toBeVisible();

    // Tarjeta de ejercicio asignado (spec §7.11).
    await expect(log.getByText("Ejercicio asignado")).toBeVisible();
    await expect(
      log.getByText("Estiramiento de isquiotibiales").first(),
    ).toBeVisible();

    // Separadores de día y aviso fijo.
    await expect(log.getByText("Ayer")).toBeVisible();
    await expect(page.getByText(/El chat no es para urgencias/)).toBeVisible();
    await expect(page.getByRole("link", { name: "911" })).toBeVisible();
  });

  test("los chips cambian entre las conversaciones del paciente", async ({
    page,
  }) => {
    await abrirChatFisio(page);

    const chips = page.getByRole("navigation", { name: "Tus conversaciones" });
    await expect(chips.getByRole("link", { name: /Fisio/ })).toHaveAttribute(
      "aria-current",
      "page",
    );

    await chips.getByRole("link", { name: /Nutri/ }).click();

    await expect(page.getByText("Lic. Paula Medina")).toBeVisible();
    await expect(
      page.getByText("Hola Paula, subí la foto del desayuno."),
    ).toBeVisible();
    // Adjunto del seed.
    await expect(
      page.getByRole("img", { name: /Foto compartida en el chat/ }),
    ).toBeVisible();
  });

  test("una respuesta rápida se envía y queda en el historial", async ({
    page,
  }) => {
    await abrirChatFisio(page);

    await page.getByRole("button", { name: "Completé la rutina" }).click();

    const log = page.getByRole("log", { name: "Historial de la conversación" });
    await expect(log.getByText("Completé la rutina")).toBeVisible({
      timeout: 15_000,
    });
    // La burbuja optimista desaparece cuando el servidor confirma.
    await expect(page.getByText("Enviando…")).toHaveCount(0, {
      timeout: 15_000,
    });
  });

  test("adjuntar una foto la manda en la conversación", async ({ page }) => {
    await abrirChatFisio(page);

    await page.locator('input[type="file"]').setInputFiles(FOTO);

    // Primero aparece el nombre del archivo listo para enviar.
    await expect(page.getByText("comida-cena.jpg")).toBeVisible({
      timeout: 20_000,
    });

    await page.getByRole("button", { name: "Enviar mensaje" }).click();

    const log = page.getByRole("log", { name: "Historial de la conversación" });
    await expect(
      log.getByRole("img", { name: /Foto compartida en el chat/ }).last(),
    ).toBeVisible({ timeout: 20_000 });
  });

  test("un hilo que no es suyo responde 404", async ({ page }) => {
    const respuesta = await page.goto("/app/chat/hilo-inventado");
    expect(respuesta?.status()).toBe(404);
  });
});

test.describe("bandeja del profesional", () => {
  test.beforeAll(resembrar);

  test("Andrés ve la conversación y responde; Mariana lo recibe", async ({
    page,
  }) => {
    // ------------------------------------------- El fisioterapeuta responde
    await iniciarSesion(page, CUENTAS.fisio, /\/pro/);
    await page.goto("/pro/mensajes");

    await page
      .getByRole("link", { name: /Conversación con Mariana López Herrera/ })
      .click();
    await page.waitForURL(/\/pro\/mensajes\//);

    await expect(page.getByText("Expediente PAC-00482")).toBeVisible();
    // "Expedientes" del menú lateral también coincide sin `exact`.
    await expect(
      page.getByRole("link", { name: "Expediente", exact: true }),
    ).toBeVisible();

    const log = page.getByRole("log", { name: "Historial de la conversación" });

    // Antes de hidratar, el campo controlado no guarda lo que se escribe y el
    // botón sigue deshabilitado: reintentar es la forma de esperar sin dormir.
    await clicConEfecto(
      async () => {
        await page
          .getByLabel("Mensaje", { exact: true })
          .fill("Te dejé un ejercicio nuevo para la tarde.");
        await page.getByRole("button", { name: "Enviar mensaje" }).click();
      },
      () =>
        expect(
          log.getByText("Te dejé un ejercicio nuevo para la tarde."),
        ).toBeVisible({ timeout: 4_000 }),
    );

    // La burbuja optimista aparece antes de que el servidor confirme. Hay que
    // esperar a que se vaya: si cambiamos de sesión antes, la petición en
    // vuelo se queda sin cookie y el mensaje nunca se guarda.
    await expect(page.getByText("Enviando…")).toHaveCount(0, {
      timeout: 15_000,
    });

    // ------------------------------------------- Y Mariana lo ve al entrar
    await page.context().clearCookies();
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
    await abrirChatFisio(page);

    await expect(
      log.getByText("Te dejé un ejercicio nuevo para la tarde."),
    ).toBeVisible({ timeout: 15_000 });
  });

  test("Psicología tiene el chat apagado", async ({ page }) => {
    await iniciarSesion(page, CUENTAS.psico, /\/pro/);
    await page.goto("/pro/mensajes");

    await expect(
      page.getByText("El chat está desactivado para tu área"),
    ).toBeVisible();
    // Sin bandeja: los `listitem` que quedan son los del menú lateral.
    await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(0);
  });
});

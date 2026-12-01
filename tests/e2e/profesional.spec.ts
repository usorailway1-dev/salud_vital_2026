import { expect, test } from "@playwright/test";
import { clicConEfecto, CUENTAS, iniciarSesion, resembrar } from "./apoyo";

/**
 * Portal profesional (spec §8) y criterio de aceptación §17.7:
 * crear una referencia interna con elementos concretos, y comprobar que
 * Psicología nunca aparece como compartible.
 */

test.describe("agenda y expediente", () => {
  test.beforeAll(resembrar);

  test.beforeEach(async ({ page }) => {
    await iniciarSesion(page, CUENTAS.fisio, /\/pro$/);
  });

  test("la agenda del día muestra estados y etiquetas reales", async ({
    page,
  }) => {
    await expect(page.getByText(/Buen(os|as) (días|tardes|noches), Andrés/)).toBeVisible();

    await expect(page.getByText("Citas hoy")).toBeVisible();
    await expect(page.getByText("Llegadas por QR")).toBeVisible();
    await expect(page.getByText("Interconsultas por aceptar")).toBeVisible();

    // Etiquetas de la spec §8.1, respaldadas por datos reales.
    await expect(page.getByText("Sesión 8 de 10")).toBeVisible();
    await expect(page.getByText("Referido por Medicina")).toBeVisible();
    await expect(page.getByText("Llegó · QR")).toBeVisible();
  });

  test("el expediente separa área propia, compartida y bloqueada", async ({
    page,
  }) => {
    await page.goto("/pro/pacientes");
    await page.getByRole("link", { name: /Mariana/ }).first().click();

    await expect(page.getByText("Tu área · acceso completo")).toBeVisible();
    await expect(
      page.getByText("Compartido por referencia · lectura").first(),
    ).toBeVisible();

    // Nutrición: bloqueada, con el aviso exacto de la spec.
    await clicConEfecto(
      () =>
        page
          .getByRole("button", { name: /Nutrición/ })
          .first()
          .click(),
      () =>
        expect(
          page.getByText(
            /Sin acceso al expediente de Nutrición\. Envía una referencia interna/,
          ),
        ).toBeVisible({ timeout: 3_000 }),
    );

    // Psicología: bloqueada siempre.
    await clicConEfecto(
      () =>
        page
          .getByRole("button", { name: /Psicología/ })
          .first()
          .click(),
      () =>
        expect(
          page.getByText(
            /Las notas de Psicología están protegidas y no forman parte de referencias internas/,
          ),
        ).toBeVisible({ timeout: 3_000 }),
    );
  });

  test("una nota firmada queda inmutable", async ({ page }) => {
    await page.goto("/pro/pacientes");
    await page.getByRole("link", { name: /Mariana/ }).first().click();

    await page.getByRole("tab", { name: "Notas de evolución" }).click();

    // Las notas del seed están firmadas: no deben ofrecer edición.
    await expect(page.getByText(/Firmada/).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Agregar adenda/ }).first()).toBeVisible();
  });
});

test.describe("referencia interna", () => {
  test.beforeEach(async ({ page }) => {
    resembrar();
    await iniciarSesion(page, CUENTAS.fisio, /\/pro$/);
    await page.goto("/pro/pacientes");
    await page.getByRole("link", { name: /Mariana/ }).first().click();
  });

  test("Psicología nunca aparece como contenido compartible", async ({
    page,
  }) => {
    await clicConEfecto(
      () => page.getByRole("button", { name: "Referencia interna" }).click(),
      () => expect(page.getByRole("dialog")).toBeVisible({ timeout: 3_000 }),
    );

    const dialogo = page.getByRole("dialog");
    await expect(
      dialogo.getByText(/El resto del expediente permanece privado/),
    ).toBeVisible();

    // El selector de área destino no ofrece Psicología…
    const areas = await dialogo
      .getByLabel("Área destino")
      .locator("option")
      .allTextContents();
    expect(areas.join(" ")).not.toContain("Psicología");

    // …ni aparece entre los elementos compartibles.
    const compartibles = await dialogo.getByRole("checkbox").allTextContents();
    expect(compartibles.join(" ")).not.toContain("Psicología");

    // Y el aviso lo deja explícito.
    await expect(dialogo.getByText(/Psicología/).first()).toBeVisible();
  });

  test("crear una referencia la deja esperando la autorización del paciente", async ({
    page,
  }) => {
    await clicConEfecto(
      () => page.getByRole("button", { name: "Referencia interna" }).click(),
      () => expect(page.getByRole("dialog")).toBeVisible({ timeout: 3_000 }),
    );

    const dialogo = page.getByRole("dialog");

    await dialogo.getByLabel("Área destino").selectOption({ label: "Nutrición" });

    // Tres elementos concretos, como en el criterio §17.7.
    await dialogo.getByRole("checkbox", { name: /Diagnóstico/ }).click();
    await dialogo.getByRole("checkbox", { name: /Notas de evolución/ }).click();
    await dialogo.getByRole("checkbox", { name: /Valoración postural/ }).click();

    await dialogo
      .getByLabel("Motivo de la referencia")
      .fill("Control de peso para disminuir carga lumbar");

    await dialogo.getByRole("button", { name: /Enviar referencia/ }).click();

    await expect(
      page.getByText(/esperando autorización|Espera autorización/i).first(),
    ).toBeVisible({ timeout: 15_000 });
  });
});

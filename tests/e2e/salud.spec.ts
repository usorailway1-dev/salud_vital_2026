import { expect, test } from "@playwright/test";
import { clicConEfecto, CUENTAS, iniciarSesion, resembrar } from "./apoyo";

/**
 * Mi salud y Medicina (spec §7.4, §7.8) y la parte del paciente del
 * criterio de aceptación §17.7 (autorizar una referencia interna).
 */

test.describe("lectura", () => {
  test.beforeAll(resembrar);

  test.beforeEach(async ({ page }) => {
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
  });

  test("Mi salud lista las áreas activas con su resumen real", async ({
    page,
  }) => {
    await page.goto("/app/salud");
    await expect(page.getByRole("heading", { name: "Mi salud" })).toBeVisible();

    await expect(
      page.getByText("Rutina de hoy · 2 de 5 ejercicios"),
    ).toBeVisible();
    await expect(page.getByText(/Plan semana 6/)).toBeVisible();
    await expect(page.getByText(/1 receta vigente · 6 documentos/)).toBeVisible();
    await expect(page.getByText("Resultado listo para descargar")).toBeVisible();

    await expect(
      page.getByText(/Cada área guarda tu información por separado/),
    ).toBeVisible();
    await expect(
      page.getByText(/tus notas de Psicología nunca se comparten/),
    ).toBeVisible();
  });

  test("Medicina muestra la receta vigente y descarga su PDF", async ({
    page,
  }) => {
    await page.goto("/app/salud/medicina");

    await expect(page.getByText("Receta vigente")).toBeVisible();
    await expect(page.getByText(/3 medicamentos/)).toBeVisible();
    await expect(page.getByText(/válida 30 días/)).toBeVisible();

    await page.getByRole("link", { name: /Ver receta/ }).click();

    await expect(page.getByText("Firma electrónica verificada")).toBeVisible();
    await expect(page.getByText(/Naproxeno/)).toBeVisible();
    await expect(page.getByText(/Omeprazol/)).toBeVisible();
    await expect(page.getByText(/Vitamina D3/)).toBeVisible();
    // Cédula profesional en el membrete (spec §7.8).
    await expect(page.getByText(/4455221/)).toBeVisible();

    const [descarga] = await Promise.all([
      page.waitForEvent("download", { timeout: 30_000 }),
      clicConEfecto(
        () => page.getByRole("button", { name: /Descargar la receta/ }).click(),
        () =>
          expect(
            page.getByRole("button", { name: /descargado|Descargar la receta/ }),
          ).toBeVisible({ timeout: 3_000 }),
      ),
    ]);
    expect(descarga.suggestedFilename()).toMatch(/\.pdf$/);
  });

  test("Privacidad explica el aislamiento por área", async ({ page }) => {
    await page.goto("/app/privacidad");

    await expect(
      page.getByRole("heading", { name: "Privacidad", exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/Psicología/).first()).toBeVisible();
    await expect(page.getByText(/Aviso de privacidad/i).first()).toBeVisible();
  });
});

/**
 * Cada decisión consume la única referencia pendiente del seed, así que
 * estas pruebas necesitan la base recién sembrada.
 */
test.describe("decisión sobre la referencia interna", () => {
  test.beforeEach(async ({ page }) => {
    resembrar();
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
    await page.goto("/app/salud");
  });

  test("autorizar la deja disponible para Nutrición", async ({ page }) => {
    await expect(
      page.getByText("Referencia interna: Fisioterapia → Nutrición"),
    ).toBeVisible();
    await expect(
      page.getByText(/Tus notas de Psicología no se comparten/),
    ).toBeVisible();

    await clicConEfecto(
      () => page.getByRole("button", { name: "Autorizar" }).click(),
      () =>
        expect(
          page.getByText(
            "Autorizado. Nutrición ya puede ver la información compartida.",
          ),
        ).toBeVisible({ timeout: 5_000 }),
    );

    // Y queda registrada en Privacidad, ya autorizada y revocable.
    await page.goto("/app/privacidad");
    await expect(
      page.getByText(/Fisioterapia → Nutrición/).first(),
    ).toBeVisible();
    await expect(page.getByText("Autorizada").first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Revocar/ }).first(),
    ).toBeVisible();
  });

  test("«Ahora no» la deja en pausa", async ({ page }) => {
    await clicConEfecto(
      () => page.getByRole("button", { name: "Ahora no" }).click(),
      () =>
        expect(
          page.getByText(
            "Referencia en pausa. Puedes autorizarla después desde Privacidad.",
          ),
        ).toBeVisible({ timeout: 5_000 }),
    );
  });
});

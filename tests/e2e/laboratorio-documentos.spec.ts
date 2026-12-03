import { expect, test, type Page } from "@playwright/test";
import {
  clicConEfecto,
  CUENTAS,
  esperarToast,
  iniciarSesion,
  resembrar,
} from "./apoyo";

/**
 * Archivos adjuntos a un estudio de laboratorio (spec §9.6 "adjuntar PDF"):
 * el laboratorio sube el informe y el paciente lo abre desde su app.
 */

const cola = (page: Page) =>
  page.getByRole("list", { name: "Estudios en la cola" }).locator("> li");

const estudio = (page: Page, nombre: string, paciente: string) =>
  cola(page).filter({ hasText: nombre }).filter({ hasText: paciente });

const resultados = (page: Page) =>
  page.getByRole("list", { name: "Resultados de laboratorio" }).locator("> li");

/** Un PDF mínimo pero válido, suficiente para que el navegador lo acepte. */
const PDF_DE_PRUEBA = {
  name: "informe_externo.pdf",
  mimeType: "application/pdf",
  buffer: Buffer.from(
    "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
    "utf8",
  ),
};

/** El input de archivos vive oculto tras su etiqueta. */
const selectorArchivos = (tarjeta: ReturnType<typeof estudio>) =>
  tarjeta.locator('input[type="file"]');

test.describe("el paciente abre el informe que subió el laboratorio", () => {
  test.beforeAll(resembrar);

  test("la semilla trae el informe de Química sanguínea y se descarga", async ({
    page,
  }) => {
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
    await page.goto("/app/laboratorio");

    const tarjeta = resultados(page).filter({ hasText: "Química sanguínea" });
    const informe = tarjeta
      .getByRole("list", { name: /Documentos de Química sanguínea/ })
      .locator("> li");

    await expect(informe).toHaveCount(1);
    await expect(informe).toContainText("Informe de Química sanguínea");
    await expect(informe).toContainText("PDF");

    // El botón solo llega a "descargado" si el servidor sirvió el archivo.
    await clicConEfecto(
      () =>
        informe
          .getByRole("button", { name: /^Descargar Informe de Química/ })
          .click(),
      () =>
        expect(
          informe.getByRole("button", { name: /: descargado/ }),
        ).toBeVisible({ timeout: 8_000 }),
    );
  });

  test("no aparece nada en un estudio sin archivos", async ({ page }) => {
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
    await page.goto("/app/laboratorio");

    const tarjeta = resultados(page).filter({ hasText: "Biometría hemática" });
    await expect(tarjeta).toBeVisible();
    await expect(tarjeta.getByText("Del laboratorio")).toHaveCount(0);
  });
});

test.describe("el laboratorio adjunta archivos", () => {
  test.beforeAll(resembrar);

  test.beforeEach(async ({ page }) => {
    await iniciarSesion(page, CUENTAS.laboratorio, /\/admin/);
    await page.goto("/admin/laboratorio");
  });

  /**
   * El caso que justifica la regla de visibilidad: el informe se adjunta
   * mientras el estudio está en validación, con la casilla encendida, y aun
   * así el paciente no debe verlo hasta que alguien lo valide.
   */
  test("un archivo subido antes de publicar no llega al paciente", async ({
    page,
  }) => {
    const tarjeta = estudio(page, "Perfil tiroideo", "Mariana López Herrera");

    // El formulario viene plegado para que la cola siga siendo recorrible.
    await clicConEfecto(
      () => tarjeta.getByRole("button", { name: "Adjuntar informe" }).click(),
      () =>
        expect(
          tarjeta.getByRole("button", { name: "Adjuntar al estudio" }),
        ).toBeVisible({ timeout: 4_000 }),
    );

    await selectorArchivos(tarjeta).setInputFiles(PDF_DE_PRUEBA);
    await expect(tarjeta.getByText("informe_externo.pdf")).toBeVisible();

    await clicConEfecto(
      () =>
        tarjeta.getByRole("button", { name: "Adjuntar al estudio" }).click(),
      () => esperarToast(page, "Archivo adjuntado al estudio"),
    );

    // En el panel queda registrado, pero avisando de que todavía no se ve.
    const adjunto = estudio(page, "Perfil tiroideo", "Mariana López Herrera")
      .getByRole("list", { name: /Archivos de Perfil tiroideo/ })
      .locator("> li");
    await expect(adjunto).toContainText("informe externo", { timeout: 10_000 });
    await expect(
      adjunto.getByRole("button", { name: "Visible al publicar" }),
    ).toBeVisible();

    // Y del lado de Mariana no hay rastro: el estudio sigue en proceso.
    await page.context().clearCookies();
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
    await page.goto("/app/laboratorio");

    await expect(
      page.getByRole("list", { name: "Estudios en proceso" }).getByText(
        "Perfil tiroideo",
      ),
    ).toBeVisible();
    await expect(page.getByText("informe externo")).toHaveCount(0);
  });

  test("marcar un archivo como interno lo retira de la app del paciente", async ({
    page,
  }) => {
    const tarjeta = estudio(
      page,
      "Química sanguínea",
      "Mariana López Herrera",
    );
    const adjunto = tarjeta
      .getByRole("list", { name: /Archivos de Química sanguínea/ })
      .locator("> li");

    await expect(
      adjunto.getByRole("button", { name: "Visible para el paciente" }),
    ).toBeVisible();

    await clicConEfecto(
      () =>
        adjunto
          .getByRole("button", { name: "Visible para el paciente" })
          .click(),
      () => esperarToast(page, "solo para el laboratorio"),
    );

    await page.context().clearCookies();
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
    await page.goto("/app/laboratorio");

    const resultado = resultados(page).filter({ hasText: "Química sanguínea" });
    await expect(resultado).toBeVisible();
    await expect(resultado.getByText("Del laboratorio")).toHaveCount(0);
  });

  test("quitar un archivo pide confirmación y avisa de que ya se publicó", async ({
    page,
  }) => {
    const tarjeta = estudio(
      page,
      "Química sanguínea",
      "Mariana López Herrera",
    );
    const adjunto = tarjeta
      .getByRole("list", { name: /Archivos de Química sanguínea/ })
      .locator("> li");

    await clicConEfecto(
      () => adjunto.getByRole("button", { name: "Quitar" }).click(),
      () =>
        expect(page.getByRole("dialog")).toContainText(
          "pudo haberlo abierto o descargado",
        ),
    );

    await page.getByRole("dialog").getByRole("button", { name: "Quitar" }).click();
    await esperarToast(page, /Se quitó/);

    await expect(
      estudio(page, "Química sanguínea", "Mariana López Herrera").getByText(
        "Ninguno adjunto",
      ),
    ).toBeVisible({ timeout: 10_000 });
  });
});

/*
 * Con siembra propia: el bloque anterior quita el adjunto de la semilla, y
 * esta prueba necesita que siga ahí.
 */
test.describe("dirección en Laboratorio", () => {
  test.beforeAll(resembrar);

  test("ve que hay archivos pero no los adjunta ni los abre", async ({
    page,
  }) => {
  // Dirección entra a Laboratorio solo de lectura, y el contenido de un
  // informe es clínico: no debe ofrecérsele ni siquiera el enlace.
  await iniciarSesion(page, CUENTAS.direccion, /\/admin/);
  await page.goto("/admin/laboratorio");

  const tarjeta = estudio(page, "Química sanguínea", "Mariana López Herrera");
  await expect(tarjeta).toBeVisible();
  await expect(tarjeta.getByText("Archivos del estudio")).toBeVisible();
  await expect(tarjeta.getByText("Informe de Química sanguínea")).toBeVisible();
  await expect(
    tarjeta.getByRole("button", { name: "Adjuntar al estudio" }),
  ).toHaveCount(0);
  await expect(tarjeta.getByRole("button", { name: "Quitar" })).toHaveCount(0);
  await expect(tarjeta.getByRole("link", { name: "Abrir" })).toHaveCount(0);
  });
});

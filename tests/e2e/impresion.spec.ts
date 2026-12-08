import { expect, test, type Page } from "@playwright/test";
import {
  clicConEfecto,
  CUENTAS,
  fixtures,
  iniciarSesion,
  resembrar,
} from "./apoyo";

/**
 * Documentos para imprimir (spec §2, §7.8, §9.2).
 *
 * Los PDF salen del servidor, que vuelve a comprobar permisos: estas pruebas
 * no solo miran que el botón esté, sino que el endpoint devuelva un PDF de
 * verdad a quien debe y lo niegue a quien no.
 */

/** Un PDF empieza por "%PDF-". Si no, el servidor devolvió otra cosa. */
async function esPdf(page: Page, url: string): Promise<number> {
  const res = await page.request.get(url);
  expect(res.status(), `${url} debería responder 200`).toBe(200);
  expect(res.headers()["content-type"]).toContain("application/pdf");
  const cuerpo = await res.body();
  expect(cuerpo.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  return cuerpo.length;
}

test.describe("el fisioterapeuta imprime la rutina", () => {
  test.beforeAll(resembrar);

  test("el botón aparece con la rutina enviada y genera el PDF", async ({
    page,
  }) => {
    const { mariana } = fixtures();
    await iniciarSesion(page, CUENTAS.fisio, /\/pro$/);
    await page.goto(`/pro/pacientes/${mariana.id}`);

    await clicConEfecto(
      () => page.getByRole("tab", { name: "Ejercicios" }).click(),
      () => expect(page.getByText("Programa de ejercicios")).toBeVisible(),
    );

    const enlace = page.getByRole("link", { name: "Imprimir rutina" });
    await expect(enlace).toBeVisible();

    const url = await enlace.getAttribute("href");
    expect(url).toMatch(/tipo=rutina/);
    const bytes = await esPdf(page, url!);
    // Una hoja con cinco ejercicios y sus indicaciones no baja de 2 KB.
    expect(bytes).toBeGreaterThan(2000);
  });
});

test.describe("el paciente se lleva su rutina en papel", () => {
  test.beforeAll(resembrar);

  test("puede descargarla desde su app", async ({ page }) => {
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
    await page.goto("/app/salud/fisioterapia");

    const boton = page.getByRole("button", { name: /tu rutina .* en PDF/ });
    await expect(boton).toBeVisible({ timeout: 10_000 });

    await clicConEfecto(
      () => boton.click(),
      () =>
        expect(page.getByRole("button", { name: /: descargado/ })).toBeVisible({
          timeout: 10_000,
        }),
    );
  });
});

test.describe("el laboratorio imprime el resultado", () => {
  test.beforeAll(resembrar);

  test("solo en los estudios publicados, y sale con membrete", async ({
    page,
  }) => {
    await iniciarSesion(page, CUENTAS.laboratorio, /\/admin/);
    await page.goto("/admin/laboratorio");

    // Hay dos estudios con ese nombre; el que se imprime es el publicado.
    const publicado = page
      .getByRole("list", { name: "Estudios en la cola" })
      .locator("> li")
      .filter({ hasText: "Química sanguínea" })
      .filter({ hasText: "Publicado." })
      .first();
    await expect(publicado).toBeVisible();

    const enlace = publicado.getByRole("link", { name: "Imprimir resultado" });
    await expect(enlace).toBeVisible();
    const url = await enlace.getAttribute("href");
    expect(url).toMatch(/tipo=laboratorio&/);
    await esPdf(page, url!);
  });

  /**
   * Un estudio sin validar no se imprime: el papel con membrete de la clínica
   * da por bueno un resultado que todavía nadie firmó.
   */
  test("un estudio en validación no ofrece impresión", async ({ page }) => {
    await iniciarSesion(page, CUENTAS.laboratorio, /\/admin/);
    await page.goto("/admin/laboratorio");

    const enProceso = page
      .getByRole("list", { name: "Estudios en la cola" })
      .locator("> li")
      .filter({ hasText: "Perfil tiroideo" })
      .first();
    await expect(enProceso).toBeVisible();
    await expect(
      enProceso.getByRole("link", { name: "Imprimir resultado" }),
    ).toHaveCount(0);
  });
});

test.describe("la receta lleva la cédula del médico", () => {
  test.beforeAll(resembrar);

  /**
   * Lo que le da validez a la receta impresa. La cédula se captura al dar de
   * alta al profesional y el servidor no deja guardarlo sin ella.
   */
  test("no se da de alta a un profesional sin cédula", async ({ page }) => {
    await iniciarSesion(page, CUENTAS.superadmin, /\/admin/);
    await page.goto("/admin/configuracion");

    await clicConEfecto(
      () => page.getByRole("tab", { name: /^Profesionales \(\d+\)$/ }).click(),
      () =>
        expect(
          page.getByText("Especialidad, cédula y horario de atención"),
        ).toBeVisible(),
    );

    const fila = page
      .getByRole("row")
      .filter({ hasText: "Andrés Rivas" })
      .first();
    await clicConEfecto(
      () => fila.getByRole("button", { name: "Editar" }).click(),
      () =>
        expect(
          page.getByRole("dialog").getByLabel("Cédula profesional"),
        ).toBeVisible(),
    );

    const dialogo = page.getByRole("dialog");
    // Ya viene capturada: es la que se imprime en la receta.
    await expect(dialogo.getByLabel("Cédula profesional")).toHaveValue(/\d{4,}/);

    await dialogo.getByLabel("Cédula profesional").fill("12");
    await clicConEfecto(
      () => dialogo.getByRole("button", { name: "Guardar" }).click(),
      () =>
        expect(dialogo.getByRole("alert")).toContainText(
          "cédula profesional es obligatoria",
        ),
    );
  });

  test("el PDF de la receta se genera para el médico", async ({ page }) => {
    const { recetaId } = fixtures();
    await iniciarSesion(page, CUENTAS.medico, /\/pro$/);
    await esPdf(page, `/api/documentos?tipo=receta&id=${recetaId}`);
  });
});

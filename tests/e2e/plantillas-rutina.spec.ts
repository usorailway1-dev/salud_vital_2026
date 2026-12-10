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
 * Plantillas de rutina de Fisioterapia (spec §8.2).
 *
 * El recorrido que pidió la clínica: el fisio parte de una plantilla, la
 * ajusta para el paciente que tiene delante y envía la rutina. Guardar su
 * versión como plantilla es un paso aparte, a propósito: si cada ajuste
 * creara una, el listado acabaría siendo una lista de nombres de pacientes.
 */

const dialogo = (page: Page) => page.getByRole("dialog");

async function abrirEjercicios(page: Page) {
  const { mariana } = fixtures();
  await page.goto(`/pro/pacientes/${mariana.id}`);
  await clicConEfecto(
    () => page.getByRole("tab", { name: "Ejercicios" }).click(),
    () => expect(page.getByText("Programa de ejercicios")).toBeVisible(),
  );
}

/** Filas de ejercicio de la tabla del editor, sin la cabecera. */
const filas = (page: Page) =>
  page.locator("table.sv-table tbody tr").filter({ has: page.locator("input") });

test.describe("partir de una plantilla", () => {
  test.beforeAll(resembrar);

  test.beforeEach(async ({ page }) => {
    await iniciarSesion(page, CUENTAS.fisio, /\/pro$/);
  });

  test("carga los ejercicios de la plantilla y avisa de que no la modifica", async ({
    page,
  }) => {
    await abrirEjercicios(page);

    await clicConEfecto(
      () => page.getByRole("button", { name: "Partir de una plantilla" }).click(),
      () => expect(dialogo(page).getByText("Partir de una plantilla")).toBeVisible(),
    );

    // La plantilla viene del catálogo importado, con su número de ejercicios.
    await expect(
      dialogo(page).getByText("Protocolo Lumbalgia", { exact: true }),
    ).toBeVisible();
    await expect(
      dialogo(page).getByText(/La plantilla se queda como está/),
    ).toBeVisible();

    await clicConEfecto(
      () => dialogo(page).getByText("Protocolo Lumbalgia", { exact: true }).click(),
      () => esperarToast(page, /Plantilla «Protocolo Lumbalgia» cargada/),
    );

    // Los 8 ejercicios del protocolo quedan en el editor.
    await expect(filas(page)).toHaveCount(8, { timeout: 10_000 });
  });

  test("se puede quitar y agregar antes de enviar", async ({ page }) => {
    await abrirEjercicios(page);

    await clicConEfecto(
      () => page.getByRole("button", { name: "Partir de una plantilla" }).click(),
      () => expect(dialogo(page).getByText("Escoliosis", { exact: true })).toBeVisible(),
    );
    await clicConEfecto(
      () => dialogo(page).getByText("Escoliosis", { exact: true }).click(),
      () => esperarToast(page, /cargada/),
    );
    await expect(filas(page)).toHaveCount(4, { timeout: 10_000 });

    // Quitar uno.
    await filas(page).first().getByRole("button", { name: /^Quitar/ }).click();
    await expect(filas(page)).toHaveCount(3);

    // Y agregar dos del catálogo, buscándolos por nombre.
    await clicConEfecto(
      () => page.getByRole("button", { name: "Agregar ejercicio" }).click(),
      () => expect(dialogo(page).getByLabel(/Buscar en el catálogo/)).toBeVisible(),
    );
    await dialogo(page).getByLabel(/Buscar en el catálogo/).fill("cuello");

    const opciones = dialogo(page)
      .getByRole("list", { name: "Ejercicios del catálogo" })
      .locator("> li");
    await expect(opciones.first()).toBeVisible();
    await opciones.nth(0).click();
    await opciones.nth(1).click();

    await clicConEfecto(
      () => dialogo(page).getByRole("button", { name: /^Agregar 2$/ }).click(),
      () => expect(filas(page)).toHaveCount(5),
    );
  });

  /**
   * El criterio del cliente: lo ajustado llega al paciente. La plantilla es
   * solo el punto de partida.
   */
  test("la rutina ajustada llega a la app del paciente", async ({ page }) => {
    await abrirEjercicios(page);

    await clicConEfecto(
      () => page.getByRole("button", { name: "Partir de una plantilla" }).click(),
      () => expect(dialogo(page).getByText("Escoliosis", { exact: true })).toBeVisible(),
    );
    await clicConEfecto(
      () => dialogo(page).getByText("Escoliosis", { exact: true }).click(),
      () => esperarToast(page, /cargada/),
    );
    await expect(filas(page)).toHaveCount(4, { timeout: 10_000 });

    await page.getByLabel("Nombre del programa").fill("Escoliosis · Mariana");
    // El aviso sale dos veces —en el panel y como toast—, así que se mira el
    // del panel, que es el que confirma que el guardado terminó.
    await clicConEfecto(
      () => page.getByRole("button", { name: "Enviar rutina a la app" }).click(),
      () =>
        expect(
          page.getByRole("tabpanel").getByText(/Rutina actualizada/),
        ).toBeVisible({ timeout: 8_000 }),
    );

    await page.context().clearCookies();
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
    await page.goto("/app/salud/fisioterapia");

    await expect(page.getByText("Escoliosis · Mariana")).toBeVisible({
      timeout: 10_000,
    });

    /*
     * Y la advertencia le llega a él, no solo al fisio: la ilustración es un
     * dibujo sin revisar y copiar el movimiento equivocado puede hacerle daño.
     */
    await clicConEfecto(
      () => page.getByRole("button", { name: /^Ver el ejercicio/ }).first().click(),
      () =>
        expect(
          page.getByText(/Esta ilustración es orientativa/),
        ).toBeVisible({ timeout: 8_000 }),
    );
  });
});

test.describe("guardar como plantilla", () => {
  test.beforeAll(resembrar);

  test.beforeEach(async ({ page }) => {
    await iniciarSesion(page, CUENTAS.fisio, /\/pro$/);
  });

  test("la versión ajustada se guarda con nombre propio y reaparece", async ({
    page,
  }) => {
    await abrirEjercicios(page);

    await clicConEfecto(
      () => page.getByRole("button", { name: "Guardar como plantilla" }).click(),
      () => expect(dialogo(page).getByLabel("Nombre de la plantilla")).toBeVisible(),
    );

    await dialogo(page).getByLabel("Nombre de la plantilla").fill("Cervicales · fase inicial");
    await clicConEfecto(
      () => dialogo(page).getByRole("button", { name: "Guardar plantilla" }).click(),
      () =>
        expect(dialogo(page).getByText(/Plantilla .*guardada/)).toBeVisible(),
    );
    await dialogo(page).getByRole("button", { name: "Listo" }).click();

    // Y está disponible la próxima vez, marcada como propia.
    await page.reload();
    await clicConEfecto(
      () => page.getByRole("tab", { name: "Ejercicios" }).click(),
      () => expect(page.getByText("Programa de ejercicios")).toBeVisible(),
    );
    await clicConEfecto(
      () => page.getByRole("button", { name: "Partir de una plantilla" }).click(),
      () =>
        expect(
          dialogo(page).getByText("Cervicales · fase inicial", { exact: true }),
        ).toBeVisible(),
    );
    await expect(dialogo(page).getByText("Tuya")).toBeVisible();
  });

  /**
   * Las del catálogo son protocolos compartidos: si se pudieran sobrescribir
   * al guardar, el primero que ajustara "Escoliosis" se la cambiaría a todos.
   */
  test("no deja pisar una plantilla de la clínica", async ({ page }) => {
    await abrirEjercicios(page);

    await clicConEfecto(
      () => page.getByRole("button", { name: "Guardar como plantilla" }).click(),
      () => expect(dialogo(page).getByLabel("Nombre de la plantilla")).toBeVisible(),
    );
    await dialogo(page).getByLabel("Nombre de la plantilla").fill("Escoliosis");
    await clicConEfecto(
      () => dialogo(page).getByRole("button", { name: "Guardar plantilla" }).click(),
      () =>
        expect(dialogo(page).getByRole("alert")).toContainText(
          "es una plantilla de la clínica",
        ),
    );
  });
});

test.describe("la hoja impresa", () => {
  test.beforeAll(resembrar);

  /**
   * El fisio entrega la rutina en papel y el paciente la hace en su casa sin
   * nadie delante: la hoja lleva el dibujo de cada movimiento, no solo su
   * descripción.
   *
   * Se cuentan los objetos imagen del PDF en vez de mirar la pantalla: lo
   * que importa es que el dibujo viaje dentro del archivo que se imprime, y
   * un `<Image>` que no encuentra sus bytes no deja rastro ni error.
   */
  test("lleva una ilustración por ejercicio", async ({ page }) => {
    await iniciarSesion(page, CUENTAS.fisio, /\/pro$/);
    await abrirEjercicios(page);

    await clicConEfecto(
      () => page.getByRole("button", { name: "Partir de una plantilla" }).click(),
      () => expect(dialogo(page).getByText("Escoliosis", { exact: true })).toBeVisible(),
    );
    await clicConEfecto(
      () => dialogo(page).getByText("Escoliosis", { exact: true }).click(),
      () => esperarToast(page, /cargada/),
    );
    const cuantos = await filas(page).count();
    expect(cuantos).toBeGreaterThan(0);

    await clicConEfecto(
      () => page.getByRole("button", { name: "Enviar rutina a la app" }).click(),
      () =>
        expect(
          page.getByRole("tabpanel").getByText(/Rutina actualizada/),
        ).toBeVisible({ timeout: 8_000 }),
    );

    const enlace = page.getByRole("link", { name: "Imprimir rutina" });
    const url = await enlace.getAttribute("href");
    const res = await page.request.get(url!);
    expect(res.status()).toBe(200);

    const pdf = (await res.body()).toString("latin1");
    const imagenes = pdf.split("/Subtype /Image").length - 1;
    expect(
      imagenes,
      "cada ejercicio de la plantilla trae ilustración del catálogo",
    ).toBe(cuantos);
  });
});

test.describe("ilustraciones sin validar", () => {
  test.beforeAll(resembrar);

  /**
   * La decisión de importar las ilustraciones provisionales obliga a esto:
   * el dibujo de "rotación del cuello" es una cara mirando al frente, y
   * nadie —ni el fisio ni el paciente— debe tomarlo por material revisado.
   */
  test("el fisio las ve marcadas al armar la rutina", async ({ page }) => {
    await iniciarSesion(page, CUENTAS.fisio, /\/pro$/);
    await abrirEjercicios(page);

    await clicConEfecto(
      () => page.getByRole("button", { name: "Partir de una plantilla" }).click(),
      () => expect(dialogo(page).getByText("Escoliosis", { exact: true })).toBeVisible(),
    );
    await clicConEfecto(
      () => dialogo(page).getByText("Escoliosis", { exact: true }).click(),
      () => esperarToast(page, /cargada/),
    );

    await expect(
      page.getByText(/ilustraciones sin validar|ilustración sin validar/),
    ).toBeVisible({ timeout: 10_000 });
  });

  test("configuración lleva la lista de lo que falta por sustituir", async ({
    page,
  }) => {
    await iniciarSesion(page, CUENTAS.superadmin, /\/admin/);
    await page.goto("/admin/configuracion");

    // La configuración va por pestañas; el catálogo vive en la suya.
    await clicConEfecto(
      () => page.getByRole("tab", { name: /^Ejercicios \(\d+\)$/ }).click(),
      () =>
        expect(page.getByText("Catálogo de ejercicios")).toBeVisible({
          timeout: 10_000,
        }),
    );
    await expect(
      page.getByRole("button", { name: /^Sin validar \(\d+\)$/ }),
    ).toBeVisible({ timeout: 15_000 });
  });
});

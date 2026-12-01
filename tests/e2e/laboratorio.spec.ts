import { expect, test, type Page } from "@playwright/test";
import {
  clicConEfecto,
  CUENTAS,
  esperarToast,
  iniciarSesion,
  resembrar,
} from "./apoyo";

/**
 * Laboratorio (spec §7.10 paciente y §9.7 panel del área), incluido el
 * criterio de aceptación §17.10 de punta a punta.
 */

/**
 * Las tarjetas son `listitem`, igual que el menú lateral y la barra inferior,
 * así que cada lista se busca por su nombre accesible.
 *
 * Y se toman solo los hijos directos: dentro de cada tarjeta vive la barra de
 * etapas, que también es una lista de cuatro elementos.
 */
const items = (page: Page, lista: string) =>
  page.getByRole("list", { name: lista }).locator("> li");

const enProceso = (page: Page) => items(page, "Estudios en proceso");
const resultados = (page: Page) => items(page, "Resultados de laboratorio");
const cola = (page: Page) => items(page, "Estudios en la cola");

/** Tarjeta de un estudio en la cola del panel, por su nombre y paciente. */
const estudio = (page: Page, nombre: string, paciente: string) =>
  cola(page).filter({ hasText: nombre }).filter({ hasText: paciente });

test.describe("Laboratorio del paciente", () => {
  test.beforeAll(resembrar);

  test.beforeEach(async ({ page }) => {
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
    await page.goto("/app/laboratorio");
  });

  test("trae el banner, el estudio en proceso y los resultados", async ({
    page,
  }) => {
    // Banner del resultado que todavía no abre (spec §6.5).
    await expect(page.getByText(/Tus resultados están listos/)).toBeVisible();

    // En proceso, con su barra de cuatro etapas y la actual marcada.
    const tiroideo = enProceso(page).filter({ hasText: "Perfil tiroideo" });
    await expect(tiroideo.getByText(/Muestra tomada/)).toBeVisible();
    await expect(
      tiroideo.getByRole("list", { name: /Etapa actual: Validación/ }),
    ).toBeVisible();
    await expect(
      tiroideo.getByRole("switch", { name: "Avisarme cuando esté listo" }),
    ).toHaveAttribute("aria-checked", "true");

    // Resultados listos, con el badge del que no ha abierto.
    await expect(
      resultados(page)
        .filter({ hasText: "Química sanguínea" })
        .getByText("NUEVO"),
    ).toBeVisible();
    await expect(
      resultados(page).filter({ hasText: "Biometría hemática" }),
    ).toBeVisible();
  });

  test("el aviso se puede apagar y encender", async ({ page }) => {
    const aviso = page.getByRole("switch", {
      name: "Avisarme cuando esté listo",
    });

    await clicConEfecto(
      () => aviso.click(),
      () => expect(aviso).toHaveAttribute("aria-checked", "false"),
    );
    await esperarToast(page, "Ya no te avisaremos");

    await aviso.click();
    await expect(aviso).toHaveAttribute("aria-checked", "true");
  });

  test("Ver resumen despliega los valores con su bandera y apaga el NUEVO", async ({
    page,
  }) => {
    const tarjeta = resultados(page).filter({ hasText: "Química sanguínea" });

    await clicConEfecto(
      () => tarjeta.getByRole("button", { name: "Ver resumen" }).click(),
      () => expect(tarjeta.getByText("Glucosa")).toBeVisible(),
    );

    // Bandera por analito: normal en verde, alto y bajo en naranja (§7.10).
    const colesterol = tarjeta
      .getByRole("row")
      .filter({ hasText: "Colesterol total" });
    await expect(colesterol).toContainText("212");
    await expect(colesterol).toContainText("Alto");
    await expect(colesterol).toContainText("< 200");
    await expect(
      tarjeta.getByRole("row").filter({ hasText: "Glucosa" }),
    ).toContainText("Normal");

    await expect(
      tarjeta.getByText(
        "Tu médico revisará estos valores en tu próxima consulta.",
      ),
    ).toBeVisible();

    // Abrir el resumen cuenta como verlo: se va el badge y el banner.
    await expect(tarjeta.getByText("NUEVO")).toHaveCount(0);
    await expect(page.getByText(/Tus resultados están listos/)).toHaveCount(0, {
      timeout: 10_000,
    });
  });

  test("el PDF del resultado se descarga", async ({ page }) => {
    const tarjeta = resultados(page).filter({ hasText: "Biometría hemática" });

    await clicConEfecto(
      () =>
        tarjeta
          .getByRole("button", {
            name: /Descargar el resultado de Biometría hemática/,
          })
          .click(),
      () =>
        expect(
          tarjeta.getByRole("button", { name: /: descargado/ }),
        ).toBeVisible({ timeout: 8_000 }),
    );
  });
});

test.describe("panel de laboratorio", () => {
  test.beforeAll(resembrar);

  test.beforeEach(async ({ page }) => {
    await iniciarSesion(page, CUENTAS.laboratorio, /\/admin/);
    await page.goto("/admin/laboratorio");
  });

  test("la cola se filtra por etapa", async ({ page }) => {
    await expect(
      page.getByRole("button", { name: /^Muestra \(1\)/ }),
    ).toBeVisible();

    await clicConEfecto(
      () => page.getByRole("button", { name: /^Muestra \(/ }).click(),
      () =>
        expect(cola(page).filter({ hasText: "Perfil tiroideo" })).toHaveCount(
          0,
          { timeout: 4_000 },
        ),
    );

    // En la etapa Muestra solo queda el estudio de Ana Fuentes.
    await expect(cola(page)).toHaveCount(1);
    await expect(
      page.getByRole("button", { name: "Registrar toma de muestra" }),
    ).toBeVisible();
  });

  // Antes de la prueba que registra la muestra: las dos comparten siembra y
  // corren en orden, y al registrarla el estudio ya admite captura.
  test("un estudio en Muestra todavía no se puede publicar", async ({
    page,
  }) => {
    const tarjeta = estudio(page, "Biometría hemática", "Ana Fuentes");

    await expect(
      tarjeta.getByRole("button", { name: "Validar y publicar" }),
    ).toHaveCount(0);
    await expect(
      tarjeta.getByRole("button", { name: /Capturar valores/ }),
    ).toHaveCount(0);
  });

  test("registrar la toma de muestra mueve el estudio a análisis", async ({
    page,
  }) => {
    const tarjeta = estudio(page, "Biometría hemática", "Ana Fuentes");

    await clicConEfecto(
      () =>
        tarjeta
          .getByRole("button", { name: "Registrar toma de muestra" })
          .click(),
      () => esperarToast(page, "Toma de muestra registrada"),
    );

    await expect(
      estudio(page, "Biometría hemática", "Ana Fuentes").getByRole("list", {
        name: /Etapa actual: En análisis/,
      }),
    ).toBeVisible({ timeout: 10_000 });
  });
});

/**
 * §17.10 completo: el laboratorio captura los valores del estudio en
 * validación y lo publica; Mariana recibe la notificación, ve NUEVO, abre el
 * resumen con sus banderas y descarga el PDF.
 */
test.describe("de la validación a la app del paciente", () => {
  test.beforeAll(resembrar);

  test("publicar un estudio llega al paciente con NUEVO, resumen y PDF", async ({
    page,
  }) => {
    // ----------------------------------------- El laboratorio lo publica
    await iniciarSesion(page, CUENTAS.laboratorio, /\/admin/);
    await page.goto("/admin/laboratorio");

    const tarjeta = estudio(page, "Perfil tiroideo", "Mariana López Herrera");

    await clicConEfecto(
      () => tarjeta.getByRole("button", { name: "Capturar valores" }).click(),
      () => expect(tarjeta.getByRole("table")).toBeVisible({ timeout: 4_000 }),
    );

    await tarjeta.getByLabel("Analito de la fila 1").fill("TSH");
    await tarjeta.getByLabel("Valor de la fila 1").fill("6.4");
    await tarjeta.getByLabel("Unidad de la fila 1").fill("µUI/mL");
    await tarjeta
      .getByLabel("Rango de referencia de la fila 1")
      .fill("0.4 – 4.0");

    // La bandera se deduce del rango mientras se escribe (spec §9.7). El
    // desplegable dice "Marcar alto", así que este "Alto" es el de la bandera.
    await expect(tarjeta.getByText("Alto", { exact: true })).toBeVisible();

    await tarjeta.getByRole("button", { name: "Agregar analito" }).click();
    await tarjeta.getByLabel("Analito de la fila 2").fill("T4 libre");
    await tarjeta.getByLabel("Valor de la fila 2").fill("1.1");
    await tarjeta.getByLabel("Unidad de la fila 2").fill("ng/dL");
    await tarjeta
      .getByLabel("Rango de referencia de la fila 2")
      .fill("0.8 – 1.8");

    await tarjeta.getByRole("button", { name: "Guardar valores" }).click();
    await esperarToast(page, "2 analitos guardados");

    await estudio(page, "Perfil tiroideo", "Mariana López Herrera")
      .getByRole("button", { name: "Validar y publicar" })
      .click();

    const confirmacion = page.getByRole("dialog");
    await expect(confirmacion).toContainText("ya no podrá corregirse");
    await confirmacion
      .getByRole("button", { name: "Validar y publicar" })
      .click();

    await esperarToast(page, /Publicado · Mariana ya recibió el aviso/);
    await expect(
      estudio(page, "Perfil tiroideo", "Mariana López Herrera").getByRole(
        "list",
        { name: /Etapa actual: Listo/ },
      ),
    ).toBeVisible({ timeout: 10_000 });

    // ------------------------------------------- Y le llega a Mariana
    await page.context().clearCookies();
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);

    await page.goto("/app/notificaciones");
    await expect(
      page.getByText("Tus resultados están listos").first(),
    ).toBeVisible();

    await page.goto("/app/laboratorio");
    const resultado = resultados(page).filter({ hasText: "Perfil tiroideo" });
    await expect(resultado.getByText("NUEVO")).toBeVisible();

    await clicConEfecto(
      () => resultado.getByRole("button", { name: "Ver resumen" }).click(),
      () => expect(resultado.getByText("TSH")).toBeVisible(),
    );
    await expect(
      resultado.getByRole("row").filter({ hasText: "TSH" }),
    ).toContainText("Alto");
    await expect(
      resultado.getByRole("row").filter({ hasText: "T4 libre" }),
    ).toContainText("Normal");

    // El PDF lo genera el servidor al vuelo; el botón solo llega a
    // "descargado" si la respuesta fue buena.
    await clicConEfecto(
      () =>
        resultado
          .getByRole("button", { name: /Descargar el resultado/ })
          .click(),
      () =>
        expect(
          resultado.getByRole("button", { name: /: descargado/ }),
        ).toBeVisible({ timeout: 8_000 }),
    );
  });
});

test("recepción no entra al panel de laboratorio", async ({ page }) => {
  await iniciarSesion(page, CUENTAS.recepcion, /\/admin/);
  await page.goto("/admin/laboratorio");

  // `requireAdminArea` la manda a /admin, que a su vez la lleva a su área.
  await expect(page).not.toHaveURL(/\/admin\/laboratorio/);
  await expect(
    page.getByRole("heading", { name: "Laboratorio", level: 1 }),
  ).toHaveCount(0);
});

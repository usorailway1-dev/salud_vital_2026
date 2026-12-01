import { expect, test, type Page } from "@playwright/test";
import {
  cerrarSesion,
  clicConEfecto,
  CUENTAS,
  esperarToast,
  fixtures,
  iniciarSesion,
  resembrar,
} from "./apoyo";

/**
 * Marketing (spec §9.4), incluido el criterio de aceptación §17.9 de punta a
 * punta: publicar una promoción segmentada, comprobar que llega a quien debe
 * y a nadie más, que al pausarla desaparece y que vistas y clics se registran.
 */

const TITULO = "Readaptación deportiva en Fisioterapia";

/** Fila del calendario de promociones, por su título. */
const fila = (page: Page, titulo: string) =>
  page.getByRole("row").filter({ hasText: titulo });

/** Celda de una fila: Promoción, Audiencia, Vigencia, Vistas, Clics, Estado. */
const celda = (page: Page, titulo: string, indice: number) =>
  fila(page, titulo).getByRole("cell").nth(indice);

/** Rellena el editor con una promoción nueva lista para publicar. */
async function llenarEditor(page: Page, titulo: string, audiencia: string) {
  await page.getByRole("button", { name: "Nueva promoción" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();

  // `exact`, porque "Subtítulo" también contiene "título".
  await page.getByLabel("Título", { exact: true }).fill(titulo);
  await page
    .getByLabel("Subtítulo")
    .fill("Valoración y plan de retorno al deporte");
  await page.getByLabel("Área o etiqueta").selectOption("Fisioterapia");
  await page.getByLabel("Texto del botón").fill("Quiero mi plan");
  await page.getByLabel("Destino del botón").selectOption("/app/salud");
  await page.getByLabel("Audiencia").selectOption(audiencia);
}

test.describe("editor y vista previa", () => {
  test.beforeAll(resembrar);

  test.beforeEach(async ({ page }) => {
    await iniciarSesion(page, CUENTAS.marketing, /\/admin/);
    await page.goto("/admin/marketing");
  });

  test("la vista previa repite lo que se escribe", async ({ page }) => {
    await llenarEditor(page, TITULO, "ACTIVE_FISIO");

    const preview = page.getByLabel("Vista previa del banner");
    await expect(preview).toContainText(TITULO);
    await expect(preview).toContainText("Valoración y plan de retorno");
    await expect(preview).toContainText("Fisioterapia");
    await expect(preview).toContainText("Quiero mi plan");

    // El contador de caracteres es el que avisa del límite del banner.
    await expect(
      page.getByText(`${TITULO.length} de 48 caracteres`),
    ).toBeVisible();
  });

  test("el alcance cambia con la audiencia elegida", async ({ page }) => {
    await llenarEditor(page, TITULO, "ALL");
    const alcance = page.getByText(/Alcanza hoy a \d+ pacientes?/);
    const todos = await alcance.textContent();

    await page.getByLabel("Audiencia").selectOption("ACTIVE_FISIO");
    await expect(alcance).not.toHaveText(todos ?? "");
  });

  test("una promoción sin título no se publica", async ({ page }) => {
    await page.getByRole("button", { name: "Nueva promoción" }).click();
    await page.getByLabel("Subtítulo").fill("Sin título a propósito");
    await page.getByRole("button", { name: "Publicar en la app" }).click();

    await expect(page.getByText("Falta el título.")).toBeVisible();
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("duplicar deja una copia en borrador y sin métricas", async ({ page }) => {
    const original = "20% en tu primera valoración nutricional";
    await clicConEfecto(
      () => fila(page, original).getByRole("button", { name: "Duplicar" }).click(),
      () => esperarToast(page, "Copia creada como borrador"),
    );

    /* `first()` porque `clicConEfecto` reintenta: si el primer clic llegó y la
     * confirmación tardó, pueden quedar dos copias con el mismo título. */
    const copia = fila(page, `${original} (copia)`.slice(0, 48)).first();
    await expect(copia).toBeVisible();
    await expect(copia.getByRole("cell").nth(5)).toHaveText("Borrador");
    await expect(copia.getByRole("cell").nth(3)).toHaveText("0");

    // Un borrador no sale a ningún lado, así que no tiene switch que apagar.
    await expect(copia.getByRole("switch")).toHaveCount(0);
  });
});

test.describe("promoción segmentada de punta a punta (§17.9)", () => {
  test.beforeAll(resembrar);

  test("llega a quien tiene Fisioterapia, a nadie más, y se puede pausar", async ({
    page,
  }) => {
    const { pacienteSinFisio } = fixtures();

    // --- 1. Marketing publica la promoción segmentada
    await iniciarSesion(page, CUENTAS.marketing, /\/admin/);
    await page.goto("/admin/marketing");
    await llenarEditor(page, TITULO, "ACTIVE_FISIO");

    await clicConEfecto(
      () => page.getByRole("button", { name: "Publicar en la app" }).click(),
      () => esperarToast(page, "Publicada en la app"),
    );

    await expect(celda(page, TITULO, 1)).toHaveText(
      "Pacientes activos de Fisioterapia",
    );
    await expect(celda(page, TITULO, 5)).toHaveText("Publicada");

    // --- 2. Mariana sí la ve, y el clic la lleva al destino
    await cerrarSesion(page);
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);

    const banner = page
      .getByRole("region", { name: "Promociones" })
      .getByRole("article")
      .filter({ hasText: TITULO });
    await expect(banner).toBeVisible();

    await banner.getByRole("link", { name: "Quiero mi plan" }).click();
    await page.waitForURL(/\/app\/salud$/);

    // --- 3. Un paciente sin Fisioterapia no la ve
    await cerrarSesion(page);
    await iniciarSesion(page, pacienteSinFisio.email, /\/app$/);
    await expect(page.getByText(TITULO)).toHaveCount(0);
    // Pero el carrusel sigue ahí con las promociones para todos.
    await expect(
      page.getByRole("region", { name: "Promociones" }),
    ).toBeVisible();

    // --- 4. La vista y el clic de Mariana quedaron contados
    await cerrarSesion(page);
    await iniciarSesion(page, CUENTAS.marketing, /\/admin/);
    await clicConEfecto(
      async () => {
        await page.goto("/admin/marketing");
      },
      async () => {
        await expect(celda(page, TITULO, 3)).toHaveText("1");
        await expect(celda(page, TITULO, 4)).toContainText("1");
      },
    );

    // --- 5. Pausarla la saca del carrusel
    await clicConEfecto(
      () => fila(page, TITULO).getByRole("switch").click(),
      () => esperarToast(page, "Promoción pausada"),
    );
    await expect(celda(page, TITULO, 5)).toHaveText("Pausada");

    await cerrarSesion(page);
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
    await expect(page.getByText(TITULO)).toHaveCount(0);
  });
});

test.describe("permisos del panel de marketing", () => {
  test.beforeAll(resembrar);

  test("dirección puede mirar pero no publicar", async ({ page }) => {
    await iniciarSesion(page, CUENTAS.direccion, /\/admin/);
    await page.goto("/admin/marketing");

    await expect(page.getByText("Tienes acceso de solo lectura")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Nueva promoción" }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Duplicar" })).toHaveCount(0);
    // El calendario sí se ve: dirección necesita las métricas.
    await expect(
      fila(page, "20% en tu primera valoración nutricional"),
    ).toBeVisible();
  });

  test("recepción no entra al panel de marketing", async ({ page }) => {
    await iniciarSesion(page, CUENTAS.recepcion, /\/admin/);
    await page.goto("/admin/marketing");
    // `/admin` reenvía a la primera área que el rol sí puede leer.
    await expect(page).not.toHaveURL(/marketing/);
    await expect(page).toHaveURL(/\/admin\/operacion$/);
  });
});

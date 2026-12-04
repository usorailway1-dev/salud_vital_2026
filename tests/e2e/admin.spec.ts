import { expect, test } from "@playwright/test";
import { clicConEfecto, CUENTAS, iniciarSesion, resembrar } from "./apoyo";

/**
 * Panel administrativo (spec §9): recepción, operación, finanzas y
 * consultorios, con el control de acceso por rol del §4.2.
 */

/** El botón del formulario de folio, no los de cada fila de la tabla. */
function botonRegistrarLlegada(page: import("@playwright/test").Page) {
  return page
    .locator("form")
    .filter({ hasText: "Folio de la cita" })
    .getByRole("button", { name: "Registrar llegada" });
}

test.describe("recepción", () => {
  test.beforeEach(async ({ page }) => {
    resembrar();
    await iniciarSesion(page, CUENTAS.recepcion, /\/admin\/recepcion$/);
  });

  /**
   * El folio se saca de la propia tabla y no se escribe a mano.
   *
   * La semilla pone las citas a horas fijas (12:00, 16:00…) pero el check-in
   * solo admite una ventana de 4 h antes a 8 h después, así que un folio
   * escrito en el código funciona o no según la hora a la que se corra la
   * prueba: de madrugada, ninguna cita del mediodía entra. Tomando la fila que
   * sí ofrece «Registrar llegada» se prueba lo mismo a cualquier hora.
   */
  test("registra la llegada capturando el folio del expediente", async ({
    page,
  }) => {
    const fila = page
      .getByRole("row")
      .filter({ has: page.getByRole("button", { name: "Registrar llegada" }) })
      .first();
    await expect(fila).toBeVisible();

    const encabezado = (await fila.getByRole("rowheader").textContent()) ?? "";
    const folio = /PAC-\d{5}/.exec(encabezado)?.[0];
    expect(folio, "la tabla debe traer alguna cita dentro de la ventana").toBeTruthy();
    const nombre = encabezado.split("PAC-")[0].trim();

    const campo = page.getByLabel(/Folio de la cita o del expediente/i);
    await campo.fill(folio!);

    await clicConEfecto(
      () => botonRegistrarLlegada(page).click(),
      () =>
        expect(page.getByText("Asistencia confirmada")).toBeVisible({
          timeout: 5_000,
        }),
    );

    await expect(page.getByText(nombre).first()).toBeVisible();
    await expect(page.getByText(folio!).first()).toBeVisible();
  });

  test("rechaza un folio que no existe", async ({ page }) => {
    const campo = page.getByLabel(/Folio de la cita o del expediente/i);
    await campo.fill("PAC-99999");

    await clicConEfecto(
      () => botonRegistrarLlegada(page).click(),
      () =>
        expect(
          page.getByText(/No encontramos una cita de hoy con ese folio/),
        ).toBeVisible({ timeout: 5_000 }),
    );
  });

  test("cobra en recepción una cita con pago pendiente", async ({ page }) => {
    // Patricia Núñez tiene cita hoy con pago en recepción.
    const fila = page
      .getByRole("row")
      .filter({ hasText: "Patricia Núñez" })
      .first();
    await expect(fila).toBeVisible();
    await expect(fila.getByRole("button", { name: "Efectivo" })).toBeVisible();

    await clicConEfecto(
      () => fila.getByRole("button", { name: "Efectivo" }).click(),
      () =>
        expect(fila.getByRole("button", { name: "Efectivo" })).toBeHidden({
          timeout: 5_000,
        }),
    );

    // El cobro queda registrado: la fila ya no ofrece cobrar.
    await expect(fila.getByRole("button", { name: "Terminal" })).toBeHidden();
  });
});

test.describe("dirección", () => {
  test.beforeAll(resembrar);

  test.beforeEach(async ({ page }) => {
    await iniciarSesion(page, CUENTAS.direccion, /\/admin\/operacion$/);
  });

  test("Operación muestra KPIs y actividad sin datos clínicos", async ({
    page,
  }) => {
    await expect(page.getByText("Pacientes activos")).toBeVisible();
    await expect(page.getByText("Citas agendadas")).toBeVisible();
    await expect(page.getByText(/Tasa de cancelación/)).toBeVisible();
    await expect(page.getByText(/En vivo · actualizado/)).toBeVisible();

    await expect(
      page.getByText(/No se muestra información clínica/),
    ).toBeVisible();

    // Nada de diagnósticos ni notas en la pantalla.
    const texto = await page.locator("main").innerText();
    expect(texto).not.toContain("Lumbalgia");
    expect(texto).not.toContain("M54.5");
  });

  test("Finanzas cuadra los cobros y exporta el corte", async ({ page }) => {
    await page.goto("/admin/finanzas");

    await expect(page.getByText(/Control financiero/)).toBeVisible();

    const resumen = page.getByRole("region", {
      name: "Resumen financiero del periodo",
    });
    await expect(resumen.getByText("Pagos en línea")).toBeVisible();
    await expect(resumen.getByText("Pagos en recepción")).toBeVisible();
    await expect(resumen.getByText("Pendiente de cobro")).toBeVisible();

    const enlace = page.getByRole("link", { name: /Exportar corte de caja/ });
    const href = (await enlace.getAttribute("href")) ?? "/api/admin/corte";

    const csv = await page.request.get(href);
    expect(csv.status()).toBe(200);
    expect(csv.headers()["content-type"]).toContain("text/csv");
    expect(await csv.text()).toContain("Paciente");
  });

  test("Consultorios dibuja el mapa de espacios con su leyenda", async ({
    page,
  }) => {
    await page.goto("/admin/consultorios");

    await expect(page.getByText("Mapa de espacios")).toBeVisible();
    await expect(page.getByText("Ocupado").first()).toBeVisible();
    await expect(page.getByText("Disponible").first()).toBeVisible();
    await expect(
      page.getByText(/Pasillo · Recepción y sala de espera/i),
    ).toBeVisible();
    await expect(page.getByText("Gimnasio terapéutico")).toBeVisible();
  });
});

test.describe("control de acceso por rol", () => {
  test("recepción no entra a Finanzas", async ({ page }) => {
    await iniciarSesion(page, CUENTAS.recepcion, /\/admin\/recepcion$/);

    await page.goto("/admin/finanzas");
    await expect(page).not.toHaveURL(/\/admin\/finanzas$/);
  });

  test("marketing no entra a Recepción ni a Finanzas", async ({ page }) => {
    await iniciarSesion(page, CUENTAS.marketing, /\/admin\/marketing$/);

    for (const ruta of ["/admin/finanzas", "/admin/recepcion"]) {
      await page.goto(ruta);
      await expect(page).not.toHaveURL(new RegExp(`${ruta}$`));
    }
  });

  test("un profesional no entra al panel administrativo", async ({ page }) => {
    await iniciarSesion(page, CUENTAS.fisio, /\/pro$/);

    await page.goto("/admin/operacion");
    await expect(page).not.toHaveURL(/\/admin\/operacion$/);
  });
});

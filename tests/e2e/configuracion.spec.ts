import { expect, test, type Page } from "@playwright/test";
import {
  cerrarSesion,
  clicConEfecto,
  CUENTAS,
  esperarToast,
  iniciarSesion,
  PASSWORD,
  resembrar,
} from "./apoyo";

/**
 * Usuarios y catálogos (spec §9.8).
 *
 * Es el área de superadministración, así que además de que cada catálogo
 * guarde, lo que hay que comprobar es que nadie más entre y que no se pueda
 * dejar al sistema sin quien lo administre.
 */

/** Fila de cualquiera de las tablas, por un texto suyo. */
const fila = (page: Page, texto: string) =>
  page.getByRole("row").filter({ hasText: texto });

/** Abre una de las seis secciones. */
async function seccion(page: Page, nombre: string | RegExp) {
  await page.getByRole("tab", { name: nombre }).click();
}

async function entrar(page: Page) {
  await iniciarSesion(page, CUENTAS.superadmin, /\/admin/);
  await page.goto("/admin/configuracion");
}

test.describe("permisos del área", () => {
  test.beforeAll(resembrar);

  test("solo superadministración entra", async ({ page }) => {
    for (const cuenta of [CUENTAS.direccion, CUENTAS.recepcion, CUENTAS.marketing]) {
      await iniciarSesion(page, cuenta, /\/admin/);
      await page.goto("/admin/configuracion");
      await expect(page).not.toHaveURL(/configuracion/);
      await cerrarSesion(page);
    }
  });

  test("superadministración ve las seis secciones", async ({ page }) => {
    await entrar(page);
    for (const nombre of [
      /^Usuarios/,
      /^Profesionales/,
      /^Servicios/,
      /^Espacios/,
      /^Ejercicios/,
      /^Políticas/,
    ]) {
      await expect(page.getByRole("tab", { name: nombre })).toBeVisible();
    }
  });
});

test.describe("personal y permisos", () => {
  test.beforeAll(resembrar);

  test.beforeEach(async ({ page }) => entrar(page));

  test("alta de un usuario con rol, y entra con su contraseña", async ({ page }) => {
    await clicConEfecto(
      () => page.getByRole("button", { name: "Nuevo usuario" }).click(),
      () => expect(page.getByRole("dialog")).toBeVisible(),
    );

    await page.getByLabel("Nombre completo").fill("Rosa Elena Vargas");
    await page.getByLabel("Correo").fill("rosa.vargas@saludvital.mx");
    await page.getByLabel("Contraseña inicial").fill("ClaveTemporal2026");
    await page.getByRole("checkbox", { name: "Recepción" }).click();

    await clicConEfecto(
      () => page.getByRole("button", { name: "Guardar" }).click(),
      () => esperarToast(page, "Usuario creado"),
    );

    const nueva = fila(page, "rosa.vargas@saludvital.mx");
    await expect(nueva).toContainText("Recepción");
    await expect(nueva).toContainText("Activa");

    // La cuenta sirve de verdad: entra y cae en el panel de recepción.
    await cerrarSesion(page);
    await page.goto("/login");
    await page.getByLabel("Correo o teléfono").fill("rosa.vargas@saludvital.mx");
    await page.getByLabel("Contraseña").fill("ClaveTemporal2026");
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.waitForURL(/\/admin/);
  });

  /**
   * El alta de un profesional son dos pasos —primero el usuario con su rol,
   * después la ficha con especialidad, cédula y agenda— y entre uno y otro la
   * cuenta ya puede iniciar sesión.
   *
   * Antes eso la dejaba atrapada: `/` la mandaba al portal, el portal la
   * devolvía a `/` y el navegador cortaba con ERR_TOO_MANY_REDIRECTS. Ni
   * entrar ni cerrar sesión, porque `/login` también echa a quien ya tiene
   * una. Ahora cae en una pantalla que dice qué falta y deja salir.
   */
  test("el profesional sin ficha entra a una pantalla que explica, no a un ciclo", async ({
    page,
  }) => {
    await clicConEfecto(
      () => page.getByRole("button", { name: "Nuevo usuario" }).click(),
      () => expect(page.getByRole("dialog")).toBeVisible(),
    );

    await page.getByLabel("Nombre completo").fill("Ana Sofía Treviño");
    await page.getByLabel("Correo").fill("ana.trevino@saludvital.mx");
    await page.getByLabel("Contraseña inicial").fill("ClaveTemporal2026");
    await page.getByRole("checkbox", { name: "Profesional", exact: true }).click();

    await clicConEfecto(
      () => page.getByRole("button", { name: "Guardar" }).click(),
      () => esperarToast(page, "Usuario creado"),
    );

    await cerrarSesion(page);
    await page.goto("/login");
    await page.getByLabel("Correo o teléfono").fill("ana.trevino@saludvital.mx");
    await page.getByLabel("Contraseña").fill("ClaveTemporal2026");
    await page.getByRole("button", { name: "Entrar" }).click();

    await page.waitForURL(/\/sin-acceso/);
    await expect(page.getByText(/todavía no tiene ficha/)).toBeVisible();
    await expect(page.getByText("ana.trevino@saludvital.mx")).toBeVisible();

    // Y la salida funciona: ahí estaba lo peor del ciclo.
    await clicConEfecto(
      () => page.getByRole("button", { name: "Cerrar sesión" }).click(),
      () => page.waitForURL(/\/login/),
    );
  });

  test("no se puede quitar la superadministración a uno mismo", async ({ page }) => {
    await clicConEfecto(
      () => fila(page, CUENTAS.superadmin).getByRole("button", { name: "Editar" }).click(),
      () => expect(page.getByRole("dialog")).toBeVisible(),
    );

    /* Se le deja otro rol antes de quitarle el de superadministración: sin
     * ninguno, saltaría primero la validación de «elige al menos un rol» y no
     * estaríamos probando el candado que nos interesa. */
    await page.getByRole("checkbox", { name: "Dirección" }).click();
    await page.getByRole("checkbox", { name: "Superadministración" }).click();
    await page.getByRole("button", { name: "Guardar" }).click();

    await expect(
      page.getByText("No puedes quitarte a ti mismo la superadministración."),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("cambiar la contraseña invalida la anterior", async ({ page }) => {
    await clicConEfecto(
      () =>
        fila(page, CUENTAS.laboratorio)
          .getByRole("button", { name: "Contraseña" })
          .click(),
      () => expect(page.getByRole("dialog")).toBeVisible(),
    );

    await page.getByLabel("Contraseña nueva").fill("OtraClave2026");
    await clicConEfecto(
      () => page.getByRole("button", { name: "Cambiar contraseña" }).click(),
      () => esperarToast(page, "Contraseña cambiada"),
    );

    await cerrarSesion(page);
    await page.goto("/login");
    await page.getByLabel("Correo o teléfono").fill(CUENTAS.laboratorio);
    await page.getByLabel("Contraseña").fill(PASSWORD);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("alert").first()).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("catálogos", () => {
  test.beforeAll(resembrar);

  test.beforeEach(async ({ page }) => entrar(page));

  test("el precio de un servicio llega al asistente de Agendar", async ({ page }) => {
    await seccion(page, /^Servicios/);

    const servicio = fila(page, "Fisioterapia").first();

    await clicConEfecto(
      () => servicio.getByRole("button", { name: "Editar" }).click(),
      () => expect(page.getByRole("dialog")).toBeVisible(),
    );

    await page.getByLabel("Precio en pesos").fill("777");
    await clicConEfecto(
      () => page.getByRole("button", { name: "Guardar" }).click(),
      () => esperarToast(page, "Servicio actualizado"),
    );

    await cerrarSesion(page);
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
    await page.goto("/app/agendar");
    await expect(page.getByText("$777").first()).toBeVisible();
  });

  test("un horario que se encima se rechaza", async ({ page }) => {
    await seccion(page, /^Profesionales/);

    await clicConEfecto(
      () =>
        fila(page, "Andrés Rivas").getByRole("button", { name: "Horario" }).click(),
      () => expect(page.getByRole("dialog")).toBeVisible(),
    );

    // Un bloque nuevo que pisa el que ya existe el lunes.
    await page.getByLabel("Día").selectOption("1");
    await page.getByLabel("Desde").fill("09:00");
    await page.getByLabel("Hasta").fill("10:00");
    await page.getByRole("button", { name: "Agregar" }).click();

    await expect(page.getByText(/se encima con el de/)).toBeVisible();
  });

  test("un ejercicio en uso no se puede borrar", async ({ page }) => {
    await seccion(page, /^Ejercicios/);

    // Los que están en alguna rutina traen el botón apagado.
    const enUso = page
      .getByRole("row")
      .filter({ has: page.getByRole("button", { name: "Borrar", disabled: true }) });
    await expect(enUso.first()).toBeVisible();
  });

  test("alta de una sucursal y de un espacio dentro de ella", async ({ page }) => {
    await seccion(page, /^Espacios/);

    await clicConEfecto(
      () => page.getByRole("button", { name: "Nueva sucursal" }).click(),
      () => expect(page.getByRole("dialog")).toBeVisible(),
    );
    await page.getByLabel("Nombre").fill("Sucursal Sur");
    await page.getByLabel("Dirección").fill("Av. del Sur 1200, col. Mirador");
    await clicConEfecto(
      () => page.getByRole("button", { name: "Guardar" }).click(),
      () => esperarToast(page, "Sucursal creada"),
    );

    await expect(
      page.getByRole("listitem").filter({ hasText: "Sucursal Sur" }),
    ).toBeVisible();

    await clicConEfecto(
      () => page.getByRole("button", { name: "Nuevo espacio" }).click(),
      () => expect(page.getByRole("dialog")).toBeVisible(),
    );
    // `exact`, porque la lista de arriba se llama "Sucursales".
    await page
      .getByLabel("Sucursal", { exact: true })
      .selectOption({ label: "Sucursal Sur" });
    await page.getByLabel("Código").fill("S-1");
    await page.getByLabel("Nombre").fill("Consultorio Sur 1");
    await clicConEfecto(
      () => page.getByRole("button", { name: "Guardar" }).click(),
      () => esperarToast(page, "Espacio creado"),
    );

    await expect(fila(page, "Consultorio Sur 1")).toContainText("Sucursal Sur");
  });
});

test.describe("políticas de la clínica", () => {
  test.beforeAll(resembrar);

  test("mover la ventana de cancelación cambia lo que lee el paciente", async ({
    page,
  }) => {
    await entrar(page);
    await seccion(page, /^Políticas/);

    // La vista previa se mueve antes de guardar.
    await page.getByLabel(/Antelación sin penalización/).fill("48");
    await expect(page.getByText(/más de 48 horas/)).toBeVisible();

    await clicConEfecto(
      () => page.getByRole("button", { name: "Guardar políticas" }).click(),
      () => esperarToast(page, "Políticas guardadas"),
    );

    // Y el paciente lee exactamente eso en su hoja de cancelación.
    await cerrarSesion(page);
    await iniciarSesion(page, CUENTAS.paciente, /\/app$/);
    await page.goto("/app/citas");

    await clicConEfecto(
      () => page.getByRole("button", { name: "Cancelar" }).first().click(),
      () => expect(page.getByText(/más de 48 horas/)).toBeVisible(),
    );
    await expect(page.getByText(/más de 24 horas/)).toHaveCount(0);
  });

  test("un valor fuera de rango no se guarda", async ({ page }) => {
    await entrar(page);
    await seccion(page, /^Políticas/);

    await page.getByLabel(/Antelación sin penalización/).fill("900");
    await page.getByRole("button", { name: "Guardar políticas" }).click();

    await expect(
      page.getByText(/tiene un valor fuera de lo permitido/),
    ).toBeVisible();
  });
});

import { expect, test, type Page } from "@playwright/test";
import {
  clicConEfecto,
  CUENTAS,
  esperarToast,
  iniciarSesion,
  resembrar,
} from "./apoyo";

/**
 * Alta de pacientes en mostrador y en consultorio (spec §5, §9.5).
 *
 * Hasta ahora un expediente solo nacía si el paciente se registraba solo en
 * la app. Estas pruebas cubren las dos puertas nuevas —recepción y cualquier
 * profesional— y las dos reglas que las sostienen: sin consentimiento no se
 * abre nada, y sin correo el expediente existe pero la cuenta todavía no.
 */

const dialogo = (page: Page) => page.getByRole("dialog");

async function abrirFormulario(page: Page) {
  await clicConEfecto(
    () => page.getByRole("button", { name: "Nuevo paciente" }).click(),
    () => expect(dialogo(page).getByText("Nuevo paciente")).toBeVisible(),
  );
}

async function llenarFormulario(
  page: Page,
  datos: {
    nombre: string;
    nacimiento: string;
    telefono?: string;
    correo?: string;
    privacidad?: boolean;
  },
) {
  const d = dialogo(page);
  await d.getByLabel("Nombre completo").fill(datos.nombre);
  await d.getByLabel("Fecha de nacimiento").fill(datos.nacimiento);
  if (datos.telefono) await d.getByLabel("Teléfono").fill(datos.telefono);
  if (datos.correo) await d.getByLabel("Correo").fill(datos.correo);
  if (datos.privacidad !== false) {
    await d
      .getByRole("checkbox", { name: /aceptó el aviso de privacidad/ })
      .click();
  }
}

/** La contraseña temporal solo se enseña una vez; aquí la leemos de ahí. */
async function claveTemporal(page: Page): Promise<string> {
  const code = dialogo(page).locator("code").first();
  await expect(code).toBeVisible();
  return ((await code.textContent()) ?? "").trim();
}

async function entrarCon(page: Page, correo: string, clave: string) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("Correo o teléfono").fill(correo);
  await page.getByLabel("Contraseña").fill(clave);
  await page.getByRole("button", { name: "Entrar" }).click();
}

test.describe("recepción da de alta a un paciente", () => {
  test.beforeAll(resembrar);

  test.beforeEach(async ({ page }) => {
    await iniciarSesion(page, CUENTAS.recepcion, /\/admin/);
    await page.goto("/admin/recepcion");
  });

  test("abre el expediente y entrega una contraseña que de verdad sirve", async ({
    page,
  }) => {
    const correo = "teresa.villarreal@example.com";

    await abrirFormulario(page);
    await llenarFormulario(page, {
      nombre: "Teresa Villarreal Cantú",
      nacimiento: "1988-03-12",
      telefono: "8115550199",
      correo,
    });

    await clicConEfecto(
      () => dialogo(page).getByRole("button", { name: "Abrir expediente" }).click(),
      () => esperarToast(page, /Expediente PAC-\d{5} abierto/),
    );

    await expect(dialogo(page).getByText("Folio del expediente")).toBeVisible();
    // El folio sale dos veces, en el subtítulo y en el bloque grande.
    await expect(dialogo(page).getByText(/^PAC-\d{5}$/)).toBeVisible();

    // La prueba de fuego: la contraseña que le dictan al paciente funciona.
    const clave = await claveTemporal(page);
    expect(clave).toMatch(/^Vital-/);

    await entrarCon(page, correo, clave);
    await page.waitForURL(/\/app$/);
    await expect(
      page.getByText("Teresa", { exact: false }).first(),
    ).toBeVisible();
  });

  test("avisa de que ya existe un expediente parecido", async ({ page }) => {
    await abrirFormulario(page);
    await dialogo(page).getByLabel("Nombre completo").fill("Mariana López Herrera");

    await expect(
      dialogo(page).getByText("Ya hay un expediente parecido"),
    ).toBeVisible({ timeout: 10_000 });
    await expect(dialogo(page).getByText("Nombre parecido")).toBeVisible();
    await expect(dialogo(page).getByText(/PAC-\d{5}/).first()).toBeVisible();
  });

  /**
   * Datos de salud son datos personales sensibles: sin consentimiento expreso
   * no se abre nada (LFPDPPP, spec §13).
   */
  test("no abre el expediente sin el aviso de privacidad", async ({ page }) => {
    await abrirFormulario(page);
    await llenarFormulario(page, {
      nombre: "Rodrigo Nava Esquivel",
      nacimiento: "1975-09-01",
      privacidad: false,
    });

    await clicConEfecto(
      () => dialogo(page).getByRole("button", { name: "Abrir expediente" }).click(),
      () =>
        expect(dialogo(page).getByRole("alert")).toContainText(
          "aviso de privacidad",
        ),
    );

    // Y sigue en el formulario, no en la pantalla de resultado.
    await expect(dialogo(page).getByText("Folio del expediente")).toHaveCount(0);
  });
});

test.describe("alta sin correo", () => {
  test.beforeAll(resembrar);

  test("queda como pendiente y recepción le da acceso después", async ({
    page,
  }) => {
    await iniciarSesion(page, CUENTAS.recepcion, /\/admin/);
    await page.goto("/admin/recepcion");

    await abrirFormulario(page);
    await llenarFormulario(page, {
      nombre: "Gerardo Peña Molina",
      nacimiento: "1962-11-23",
      telefono: "8115550123",
    });

    await clicConEfecto(
      () => dialogo(page).getByRole("button", { name: "Abrir expediente" }).click(),
      () => esperarToast(page, /abierto/),
    );

    // No hay contraseña que dictar: la cuenta nace sin poder entrar.
    await expect(
      dialogo(page).getByText("todavía no puede entrar a la app"),
    ).toBeVisible();
    await expect(dialogo(page).getByText("Contraseña temporal")).toHaveCount(0);

    await dialogo(page).getByRole("button", { name: "Listo" }).click();

    // El pendiente queda a la vista para que nadie se olvide de él.
    const pendientes = page
      .getByRole("list")
      .filter({ hasText: "Gerardo Peña Molina" })
      .first();
    await expect(pendientes).toBeVisible({ timeout: 10_000 });

    await clicConEfecto(
      () =>
        pendientes.getByRole("button", { name: "Dar acceso" }).first().click(),
      () => expect(dialogo(page).getByText("Dar acceso a la app")).toBeVisible(),
    );

    const correo = "gerardo.pena@example.com";
    await dialogo(page).getByLabel("Correo del paciente").fill(correo);
    await clicConEfecto(
      () => dialogo(page).getByRole("button", { name: "Dar acceso" }).click(),
      () => esperarToast(page, /ya puede entrar/),
    );

    const clave = await claveTemporal(page);
    await dialogo(page).getByRole("button", { name: "Listo" }).click();

    // Resuelto el pendiente, desaparece de la lista.
    await expect(page.getByText("Gerardo Peña Molina")).toHaveCount(0, {
      timeout: 10_000,
    });

    await entrarCon(page, correo, clave);
    await page.waitForURL(/\/app$/);
  });
});

test.describe("un médico da de alta al paciente que atiende", () => {
  test.beforeAll(resembrar);

  /**
   * El caso que obligó a ensanchar la relación de atención: sin contarla, el
   * médico crearía el expediente y acto seguido se toparía con "no tienes una
   * relación de atención con este paciente".
   */
  test("lo da de alta y entra en el expediente que acaba de abrir", async ({
    page,
  }) => {
    await iniciarSesion(page, CUENTAS.medico, /\/pro/);
    await page.goto("/pro/pacientes");

    await abrirFormulario(page);
    await llenarFormulario(page, {
      nombre: "Ismael Cordero Fuentes",
      nacimiento: "1994-06-30",
      correo: "ismael.cordero@example.com",
    });

    await clicConEfecto(
      () => dialogo(page).getByRole("button", { name: "Abrir expediente" }).click(),
      () => esperarToast(page, /abierto/),
    );

    await clicConEfecto(
      () => dialogo(page).getByRole("link", { name: "Abrir expediente" }).click(),
      () => expect(page).toHaveURL(/\/pro\/pacientes\/[a-z0-9]+$/),
    );

    await expect(
      page.getByRole("heading", { name: "Ismael Cordero Fuentes" }),
    ).toBeVisible();
    await expect(page.getByText("Sin acceso a este expediente")).toHaveCount(0);

    // Y aparece en su lista, no solo al final de un enlace.
    await page.goto("/pro/pacientes");
    await expect(page.getByText("Ismael Cordero Fuentes")).toBeVisible();
  });
});

/*
 * El agujero que destapó la primera prueba en producción: el médico abría el
 * expediente sin correo y después no tenía por dónde capturarlo. No puede
 * entrar al panel de recepción, así que el pendiente era suyo y sin salida.
 */
test.describe("el médico completa el correo que faltó", () => {
  test.beforeAll(resembrar);

  test("lo captura en el mismo resumen del alta", async ({ page }) => {
    await iniciarSesion(page, CUENTAS.medico, /\/pro/);
    await page.goto("/pro/pacientes");

    await abrirFormulario(page);
    await llenarFormulario(page, {
      nombre: "Lucía Barrera Nieto",
      nacimiento: "1991-02-08",
    });

    await clicConEfecto(
      () => dialogo(page).getByRole("button", { name: "Abrir expediente" }).click(),
      () => esperarToast(page, /abierto/),
    );

    await clicConEfecto(
      () => dialogo(page).getByRole("button", { name: "Capturar correo ahora" }).click(),
      () => expect(dialogo(page).getByLabel("Correo del paciente")).toBeVisible(),
    );

    const correo = "lucia.barrera@example.com";
    await dialogo(page).getByLabel("Correo del paciente").fill(correo);
    await clicConEfecto(
      () => dialogo(page).getByRole("button", { name: "Dar acceso" }).click(),
      () => esperarToast(page, /ya puede entrar/),
    );

    const clave = await claveTemporal(page);
    expect(clave).toMatch(/^Vital-/);

    await entrarCon(page, correo, clave);
    await page.waitForURL(/\/app$/);
  });

  test("y si lo deja pendiente, lo resuelve desde su lista", async ({ page }) => {
    await iniciarSesion(page, CUENTAS.medico, /\/pro/);
    await page.goto("/pro/pacientes");

    await abrirFormulario(page);
    await llenarFormulario(page, {
      nombre: "Esteban Quiroga Mena",
      nacimiento: "1980-07-19",
    });

    await clicConEfecto(
      () => dialogo(page).getByRole("button", { name: "Abrir expediente" }).click(),
      () => esperarToast(page, /abierto/),
    );
    await dialogo(page).getByRole("button", { name: "Dar de alta a otro" }).click();
    await page.getByRole("button", { name: "Cancelar" }).click();

    const fila = page
      .getByRole("listitem")
      .filter({ hasText: "Esteban Quiroga Mena" })
      .first();
    await expect(fila).toBeVisible({ timeout: 10_000 });

    await clicConEfecto(
      () => fila.getByRole("button", { name: "Dar acceso a la app" }).click(),
      () => expect(dialogo(page).getByLabel("Correo del paciente")).toBeVisible(),
    );

    await dialogo(page)
      .getByLabel("Correo del paciente")
      .fill("esteban.quiroga@example.com");
    await clicConEfecto(
      () => dialogo(page).getByRole("button", { name: "Dar acceso" }).click(),
      () => esperarToast(page, /ya puede entrar/),
    );

    await claveTemporal(page);
    await dialogo(page).getByRole("button", { name: "Listo" }).click();

    // Resuelto el pendiente, el botón desaparece de su fila.
    await expect(
      page
        .getByRole("listitem")
        .filter({ hasText: "Esteban Quiroga Mena" })
        .getByRole("button", { name: "Dar acceso a la app" }),
    ).toHaveCount(0, { timeout: 10_000 });
  });
});

test.describe("quién no puede dar de alta", () => {
  test.beforeAll(resembrar);

  test("dirección entra a Recepción de solo lectura y no ve el alta", async ({
    page,
  }) => {
    await iniciarSesion(page, CUENTAS.direccion, /\/admin/);
    await page.goto("/admin/recepcion");

    await expect(
      page.getByRole("heading", { name: "Recepción" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Nuevo paciente" }),
    ).toHaveCount(0);
  });
});

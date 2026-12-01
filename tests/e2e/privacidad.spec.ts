import { expect, test } from "@playwright/test";
import { CUENTAS, fixtures, iniciarSesion, resembrar } from "./apoyo";

/**
 * Criterio de aceptación §17.8: la autorización se verifica **en el servidor**,
 * no solo en la interfaz. Un fisioterapeuta no puede leer por API el
 * expediente de Psicología ni el de Nutrición sin una referencia vigente.
 */

test.beforeAll(resembrar);

test("el fisioterapeuta no descarga documentos de otra área sin referencia", async ({
  page,
}) => {
  await iniciarSesion(page, CUENTAS.fisio, /\/pro$/);

  // No existe referencia Nutrición → Fisio.
  const nutri = await page.request.get(
    `/api/documentos?tipo=indicaciones&id=${fixtures().instrucciones.nutri}`,
  );
  expect(nutri.status()).toBe(403);
  expect(await nutri.text()).toContain("referencia interna");

  // Psicología está bloqueada siempre, bajo cualquier circunstancia.
  const psico = await page.request.get(
    `/api/documentos?tipo=indicaciones&id=${fixtures().instrucciones.psico}`,
  );
  expect(psico.status()).toBe(403);
  expect(await psico.text()).toContain("Psicología");
});

test("el fisioterapeuta sí lee su propia área", async ({ page }) => {
  await iniciarSesion(page, CUENTAS.fisio, /\/pro$/);

  const propio = await page.request.get(
    `/api/documentos?tipo=indicaciones&id=${fixtures().instrucciones.fisio}`,
  );
  expect(propio.status()).toBe(200);
  expect(propio.headers()["content-type"]).toContain("application/pdf");
});

test("el fisioterapeuta lee lo compartido por una referencia vigente", async ({
  page,
}) => {
  await iniciarSesion(page, CUENTAS.fisio, /\/pro$/);

  // El seed deja una referencia aceptada de Laboratorio hacia Fisio.
  const respuesta = await page.request.get(
    `/api/documentos?tipo=laboratorio&id=${fixtures().estudioListoId}`,
  );
  expect(respuesta.status()).toBe(200);
  expect(respuesta.headers()["content-type"]).toContain("application/pdf");
});

test("la nutrióloga tampoco entra al expediente de Psicología", async ({
  page,
}) => {
  await iniciarSesion(page, CUENTAS.nutri, /\/pro$/);

  const psico = await page.request.get(
    `/api/documentos?tipo=indicaciones&id=${fixtures().instrucciones.psico}`,
  );
  expect(psico.status()).toBe(403);
});

test("un paciente no descarga el expediente de otro", async ({ page }) => {
  await iniciarSesion(page, CUENTAS.paciente, /\/app$/);

  if (fixtures().estudioDeOtroId) {
    const ajeno = await page.request.get(
      `/api/documentos?tipo=laboratorio&id=${fixtures().estudioDeOtroId}`,
    );
    expect(ajeno.status()).toBeGreaterThanOrEqual(400);
  }

  // Su propia receta sí.
  const propia = await page.request.get(
    `/api/documentos?tipo=receta&id=${fixtures().recetaId}`,
  );
  expect(propia.status()).toBe(200);
});

test("los archivos nunca son públicos", async ({ page }) => {
  await iniciarSesion(page, CUENTAS.paciente, /\/app$/);

  const sinToken = await page.request.get("/api/archivos");
  expect(sinToken.status()).toBe(400);

  const tokenInventado = await page.request.get("/api/archivos?t=no-es-un-token");
  expect(tokenInventado.status()).toBe(410);
});

test("sin sesión no se descarga ningún documento", async ({ request }) => {
  const sinSesion = await request.get(
    `/api/documentos?tipo=receta&id=${fixtures().recetaId}`,
  );
  expect(sinSesion.status()).toBe(401);
});

test("el endpoint de laboratorio exige clave de API", async ({ request }) => {
  const sinClave = await request.post("/api/lab/results", {
    data: { patientFolio: "PAC-00482", studyName: "X", values: [] },
  });
  expect(sinClave.status()).toBe(401);

  const claveMala = await request.post("/api/lab/results", {
    headers: { "x-api-key": "no-es-la-clave" },
    data: { patientFolio: "PAC-00482", studyName: "X", values: [] },
  });
  expect(claveMala.status()).toBe(401);
});

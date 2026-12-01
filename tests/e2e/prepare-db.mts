/**
 * Crea la base de datos de las pruebas de extremo a extremo.
 *
 * Se ejecuta **antes** que Playwright (ver el script `e2e` en package.json),
 * no como `globalSetup`: Playwright arranca el servidor web primero y este
 * dejaría el archivo bloqueado en Windows.
 */

import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const dbFile = path.join(root, "e2e.db");

for (const suffix of ["", "-journal", "-wal", "-shm"]) {
  try {
    rmSync(`${dbFile}${suffix}`, { force: true });
  } catch (error) {
    console.error(
      `No se pudo borrar ${dbFile}${suffix}. ¿Hay un servidor de pruebas corriendo en el puerto 3100?`,
    );
    throw error;
  }
}

const env = { ...process.env, DATABASE_URL: "file:./e2e.db" };
const run = (args: string[]) =>
  execFileSync("npx", args, {
    cwd: root,
    env,
    stdio: "inherit",
    shell: process.platform === "win32",
  });

run(["prisma", "migrate", "deploy"]);
run(["tsx", "prisma/seed.ts"]);
run(["tsx", "tests/e2e/dump-fixtures.mts"]);

console.info("\n✔ Base de datos de pruebas lista (e2e.db) y fixtures.json escrito\n");

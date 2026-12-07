/**
 * Siembra el escenario de demostración **solo si la base está vacía**.
 *
 * Es lo que corre al arrancar en Railway, antes de `next start`. Tiene que ser
 * idempotente porque se ejecuta en cada arranque del contenedor, y el
 * contenedor se reinicia por motivos que no son un despliegue: un fallo, un
 * cambio de variable, el reciclado de la plataforma.
 *
 * `prisma/seed.ts` empieza borrando todas las tablas, así que llamarlo sin
 * esta comprobación tiraría lo que el cliente hubiera capturado.
 *
 *   npx tsx prisma/seed-if-empty.ts
 */

import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

async function main() {
  const prisma = new PrismaClient({
    adapter: new PrismaBetterSqlite3({
      url: process.env.DATABASE_URL ?? "file:./dev.db",
    }),
  });

  const usuarios = await prisma.user.count();

  if (usuarios > 0) {
    console.info(`· La base ya tiene ${usuarios} usuarios: no se siembra nada.`);

    /*
     * El catálogo de Fisioterapia sí se pone al día en cada arranque, aunque
     * la base tenga datos. No es escenario de demostración: son los ejercicios
     * y los protocolos con los que trabaja la clínica, y tienen que llegar a
     * producción, donde el seed de demostración no vuelve a correr nunca. El
     * sembrador es idempotente y respeta lo que la clínica haya validado o
     * sustituido.
     */
    const { seedCatalogoFisio } = await import("./seed-catalogo");
    await seedCatalogoFisio(prisma);
    await prisma.$disconnect();
    return;
  }

  await prisma.$disconnect();
  console.info("· Base vacía: cargando el escenario de demostración…");
  // Se importa aquí y no arriba para no abrir dos conexiones ni ejecutar el
  // seed por el simple hecho de cargar este archivo. Incluye el catálogo.
  await import("./seed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

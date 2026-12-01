import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * `env("DATABASE_URL")` sería lo natural aquí, pero **lanza** si la variable
 * no está, y este archivo lo carga también `prisma generate`, que solo lee el
 * esquema y no toca la base. Eso rompía el build de Railway, donde las
 * variables del servicio no tienen por qué estar presentes al instalar.
 *
 * El marcador de posición no es un riesgo escondido: quien de verdad usa esta
 * URL en producción es `prisma migrate deploy`, en el arranque, y ahí
 * `src/lib/db.ts` ya falla de forma ruidosa si `DATABASE_URL` no está.
 */
const url = process.env.DATABASE_URL ?? "file:./dev.db";

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: { url },
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
});

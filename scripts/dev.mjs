/**
 * Arranca `next dev` con el directorio de trabajo fijado a la raíz del
 * proyecto.
 *
 * Hace falta porque `DATABASE_URL="file:./dev.db"` es relativo al cwd: si el
 * servidor se lanza desde otra carpeta (por ejemplo desde un gestor de
 * procesos externo), Prisma abriría una base de datos vacía en el lugar
 * equivocado. Con `npm run dev` normal esto ya es correcto; este script existe
 * para los lanzadores que no fijan el cwd.
 */

import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
const child = spawn(process.execPath, [nextBin, "dev", ...process.argv.slice(2)], {
  cwd: root,
  stdio: "inherit",
  env: process.env,
});

child.on("exit", (code) => process.exit(code ?? 0));

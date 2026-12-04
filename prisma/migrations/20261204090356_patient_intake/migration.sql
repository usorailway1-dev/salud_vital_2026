-- Alta de pacientes en mostrador: quien abre el expediente queda registrado.
--
-- `Patient.registeredById` es nulo para los pacientes que se registraron solos
-- desde la app, que son todos los que ya existen; por eso la columna admite
-- nulos y no hay nada que rellenar. SQLite no sabe agregar una llave foránea a
-- una tabla viva, así que Prisma la reconstruye: los datos se copian tal cual.

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Patient" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "folio" TEXT NOT NULL,
    "birthDate" DATETIME NOT NULL,
    "sex" TEXT NOT NULL,
    "allergies" TEXT NOT NULL DEFAULT 'Sin alergias conocidas',
    "address" TEXT,
    "emergencyContact" TEXT,
    "registeredById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Patient_registeredById_fkey" FOREIGN KEY ("registeredById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Patient_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Patient" ("address", "allergies", "birthDate", "createdAt", "emergencyContact", "folio", "id", "sex", "updatedAt", "userId") SELECT "address", "allergies", "birthDate", "createdAt", "emergencyContact", "folio", "id", "sex", "updatedAt", "userId" FROM "Patient";
DROP TABLE "Patient";
ALTER TABLE "new_Patient" RENAME TO "Patient";
CREATE UNIQUE INDEX "Patient_userId_key" ON "Patient"("userId");
CREATE UNIQUE INDEX "Patient_folio_key" ON "Patient"("folio");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

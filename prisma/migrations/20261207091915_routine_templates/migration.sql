-- Plantillas de rutina de Fisioterapia y catálogo de ejercicios con media.
--
-- Nada se pierde: las dos tablas que se reconstruyen —SQLite no sabe cambiar
-- una columna en caliente— copian sus filas tal cual.
--
-- `ProgramExercise.rest` pasa de obligatorio a opcional. Es un dato de la
-- clínica, no una preferencia: de 875 prescripciones reales exportadas de
-- PROET solo 8 anotaban descanso. Obligarlo forzaba a inventar un valor.

-- CreateTable
CREATE TABLE "RoutineTemplate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "source" TEXT NOT NULL DEFAULT 'CLINIC',
    "createdById" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RoutineTemplate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RoutineTemplateItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "templateId" TEXT NOT NULL,
    "exerciseId" TEXT NOT NULL,
    "sets" INTEGER NOT NULL DEFAULT 3,
    "repsOrTime" TEXT NOT NULL,
    "rest" TEXT,
    "rhythm" TEXT,
    "side" TEXT,
    "notes" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "RoutineTemplateItem_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "RoutineTemplate" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RoutineTemplateItem_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "Exercise" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Exercise" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "videoKey" TEXT,
    "imageKey" TEXT,
    "durationLabel" TEXT NOT NULL,
    "instructions" TEXT NOT NULL,
    "tint" TEXT NOT NULL DEFAULT 'ice',
    "mediaStatus" TEXT NOT NULL DEFAULT 'NONE',
    "region" TEXT
);
INSERT INTO "new_Exercise" ("durationLabel", "id", "instructions", "name", "tint", "videoKey") SELECT "durationLabel", "id", "instructions", "name", "tint", "videoKey" FROM "Exercise";
DROP TABLE "Exercise";
ALTER TABLE "new_Exercise" RENAME TO "Exercise";
CREATE INDEX "Exercise_region_idx" ON "Exercise"("region");
CREATE TABLE "new_ProgramExercise" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "programId" TEXT NOT NULL,
    "exerciseId" TEXT NOT NULL,
    "sets" INTEGER NOT NULL,
    "repsOrTime" TEXT NOT NULL,
    "rest" TEXT,
    "rhythm" TEXT,
    "side" TEXT,
    "notes" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "ProgramExercise_programId_fkey" FOREIGN KEY ("programId") REFERENCES "ExerciseProgram" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProgramExercise_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "Exercise" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_ProgramExercise" ("exerciseId", "id", "order", "programId", "repsOrTime", "rest", "rhythm", "sets", "side") SELECT "exerciseId", "id", "order", "programId", "repsOrTime", "rest", "rhythm", "sets", "side" FROM "ProgramExercise";
DROP TABLE "ProgramExercise";
ALTER TABLE "new_ProgramExercise" RENAME TO "ProgramExercise";
CREATE INDEX "ProgramExercise_programId_idx" ON "ProgramExercise"("programId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "RoutineTemplate_name_key" ON "RoutineTemplate"("name");

-- CreateIndex
CREATE INDEX "RoutineTemplate_active_name_idx" ON "RoutineTemplate"("active", "name");

-- CreateIndex
CREATE INDEX "RoutineTemplateItem_templateId_idx" ON "RoutineTemplateItem"("templateId");

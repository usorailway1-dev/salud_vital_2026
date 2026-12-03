-- Archivos adjuntos de un estudio de laboratorio (spec §9.6 "adjuntar PDF").

-- CreateTable
CREATE TABLE "LabDocument" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "studyId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "fileKey" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL DEFAULT 0,
    "uploadedBy" TEXT NOT NULL,
    "visibleToPatient" BOOLEAN NOT NULL DEFAULT true,
    "uploadedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LabDocument_studyId_fkey" FOREIGN KEY ("studyId") REFERENCES "LabStudy" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "LabDocument_studyId_idx" ON "LabDocument"("studyId");

-- AlterTable: `LabStudy.pdfKey` lo sustituye `LabDocument`.
--
-- La columna nunca se leyó: la semilla escribía claves ("seed/quimica-sanguinea.pdf")
-- que no correspondían a ningún archivo en el almacén, así que no hay nada que
-- migrar. Dejarla ahí sería peor que quitarla: el siguiente que abra el esquema
-- la tomaría por el archivo bueno del estudio.
ALTER TABLE "LabStudy" DROP COLUMN "pdfKey";

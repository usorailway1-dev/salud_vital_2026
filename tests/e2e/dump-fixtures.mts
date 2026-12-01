/**
 * Vuelca en `fixtures.json` los identificadores que necesitan las pruebas de
 * extremo a extremo.
 *
 * Se ejecuta después de cada siembra: el seed borra y recrea todo, así que los
 * `cuid` cambian en cada corrida. Las pruebas leen este archivo en vez de
 * consultar la base, porque el cliente generado de Prisma es ESM y el
 * transpilador de Playwright no lo puede cargar.
 */

import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../../src/generated/prisma/client";

const here = path.dirname(fileURLToPath(import.meta.url));

const prisma = new PrismaClient({
  adapter: new PrismaBetterSqlite3({ url: "file:./e2e.db" }),
});

const mariana = await prisma.patient.findUniqueOrThrow({
  where: { folio: "PAC-00482" },
});

const recordOf = (specialty: string) =>
  prisma.clinicalRecord.findFirstOrThrow({
    where: { patientId: mariana.id, specialty },
  });

const [fisio, nutri, psico, medicina] = await Promise.all([
  recordOf("FISIO"),
  recordOf("NUTRI"),
  recordOf("PSICO"),
  recordOf("MEDICINA"),
]);

const instruccionDe = (recordId: string) =>
  prisma.instruction.findFirstOrThrow({ where: { recordId } });

const [insFisio, insNutri, insPsico] = await Promise.all([
  instruccionDe(fisio.id),
  instruccionDe(nutri.id),
  instruccionDe(psico.id),
]);

const estudioListo = await prisma.labStudy.findFirstOrThrow({
  where: { patientId: mariana.id, stage: "READY", name: { contains: "Química" } },
});

const otroPaciente = await prisma.patient.findFirstOrThrow({
  where: { id: { not: mariana.id } },
});

const estudioDeOtro = await prisma.labStudy.findFirst({
  where: { patientId: { not: mariana.id } },
});

const receta = await prisma.prescription.findFirstOrThrow({
  where: { recordId: medicina.id },
});

const referenciaPendiente = await prisma.referral.findFirstOrThrow({
  where: { patientId: mariana.id, status: "AWAITING_PATIENT" },
});

/**
 * Un paciente que nunca ha pisado Fisioterapia: con él se comprueba que una
 * promoción segmentada **no** aparece (criterio §17.9). Se busca por la
 * condición, no por nombre, para que siga sirviendo si el seed cambia de
 * elenco.
 */
const sinFisio = await prisma.user.findFirstOrThrow({
  where: {
    patient: { is: { appointments: { none: { service: { specialty: "FISIO" } } } } },
  },
  select: { email: true, name: true },
});

const fixtures = {
  mariana: { id: mariana.id, folio: mariana.folio },
  otroPaciente: { id: otroPaciente.id, folio: otroPaciente.folio },
  registros: {
    fisio: fisio.id,
    nutri: nutri.id,
    psico: psico.id,
    medicina: medicina.id,
  },
  instrucciones: {
    fisio: insFisio.id,
    nutri: insNutri.id,
    psico: insPsico.id,
  },
  recetaId: receta.id,
  estudioListoId: estudioListo.id,
  estudioDeOtroId: estudioDeOtro?.id ?? null,
  referenciaPendienteId: referenciaPendiente.id,
  pacienteSinFisio: { email: sinFisio.email, nombre: sinFisio.name },
};

writeFileSync(
  path.join(here, "fixtures.json"),
  `${JSON.stringify(fixtures, null, 2)}\n`,
  "utf8",
);

await prisma.$disconnect();

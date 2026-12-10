import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { checkClinicalAccess } from "@/lib/access";
import { logAccess } from "@/lib/audit";
import { age } from "@/lib/format";
import { PAYMENT_METHOD_LABEL, type PaymentMethodKind, type Specialty } from "@/lib/enums";
import type { LabStage } from "@/lib/enums";
import {
  labDocumentFilename,
  patientCanSeeLabDocument,
} from "@/lib/lab-documents";
import { storage } from "@/lib/storage";
import {
  CLINIC_DEFAULT,
  renderInstructionsPdf,
  renderLabReportPdf,
  renderPrescriptionPdf,
  renderReceiptPdf,
  renderRoutinePdf,
  type ClinicIdentity,
  type ExerciseImage,
} from "@/server/pdf/documents";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Genera PDFs reales bajo demanda (spec §2, §7.8).
 * Siempre verifica permisos en el servidor y deja bitácora cuando el acceso
 * viene de una referencia.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return new Response("No autorizado", { status: 401 });

  const tipo = request.nextUrl.searchParams.get("tipo");
  const id = request.nextUrl.searchParams.get("id");
  if (!tipo || !id) return new Response("Faltan parámetros", { status: 400 });

  try {
    switch (tipo) {
      case "receta":
        return await prescription(id, user);
      case "indicaciones":
        return await instructions(id, user);
      case "laboratorio":
        return await labReport(id, user);
      case "laboratorio-archivo":
        return await labFile(id, user);
      case "comprobante":
        return await receipt(id, user);
      case "rutina":
        return await routine(id, user);
      default:
        return new Response("Tipo de documento desconocido", { status: 400 });
    }
  } catch (error) {
    console.error("[documentos]", error);
    return new Response("No pudimos generar el documento", { status: 500 });
  }
}

type User = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

function pdfResponse(buffer: Buffer, filename: string) {
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

/**
 * Membrete: nombre de la marca y sucursal donde se expide el documento.
 *
 * La sucursal importa porque una receta tiene que decir de dónde salió
 * (NOM-004). Si por lo que sea no hay ninguna dada de alta, el documento se
 * emite igual con el nombre de la marca: quedarse sin poder imprimir una
 * receta sería peor.
 */
async function clinicIdentity(): Promise<ClinicIdentity> {
  const branch = await prisma.branch.findFirst({
    select: { name: true, address: true },
    orderBy: { name: "asc" },
  });
  if (!branch) return CLINIC_DEFAULT;
  return {
    ...CLINIC_DEFAULT,
    branchName: branch.name,
    address: branch.address,
  };
}

async function prescription(id: string, user: User) {
  const item = await prisma.prescription.findUnique({
    where: { id },
    include: {
      record: { include: { patient: { include: { user: true } } } },
      professional: { include: { user: true } },
    },
  });
  if (!item) return new Response("No encontrado", { status: 404 });

  const decision = await checkClinicalAccess(user, "clinical:read", {
    patientId: item.record.patientId,
    specialty: item.record.specialty as Specialty,
    itemKind: "PRESCRIPTIONS",
    resourceId: item.id,
  });
  if (!decision.allowed) return new Response(decision.reason, { status: 403 });

  const patient = item.record.patient;
  const clinic = await clinicIdentity();
  const buffer = await renderPrescriptionPdf({
    clinic,
    folio: `RX-${item.id.slice(-6).toUpperCase()}`,
    issuedAt: item.issuedAt,
    validUntil: item.validUntil,
    patientName: patient.user.name,
    patientFolio: patient.folio,
    patientAge: age(patient.birthDate),
    patientSex: patient.sex,
    allergies: patient.allergies,
    professionalName: `${item.professional.title} ${item.professional.user.name}`,
    specialty: item.professional.subspecialty ?? item.professional.specialty,
    cedula: item.professional.cedula,
    items: JSON.parse(item.items),
    indications: item.indications,
    signatureHash: item.signatureHash,
  });

  return pdfResponse(buffer, `receta-${patient.folio}.pdf`);
}

async function instructions(id: string, user: User) {
  const item = await prisma.instruction.findUnique({
    where: { id },
    include: { record: { include: { patient: { include: { user: true } } } } },
  });
  if (!item) return new Response("No encontrado", { status: 404 });

  const decision = await checkClinicalAccess(user, "clinical:read", {
    patientId: item.record.patientId,
    specialty: item.record.specialty as Specialty,
    resourceId: item.id,
  });
  if (!decision.allowed) return new Response(decision.reason, { status: 403 });

  const author = await prisma.professional.findFirst({
    where: { specialty: item.record.specialty },
    include: { user: true },
  });
  const patient = item.record.patient;

  const clinic = await clinicIdentity();
  const buffer = await renderInstructionsPdf({
    clinic,
    folio: `IND-${item.id.slice(-6).toUpperCase()}`,
    issuedAt: item.sentAt ?? item.createdAt,
    patientName: patient.user.name,
    patientFolio: patient.folio,
    patientAge: age(patient.birthDate),
    patientSex: patient.sex,
    allergies: patient.allergies,
    professionalName: author ? `${author.title} ${author.user.name}` : "Salud Vital",
    specialty: author?.subspecialty ?? item.record.specialty,
    cedula: author?.cedula ?? "—",
    rows: JSON.parse(item.rows),
    observations: item.observations,
    signatureHash: item.id,
  });

  return pdfResponse(buffer, `indicaciones-${patient.folio}.pdf`);
}

async function labReport(id: string, user: User) {
  const study = await prisma.labStudy.findUnique({
    where: { id },
    include: {
      patient: { include: { user: true } },
      orderedBy: { include: { user: true } },
    },
  });
  if (!study) return new Response("No encontrado", { status: 404 });
  if (study.stage !== "READY") {
    return new Response("El estudio aún no está validado", { status: 409 });
  }

  const isOwner = user.patientId === study.patientId;
  if (!isOwner) {
    const decision = await checkClinicalAccess(user, "clinical:read", {
      patientId: study.patientId,
      specialty: "LABORATORIO",
      itemKind: "LAB_RESULTS",
      resourceId: study.id,
    });
    const isLabStaff = user.roles.includes("LAB");
    if (!decision.allowed && !isLabStaff) {
      return new Response(decision.reason, { status: 403 });
    }
    if (isLabStaff) {
      await logAccess({
        actorId: user.id,
        patientId: study.patientId,
        resourceType: "LAB_STUDY",
        resourceId: study.id,
      });
    }
  } else if (!study.seenByPatientAt) {
    await prisma.labStudy.update({
      where: { id: study.id },
      data: { seenByPatientAt: new Date() },
    });
  }

  const clinic = await clinicIdentity();
  const buffer = await renderLabReportPdf({
    clinic,
    folio: `LAB-${study.id.slice(-6).toUpperCase()}`,
    studyName: study.name,
    patientName: study.patient.user.name,
    patientFolio: study.patient.folio,
    patientAge: age(study.patient.birthDate),
    patientSex: study.patient.sex,
    sampleTakenAt: study.sampleTakenAt,
    validatedAt: study.validatedAt ?? new Date(),
    orderedBy: study.orderedBy
      ? `${study.orderedBy.title} ${study.orderedBy.user.name}`
      : null,
    values: JSON.parse(study.values),
    signatureHash: study.id,
  });

  return pdfResponse(buffer, `resultado-${study.patient.folio}.pdf`);
}

/**
 * Archivo que el laboratorio adjuntó al estudio (spec §9.6).
 *
 * No usa URL firmada: los permisos se vuelven a comprobar aquí, en el momento
 * de la descarga. Así el enlace no caduca mientras el paciente tiene la
 * pantalla abierta, y revocar el acceso —quitar la casilla de visible, borrar
 * el archivo— surte efecto de inmediato y no a los cinco minutos.
 */
async function labFile(id: string, user: User) {
  const document = await prisma.labDocument.findUnique({
    where: { id },
    include: {
      study: {
        select: {
          id: true,
          patientId: true,
          stage: true,
          seenByPatientAt: true,
        },
      },
    },
  });
  if (!document) return new Response("No encontrado", { status: 404 });

  const { study } = document;
  const isOwner = user.patientId === study.patientId;

  if (isOwner) {
    // El paciente solo alcanza lo publicado y marcado como visible.
    const visible = patientCanSeeLabDocument({
      stage: study.stage as LabStage,
      visibleToPatient: document.visibleToPatient,
    });
    if (!visible) return new Response("No encontrado", { status: 404 });

    if (!study.seenByPatientAt) {
      await prisma.labStudy.update({
        where: { id: study.id },
        data: { seenByPatientAt: new Date() },
      });
    }
  } else {
    const isLabStaff = user.roles.includes("LAB");
    const decision = await checkClinicalAccess(user, "clinical:read", {
      patientId: study.patientId,
      specialty: "LABORATORIO",
      itemKind: "LAB_RESULTS",
      resourceId: study.id,
    });
    if (!decision.allowed && !isLabStaff) {
      return new Response(decision.reason, { status: 403 });
    }
    if (isLabStaff) {
      await logAccess({
        actorId: user.id,
        patientId: study.patientId,
        resourceType: "LAB_STUDY",
        resourceId: study.id,
      });
    }
  }

  let data: Buffer;
  try {
    data = await storage.get(document.fileKey);
  } catch {
    return new Response("No encontramos el archivo", { status: 404 });
  }

  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": document.mime,
      "Content-Length": String(data.byteLength),
      "Cache-Control": "private, no-store",
      "Content-Disposition": `inline; filename="${labDocumentFilename(document.title, document.mime)}"`,
    },
  });
}

async function receipt(id: string, user: User) {
  const appointment = await prisma.appointment.findUnique({
    where: { id },
    include: {
      patient: { include: { user: true } },
      professional: { include: { user: true } },
      service: true,
      payments: true,
    },
  });
  if (!appointment) return new Response("No encontrado", { status: 404 });

  const allowed =
    user.patientId === appointment.patientId ||
    user.roles.includes("RECEPTION") ||
    user.roles.includes("DIRECTOR") ||
    user.roles.includes("SUPERADMIN");
  if (!allowed) return new Response("Sin acceso", { status: 403 });

  const paid = appointment.payments.filter((p) => p.status === "PAID");
  if (paid.length === 0) {
    return new Response("Esta cita no tiene pagos registrados", { status: 409 });
  }

  const clinic = await clinicIdentity();
  const buffer = await renderReceiptPdf({
    clinic,
    folio: appointment.folio,
    issuedAt: paid[0].paidAt ?? appointment.startsAt,
    patientName: appointment.patient.user.name,
    patientFolio: appointment.patient.folio,
    concept: appointment.service.name,
    professionalName: `${appointment.professional.title} ${appointment.professional.user.name}`,
    appointmentAt: appointment.startsAt,
    lines: paid.map((p) => ({
      label: `${appointment.service.name} · ${PAYMENT_METHOD_LABEL[p.method as PaymentMethodKind] ?? p.method}`,
      amount: p.amount,
    })),
    total: paid.reduce((sum, p) => sum + p.amount, 0),
    method:
      PAYMENT_METHOD_LABEL[paid[0].method as PaymentMethodKind] ?? paid[0].method,
  });

  return pdfResponse(buffer, `comprobante-${appointment.folio}.pdf`);
}

/**
 * Lee la ilustración de un ejercicio para incrustarla en el PDF.
 *
 * El formato se deduce de los primeros bytes y no de la extensión de la
 * clave: lo que decide si el documento se puede dibujar es el contenido, y
 * una clave mal nombrada reventaría la generación entera de la hoja.
 *
 * `@react-pdf` solo dibuja PNG y JPEG. El sistema admite además WebP en las
 * subidas (`ALLOWED_MIME`), así que ese caso existe y se trata como "sin
 * ilustración" en vez de romper la descarga: la rutina es lo que el paciente
 * se lleva a casa y vale más sin un dibujo que no salir.
 *
 * Lo mismo con el archivo que falta. En producción el almacenamiento vive en
 * un volumen y la base en otro archivo del mismo volumen, pero un respaldo
 * restaurado a medias puede dejar la clave apuntando a nada.
 */
async function exerciseImage(
  key: string | null,
): Promise<ExerciseImage | null> {
  if (!key) return null;
  try {
    const data = await storage.get(key);
    if (data.length > 4 && data.readUInt32BE(0) === 0x89504e47) {
      return { data, format: "png" };
    }
    if (data.length > 3 && data[0] === 0xff && data[1] === 0xd8) {
      return { data, format: "jpg" };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Rutina de ejercicios en papel (spec §8.2).
 *
 * La imprimen dos personas distintas: el fisioterapeuta, que se la entrega al
 * paciente en la sesión, y el propio paciente desde su app. Por eso el acceso
 * se resuelve por las dos vías y el nombre que firma la hoja no es el de quien
 * imprime, sino el del fisioterapeuta que la prescribió: una rutina firmada
 * por el paciente no valdría de nada.
 */
async function routine(id: string, user: User) {
  const program = await prisma.exerciseProgram.findUnique({
    where: { id },
    include: {
      record: { include: { patient: { include: { user: true } } } },
      exercises: { orderBy: { order: "asc" }, include: { exercise: true } },
    },
  });
  if (!program) return new Response("No encontrado", { status: 404 });

  const patient = program.record.patient;
  const esSuya = user.patientId === patient.id;

  if (!esSuya) {
    const decision = await checkClinicalAccess(user, "clinical:read", {
      patientId: patient.id,
      specialty: program.record.specialty as Specialty,
      resourceId: program.id,
    });
    if (!decision.allowed) return new Response(decision.reason, { status: 403 });
  }

  if (program.exercises.length === 0) {
    return new Response("Esta rutina todavía no tiene ejercicios", {
      status: 409,
    });
  }

  /*
   * Quién firma: el fisioterapeuta que atiende al paciente. Se busca por su
   * última cita de Fisioterapia; si el paciente nunca ha tenido una —puede
   * pasar con un alta reciente— se usa al profesional que está imprimiendo,
   * y si tampoco lo hay, la hoja sale sin firma antes que no salir.
   */
  const cita = await prisma.appointment.findFirst({
    where: {
      patientId: patient.id,
      service: { specialty: "FISIO" },
      status: { not: "CANCELLED" },
    },
    orderBy: { startsAt: "desc" },
    include: { professional: { include: { user: true } } },
  });

  const propio =
    user.professional?.specialty === "FISIO"
      ? await prisma.professional.findUnique({
          where: { id: user.professional.id },
          include: { user: true },
        })
      : null;

  const firma = cita?.professional ?? propio;

  const [clinic, provisionales, imagenes] = await Promise.all([
    clinicIdentity(),
    prisma.exercise.count({
      where: {
        mediaStatus: "PROVISIONAL",
        id: { in: program.exercises.map((item) => item.exerciseId) },
      },
    }),
    Promise.all(
      program.exercises.map((item) => exerciseImage(item.exercise.imageKey)),
    ),
  ]);

  const buffer = await renderRoutinePdf({
    folio: `RUT-${program.id.slice(-6).toUpperCase()}`,
    issuedAt: program.updatedAt,
    programName: program.name,
    weekCurrent: program.weekCurrent,
    weekTotal: program.weekTotal,
    estimatedMinutes: program.estimatedMinutes,
    patientName: patient.user.name,
    patientFolio: patient.folio,
    patientAge: age(patient.birthDate),
    patientSex: patient.sex,
    allergies: patient.allergies,
    professionalName: firma
      ? `${firma.title} ${firma.user.name}`
      : "Fisioterapia · Salud Vital",
    specialty: firma?.subspecialty ?? "Fisioterapia",
    cedula: firma?.cedula ?? "—",
    exercises: program.exercises.map((item, index) => ({
      name: item.exercise.name,
      sets: item.sets,
      repsOrTime: item.repsOrTime,
      rest: item.rest,
      rhythm: item.rhythm,
      side: item.side,
      notes: item.notes,
      instructions: item.exercise.instructions,
      image: imagenes[index] ?? null,
    })),
    hasProvisionalMedia: provisionales > 0,
    clinic,
  });

  return pdfResponse(buffer, `rutina-${patient.folio}.pdf`);
}

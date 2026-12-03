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
  renderInstructionsPdf,
  renderLabReportPdf,
  renderPrescriptionPdf,
  renderReceiptPdf,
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
  const buffer = await renderPrescriptionPdf({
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

  const buffer = await renderInstructionsPdf({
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

  const buffer = await renderLabReportPdf({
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

  const buffer = await renderReceiptPdf({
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

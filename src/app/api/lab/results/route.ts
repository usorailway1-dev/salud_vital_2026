import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notifyPatient, notifyProfessional } from "@/lib/notify";
import { publishAll } from "@/lib/events";
import { safeEqual } from "@/lib/crypto";
import { LAB_FLAGS } from "@/lib/enums";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Endpoint para que el equipo de laboratorio publique resultados (spec §9.7, §12.5).
 *
 * Autenticación por clave de API en la cabecera `x-api-key`.
 *
 * Ejemplo:
 *   POST /api/lab/results
 *   x-api-key: <LAB_API_KEY>
 *   {
 *     "patientFolio": "PAC-00482",
 *     "studyName": "Química sanguínea 24 elementos",
 *     "sampleTakenAt": "2026-11-24T14:15:00.000Z",
 *     "values": [
 *       { "analyte": "Glucosa", "value": "92", "unit": "mg/dL",
 *         "refRange": "70 – 99", "flag": "NORMAL" }
 *     ]
 *   }
 *
 * Si `flag` se omite, se infiere del rango de referencia cuando es numérico.
 */

const bodySchema = z.object({
  patientFolio: z.string().min(1),
  studyName: z.string().min(1),
  /** Si se envía, actualiza ese estudio en vez de crear uno nuevo. */
  studyId: z.string().optional(),
  sampleTakenAt: z.string().optional(),
  notifyPatient: z.boolean().optional(),
  values: z
    .array(
      z.object({
        analyte: z.string().min(1),
        value: z.string().min(1),
        unit: z.string().default(""),
        refRange: z.string().default(""),
        flag: z.enum(LAB_FLAGS).optional(),
      }),
    )
    .min(1),
});

/** Deduce Normal/Alto/Bajo de un rango tipo "70 – 99" o "< 200". */
function inferFlag(value: string, refRange: string): "NORMAL" | "HIGH" | "LOW" {
  const numeric = Number(value.replace(",", "."));
  if (!Number.isFinite(numeric) || !refRange) return "NORMAL";

  const between = refRange.match(/(-?[\d.]+)\s*[–\-a]\s*(-?[\d.]+)/);
  if (between) {
    const low = Number(between[1]);
    const high = Number(between[2]);
    if (numeric < low) return "LOW";
    if (numeric > high) return "HIGH";
    return "NORMAL";
  }

  const under = refRange.match(/<\s*(-?[\d.]+)/);
  if (under) return numeric >= Number(under[1]) ? "HIGH" : "NORMAL";

  const over = refRange.match(/>\s*(-?[\d.]+)/);
  if (over) return numeric <= Number(over[1]) ? "LOW" : "NORMAL";

  return "NORMAL";
}

export async function POST(request: NextRequest) {
  const expected = process.env.LAB_API_KEY;
  const provided = request.headers.get("x-api-key");
  if (!expected || !provided || !safeEqual(provided, expected)) {
    return Response.json({ error: "Clave de API inválida." }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ error: "El cuerpo no es JSON válido." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return Response.json(
      { error: "Datos inválidos.", issues: parsed.error.issues },
      { status: 422 },
    );
  }
  const body = parsed.data;

  const patient = await prisma.patient.findUnique({
    where: { folio: body.patientFolio },
  });
  if (!patient) {
    return Response.json(
      { error: `No existe el expediente ${body.patientFolio}.` },
      { status: 404 },
    );
  }

  const values = body.values.map((v) => ({
    ...v,
    flag: v.flag ?? inferFlag(v.value, v.refRange),
  }));

  const now = new Date();
  const data = {
    stage: "READY",
    validatedAt: now,
    values: JSON.stringify(values),
    sampleTakenAt: body.sampleTakenAt ? new Date(body.sampleTakenAt) : undefined,
    notifyPatient: body.notifyPatient ?? true,
  };

  const study = body.studyId
    ? await prisma.labStudy.update({ where: { id: body.studyId }, data })
    : await prisma.labStudy.create({
        data: {
          patientId: patient.id,
          name: body.studyName,
          ...data,
          sampleTakenAt: body.sampleTakenAt ? new Date(body.sampleTakenAt) : now,
        },
      });

  await audit({
    action: "LAB_RESULT_PUBLISHED",
    entityType: "LabStudy",
    entityId: study.id,
    detail: { source: "api", analytes: values.length },
  });

  if (study.notifyPatient) {
    await notifyPatient(patient.id, {
      type: "LAB_READY",
      title: "Tus resultados están listos",
      body: `${study.name}, validada hoy.`,
      link: "/app/laboratorio",
      channels: ["INAPP", "PUSH", "EMAIL"],
      externalBody:
        "Ya tienes un resultado de laboratorio disponible en tu app de Salud Vital.",
    });
  }

  if (study.orderedById) {
    await notifyProfessional(study.orderedById, {
      type: "LAB_READY",
      title: "Resultado validado",
      body: `${study.name} · expediente ${patient.folio}`,
      link: "/pro",
    });
  }

  publishAll([`patient:${patient.id}`, "ops"], {
    type: "lab:ready",
    studyId: study.id,
  });

  return Response.json({
    ok: true,
    studyId: study.id,
    stage: study.stage,
    values,
  });
}

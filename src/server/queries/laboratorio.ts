import "server-only";

import { prisma } from "@/lib/db";
import {
  LAB_FLAG_LABEL,
  LAB_STAGES,
  LAB_STAGE_LABEL,
  type LabFlag,
  type LabStage,
} from "@/lib/enums";
import {
  isImageMime,
  labDocumentFilename,
  labDocumentKindLabel,
} from "@/lib/lab-documents";
import { fileSize, relativeDay, shortDate, shortDateTime, time } from "@/lib/format";

/**
 * Consultas de Laboratorio (spec §7.10 paciente, §9.7 panel del área).
 *
 * La pantalla del paciente filtra siempre por su `patientId`; el panel del
 * área ve todos los estudios, pero solo lo suyo: nombre del paciente, folio,
 * estudio y valores. Nada de diagnósticos, notas ni otras especialidades
 * (spec §4.2 regla 7).
 *
 * Devuelven DTO planos (fechas ya formateadas) para poder pasarlos a
 * componentes de cliente sin instancias de `Date`.
 */

// ------------------------------------------------------------- Valores JSON

export type LabValueRow = {
  analyte: string;
  value: string;
  unit: string;
  refRange: string;
  flag: LabFlag;
  flagLabel: string;
};

const FLAGS: readonly string[] = ["NORMAL", "HIGH", "LOW"];

/** `LabStudy.values` es JSON en texto; lo normalizamos a filas tipadas. */
export function parseLabValues(json: string): LabValueRow[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  return parsed.flatMap((item) => {
    if (typeof item !== "object" || item === null) return [];
    const row = item as Record<string, unknown>;
    const analyte = typeof row.analyte === "string" ? row.analyte : "";
    if (!analyte) return [];
    const flag: LabFlag =
      typeof row.flag === "string" && FLAGS.includes(row.flag)
        ? (row.flag as LabFlag)
        : "NORMAL";

    return [
      {
        analyte,
        value: typeof row.value === "string" ? row.value : String(row.value ?? ""),
        unit: typeof row.unit === "string" ? row.unit : "",
        refRange: typeof row.refRange === "string" ? row.refRange : "",
        flag,
        flagLabel: LAB_FLAG_LABEL[flag],
      },
    ];
  });
}

const stageIndexOf = (stage: string): number => {
  const index = LAB_STAGES.indexOf(stage as LabStage);
  return index === -1 ? 0 : index;
};

// -------------------------------------------------- Documentos adjuntos

/**
 * Un archivo adjunto tal como se dibuja, en el panel o en la app.
 *
 * `downloadUrl` no es una URL firmada sino el endpoint que vuelve a comprobar
 * permisos al descargar. Una firma de cinco minutos caducaría con la pantalla
 * abierta —que es exactamente lo que hace un paciente que entra, lee sus
 * valores y luego decide bajar el PDF— y devolvería un enlace vencido.
 */
export type LabDocumentDTO = {
  id: string;
  title: string;
  kindLabel: string;
  sizeLabel: string;
  isImage: boolean;
  downloadUrl: string;
  downloadName: string;
};

export type LabDocumentAdminRow = LabDocumentDTO & {
  visibleToPatient: boolean;
  uploadedLabel: string;
  uploadedByName: string;
};

const documentSelect = {
  id: true,
  title: true,
  mime: true,
  sizeBytes: true,
  uploadedAt: true,
  uploadedBy: true,
  visibleToPatient: true,
} as const;

type DocumentRecord = {
  id: string;
  title: string;
  mime: string;
  sizeBytes: number;
};

function toDocumentDTO(doc: DocumentRecord): LabDocumentDTO {
  return {
    id: doc.id,
    title: doc.title,
    kindLabel: labDocumentKindLabel(doc.mime),
    sizeLabel: fileSize(doc.sizeBytes),
    isImage: isImageMime(doc.mime),
    downloadUrl: `/api/documentos?tipo=laboratorio-archivo&id=${doc.id}`,
    downloadName: labDocumentFilename(doc.title, doc.mime),
  };
}

// --------------------------------------------------- Pantalla del paciente

export type LabStageStep = {
  stage: LabStage;
  label: string;
  state: "done" | "current" | "pending";
};

export type LabInProgressStudy = {
  id: string;
  name: string;
  stage: LabStage;
  stageLabel: string;
  /** "Muestra tomada Mar 24 nov · 08:15 · entrega estimada Jue 26 nov" */
  timelineLabel: string;
  steps: LabStageStep[];
  notifyPatient: boolean;
};

export type LabResultStudy = {
  id: string;
  name: string;
  /** "Mar 24 nov · 16:00" */
  dateLabel: string;
  isNew: boolean;
  downloadUrl: string;
  downloadName: string;
  values: LabValueRow[];
  /** Archivos que subió el laboratorio y que el paciente puede abrir. */
  documents: LabDocumentDTO[];
};

export type PatientLabScreen = {
  /** Aviso verde cuando hay un resultado que el paciente no ha abierto. */
  banner: string | null;
  inProgress: LabInProgressStudy[];
  results: LabResultStudy[];
};

function stepsFor(stage: LabStage): LabStageStep[] {
  const current = stageIndexOf(stage);
  return LAB_STAGES.map((value, index) => ({
    stage: value,
    label: LAB_STAGE_LABEL[value],
    state: index < current ? "done" : index === current ? "current" : "pending",
  }));
}

/** "Muestra tomada {fecha y hora} · entrega estimada {fecha}" (spec §7.10). */
function timelineLabel(sampleTakenAt: Date | null, estimatedAt: Date | null): string {
  const parts = [
    sampleTakenAt
      ? `Muestra tomada ${shortDateTime(sampleTakenAt)}`
      : "Muestra pendiente de toma",
  ];
  if (estimatedAt) parts.push(`entrega estimada ${shortDate(estimatedAt)}`);
  return parts.join(" · ");
}

/** Estudios del paciente de la sesión: en proceso y resultados (spec §7.10). */
export async function getPatientLab(
  patientId: string,
): Promise<PatientLabScreen> {
  const studies = await prisma.labStudy.findMany({
    where: { patientId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      stage: true,
      sampleTakenAt: true,
      estimatedAt: true,
      validatedAt: true,
      values: true,
      notifyPatient: true,
      seenByPatientAt: true,
      /*
       * Solo los archivos marcados como visibles. El filtro por etapa no hace
       * falta aquí porque más abajo únicamente los estudios en `READY` llegan
       * a `results`, pero ambas condiciones son la misma regla:
       * `patientCanSeeLabDocument`.
       */
      documents: {
        where: { visibleToPatient: true },
        orderBy: { uploadedAt: "asc" },
        select: documentSelect,
      },
    },
  });

  const inProgress = studies
    .filter((study) => study.stage !== "READY")
    // Primero lo que está más cerca de entregarse.
    .sort((a, b) => stageIndexOf(b.stage) - stageIndexOf(a.stage))
    .map((study) => ({
      id: study.id,
      name: study.name,
      stage: study.stage as LabStage,
      stageLabel: LAB_STAGE_LABEL[study.stage as LabStage] ?? study.stage,
      timelineLabel: timelineLabel(study.sampleTakenAt, study.estimatedAt),
      steps: stepsFor(study.stage as LabStage),
      notifyPatient: study.notifyPatient,
    }));

  const ready = studies
    .filter((study) => study.stage === "READY")
    .sort(
      (a, b) =>
        (b.validatedAt?.getTime() ?? 0) - (a.validatedAt?.getTime() ?? 0),
    );

  const results: LabResultStudy[] = ready.map((study) => ({
    id: study.id,
    name: study.name,
    dateLabel: study.validatedAt ? shortDateTime(study.validatedAt) : "—",
    isNew: study.seenByPatientAt === null,
    downloadUrl: `/api/documentos?tipo=laboratorio&id=${study.id}`,
    downloadName: `${study.name}.pdf`,
    values: parseLabValues(study.values),
    documents: study.documents.map(toDocumentDTO),
  }));

  // El banner solo aparece si queda un resultado sin abrir (spec §6.5).
  const unseen = ready.find((study) => study.seenByPatientAt === null);
  const banner =
    unseen && unseen.validatedAt
      ? `Tus resultados están listos. ${unseen.name}, validada ${relativeDay(unseen.validatedAt)} ${time(unseen.validatedAt)}.`
      : unseen
        ? `Tus resultados están listos. ${unseen.name} ya puede descargarse.`
        : null;

  return { banner, inProgress, results };
}

// ------------------------------------------------------ Panel del área (§9.7)

export type LabQueueRow = {
  id: string;
  studyName: string;
  patientName: string;
  patientFolio: string;
  stage: LabStage;
  stageLabel: string;
  steps: LabStageStep[];
  sampleLabel: string | null;
  estimatedLabel: string | null;
  validatedLabel: string | null;
  orderedByName: string | null;
  notifyPatient: boolean;
  seenByPatient: boolean;
  values: LabValueRow[];
  /** Todos los adjuntos, visibles o no: el panel sí ve los internos. */
  documents: LabDocumentAdminRow[];
  /** Siguiente etapa permitida, o `null` si ya está en la última. */
  nextStage: LabStage | null;
  nextStageLabel: string | null;
};

export type LabQueue = {
  rows: LabQueueRow[];
  counts: Record<LabStage, number>;
  total: number;
  /** Estudios listos que el paciente todavía no abre. */
  pendingToOpen: number;
};

/** Cola completa de estudios por etapa para el panel de Laboratorio. */
export async function getLabQueue(): Promise<LabQueue> {
  const studies = await prisma.labStudy.findMany({
    orderBy: [{ createdAt: "desc" }],
    select: {
      id: true,
      name: true,
      stage: true,
      sampleTakenAt: true,
      estimatedAt: true,
      validatedAt: true,
      values: true,
      notifyPatient: true,
      seenByPatientAt: true,
      patient: {
        select: { folio: true, user: { select: { name: true } } },
      },
      orderedBy: {
        select: { title: true, user: { select: { name: true } } },
      },
      documents: {
        orderBy: { uploadedAt: "asc" },
        select: documentSelect,
      },
    },
  });

  // `LabDocument.uploadedBy` guarda el id sin relación, igual que
  // `ClinicalDocument`: resolvemos los nombres en una sola consulta.
  const uploaderIds = [
    ...new Set(studies.flatMap((s) => s.documents.map((d) => d.uploadedBy))),
  ];
  const uploaders = uploaderIds.length
    ? await prisma.user.findMany({
        where: { id: { in: uploaderIds } },
        select: { id: true, name: true },
      })
    : [];
  const uploaderById = new Map(uploaders.map((u) => [u.id, u.name]));

  const counts: Record<LabStage, number> = {
    SAMPLE: 0,
    ANALYSIS: 0,
    VALIDATION: 0,
    READY: 0,
  };

  const rows: LabQueueRow[] = studies.map((study) => {
    const stage = study.stage as LabStage;
    counts[stage] = (counts[stage] ?? 0) + 1;
    const next = LAB_STAGES[stageIndexOf(stage) + 1] ?? null;

    return {
      id: study.id,
      studyName: study.name,
      patientName: study.patient.user.name,
      patientFolio: study.patient.folio,
      stage,
      stageLabel: LAB_STAGE_LABEL[stage] ?? stage,
      steps: stepsFor(stage),
      sampleLabel: study.sampleTakenAt ? shortDateTime(study.sampleTakenAt) : null,
      estimatedLabel: study.estimatedAt ? shortDate(study.estimatedAt) : null,
      validatedLabel: study.validatedAt ? shortDateTime(study.validatedAt) : null,
      orderedByName: study.orderedBy
        ? `${study.orderedBy.title} ${study.orderedBy.user.name}`
        : null,
      notifyPatient: study.notifyPatient,
      seenByPatient: study.seenByPatientAt !== null,
      values: parseLabValues(study.values),
      documents: study.documents.map((doc) => ({
        ...toDocumentDTO(doc),
        visibleToPatient: doc.visibleToPatient,
        uploadedLabel: shortDateTime(doc.uploadedAt),
        uploadedByName: uploaderById.get(doc.uploadedBy) ?? "Laboratorio",
      })),
      nextStage: next,
      nextStageLabel: next ? LAB_STAGE_LABEL[next] : null,
    };
  });

  return {
    rows,
    counts,
    total: rows.length,
    pendingToOpen: rows.filter((r) => r.stage === "READY" && !r.seenByPatient)
      .length,
  };
}

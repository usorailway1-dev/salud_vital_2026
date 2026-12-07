import "server-only";

import { prisma } from "@/lib/db";
import { checkClinicalAccess, parseSharedItems } from "@/lib/access";
import type { SessionUser } from "@/lib/auth";
import { signedUrl } from "@/lib/storage";
import { age, dayKey, endOfDay, startOfDay, time } from "@/lib/format";
import { isPlaceholderEmail } from "@/lib/patients";
import { exerciseRegionLabel } from "@/lib/exercise-region";
import {
  DOCUMENT_KIND_LABEL,
  SPECIALTIES,
  SPECIALTY_LABEL,
  SPECIALTY_SHORT,
  sexLabel,
  type DocumentKind,
  type ReferralStatus,
  type SharedItemKind,
  type Specialty,
} from "@/lib/enums";

/**
 * Cargadores de datos del Portal profesional (spec §8).
 *
 * Todo lo clínico pasa por `checkClinicalAccess`: estas funciones nunca
 * devuelven contenido de un área a la que el profesional no tenga derecho.
 * Los objetos son planos y serializables para poder cruzar al cliente.
 */

// ---------------------------------------------------------------- Constantes

/** Estados de cita que ocupan un lugar real en la agenda. */
const AGENDA_STATUSES = [
  "PENDING_CONFIRMATION",
  "CONFIRMED",
  "CHECKED_IN",
  "IN_CONSULTATION",
  "COMPLETED",
  "NO_SHOW",
];

/** Áreas cuyo expediente maneja rutinas de ejercicio. */
const SPECIALTIES_WITH_ROUTINES: Specialty[] = ["FISIO"];

/** Estados en los que una referencia recibida sigue viva para el destino. */
const INBOX_STATUSES: ReferralStatus[] = [
  "AWAITING_PATIENT",
  "AUTHORIZED",
  "ACCEPTED",
  "SCHEDULED",
];

// ------------------------------------------------------------------ Barra

export type RecentPatient = {
  id: string;
  name: string;
  initials: string;
  avatarColor: string;
  folio: string;
};

export type ProShell = {
  pendingReferrals: number;
  unreadMessages: number;
  recentPatients: RecentPatient[];
};

/** Datos del sidebar: badges y "Pacientes recientes" (spec §8). */
export async function getProShell(user: SessionUser): Promise<ProShell> {
  const pro = user.professional;
  if (!pro) {
    return { pendingReferrals: 0, unreadMessages: 0, recentPatients: [] };
  }

  const [pendingReferrals, unreadMessages, recent] = await Promise.all([
    prisma.referral.count({
      where: {
        status: "AUTHORIZED",
        OR: [
          { toProfessionalId: pro.id },
          { toProfessionalId: null, toSpecialty: pro.specialty },
        ],
      },
    }),
    prisma.chatMessage.count({
      where: {
        readAt: null,
        senderId: { not: user.id },
        thread: { professionalId: pro.id },
      },
    }),
    prisma.appointment.findMany({
      where: { professionalId: pro.id },
      orderBy: { startsAt: "desc" },
      take: 30,
      select: {
        patient: {
          select: {
            id: true,
            folio: true,
            user: { select: { name: true, initials: true, avatarColor: true } },
          },
        },
      },
    }),
  ]);

  const seen = new Set<string>();
  const recentPatients: RecentPatient[] = [];
  for (const row of recent) {
    if (seen.has(row.patient.id)) continue;
    seen.add(row.patient.id);
    recentPatients.push({
      id: row.patient.id,
      name: row.patient.user.name,
      initials: row.patient.user.initials,
      avatarColor: row.patient.user.avatarColor,
      folio: row.patient.folio,
    });
    if (recentPatients.length === 6) break;
  }

  return { pendingReferrals, unreadMessages, recentPatients };
}

// ------------------------------------------------------------------ Agenda

export type AgendaRow = {
  id: string;
  folio: string;
  startsAt: string;
  timeLabel: string;
  patientId: string;
  patientName: string;
  patientFolio: string;
  initials: string;
  avatarColor: string;
  /** "Sesión 8 de 10", "Valoración inicial", "Referido por Medicina"… */
  tag: string;
  reason: string;
  status: string;
  checkInMethod: string | null;
  checkInLabel: string | null;
  roomName: string | null;
  paymentMode: string;
};

export async function getTodayAgenda(
  user: SessionUser,
  now = new Date(),
): Promise<AgendaRow[]> {
  const pro = user.professional;
  if (!pro) return [];

  const appointments = await prisma.appointment.findMany({
    where: {
      professionalId: pro.id,
      status: { in: AGENDA_STATUSES },
      startsAt: { gte: startOfDay(now), lte: endOfDay(now) },
    },
    orderBy: { startsAt: "asc" },
    include: {
      patient: {
        select: {
          id: true,
          folio: true,
          user: { select: { name: true, initials: true, avatarColor: true } },
        },
      },
      room: { select: { name: true } },
      referral: { select: { fromSpecialty: true } },
    },
  });

  if (appointments.length === 0) return [];

  const patientIds = [...new Set(appointments.map((a) => a.patientId))];

  // Dos señales para la etiqueta: referencias recibidas y citas anteriores.
  const [referrals, earlier] = await Promise.all([
    prisma.referral.findMany({
      where: {
        patientId: { in: patientIds },
        toProfessionalId: pro.id,
        status: { in: INBOX_STATUSES },
      },
      select: { patientId: true, fromSpecialty: true },
    }),
    prisma.appointment.groupBy({
      by: ["patientId"],
      where: {
        professionalId: pro.id,
        patientId: { in: patientIds },
        startsAt: { lt: startOfDay(now) },
        status: { in: ["COMPLETED", "IN_CONSULTATION", "CHECKED_IN"] },
      },
      _count: { _all: true },
    }),
  ]);

  const referralBy = new Map(referrals.map((r) => [r.patientId, r.fromSpecialty]));
  const historyBy = new Map(earlier.map((e) => [e.patientId, e._count._all]));

  return appointments.map((a) => {
    const fromSpecialty =
      a.referral?.fromSpecialty ?? referralBy.get(a.patientId) ?? null;

    let tag: string;
    if (a.sessionNumber && a.sessionTotal) {
      tag = `Sesión ${a.sessionNumber} de ${a.sessionTotal}`;
    } else if (fromSpecialty) {
      tag = `Referido por ${SPECIALTY_SHORT[fromSpecialty as Specialty]}`;
    } else if (!historyBy.get(a.patientId)) {
      tag = "Valoración inicial";
    } else {
      tag = "Seguimiento";
    }

    return {
      id: a.id,
      folio: a.folio,
      startsAt: a.startsAt.toISOString(),
      timeLabel: time(a.startsAt),
      patientId: a.patientId,
      patientName: a.patient.user.name,
      patientFolio: a.patient.folio,
      initials: a.patient.user.initials,
      avatarColor: a.patient.user.avatarColor,
      tag,
      reason: a.note ?? "",
      status: a.status,
      checkInMethod: a.checkInMethod,
      checkInLabel: a.checkInAt ? time(a.checkInAt) : null,
      roomName: a.room?.name ?? null,
      paymentMode: a.paymentMode,
    };
  });
}

// -------------------------------------------------------------------- KPIs

export type ProKpis = {
  todayCount: number;
  firstTime: string | null;
  lastTime: string | null;
  qrArrivals: number;
  pendingReferrals: number;
  /** Indicador de adherencia (solo áreas con rutinas). */
  adherence: { value: number; patients: number } | null;
  /** Indicador equivalente para áreas sin rutinas. */
  altIndicator: { label: string; value: string; detail: string } | null;
};

export async function getProKpis(
  user: SessionUser,
  now = new Date(),
): Promise<ProKpis> {
  const pro = user.professional;
  if (!pro) {
    return {
      todayCount: 0,
      firstTime: null,
      lastTime: null,
      qrArrivals: 0,
      pendingReferrals: 0,
      adherence: null,
      altIndicator: null,
    };
  }

  const dayStart = startOfDay(now);
  const dayEnd = endOfDay(now);

  const [today, qrArrivals, pendingReferrals] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        professionalId: pro.id,
        status: { in: AGENDA_STATUSES },
        startsAt: { gte: dayStart, lte: dayEnd },
      },
      orderBy: { startsAt: "asc" },
      select: { startsAt: true },
    }),
    prisma.appointment.count({
      where: {
        professionalId: pro.id,
        checkInMethod: "QR",
        checkInAt: { gte: dayStart, lte: dayEnd },
      },
    }),
    prisma.referral.count({
      where: {
        status: "AUTHORIZED",
        OR: [
          { toProfessionalId: pro.id },
          { toProfessionalId: null, toSpecialty: pro.specialty },
        ],
      },
    }),
  ]);

  const base = {
    todayCount: today.length,
    firstTime: today.length > 0 ? time(today[0].startsAt) : null,
    lastTime: today.length > 0 ? time(today[today.length - 1].startsAt) : null,
    qrArrivals,
    pendingReferrals,
  };

  if (SPECIALTIES_WITH_ROUTINES.includes(pro.specialty)) {
    return { ...base, adherence: await routineAdherence(pro.id, now), altIndicator: null };
  }

  // Áreas sin rutinas: indicador equivalente de actividad clínica.
  const attended = await prisma.appointment.count({
    where: {
      professionalId: pro.id,
      status: "COMPLETED",
      startsAt: { gte: new Date(dayStart.getTime() - 6 * 86_400_000), lte: dayEnd },
    },
  });

  return {
    ...base,
    adherence: null,
    altIndicator: {
      label: "Consultas atendidas",
      value: String(attended),
      detail: "Últimos 7 días",
    },
  };
}

/** Adherencia real de 7 días de los pacientes del profesional (spec §8.1). */
async function routineAdherence(
  professionalId: string,
  now: Date,
): Promise<{ value: number; patients: number } | null> {
  const relations = await prisma.appointment.findMany({
    where: { professionalId },
    distinct: ["patientId"],
    select: { patientId: true },
  });
  const patientIds = relations.map((r) => r.patientId);
  if (patientIds.length === 0) return null;

  const programs = await prisma.exerciseProgram.findMany({
    where: {
      active: true,
      record: { patientId: { in: patientIds }, specialty: "FISIO" },
    },
    include: {
      record: { select: { patientId: true } },
      _count: { select: { exercises: true } },
    },
  });
  if (programs.length === 0) return null;

  const days = Array.from({ length: 7 }, (_, i) =>
    dayKey(new Date(now.getTime() - i * 86_400_000)),
  );

  let expected = 0;
  let done = 0;
  const patients = new Set<string>();

  for (const program of programs) {
    if (program._count.exercises === 0) continue;
    patients.add(program.record.patientId);
    expected += program._count.exercises * days.length;
    done += await prisma.exerciseLog.count({
      where: { programId: program.id, done: true, day: { in: days } },
    });
  }

  if (expected === 0) return null;
  return {
    value: Math.round((done / expected) * 100),
    patients: patients.size,
  };
}

// ------------------------------------------------------------ Referencias

export type ReferralCard = {
  id: string;
  patientId: string;
  patientName: string;
  patientFolio: string;
  initials: string;
  avatarColor: string;
  fromSpecialty: Specialty;
  fromSpecialtyLabel: string;
  toSpecialty: Specialty;
  toSpecialtyLabel: string;
  counterpartName: string;
  reason: string;
  status: ReferralStatus;
  sharedLabels: string[];
  validityLabel: string;
  createdAt: string;
  expiresAt: string | null;
  /** Solo si el paciente ya autorizó: se puede abrir lo compartido. */
  readable: boolean;
};

export async function getReferralsInbox(
  user: SessionUser,
): Promise<ReferralCard[]> {
  const pro = user.professional;
  if (!pro) return [];

  const rows = await prisma.referral.findMany({
    where: {
      status: { in: INBOX_STATUSES },
      OR: [
        { toProfessionalId: pro.id },
        { toProfessionalId: null, toSpecialty: pro.specialty },
      ],
    },
    orderBy: { createdAt: "desc" },
    include: {
      patient: {
        select: {
          id: true,
          folio: true,
          user: { select: { name: true, initials: true, avatarColor: true } },
        },
      },
      fromProfessional: {
        select: { title: true, user: { select: { name: true } } },
      },
    },
  });

  return rows.map((r) =>
    toReferralCard(r, {
      counterpartName: `${r.fromProfessional.title} ${r.fromProfessional.user.name}`,
      readable: r.toProfessionalId === pro.id && r.status !== "AWAITING_PATIENT",
    }),
  );
}

export async function getReferralsSent(
  user: SessionUser,
): Promise<ReferralCard[]> {
  const pro = user.professional;
  if (!pro) return [];

  const rows = await prisma.referral.findMany({
    where: { fromProfessionalId: pro.id },
    orderBy: { createdAt: "desc" },
    take: 40,
    include: {
      patient: {
        select: {
          id: true,
          folio: true,
          user: { select: { name: true, initials: true, avatarColor: true } },
        },
      },
      toProfessional: {
        select: { title: true, user: { select: { name: true } } },
      },
    },
  });

  return rows.map((r) =>
    toReferralCard(r, {
      counterpartName: r.toProfessional
        ? `${r.toProfessional.title} ${r.toProfessional.user.name}`
        : `Área de ${SPECIALTY_LABEL[r.toSpecialty as Specialty]}`,
      readable: false,
    }),
  );
}

type ReferralRow = {
  id: string;
  patientId: string;
  reason: string;
  status: string;
  validity: string;
  sharedItems: string;
  createdAt: Date;
  expiresAt: Date | null;
  fromSpecialty: string;
  toSpecialty: string;
  patient: {
    id: string;
    folio: string;
    user: { name: string; initials: string; avatarColor: string };
  };
};

function toReferralCard(
  r: ReferralRow,
  extra: { counterpartName: string; readable: boolean },
): ReferralCard {
  const validityLabel =
    r.validity === "30D"
      ? "30 días"
      : r.validity === "90D"
        ? "90 días"
        : "Hasta el alta";

  return {
    id: r.id,
    patientId: r.patientId,
    patientName: r.patient.user.name,
    patientFolio: r.patient.folio,
    initials: r.patient.user.initials,
    avatarColor: r.patient.user.avatarColor,
    fromSpecialty: r.fromSpecialty as Specialty,
    fromSpecialtyLabel: SPECIALTY_SHORT[r.fromSpecialty as Specialty],
    toSpecialty: r.toSpecialty as Specialty,
    toSpecialtyLabel: SPECIALTY_SHORT[r.toSpecialty as Specialty],
    counterpartName: extra.counterpartName,
    reason: r.reason,
    status: r.status as ReferralStatus,
    sharedLabels: parseSharedItems(r.sharedItems).map((i) => i.label),
    validityLabel,
    createdAt: r.createdAt.toISOString(),
    expiresAt: r.expiresAt?.toISOString() ?? null,
    readable: extra.readable,
  };
}

// ------------------------------------------------------------- Buscador

export type PatientHit = {
  id: string;
  name: string;
  initials: string;
  avatarColor: string;
  folio: string;
  detail: string;
};

/**
 * Busca por nombre o folio **solo entre pacientes con relación de atención**
 * (spec §8.1). Nunca expone pacientes de otros profesionales.
 */
export async function searchPatients(
  user: SessionUser,
  query: string,
  take = 8,
): Promise<PatientHit[]> {
  const pro = user.professional;
  const term = query.trim();
  if (!pro || term.length < 2) return [];

  const related = await relatedPatientIds(pro.id);
  if (related.length === 0) return [];

  const patients = await prisma.patient.findMany({
    where: {
      id: { in: related },
      OR: [
        { folio: { contains: term } },
        { user: { name: { contains: term } } },
      ],
    },
    take,
    include: {
      user: { select: { name: true, initials: true, avatarColor: true } },
      appointments: {
        where: { professionalId: pro.id },
        orderBy: { startsAt: "desc" },
        take: 1,
        select: { startsAt: true, sessionNumber: true, sessionTotal: true },
      },
    },
  });

  // SQLite no distingue mayúsculas con `contains`; filtramos en memoria para
  // que la búsqueda sea insensible a acentos de caja.
  const needle = term.toLocaleLowerCase("es-MX");

  return patients
    .filter(
      (p) =>
        p.folio.toLocaleLowerCase("es-MX").includes(needle) ||
        p.user.name.toLocaleLowerCase("es-MX").includes(needle),
    )
    .map((p) => {
      const last = p.appointments[0];
      const session =
        last?.sessionNumber && last?.sessionTotal
          ? ` · Sesión ${last.sessionNumber} de ${last.sessionTotal}`
          : "";
      return {
        id: p.id,
        name: p.user.name,
        initials: p.user.initials,
        avatarColor: p.user.avatarColor,
        folio: p.folio,
        detail: `${age(p.birthDate)} años · ${sexLabel(p.sex)}${session}`,
      };
    });
}

/**
 * Pacientes con cita (pasada o futura), referencia aceptada, o a los que yo
 * mismo di de alta. Tiene que coincidir con `hasCareRelationship`: si la lista
 * fuese más estrecha, el expediente que acabo de abrir se podría visitar por
 * su enlace pero no aparecería en «Expedientes».
 */
async function relatedPatientIds(professionalId: string): Promise<string[]> {
  const [byAppointment, byReferral, byIntake] = await Promise.all([
    prisma.appointment.findMany({
      where: { professionalId },
      distinct: ["patientId"],
      select: { patientId: true },
    }),
    prisma.referral.findMany({
      where: {
        toProfessionalId: professionalId,
        status: { in: ["AUTHORIZED", "ACCEPTED", "SCHEDULED"] },
      },
      distinct: ["patientId"],
      select: { patientId: true },
    }),
    prisma.patient.findMany({
      where: { registeredBy: { professional: { id: professionalId } } },
      select: { id: true },
    }),
  ]);
  return [
    ...new Set([
      ...byAppointment.map((a) => a.patientId),
      ...byReferral.map((r) => r.patientId),
      ...byIntake.map((p) => p.id),
    ]),
  ];
}

export type PatientListItem = PatientHit & {
  lastVisit: string | null;
  nextVisit: string | null;
  /**
   * El expediente se abrió sin correo y el paciente aún no puede entrar a la
   * app. Se marca aquí para que quien hizo el alta pueda cerrar el pendiente
   * desde su propia lista: no tiene acceso al panel de recepción.
   */
  needsAppAccess: boolean;
};

/** Listado completo de expedientes del profesional (spec §8, "Expedientes"). */
export async function listMyPatients(
  user: SessionUser,
  now = new Date(),
): Promise<PatientListItem[]> {
  const pro = user.professional;
  if (!pro) return [];

  const related = await relatedPatientIds(pro.id);
  if (related.length === 0) return [];

  const patients = await prisma.patient.findMany({
    where: { id: { in: related } },
    include: {
      user: {
        select: {
          name: true,
          initials: true,
          avatarColor: true,
          email: true,
        },
      },
      appointments: {
        where: { professionalId: pro.id },
        orderBy: { startsAt: "asc" },
        select: {
          startsAt: true,
          status: true,
          sessionNumber: true,
          sessionTotal: true,
        },
      },
    },
  });

  return patients
    .map((p) => {
      const past = p.appointments.filter(
        (a) => a.startsAt < now && a.status === "COMPLETED",
      );
      const future = p.appointments.filter(
        (a) =>
          a.startsAt >= now &&
          ["PENDING_CONFIRMATION", "CONFIRMED", "CHECKED_IN"].includes(a.status),
      );
      const session = p.appointments.find((a) => a.sessionNumber && a.sessionTotal);

      return {
        id: p.id,
        name: p.user.name,
        initials: p.user.initials,
        avatarColor: p.user.avatarColor,
        folio: p.folio,
        detail: `${age(p.birthDate)} años · ${sexLabel(p.sex)}${
          session ? ` · Sesión ${session.sessionNumber} de ${session.sessionTotal}` : ""
        }`,
        lastVisit: past.length > 0 ? past[past.length - 1].startsAt.toISOString() : null,
        nextVisit: future.length > 0 ? future[0].startsAt.toISOString() : null,
        needsAppAccess: isPlaceholderEmail(p.user.email),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "es-MX"));
}

// ------------------------------------------------------------- Expediente

export type SpecialtyCardDTO = {
  specialty: Specialty;
  label: string;
  mode: "OWN" | "SHARED" | "LOCKED";
  /** Referencia que habilita la lectura (modo compartido). */
  referralId: string | null;
  sharedSummary: string | null;
  sharedAt: string | null;
  validityDays: number | null;
  message: string | null;
  hasRecord: boolean;
};

export type NoteDTO = {
  id: string;
  createdAt: string;
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  painScore: number | null;
  signedAt: string | null;
  signatureHash: string | null;
  authorName: string;
  addenda: { id: string; body: string; authorName: string; createdAt: string }[];
};

export type DocumentDTO = {
  id: string;
  kind: DocumentKind;
  kindLabel: string;
  title: string;
  mime: string;
  issuedAt: string;
  visibleToPatient: boolean;
  url: string;
  isImage: boolean;
};

export type InstructionDTO = {
  id: string;
  rows: { indication: string; frequency: string }[];
  observations: string | null;
  sentAt: string | null;
  createdAt: string;
};

export type PrescriptionDTO = {
  id: string;
  items: { drug: string; dose: string; frequency: string; duration: string; notes?: string }[];
  indications: string | null;
  issuedAt: string;
  validUntil: string;
  expired: boolean;
  professionalName: string;
};

export type LabStudyDTO = {
  id: string;
  name: string;
  stage: string;
  sampleTakenAt: string | null;
  validatedAt: string | null;
  valueCount: number;
};

export type ProgramExerciseDTO = {
  id: string;
  exerciseId: string;
  name: string;
  sets: number;
  repsOrTime: string;
  rest: string | null;
  rhythm: string | null;
  side: string | null;
  notes: string | null;
  /** % de días activos en los que el paciente lo marcó hecho. */
  adherence: number | null;
};

export type ProgramDTO = {
  id: string;
  name: string;
  weekCurrent: number;
  weekTotal: number;
  estimatedMinutes: number;
  exercises: ProgramExerciseDTO[];
  activeDays: number;
};

export type HistoryDTO = {
  reason: string;
  background: string;
  examination: string;
  diagnosis: string;
  plan: string;
  diagnosisCode: string;
  updatedAt: string;
  versions: { id: string; createdAt: string; authorName: string }[];
};

export type OwnRecordDTO = {
  recordId: string;
  specialty: Specialty;
  specialtyLabel: string;
  history: HistoryDTO;
  notes: NoteDTO[];
  documents: DocumentDTO[];
  instructions: InstructionDTO[];
  prescriptions: PrescriptionDTO[];
  labStudies: LabStudyDTO[];
  program: ProgramDTO | null;
  exerciseCatalog: ExerciseCatalogItem[];
  routineTemplates: RoutineTemplateOption[];
};

export type PatientHeaderDTO = {
  id: string;
  name: string;
  initials: string;
  avatarColor: string;
  folio: string;
  age: number;
  sex: string;
  sexLabel: string;
  allergies: string;
  sessionLabel: string | null;
  nextAppointmentAt: string | null;
};

export type RecordPage = {
  patient: PatientHeaderDTO;
  cards: SpecialtyCardDTO[];
  own: OwnRecordDTO | null;
  /** Opciones reales para el modal de referencia interna. */
  shareOptions: ShareOptionDTO[];
  targets: ReferralTargetDTO[];
};

export type ShareOptionDTO = {
  /** Clave del grupo en la interfaz. */
  key: string;
  label: string;
  /** Uno o más elementos del modelo (Diagnóstico + Historia van juntos). */
  items: { kind: SharedItemKind; label: string; ids: string[] }[];
  count: number;
};

export type ReferralTargetDTO = {
  specialty: Specialty;
  label: string;
  professionals: { id: string; name: string; subspecialty: string | null }[];
};

/**
 * Arma el expediente que ve el profesional (spec §8.2).
 * Devuelve `null` si no tiene ningún derecho sobre este paciente.
 */
export async function getRecordPage(
  user: SessionUser,
  patientId: string,
  now = new Date(),
): Promise<RecordPage | null> {
  const pro = user.professional;
  if (!pro) return null;

  const patient = await prisma.patient.findUnique({
    where: { id: patientId },
    include: {
      user: { select: { name: true, initials: true, avatarColor: true } },
      appointments: {
        where: { professionalId: pro.id },
        orderBy: { startsAt: "asc" },
        select: {
          startsAt: true,
          status: true,
          sessionNumber: true,
          sessionTotal: true,
        },
      },
    },
  });
  if (!patient) return null;

  const records = await prisma.clinicalRecord.findMany({
    where: { patientId },
    select: { id: true, specialty: true },
  });
  const recordBySpecialty = new Map(records.map((r) => [r.specialty, r.id]));

  // Tarjetas por área: la propia, las compartidas y las bloqueadas.
  const visible = SPECIALTIES.filter(
    (s) => recordBySpecialty.has(s) || s === pro.specialty,
  );

  const cards: SpecialtyCardDTO[] = [];
  let ownAllowed = false;
  let anyShared = false;

  for (const specialty of visible) {
    const decision = await checkClinicalAccess(user, "clinical:read", {
      patientId,
      specialty,
      // Dibujar la tarjeta no es "consultar": no ensuciamos la bitácora.
      log: false,
    });

    const hasRecord = recordBySpecialty.has(specialty);

    if (specialty === pro.specialty && decision.allowed) {
      ownAllowed = true;
      cards.push({
        specialty,
        label: SPECIALTY_LABEL[specialty],
        mode: "OWN",
        referralId: null,
        sharedSummary: null,
        sharedAt: null,
        validityDays: null,
        message: "Tu área · acceso completo",
        hasRecord,
      });
      continue;
    }

    if (decision.allowed && decision.viaReferralId) {
      anyShared = true;
      const referral = await prisma.referral.findUnique({
        where: { id: decision.viaReferralId },
        select: {
          sharedItems: true,
          validity: true,
          patientDecisionAt: true,
          createdAt: true,
        },
      });
      const labels = referral ? parseSharedItems(referral.sharedItems).map((i) => i.label) : [];
      cards.push({
        specialty,
        label: SPECIALTY_LABEL[specialty],
        mode: "SHARED",
        referralId: decision.viaReferralId,
        sharedSummary: labels.length > 0 ? `Comparte: ${labels.join(" · ")}` : null,
        sharedAt: (referral?.patientDecisionAt ?? referral?.createdAt ?? null)?.toISOString() ?? null,
        validityDays:
          referral?.validity === "30D" ? 30 : referral?.validity === "90D" ? 90 : null,
        message: "Compartido por referencia · lectura",
        hasRecord,
      });
      continue;
    }

    cards.push({
      specialty,
      label: SPECIALTY_LABEL[specialty],
      mode: "LOCKED",
      referralId: null,
      sharedSummary: null,
      sharedAt: null,
      validityDays: null,
      message: decision.reason ?? "Sin acceso a este expediente.",
      hasRecord,
    });
  }

  if (!ownAllowed && !anyShared) return null;

  const session = patient.appointments.find((a) => a.sessionNumber && a.sessionTotal);
  const next = patient.appointments.find(
    (a) =>
      a.startsAt >= now &&
      ["PENDING_CONFIRMATION", "CONFIRMED", "CHECKED_IN"].includes(a.status),
  );

  const header: PatientHeaderDTO = {
    id: patient.id,
    name: patient.user.name,
    initials: patient.user.initials,
    avatarColor: patient.user.avatarColor,
    folio: patient.folio,
    age: age(patient.birthDate, now),
    sex: patient.sex,
    sexLabel: sexLabel(patient.sex),
    allergies: patient.allergies,
    sessionLabel: session
      ? `Sesión ${session.sessionNumber} de ${session.sessionTotal}`
      : null,
    nextAppointmentAt: next?.startsAt.toISOString() ?? null,
  };

  const own = ownAllowed
    ? await loadOwnRecord(user, patientId, pro.specialty, now)
    : null;

  const [shareOptions, targets] = ownAllowed
    ? await Promise.all([
        buildShareOptions(patientId, pro.specialty),
        listReferralTargets(pro.specialty),
      ])
    : [[], []];

  return { patient: header, cards, own, shareOptions, targets };
}

async function loadOwnRecord(
  user: SessionUser,
  patientId: string,
  specialty: Specialty,
  now: Date,
): Promise<OwnRecordDTO> {
  // Creamos el expediente del área si aún no existe: el profesional ya tiene
  // derecho de escritura comprobado antes de llegar aquí.
  const record =
    (await prisma.clinicalRecord.findUnique({
      where: { patientId_specialty: { patientId, specialty } },
    })) ??
    (await prisma.clinicalRecord.create({
      data: { patientId, specialty },
    }));

  const [notes, documents, instructions, prescriptions, labStudies, versions] =
    await Promise.all([
      prisma.progressNote.findMany({
        where: { recordId: record.id },
        orderBy: { createdAt: "desc" },
        include: { addenda: { orderBy: { createdAt: "asc" } } },
      }),
      prisma.clinicalDocument.findMany({
        where: { recordId: record.id },
        orderBy: { issuedAt: "desc" },
      }),
      prisma.instruction.findMany({
        where: { recordId: record.id },
        orderBy: { createdAt: "desc" },
      }),
      prisma.prescription.findMany({
        where: { recordId: record.id },
        orderBy: { issuedAt: "desc" },
        include: { professional: { include: { user: { select: { name: true } } } } },
      }),
      prisma.labStudy.findMany({
        where: { patientId },
        orderBy: { createdAt: "desc" },
      }),
      prisma.recordVersion.findMany({
        where: { recordId: record.id },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
    ]);

  const authorIds = [
    ...new Set([
      ...notes.map((n) => n.authorId),
      ...notes.flatMap((n) => n.addenda.map((a) => a.authorId)),
      ...versions.map((v) => v.authorId),
    ]),
  ];
  const authors = await prisma.user.findMany({
    where: { id: { in: authorIds } },
    select: { id: true, name: true },
  });
  const nameOf = (id: string) =>
    authors.find((a) => a.id === id)?.name ?? "Profesional de Salud Vital";

  const program =
    specialty === "FISIO" ? await loadProgram(record.id) : null;
  const [exerciseCatalog, routineTemplates] =
    specialty === "FISIO"
      ? await Promise.all([loadExerciseCatalog(), loadRoutineTemplates()])
      : [[], []];

  return {
    recordId: record.id,
    specialty,
    specialtyLabel: SPECIALTY_LABEL[specialty],
    history: {
      reason: record.reason ?? "",
      background: record.background ?? "",
      examination: record.examination ?? "",
      diagnosis: record.diagnosis ?? "",
      plan: record.plan ?? "",
      diagnosisCode: record.diagnosisCode ?? "",
      updatedAt: record.updatedAt.toISOString(),
      versions: versions.map((v) => ({
        id: v.id,
        createdAt: v.createdAt.toISOString(),
        authorName: nameOf(v.authorId),
      })),
    },
    notes: notes.map((n) => ({
      id: n.id,
      createdAt: n.createdAt.toISOString(),
      subjective: n.subjective,
      objective: n.objective,
      assessment: n.assessment,
      plan: n.plan,
      painScore: n.painScore,
      signedAt: n.signedAt?.toISOString() ?? null,
      signatureHash: n.signatureHash,
      authorName: nameOf(n.authorId),
      addenda: n.addenda.map((a) => ({
        id: a.id,
        body: a.body,
        authorName: nameOf(a.authorId),
        createdAt: a.createdAt.toISOString(),
      })),
    })),
    documents: documents.map((d) => ({
      id: d.id,
      kind: d.kind as DocumentKind,
      kindLabel: DOCUMENT_KIND_LABEL[d.kind as DocumentKind] ?? d.kind,
      title: d.title,
      mime: d.mime,
      issuedAt: d.issuedAt.toISOString(),
      visibleToPatient: d.visibleToPatient,
      url: signedUrl(d.fileKey),
      isImage: d.mime.startsWith("image/"),
    })),
    instructions: instructions.map((i) => ({
      id: i.id,
      rows: safeJson<{ indication: string; frequency: string }[]>(i.rows, []),
      observations: i.observations,
      sentAt: i.sentAt?.toISOString() ?? null,
      createdAt: i.createdAt.toISOString(),
    })),
    prescriptions: prescriptions.map((p) => ({
      id: p.id,
      items: safeJson<PrescriptionDTO["items"]>(p.items, []),
      indications: p.indications,
      issuedAt: p.issuedAt.toISOString(),
      validUntil: p.validUntil.toISOString(),
      expired: p.validUntil < now,
      professionalName: `${p.professional.title} ${p.professional.user.name}`,
    })),
    labStudies: labStudies.map((s) => ({
      id: s.id,
      name: s.name,
      stage: s.stage,
      sampleTakenAt: s.sampleTakenAt?.toISOString() ?? null,
      validatedAt: s.validatedAt?.toISOString() ?? null,
      valueCount: safeJson<unknown[]>(s.values, []).length,
    })),
    program,
    exerciseCatalog,
    routineTemplates,
  };
}

/** Rutina vigente con adherencia real por ejercicio (spec §8.2). */
export type ExerciseCatalogItem = {
  id: string;
  name: string;
  durationLabel: string;
  region: string | null;
  regionLabel: string;
  /** Ilustración del ejercicio, ya firmada. */
  imageUrl: string | null;
  /** `true` si la ilustración todavía no la ha validado la clínica. */
  mediaProvisional: boolean;
};

export type RoutineTemplateOption = {
  id: string;
  name: string;
  description: string | null;
  exerciseCount: number;
  /** `true` si la guardó este profesional, no el catálogo de la clínica. */
  mine: boolean;
};

async function loadExerciseCatalog(): Promise<ExerciseCatalogItem[]> {
  const exercises = await prisma.exercise.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      durationLabel: true,
      region: true,
      imageKey: true,
      mediaStatus: true,
    },
  });

  return exercises.map((exercise) => ({
    id: exercise.id,
    name: exercise.name,
    durationLabel: exercise.durationLabel,
    region: exercise.region,
    regionLabel: exerciseRegionLabel(exercise.region),
    imageUrl: exercise.imageKey ? signedUrl(exercise.imageKey) : null,
    mediaProvisional: exercise.mediaStatus === "PROVISIONAL",
  }));
}

async function loadRoutineTemplates(): Promise<RoutineTemplateOption[]> {
  const templates = await prisma.routineTemplate.findMany({
    where: { active: true },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      description: true,
      source: true,
      _count: { select: { items: true } },
    },
  });

  return templates.map((template) => ({
    id: template.id,
    name: template.name,
    description: template.description,
    exerciseCount: template._count.items,
    mine: template.source === "PROFESSIONAL",
  }));
}

async function loadProgram(recordId: string): Promise<ProgramDTO | null> {
  const program = await prisma.exerciseProgram.findFirst({
    where: { recordId, active: true },
    orderBy: { createdAt: "desc" },
    include: {
      exercises: { orderBy: { order: "asc" }, include: { exercise: true } },
    },
  });
  if (!program) return null;

  const logs = await prisma.exerciseLog.findMany({
    where: { programId: program.id, done: true },
    select: { exerciseId: true, day: true },
  });

  // "Días activos" = días con al menos un registro. Evita castigar la
  // adherencia por los días anteriores al alta del programa.
  const activeDays = new Set(logs.map((l) => l.day)).size;

  return {
    id: program.id,
    name: program.name,
    weekCurrent: program.weekCurrent,
    weekTotal: program.weekTotal,
    estimatedMinutes: program.estimatedMinutes,
    activeDays,
    exercises: program.exercises.map((pe) => {
      const done = new Set(
        logs.filter((l) => l.exerciseId === pe.exerciseId).map((l) => l.day),
      ).size;
      return {
        id: pe.id,
        exerciseId: pe.exerciseId,
        name: pe.exercise.name,
        sets: pe.sets,
        repsOrTime: pe.repsOrTime,
        rest: pe.rest,
        rhythm: pe.rhythm,
        side: pe.side,
        notes: pe.notes,
        adherence: activeDays > 0 ? Math.round((done / activeDays) * 100) : null,
      };
    }),
  };
}

/** Elementos compartibles con su conteo real (spec §8.2). */
async function buildShareOptions(
  patientId: string,
  specialty: Specialty,
): Promise<ShareOptionDTO[]> {
  const record = await prisma.clinicalRecord.findUnique({
    where: { patientId_specialty: { patientId, specialty } },
    select: { id: true, diagnosis: true },
  });
  if (!record) return [];

  const [notes, docs, photos, studies, prescriptions] = await Promise.all([
    prisma.progressNote.findMany({
      where: { recordId: record.id, signedAt: { not: null } },
      select: { id: true },
    }),
    prisma.clinicalDocument.findMany({
      where: { recordId: record.id, kind: { in: ["CLINICAL_DOC", "IMAGING"] } },
      select: { id: true, title: true },
    }),
    prisma.clinicalDocument.findMany({
      where: { recordId: record.id, kind: "PHOTO" },
      select: { id: true },
    }),
    prisma.labStudy.findMany({
      where: { patientId, stage: "READY" },
      select: { id: true },
    }),
    prisma.prescription.findMany({
      where: { recordId: record.id },
      select: { id: true },
    }),
  ]);

  const options: ShareOptionDTO[] = [];

  if (record.diagnosis) {
    options.push({
      key: "DIAGNOSIS",
      label: "Diagnóstico · Historia clínica",
      count: 1,
      items: [
        { kind: "DIAGNOSIS", label: "Diagnóstico · Historia clínica", ids: [record.id] },
        { kind: "HISTORY", label: "Historia clínica", ids: [record.id] },
      ],
    });
  }

  if (notes.length > 0) {
    options.push({
      key: "PROGRESS_NOTES",
      label: `Notas de evolución · ${notes.length} ${notes.length === 1 ? "nota" : "notas"}`,
      count: notes.length,
      items: [
        {
          kind: "PROGRESS_NOTES",
          label: `Notas de evolución · ${notes.length} ${notes.length === 1 ? "nota" : "notas"}`,
          ids: notes.map((n) => n.id),
        },
      ],
    });
  }

  if (docs.length > 0) {
    const postural = docs.find((d) => /valoraci[oó]n postural/i.test(d.title));
    const label = postural
      ? "Valoración postural · PDF"
      : `Documentos clínicos · ${docs.length}`;
    options.push({
      key: "POSTURAL_ASSESSMENT",
      label,
      count: postural ? 1 : docs.length,
      items: [
        {
          kind: "POSTURAL_ASSESSMENT",
          label,
          ids: postural ? [postural.id] : docs.map((d) => d.id),
        },
      ],
    });
  }

  if (photos.length > 0) {
    options.push({
      key: "PHOTOS",
      label: `Fotografías clínicas · ${photos.length} ${photos.length === 1 ? "foto" : "fotos"}`,
      count: photos.length,
      items: [
        {
          kind: "PHOTOS",
          label: `Fotografías clínicas · ${photos.length} ${photos.length === 1 ? "foto" : "fotos"}`,
          ids: photos.map((p) => p.id),
        },
      ],
    });
  }

  if (studies.length > 0) {
    options.push({
      key: "LAB_RESULTS",
      label: `Estudios de laboratorio · ${studies.length} ${studies.length === 1 ? "estudio" : "estudios"}`,
      count: studies.length,
      items: [
        {
          kind: "LAB_RESULTS",
          label: `Estudios de laboratorio · ${studies.length} ${studies.length === 1 ? "estudio" : "estudios"}`,
          ids: studies.map((s) => s.id),
        },
      ],
    });
  }

  if (prescriptions.length > 0) {
    options.push({
      key: "PRESCRIPTIONS",
      label: `Recetas · ${prescriptions.length}`,
      count: prescriptions.length,
      items: [
        {
          kind: "PRESCRIPTIONS",
          label: `Recetas · ${prescriptions.length}`,
          ids: prescriptions.map((p) => p.id),
        },
      ],
    });
  }

  return options;
}

/**
 * Áreas destino de una referencia con sus profesionales.
 * Psicología nunca aparece: sus notas no forman parte de referencias internas
 * y tampoco se solicita información hacia ella por esta vía (spec §4.2 regla 4).
 */
async function listReferralTargets(
  from: Specialty,
): Promise<ReferralTargetDTO[]> {
  const candidates = SPECIALTIES.filter(
    (s) => s !== from && s !== "PSICO" && s !== "LABORATORIO",
  );

  const professionals = await prisma.professional.findMany({
    where: { specialty: { in: candidates }, user: { active: true } },
    include: { user: { select: { name: true } } },
    orderBy: { specialty: "asc" },
  });

  return candidates
    .map((specialty) => ({
      specialty,
      label: SPECIALTY_LABEL[specialty],
      professionals: professionals
        .filter((p) => p.specialty === specialty)
        .map((p) => ({
          id: p.id,
          name: `${p.title} ${p.user.name}`,
          subspecialty: p.subspecialty,
        })),
    }))
    .filter((t) => t.professionals.length > 0);
}

// ------------------------------------------------------------- Mensajes

export type ThreadDTO = {
  id: string;
  patientId: string;
  patientName: string;
  initials: string;
  avatarColor: string;
  specialty: Specialty;
  lastMessage: string | null;
  lastAt: string | null;
  unread: number;
};

export async function getThreads(user: SessionUser): Promise<ThreadDTO[]> {
  const pro = user.professional;
  if (!pro) return [];

  const threads = await prisma.chatThread.findMany({
    where: { professionalId: pro.id },
    include: {
      patient: {
        select: {
          id: true,
          user: { select: { name: true, initials: true, avatarColor: true } },
        },
      },
      messages: { orderBy: { sentAt: "desc" }, take: 1 },
      _count: {
        select: {
          messages: { where: { readAt: null, senderId: { not: user.id } } },
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  return threads.map((t) => ({
    id: t.id,
    patientId: t.patient.id,
    patientName: t.patient.user.name,
    initials: t.patient.user.initials,
    avatarColor: t.patient.user.avatarColor,
    specialty: t.specialty as Specialty,
    lastMessage: t.messages[0]?.text ?? null,
    lastAt: t.messages[0]?.sentAt.toISOString() ?? null,
    unread: t._count.messages,
  }));
}

// ------------------------------------------------------------ Utilidades

function safeJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

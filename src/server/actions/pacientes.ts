"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { prisma } from "@/lib/db";
import { requireUser, type SessionUser } from "@/lib/auth";
import { actorOf } from "@/lib/access";
import { audit } from "@/lib/audit";
import { mailer } from "@/lib/notify";
import { can } from "@/lib/permissions";
import { SEXES } from "@/lib/enums";
import { isPlaceholderEmail } from "@/lib/patients";
import { createPatientAccount, grantAppAccess } from "@/server/patients";
import {
  findPossibleDuplicates,
  type PatientMatch,
} from "@/server/queries/pacientes";
import { fail, type ActionResult } from "@/server/types";

/**
 * Alta de pacientes en mostrador (spec §5, §9.5).
 *
 * Hasta ahora un expediente solo nacía si el propio paciente se registraba en
 * la app. Eso deja fuera al que llega al mostrador sin cita y al que el médico
 * atiende por primera vez, que son la mayoría de las primeras visitas.
 *
 * Pueden hacerlo recepción y cualquier profesional, sin importar su área:
 * abrir el expediente son datos de filiación, no contenido clínico, así que
 * no choca con la regla 7 del §4.2 —recepción sigue sin ver una sola nota.
 */

// ------------------------------------------------------------ Autorización

async function requireIntake(): Promise<SessionUser | { error: string }> {
  const user = await requireUser();
  const decision = can(actorOf(user), "patient:create", {
    type: "patient-registry",
  });
  if (!decision.allowed) {
    return { error: decision.reason ?? "No puedes dar de alta pacientes." };
  }
  return user;
}

type PacientePendiente = {
  id: string;
  userId: string;
  folio: string;
  email: string;
};

/**
 * Comprueba que se puede dar acceso a la app a este expediente y lo devuelve.
 *
 * El permiso es `patient:grant-access`, no `patient:write`: capturar el correo
 * que faltó es terminar el alta, y lo puede hacer tanto recepción como quien
 * abrió el expediente. Mantener después los datos de filiación sí sigue siendo
 * solo de recepción.
 */
async function requireGrantAccess(
  patientId: string,
): Promise<
  { user: SessionUser; patient: PacientePendiente } | { error: string }
> {
  const user = await requireUser();
  const patient = await prisma.patient.findUnique({
    where: { id: patientId },
    select: {
      id: true,
      userId: true,
      folio: true,
      registeredById: true,
      user: { select: { email: true } },
    },
  });
  if (!patient) return { error: "Ese expediente ya no existe." };

  const decision = can(actorOf(user), "patient:grant-access", {
    type: "patient",
    patientId,
    registeredById: patient.registeredById,
  });
  if (!decision.allowed) {
    return { error: decision.reason ?? "No puedes dar acceso a este expediente." };
  }

  return {
    user,
    patient: {
      id: patient.id,
      userId: patient.userId,
      folio: patient.folio,
      email: patient.user.email,
    },
  };
}

function isDenied(value: unknown): value is { error: string } {
  return typeof value === "object" && value !== null && "error" in value;
}

/** Choque de unicidad de Prisma sobre la columna del correo. */
function esCorreoOcupado(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const e = error as { code?: unknown; meta?: { target?: unknown } };
  if (e.code !== "P2002") return false;
  const target = e.meta?.target;
  const campos = Array.isArray(target) ? target.map(String) : [String(target)];
  return campos.some((c) => c.includes("email"));
}

function revalidatePatients() {
  revalidatePath("/admin/recepcion");
  revalidatePath("/pro/pacientes");
  revalidatePath("/pro");
}

// --------------------------------------------------------------- Validación

/**
 * El correo es opcional a propósito. Obligarlo no consigue que el paciente
 * traiga uno: consigue que el mostrador escriba "no@tiene.com" para poder
 * seguir, y entonces el dato falso es indistinguible del bueno.
 */
const emailOpcional = z
  .union([z.literal(""), z.email("Ese correo no parece válido.")])
  .nullish()
  .transform((v) => (v ? v.trim().toLowerCase() : null));

const nuevoPacienteSchema = z.object({
  name: z
    .string()
    .trim()
    .min(5, "Escribe el nombre completo del paciente.")
    .max(80, "Ese nombre es demasiado largo."),
  email: emailOpcional,
  phone: z
    .union([
      z.literal(""),
      z
        .string()
        .trim()
        .refine(
          (v) => v.replace(/\D/g, "").length === 10,
          "El teléfono debe tener 10 dígitos.",
        ),
    ])
    .nullish()
    .transform((v) => (v ? v.trim() : null)),
  birthDate: z
    .string()
    .min(1, "Falta la fecha de nacimiento.")
    .refine((v) => !Number.isNaN(Date.parse(v)), "Esa fecha no es válida."),
  sex: z.enum(SEXES),
  allergies: z.string().trim().max(300).nullish(),
  address: z.string().trim().max(200).nullish(),
  emergencyContact: z.string().trim().max(120).nullish(),
  privacyAccepted: z
    .boolean()
    .refine(
      (v) => v,
      "El paciente debe aceptar el aviso de privacidad antes de abrir el expediente.",
    ),
});

export type NuevoPacienteInput = z.input<typeof nuevoPacienteSchema>;

/**
 * Fecha de nacimiento sin sorpresas de zona horaria.
 *
 * El `<input type="date">` manda "1992-05-14". Pasárselo a `new Date()` lo
 * interpreta como medianoche UTC, que en México es el día anterior por la
 * tarde: el paciente nacido el 14 aparecería como nacido el 13. Lo anclamos a
 * mediodía para que ningún huso lo mueva de día.
 */
function parseBirthDate(value: string): Date {
  const simple = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!simple) return new Date(value);
  const [, y, m, d] = simple;
  return new Date(Number(y), Number(m) - 1, Number(d), 12, 0, 0);
}

// -------------------------------------------------------------------- Alta

export async function createPatient(
  input: NuevoPacienteInput,
): Promise<
  ActionResult<{
    patientId: string;
    folio: string;
    name: string;
    temporaryPassword: string | null;
    canSignIn: boolean;
    message: string;
  }>
> {
  const user = await requireIntake();
  if (isDenied(user)) return fail(user.error);

  const parsed = nuevoPacienteSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Revisa los datos.");
  }
  const data = parsed.data;

  const birthDate = parseBirthDate(data.birthDate);
  const hoy = new Date();
  if (birthDate > hoy) {
    return fail("La fecha de nacimiento no puede ser futura.");
  }
  if (hoy.getFullYear() - birthDate.getFullYear() > 120) {
    return fail("Revisa la fecha de nacimiento: son más de 120 años.");
  }

  if (data.email) {
    const ocupado = await prisma.user.findUnique({
      where: { email: data.email },
      select: { id: true },
    });
    if (ocupado) {
      return fail(
        "Ya hay una cuenta con ese correo. Búscalo por nombre o folio: el expediente podría existir.",
      );
    }
  }

  /*
   * Entre la comprobación de arriba y este `create` cabe otro registro con el
   * mismo correo. Es improbable y aun así hay que atenderlo: sin esto el
   * recepcionista vería la pantalla de error de Next en lugar de un aviso, y
   * no sabría si el expediente quedó abierto o no.
   */
  let created: Awaited<ReturnType<typeof createPatientAccount>>;
  try {
    created = await createPatientAccount({
      name: data.name,
      email: data.email,
      phone: data.phone,
      birthDate,
      sex: data.sex,
      allergies: data.allergies,
      address: data.address,
      emergencyContact: data.emergencyContact,
      registeredById: user.id,
    });
  } catch (error) {
    if (esCorreoOcupado(error)) {
      return fail("Ya hay una cuenta con ese correo. Búscalo por nombre o folio.");
    }
    throw error;
  }

  /*
   * El expediente del área se crea aquí, no al escribir la primera nota, para
   * que el profesional que acaba de dar de alta al paciente lo encuentre ya
   * abierto en su lista. Recepción no crea ninguno: no le corresponde ni
   * podría verlo.
   */
  if (user.professional) {
    await prisma.clinicalRecord.create({
      data: { patientId: created.patientId, specialty: user.professional.specialty },
    });
  }

  await audit({
    actorId: user.id,
    action: "PATIENT_CREATED",
    entityType: "Patient",
    entityId: created.patientId,
    detail: {
      folio: created.folio,
      conCorreo: created.canSignIn,
      via: user.professional ? "PROFESIONAL" : "RECEPCION",
    },
  });

  if (created.temporaryPassword && data.email) {
    await mailer.send({
      to: data.email,
      subject: "Tu expediente en Salud Vital",
      text: [
        `Hola ${data.name}:`,
        "",
        `Abrimos tu expediente en Salud Vital con el folio ${created.folio}.`,
        `Entra con este correo y la contraseña temporal ${created.temporaryPassword}.`,
        "Cámbiala desde tu perfil la primera vez que entres.",
      ].join("\n"),
    });
  }

  revalidatePatients();

  return {
    ok: true,
    patientId: created.patientId,
    folio: created.folio,
    name: data.name,
    temporaryPassword: created.temporaryPassword,
    canSignIn: created.canSignIn,
    message: `Expediente ${created.folio} abierto.`,
  };
}

// -------------------------------------------------------------- Duplicados

export async function lookForDuplicates(input: {
  name: string;
  email?: string | null;
  phone?: string | null;
}): Promise<ActionResult<{ matches: PatientMatch[] }>> {
  const user = await requireIntake();
  if (isDenied(user)) return fail(user.error);

  if (input.name.trim().length < 5) return { ok: true, matches: [] };
  return { ok: true, matches: await findPossibleDuplicates(input) };
}

// ------------------------------------------------------- Acceso a la app

/**
 * Captura el correo de un expediente que se abrió sin él y abre su acceso.
 * Es la salida del callejón: sin esto, el paciente dado de alta en mostrador
 * sin correo no podría entrar nunca a la app.
 */
export async function invitePatientToApp(input: {
  patientId: string;
  email: string;
}): Promise<
  ActionResult<{ temporaryPassword: string; folio: string; message: string }>
> {
  const acceso = await requireGrantAccess(input.patientId);
  if (isDenied(acceso)) return fail(acceso.error);
  const { user, patient } = acceso;

  const parsed = z.email("Ese correo no parece válido.").safeParse(input.email.trim());
  if (!parsed.success) return fail("Ese correo no parece válido.");
  const email = parsed.data.toLowerCase();

  if (!isPlaceholderEmail(patient.email)) {
    return fail("Este expediente ya tiene un correo registrado.");
  }

  const ocupado = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });
  if (ocupado) return fail("Ya hay una cuenta con ese correo.");

  let temporaryPassword: string;
  try {
    ({ temporaryPassword } = await grantAppAccess({
      patientId: patient.id,
      userId: patient.userId,
      email,
    }));
  } catch (error) {
    if (esCorreoOcupado(error)) return fail("Ya hay una cuenta con ese correo.");
    throw error;
  }

  await audit({
    actorId: user.id,
    action: "PATIENT_APP_ACCESS_GRANTED",
    entityType: "Patient",
    entityId: patient.id,
    detail: { folio: patient.folio },
  });

  await mailer.send({
    to: email,
    subject: "Ya puedes entrar a Salud Vital",
    text: [
      `Tu expediente es el ${patient.folio}.`,
      `Entra con este correo y la contraseña temporal ${temporaryPassword}.`,
      "Cámbiala desde tu perfil la primera vez que entres.",
    ].join("\n"),
  });

  /*
   * Aquí **no** se revalida la página, a propósito.
   *
   * Al resolverse el pendiente la lista de «Expedientes sin acceso» se queda
   * vacía y la tarjeta entera desaparece —y con ella el diálogo que está
   * enseñando la contraseña, que solo se muestra una vez—. El refresco lo
   * dispara el cliente cuando cierra, que es cuando ya la copió.
   */

  return {
    ok: true,
    temporaryPassword,
    folio: patient.folio,
    message: "Listo: el paciente ya puede entrar a la app.",
  };
}

import "server-only";

import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { randomToken, temporaryPassword } from "@/lib/crypto";
import { avatarColorFor, initialsOf } from "@/lib/format";
import { nextFolio, placeholderEmail } from "@/lib/patients";
import type { Sex } from "@/lib/enums";

/**
 * Alta de un paciente: la única puerta por la que nace un expediente.
 *
 * La usan el auto-registro de la app y el alta en mostrador. Tenerla en un
 * solo sitio es lo que garantiza que las dos dejen el mismo rastro —folio,
 * consentimiento del aviso de privacidad, sucursal— en vez de ir divergiendo
 * cada vez que se toque una de las dos.
 */

/** Versión vigente del aviso de privacidad que se acepta en el alta (§13). */
export const PRIVACY_NOTICE_VERSION = "2026-01";

export type NewPatientInput = {
  name: string;
  /** `null` cuando el paciente no trae correo: se guarda uno de relleno. */
  email: string | null;
  phone: string | null;
  birthDate: Date;
  sex: Sex;
  allergies?: string | null;
  address?: string | null;
  emergencyContact?: string | null;
  /** Quién hizo el alta en mostrador; `null` si se registró solo. */
  registeredById?: string | null;
  /** Contraseña elegida por el paciente. Si falta, la generamos nosotros. */
  password?: string;
};

export type NewPatientResult = {
  patientId: string;
  userId: string;
  folio: string;
  email: string;
  /**
   * Solo cuando la generamos aquí. Es la única vez que existe en claro: hay
   * que enseñarla en pantalla en ese momento o se pierde.
   */
  temporaryPassword: string | null;
  /** `false` si no hubo correo y la cuenta nació sin poder entrar. */
  canSignIn: boolean;
};

/** Cuántas veces reintentamos si otro alta simultánea se llevó el folio. */
const REINTENTOS_DE_FOLIO = 5;

export async function createPatientAccount(
  input: NewPatientInput,
): Promise<NewPatientResult> {
  const name = input.name.trim();
  const email = input.email?.trim().toLowerCase() || null;
  const phone = input.phone?.replace(/\D/g, "") || null;

  /*
   * Sin correo no hay forma de entrar, así que la cuenta nace apagada con una
   * contraseña que nadie conoce —ni quien la dio de alta—. El expediente
   * funciona igual; lo que no existe todavía es el acceso del paciente.
   */
  const plain = input.password ?? (email ? temporaryPassword() : null);
  const passwordHash = await hashPassword(plain ?? randomToken(32));

  const [branch, total] = await Promise.all([
    prisma.branch.findFirst({ select: { id: true } }),
    prisma.user.count(),
  ]);

  let ultimoError: unknown = null;
  for (let intento = 0; intento < REINTENTOS_DE_FOLIO; intento++) {
    const last = await prisma.patient.findFirst({
      orderBy: { folio: "desc" },
      select: { folio: true },
    });
    const folio = nextFolio(last?.folio);

    try {
      const patient = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: email ?? placeholderEmail(folio),
            phone,
            name,
            initials: initialsOf(name),
            avatarColor: avatarColorFor(total),
            passwordHash,
            roles: "PATIENT",
            branchIds: branch?.id ?? "",
            active: Boolean(email),
          },
        });

        const created = await tx.patient.create({
          data: {
            userId: user.id,
            folio,
            birthDate: input.birthDate,
            sex: input.sex,
            allergies: input.allergies?.trim() || "Sin alergias conocidas",
            address: input.address?.trim() || null,
            emergencyContact: input.emergencyContact?.trim() || null,
            registeredById: input.registeredById ?? null,
          },
        });

        // Consentimiento expreso del aviso de privacidad (spec §13).
        await tx.consent.create({
          data: {
            patientId: created.id,
            kind: "PRIVACY_NOTICE",
            version: PRIVACY_NOTICE_VERSION,
          },
        });

        return { id: created.id, userId: user.id, email: user.email };
      });

      return {
        patientId: patient.id,
        userId: patient.userId,
        folio,
        email: patient.email,
        temporaryPassword: input.password ? null : plain,
        canSignIn: Boolean(email),
      };
    } catch (error) {
      /*
       * El choque puede ser del folio (otra alta ganó la carrera, se reintenta
       * con el siguiente) o del correo (ya hay una cuenta con esa dirección,
       * y eso no se arregla reintentando). Quien llama ya comprobó el correo,
       * pero entre su comprobación y este `create` cabe otro registro.
       */
      if (!esChoqueDeUnicidad(error, "folio")) throw error;
      ultimoError = error;
    }
  }

  throw ultimoError ?? new Error("No se pudo asignar un folio al expediente.");
}

function esChoqueDeUnicidad(error: unknown, campo: string): boolean {
  if (typeof error !== "object" || error === null) return false;
  const e = error as { code?: unknown; meta?: { target?: unknown } };
  if (e.code !== "P2002") return false;
  const target = e.meta?.target;
  const campos = Array.isArray(target) ? target.map(String) : [String(target)];
  return campos.some((c) => c.includes(campo));
}

/**
 * Da acceso a la app a un expediente que se abrió sin correo.
 *
 * Devuelve la contraseña temporal, que otra vez solo existe en este momento.
 */
export async function grantAppAccess(input: {
  patientId: string;
  userId: string;
  email: string;
}): Promise<{ temporaryPassword: string }> {
  const plain = temporaryPassword();
  await prisma.user.update({
    where: { id: input.userId },
    data: {
      email: input.email.trim().toLowerCase(),
      passwordHash: await hashPassword(plain),
      active: true,
      // Un bloqueo heredado de intentos contra la cuenta vieja no debe
      // estorbar al primer acceso real del paciente.
      failedLogins: 0,
      lockedUntil: null,
    },
  });
  return { temporaryPassword: plain };
}

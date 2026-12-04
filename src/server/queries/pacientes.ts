import "server-only";

import { prisma } from "@/lib/db";
import { age, shortDate } from "@/lib/format";
import { sexLabel } from "@/lib/enums";
import {
  displayEmail,
  normalizeForSearch,
  NO_EMAIL_DOMAIN,
  type DuplicateReason,
} from "@/lib/patients";

/**
 * Apoyo del alta de pacientes: avisar de expedientes que ya podrían existir.
 *
 * El correo es único, así que el duplicado exacto lo frena la base. Lo que no
 * frena nadie es a la misma persona dada de alta dos veces con dos correos
 * distintos —o sin correo—, que es lo que de verdad pasa en un mostrador. De
 * ahí que esto sea un aviso y no un bloqueo: decide quien tiene al paciente
 * enfrente.
 */

export type PatientMatch = {
  id: string;
  name: string;
  folio: string;
  initials: string;
  avatarColor: string;
  detail: string;
  email: string | null;
  /** Por qué se parece, para que el aviso diga algo útil. */
  reason: DuplicateReason;
};

const MAX_COINCIDENCIAS = 4;

export async function findPossibleDuplicates(input: {
  name: string;
  email?: string | null;
  phone?: string | null;
}): Promise<PatientMatch[]> {
  const email = input.email?.trim().toLowerCase() || null;
  const phone = input.phone?.replace(/\D/g, "") || null;

  /*
   * Solo los trozos largos del nombre: "de", "la" o "del" traerían media
   * clínica. Van tal cual los escribieron, sin quitar acentos, porque el
   * `LIKE` de SQLite solo ignora mayúsculas en ASCII: "lopez" no encuentra a
   * "López". El desempate fino se hace luego en memoria. Si el padrón crece,
   * la solución es una columna con el nombre ya normalizado.
   */
  const tokens = input.name
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 4)
    .slice(0, 3);

  const condiciones = [
    ...(email ? [{ user: { email } }] : []),
    ...(phone && phone.length >= 10 ? [{ user: { phone } }] : []),
    ...tokens.map((t) => ({ user: { name: { contains: t } } })),
  ];
  if (condiciones.length === 0) return [];

  const candidatos = await prisma.patient.findMany({
    where: { OR: condiciones },
    take: 20,
    select: {
      id: true,
      folio: true,
      birthDate: true,
      sex: true,
      user: {
        select: {
          name: true,
          email: true,
          phone: true,
          initials: true,
          avatarColor: true,
        },
      },
    },
  });

  const buscado = normalizeForSearch(input.name);
  const partes = buscado.split(" ").filter((p) => p.length >= 4);

  return candidatos
    .map((p) => {
      const nombre = normalizeForSearch(p.user.name);
      const reason: DuplicateReason | null =
        email && p.user.email.toLowerCase() === email
          ? "EMAIL"
          : phone && p.user.phone === phone
            ? "PHONE"
            : partes.some((parte) => nombre.includes(parte))
              ? "NAME"
              : null;
      if (!reason) return null;

      return {
        id: p.id,
        name: p.user.name,
        folio: p.folio,
        initials: p.user.initials,
        avatarColor: p.user.avatarColor,
        detail: `${age(p.birthDate)} años · ${sexLabel(p.sex)}`,
        email: displayEmail(p.user.email),
        reason,
      } satisfies PatientMatch;
    })
    .filter((m): m is PatientMatch => m !== null)
    .sort((a, b) => peso(a.reason) - peso(b.reason))
    .slice(0, MAX_COINCIDENCIAS);
}

function peso(reason: DuplicateReason): number {
  return reason === "EMAIL" ? 0 : reason === "PHONE" ? 1 : 2;
}

// ------------------------------------------------- Expedientes sin acceso

export type PatientWithoutAccess = {
  id: string;
  name: string;
  folio: string;
  initials: string;
  avatarColor: string;
  phone: string | null;
  registeredLabel: string;
};

/**
 * Expedientes abiertos en mostrador a los que nunca se les capturó un correo.
 *
 * Sin esta lista serían invisibles: nadie se acuerda de que el martes entró
 * alguien sin correo, y el paciente se queda sin app para siempre. Aquí
 * recepción los ve y cierra el pendiente cuando vuelve.
 */
export async function listPatientsWithoutAppAccess(
  limit = 8,
): Promise<PatientWithoutAccess[]> {
  const pacientes = await prisma.patient.findMany({
    where: { user: { email: { endsWith: `@${NO_EMAIL_DOMAIN}` } } },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      folio: true,
      createdAt: true,
      user: {
        select: { name: true, phone: true, initials: true, avatarColor: true },
      },
      registeredBy: { select: { name: true } },
    },
  });

  return pacientes.map((p) => ({
    id: p.id,
    name: p.user.name,
    folio: p.folio,
    initials: p.user.initials,
    avatarColor: p.user.avatarColor,
    phone: p.user.phone,
    registeredLabel: p.registeredBy
      ? `Alta de ${p.registeredBy.name} · ${shortDate(p.createdAt)}`
      : `Alta del ${shortDate(p.createdAt)}`,
  }));
}

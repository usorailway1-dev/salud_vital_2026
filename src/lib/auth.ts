import "server-only";

import { cookies, headers } from "next/headers";
import { cache } from "react";
import { hash, verify } from "@node-rs/argon2";
import { prisma } from "@/lib/db";
import { randomToken } from "@/lib/crypto";
import { parseList, type Role, type Specialty } from "@/lib/enums";

export const SESSION_COOKIE = "sv_session";

/** Sesiones más cortas para personal que para pacientes (spec §13). */
const SESSION_TTL_MS = {
  patient: 1000 * 60 * 60 * 24 * 14,
  staff: 1000 * 60 * 60 * 8,
};

const MAX_FAILED_LOGINS = 5;
const LOCK_MS = 1000 * 60 * 15;

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  initials: string;
  avatarColor: string;
  roles: Role[];
  branchIds: string[];
  patientId: string | null;
  professional: {
    id: string;
    specialty: Specialty;
    subspecialty: string | null;
    title: string;
    cedula: string;
  } | null;
};

// ------------------------------------------------------------ Contraseñas

export function hashPassword(plain: string): Promise<string> {
  return hash(plain);
}

export async function verifyPassword(
  passwordHash: string,
  plain: string,
): Promise<boolean> {
  try {
    return await verify(passwordHash, plain);
  } catch {
    return false;
  }
}

// --------------------------------------------------------------- Sesiones

export async function createSession(userId: string, isStaff: boolean) {
  const token = randomToken(32);
  const ttl = isStaff ? SESSION_TTL_MS.staff : SESSION_TTL_MS.patient;
  const expiresAt = new Date(Date.now() + ttl);

  const h = await headers();
  await prisma.session.create({
    data: {
      userId,
      token,
      expiresAt,
      ip: h.get("x-forwarded-for") ?? null,
      userAgent: h.get("user-agent")?.slice(0, 250) ?? null,
    },
  });

  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });

  return token;
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await prisma.session.deleteMany({ where: { token } });
  }
  jar.delete(SESSION_COOKIE);
}

/**
 * Usuario de la petición actual, o `null`.
 * Memoizado por render con `cache()` para no repetir la consulta.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { token },
    include: {
      user: {
        include: { patient: true, professional: true },
      },
    },
  });

  if (!session || session.expiresAt < new Date() || !session.user.active) {
    return null;
  }

  const u = session.user;
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    initials: u.initials,
    avatarColor: u.avatarColor,
    roles: parseList<Role>(u.roles),
    branchIds: parseList(u.branchIds),
    patientId: u.patient?.id ?? null,
    professional: u.professional
      ? {
          id: u.professional.id,
          specialty: u.professional.specialty as Specialty,
          subspecialty: u.professional.subspecialty,
          title: u.professional.title,
          cedula: u.professional.cedula,
        }
      : null,
  };
});

/** Lanza si no hay sesión. Usar al inicio de cada server action protegida. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("Necesitas iniciar sesión.");
  return user;
}

export async function requireRole(...roles: Role[]): Promise<SessionUser> {
  const user = await requireUser();
  if (!roles.some((r) => user.roles.includes(r))) {
    throw new AuthError("No tienes permiso para esta acción.");
  }
  return user;
}

export async function requirePatient() {
  const user = await requireUser();
  if (!user.patientId) throw new AuthError("Esta sección es para pacientes.");
  return { user, patientId: user.patientId };
}

export async function requireProfessional() {
  const user = await requireUser();
  if (!user.professional) {
    throw new AuthError("Esta sección es para profesionales de la salud.");
  }
  return { user, professional: user.professional };
}

export class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthError";
  }
}

// ----------------------------------------------------------------- Login

export type LoginResult =
  | { ok: true; user: { id: string; roles: Role[] } }
  | { ok: false; error: string };

export async function attemptLogin(
  emailOrPhone: string,
  password: string,
): Promise<LoginResult> {
  const identifier = emailOrPhone.trim().toLowerCase();

  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: identifier }, { phone: identifier }],
    },
  });

  // Mensaje genérico: no revelamos si la cuenta existe.
  const genericError = "Correo o contraseña incorrectos.";

  if (!user || !user.active) {
    // Trabajo constante para no filtrar la existencia de la cuenta por tiempo.
    await hashPassword(password);
    return { ok: false, error: genericError };
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const mins = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
    return {
      ok: false,
      error: `Demasiados intentos fallidos. Vuelve a intentar en ${mins} min.`,
    };
  }

  const valid = await verifyPassword(user.passwordHash, password);

  await prisma.loginAttempt.create({
    data: { key: identifier, ok: valid },
  });

  if (!valid) {
    const failed = user.failedLogins + 1;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLogins: failed,
        lockedUntil:
          failed >= MAX_FAILED_LOGINS ? new Date(Date.now() + LOCK_MS) : null,
      },
    });
    return { ok: false, error: genericError };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { failedLogins: 0, lockedUntil: null },
  });

  const roles = parseList<Role>(user.roles);
  const isStaff = roles.some((r) => r !== "PATIENT");
  await createSession(user.id, isStaff);

  return { ok: true, user: { id: user.id, roles } };
}

/** Ruta de inicio según el rol principal (spec §2: `/` redirige por rol). */
export function homePathFor(roles: Role[]): string {
  if (roles.includes("PATIENT")) return "/app";
  if (roles.includes("PROFESSIONAL")) return "/pro";
  if (roles.includes("RECEPTION")) return "/admin/recepcion";
  if (roles.includes("PHARMACY")) return "/admin/farmacia";
  if (roles.includes("LAB")) return "/admin/laboratorio";
  if (roles.includes("MARKETING")) return "/admin/marketing";
  if (roles.includes("DIRECTOR")) return "/admin/operacion";
  if (roles.includes("SUPERADMIN")) return "/admin/configuracion";
  return "/login";
}

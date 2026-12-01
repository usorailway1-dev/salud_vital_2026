"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  attemptLogin,
  destroySession,
  createSession,
  hashPassword,
  homePathFor,
} from "@/lib/auth";
import { audit } from "@/lib/audit";
import { initialsOf } from "@/lib/format";
import { randomToken } from "@/lib/crypto";
import { mailer } from "@/lib/notify";

export type AuthState = { error?: string; notice?: string };

const loginSchema = z.object({
  identifier: z.string().min(3, "Escribe tu correo o teléfono."),
  password: z.string().min(1, "Escribe tu contraseña."),
});

export async function loginAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const parsed = loginSchema.safeParse({
    identifier: formData.get("identifier"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
  }

  const result = await attemptLogin(parsed.data.identifier, parsed.data.password);
  if (!result.ok) return { error: result.error };

  await audit({
    actorId: result.user.id,
    action: "LOGIN",
    entityType: "User",
    entityId: result.user.id,
  });

  redirect(homePathFor(result.user.roles));
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}

const registerSchema = z
  .object({
    name: z.string().min(3, "Escribe tu nombre completo."),
    email: z.email("El correo no parece válido."),
    phone: z.string().min(10, "El teléfono debe tener 10 dígitos."),
    birthDate: z.string().min(1, "Escribe tu fecha de nacimiento."),
    sex: z.enum(["F", "M", "X"]),
    password: z
      .string()
      .min(8, "La contraseña debe tener al menos 8 caracteres.")
      .regex(/[a-zA-Z]/, "Incluye al menos una letra.")
      .regex(/[0-9]/, "Incluye al menos un número."),
    passwordConfirm: z.string(),
    privacy: z.literal("on", {
      message: "Debes aceptar el aviso de privacidad.",
    }),
  })
  .refine((data) => data.password === data.passwordConfirm, {
    message: "Las contraseñas no coinciden.",
    path: ["passwordConfirm"],
  });

export async function registerAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const parsed = registerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
  }
  const data = parsed.data;
  const email = data.email.trim().toLowerCase();

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return { error: "Ya existe una cuenta con ese correo. Inicia sesión." };
  }

  const branch = await prisma.branch.findFirst({ select: { id: true } });
  const patientCount = await prisma.patient.count();

  const user = await prisma.user.create({
    data: {
      email,
      phone: data.phone.replace(/\D/g, ""),
      name: data.name.trim(),
      initials: initialsOf(data.name),
      avatarColor: "#2F5BA8",
      passwordHash: await hashPassword(data.password),
      roles: "PATIENT",
      branchIds: branch?.id ?? "",
    },
  });

  const patient = await prisma.patient.create({
    data: {
      userId: user.id,
      folio: `PAC-${String(500 + patientCount).padStart(5, "0")}`,
      birthDate: new Date(data.birthDate),
      sex: data.sex,
    },
  });

  // Consentimiento expreso del aviso de privacidad (spec §13).
  await prisma.consent.create({
    data: {
      patientId: patient.id,
      kind: "PRIVACY_NOTICE",
      version: "2026-01",
    },
  });

  await audit({
    actorId: user.id,
    action: "REGISTER",
    entityType: "Patient",
    entityId: patient.id,
  });

  await createSession(user.id, false);
  redirect("/app");
}

const recoverSchema = z.object({
  email: z.email("El correo no parece válido."),
});

export async function recoverAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const parsed = recoverSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Revisa el correo." };
  }

  const email = parsed.data.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });

  // Respuesta idéntica exista o no la cuenta: no revelamos el padrón.
  if (user) {
    const code = randomToken(6).slice(0, 6).toUpperCase();
    await prisma.appSetting.upsert({
      where: { key: `otp:${user.id}` },
      create: {
        key: `otp:${user.id}`,
        value: JSON.stringify({ code, exp: Date.now() + 15 * 60_000 }),
      },
      update: {
        value: JSON.stringify({ code, exp: Date.now() + 15 * 60_000 }),
      },
    });
    await mailer.send({
      to: email,
      subject: "Tu código para recuperar el acceso · Salud Vital",
      text: `Tu código es ${code}. Vence en 15 minutos. Si no lo solicitaste, ignora este mensaje.`,
    });
  }

  return {
    notice:
      "Si el correo está registrado, te enviamos un código para recuperar el acceso. Revisa tu bandeja.",
  };
}

"use client";

import { useActionState, useState } from "react";
import { registerAction, type AuthState } from "@/server/actions/auth";
import { Checkbox, Field, SubmitButton } from "@/components/ui/controls";
import { Notice } from "@/components/ui/primitives";
import { IconAlert, IconShield } from "@/components/ui/icons";

const initialState: AuthState = {};

export function RegisterForm() {
  const [state, formAction, pending] = useActionState(registerAction, initialState);
  const [privacy, setPrivacy] = useState(false);

  return (
    <form action={formAction} className="space-y-4">
      {state.error && (
        <Notice tone="danger" icon={<IconAlert size={16} />}>
          {state.error}
        </Notice>
      )}

      <Field label="Nombre completo" required>
        <input name="name" className="sv-input" autoComplete="name" required />
      </Field>

      <Field label="Correo electrónico" required>
        <input
          name="email"
          type="email"
          className="sv-input"
          autoComplete="email"
          required
        />
      </Field>

      <Field label="Teléfono celular" hint="10 dígitos, sin espacios." required>
        <input
          name="phone"
          type="tel"
          inputMode="numeric"
          className="sv-input"
          autoComplete="tel"
          required
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Fecha de nacimiento" required>
          <input name="birthDate" type="date" className="sv-input" required />
        </Field>
        <Field label="Sexo" required>
          <select name="sex" className="sv-input" defaultValue="F" required>
            <option value="F">Mujer</option>
            <option value="M">Hombre</option>
            <option value="X">Prefiero no decir</option>
          </select>
        </Field>
      </div>

      <Field
        label="Contraseña"
        hint="Mínimo 8 caracteres, con al menos una letra y un número."
        required
      >
        <input
          name="password"
          type="password"
          className="sv-input"
          autoComplete="new-password"
          required
        />
      </Field>

      <Field label="Confirma tu contraseña" required>
        <input
          name="passwordConfirm"
          type="password"
          className="sv-input"
          autoComplete="new-password"
          required
        />
      </Field>

      <Notice tone="info" icon={<IconShield size={16} />}>
        Tus datos de salud son datos personales sensibles. Cada área de la
        clínica guarda tu información por separado y solo se comparte con tu
        autorización expresa.
      </Notice>

      <Checkbox
        checked={privacy}
        onChange={setPrivacy}
        size={22}
        label={
          <span className="text-[13px] text-ink-2">
            Acepto el{" "}
            <a
              href="/aviso-de-privacidad"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-blue underline"
            >
              aviso de privacidad
            </a>{" "}
            y el tratamiento de mis datos de salud.
          </span>
        }
      />
      <input type="hidden" name="privacy" value={privacy ? "on" : ""} />

      <SubmitButton
        className="w-full"
        pending={pending}
        pendingLabel="Creando tu cuenta…"
        disabled={!privacy}
      >
        Crear cuenta
      </SubmitButton>
    </form>
  );
}

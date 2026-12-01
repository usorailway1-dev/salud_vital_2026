"use client";

import Link from "next/link";
import { useActionState } from "react";
import { loginAction, type AuthState } from "@/server/actions/auth";
import { Field, SubmitButton } from "@/components/ui/controls";
import { Notice } from "@/components/ui/primitives";
import { IconAlert } from "@/components/ui/icons";

const initialState: AuthState = {};

export function LoginForm({ defaultIdentifier }: { defaultIdentifier?: string }) {
  const [state, formAction, pending] = useActionState(loginAction, initialState);

  return (
    <form action={formAction} className="space-y-4">
      {state.error && (
        <Notice tone="danger" icon={<IconAlert size={16} />}>
          {state.error}
        </Notice>
      )}

      <Field label="Correo o teléfono">
        <input
          name="identifier"
          type="text"
          autoComplete="username"
          defaultValue={defaultIdentifier}
          className="sv-input"
          placeholder="mariana@example.com"
          required
        />
      </Field>

      <Field label="Contraseña">
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          className="sv-input"
          placeholder="••••••••"
          required
        />
      </Field>

      <SubmitButton className="w-full" pending={pending} pendingLabel="Entrando…">
        Entrar
      </SubmitButton>

      <p className="text-center">
        <Link
          href="/recuperar"
          className="text-[13px] text-muted underline-offset-2 hover:underline"
        >
          ¿Olvidaste tu contraseña?
        </Link>
      </p>
    </form>
  );
}

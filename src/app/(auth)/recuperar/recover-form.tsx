"use client";

import { useActionState } from "react";
import { recoverAction, type AuthState } from "@/server/actions/auth";
import { Field, SubmitButton } from "@/components/ui/controls";
import { Notice } from "@/components/ui/primitives";
import { IconAlert, IconInfo } from "@/components/ui/icons";

const initialState: AuthState = {};

export function RecoverForm() {
  const [state, formAction, pending] = useActionState(recoverAction, initialState);

  return (
    <form action={formAction} className="space-y-4">
      {state.error && (
        <Notice tone="danger" icon={<IconAlert size={16} />}>
          {state.error}
        </Notice>
      )}
      {state.notice && (
        <Notice tone="success" icon={<IconInfo size={16} />}>
          {state.notice}
        </Notice>
      )}

      <Field label="Correo electrónico">
        <input
          name="email"
          type="email"
          className="sv-input"
          autoComplete="email"
          required
        />
      </Field>

      <SubmitButton className="w-full" pending={pending} pendingLabel="Enviando…">
        Enviarme el código
      </SubmitButton>
    </form>
  );
}

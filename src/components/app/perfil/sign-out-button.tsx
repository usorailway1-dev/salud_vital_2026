"use client";

import { useState, useTransition } from "react";

import { ConfirmSheet } from "@/components/ui/sheet";
import { IconLogout } from "@/components/ui/icons";
import { signOut } from "@/server/actions/profile";

export function SignOutButton() {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  // `signOut` redirige desde el servidor: Next resuelve la navegación.
  const confirm = () =>
    startTransition(async () => {
      await signOut();
    });

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="sv-btn sv-btn-danger w-full"
      >
        <IconLogout size={17} />
        Cerrar sesión
      </button>

      <ConfirmSheet
        open={open}
        onClose={() => setOpen(false)}
        title="¿Cerrar sesión?"
        body="Tendrás que volver a escribir tu correo y contraseña para entrar a tu cuenta."
        confirmLabel="Sí, cerrar sesión"
        cancelLabel="Seguir aquí"
        onConfirm={confirm}
        pending={pending}
      />
    </>
  );
}

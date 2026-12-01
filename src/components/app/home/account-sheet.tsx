"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { Avatar } from "@/components/ui/primitives";
import { BottomSheet, ConfirmSheet } from "@/components/ui/sheet";
import {
  IconChevronRight,
  IconLogout,
  IconShield,
  IconUser,
} from "@/components/ui/icons";
import { signOut } from "@/server/actions/profile";

/**
 * Tu cuenta: el avatar del encabezado de Inicio y su hoja (spec §7.1, §7.12).
 *
 * Existe porque cerrar sesión estaba a tres niveles de profundidad —Mi salud,
 * perfil, y hasta el final de la pantalla—, que es demasiado para algo que en
 * un consultorio compartido se hace a diario. Desde aquí es un toque desde la
 * pestaña de Inicio.
 *
 * La hoja además dice en voz alta de quién es la sesión abierta, que en un
 * teléfono prestado es justo lo que hay que poder comprobar de un vistazo.
 */
export function AccountSheet({
  name,
  initials,
  avatarColor,
  folio,
}: {
  name: string;
  initials: string;
  avatarColor: string;
  folio: string;
}) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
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
        aria-label={`Tu cuenta, ${name}`}
        aria-haspopup="dialog"
        className="sv-press shrink-0 rounded-full"
      >
        <Avatar initials={initials} color={avatarColor} size={38} />
      </button>

      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title="Tu cuenta"
      >
        <div className="space-y-4 pb-2">
          <div className="flex items-center gap-3.5 rounded-[16px] bg-bg-2 p-3.5">
            <Avatar initials={initials} color={avatarColor} size={48} />
            <div className="min-w-0">
              <p className="truncate font-display text-[16px] font-bold leading-tight text-navy">
                {name}
              </p>
              <p className="truncate text-[12.5px] text-muted">
                Expediente {folio}
              </p>
            </div>
          </div>

          <ul role="list" aria-label="Opciones de tu cuenta" className="space-y-2">
            <li>
              <AccountLink
                href="/app/perfil"
                icon={<IconUser size={19} />}
                label="Mi perfil"
                hint="Datos, contacto y formas de pago"
                onNavigate={() => setOpen(false)}
              />
            </li>
            <li>
              <AccountLink
                href="/app/privacidad"
                icon={<IconShield size={19} />}
                label="Privacidad"
                hint="Consentimientos y quién ha visto tu información"
                onNavigate={() => setOpen(false)}
              />
            </li>
          </ul>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setConfirming(true);
            }}
            className="sv-btn sv-btn-danger w-full"
          >
            <IconLogout size={17} />
            Cerrar sesión
          </button>
        </div>
      </BottomSheet>

      <ConfirmSheet
        open={confirming}
        onClose={() => setConfirming(false)}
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

function AccountLink({
  href,
  icon,
  label,
  hint,
  onNavigate,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  hint: string;
  onNavigate: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      className="sv-press flex items-center gap-3 rounded-[14px] border border-line p-3 transition-colors hover:bg-bg"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-ice text-blue">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-semibold text-navy">
          {label}
        </span>
        <span className="block text-[12px] text-muted">{hint}</span>
      </span>
      <IconChevronRight size={18} className="shrink-0 text-line-2" />
    </Link>
  );
}

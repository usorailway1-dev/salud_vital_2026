"use client";

import { useState } from "react";
import { Card } from "@/components/ui/primitives";
import { IconChevronDown } from "@/components/ui/icons";

const ACCOUNTS = [
  { label: "Paciente · Mariana López", email: "mariana@example.com" },
  { label: "Fisioterapeuta · Andrés Rivas", email: "andres.rivas@saludvital.mx" },
  { label: "Nutrióloga · Paula Medina", email: "paula.medina@saludvital.mx" },
  { label: "Psicóloga · Laura Castillo", email: "laura.castillo@saludvital.mx" },
  { label: "Médico · Jorge Salinas", email: "jorge.salinas@saludvital.mx" },
  { label: "Recepción · Daniela Ortiz", email: "recepcion@saludvital.mx" },
  { label: "Dirección · Beatriz Campos", email: "direccion@saludvital.mx" },
  { label: "Marketing · Hugo Benítez", email: "marketing@saludvital.mx" },
  { label: "Farmacia · Rosa Villalobos", email: "farmacia@saludvital.mx" },
  { label: "Laboratorio · Víctor Juárez", email: "laboratorio@saludvital.mx" },
  { label: "Superadmin", email: "admin@saludvital.mx" },
];

const PASSWORD = "SaludVital2026";

/** Atajo de desarrollo: llena el formulario con una cuenta de demostración. */
export function DemoAccounts() {
  const [open, setOpen] = useState(false);

  function fill(email: string) {
    const form = document.querySelector("form");
    if (!form) return;
    const identifier = form.querySelector<HTMLInputElement>('input[name="identifier"]');
    const password = form.querySelector<HTMLInputElement>('input[name="password"]');
    if (identifier) identifier.value = email;
    if (password) password.value = PASSWORD;
    identifier?.focus();
  }

  return (
    <Card className="overflow-hidden border-dashed border-line-2 bg-ice/40">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
        aria-expanded={open}
      >
        <span>
          <span className="block text-[13px] font-bold text-navy">
            Cuentas de demostración
          </span>
          <span className="block text-[11.5px] text-muted">
            Solo visibles en desarrollo · contraseña {PASSWORD}
          </span>
        </span>
        <IconChevronDown
          size={18}
          className={`shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <ul className="border-t border-line bg-white/70">
          {ACCOUNTS.map((account) => (
            <li key={account.email}>
              <button
                type="button"
                onClick={() => fill(account.email)}
                className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2 text-left text-[12.5px] hover:bg-ice"
              >
                <span className="font-semibold text-navy">{account.label}</span>
                <span className="shrink-0 text-[11px] text-muted">{account.email}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

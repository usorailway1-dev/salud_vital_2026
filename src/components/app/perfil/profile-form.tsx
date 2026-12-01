"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Card, CardTitle } from "@/components/ui/primitives";
import { Field, SubmitButton, useShake } from "@/components/ui/controls";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { updateProfile } from "@/server/actions/profile";
import type { ProfileData } from "@/server/queries/salud";

/** Datos personales, alergias, dirección y contacto de emergencia (§7.12). */
export function ProfileForm({ profile }: { profile: ProfileData }) {
  const router = useRouter();
  const toast = useToast();
  const shake = useShake();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: profile.name,
    phone: profile.phone ?? "",
    allergies: profile.allergies,
    address: profile.address ?? "",
    emergencyContact: profile.emergencyContact ?? "",
  });

  const set = (key: keyof typeof form) => (value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await updateProfile(form);
      if (result.ok) {
        toast.success(result.message);
        router.refresh();
      } else {
        setError(result.error);
        shake.trigger();
      }
    });
  };

  return (
    <Card className={cn("p-4", shake.className)}>
      <CardTitle>Tus datos</CardTitle>
      <form className="mt-3 space-y-3" onSubmit={onSubmit} noValidate>
        <Field label="Nombre completo" required>
          <input
            type="text"
            name="name"
            autoComplete="name"
            required
            value={form.name}
            onChange={(event) => set("name")(event.target.value)}
            className="sv-input"
          />
        </Field>

        <Field
          label="Teléfono"
          hint="10 dígitos. Lo usamos para recordatorios de tus citas."
        >
          <input
            type="tel"
            name="phone"
            inputMode="tel"
            autoComplete="tel-national"
            maxLength={14}
            value={form.phone}
            onChange={(event) => set("phone")(event.target.value)}
            className="sv-input"
          />
        </Field>

        <Field
          label="Alergias"
          hint="Escribe «Sin alergias conocidas» si no tienes ninguna."
        >
          <textarea
            name="allergies"
            rows={2}
            value={form.allergies}
            onChange={(event) => set("allergies")(event.target.value)}
            className="sv-input h-auto py-2.5"
          />
        </Field>

        <Field label="Dirección">
          <textarea
            name="address"
            rows={2}
            autoComplete="street-address"
            value={form.address}
            onChange={(event) => set("address")(event.target.value)}
            className="sv-input h-auto py-2.5"
          />
        </Field>

        <Field
          label="Contacto de emergencia"
          hint="Nombre y teléfono de quien podemos llamar."
        >
          <input
            type="text"
            name="emergencyContact"
            value={form.emergencyContact}
            onChange={(event) => set("emergencyContact")(event.target.value)}
            className="sv-input"
          />
        </Field>

        {error && (
          <p role="alert" className="text-[12.5px] font-semibold text-red">
            {error}
          </p>
        )}

        <SubmitButton
          pending={pending}
          pendingLabel="Guardando…"
          className="w-full"
        >
          Guardar cambios
        </SubmitButton>
      </form>
    </Card>
  );
}

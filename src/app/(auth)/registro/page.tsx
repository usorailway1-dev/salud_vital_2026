import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser, homePathFor, SIN_ACCESO } from "@/lib/auth";
import { RegisterForm } from "./register-form";

export const metadata = { title: "Crear cuenta · Salud Vital" };

export default async function RegistroPage() {
  const user = await getCurrentUser();
  if (user) redirect(homePathFor(user) ?? SIN_ACCESO);

  return (
    <div className="animate-[var(--animate-enter)] space-y-5">
      <div>
        <h1 className="text-[24px] font-bold text-navy">Crea tu cuenta</h1>
        <p className="mt-1 text-[13.5px] text-muted">
          Con una cuenta agendas citas, consultas tu expediente y recibes tus
          resultados.
        </p>
      </div>

      <RegisterForm />

      <p className="text-center text-[13px] text-muted">
        ¿Ya tienes cuenta?{" "}
        <Link href="/login" className="font-semibold text-blue underline-offset-2 hover:underline">
          Inicia sesión
        </Link>
      </p>
    </div>
  );
}

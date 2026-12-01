import Link from "next/link";
import { RecoverForm } from "./recover-form";

export const metadata = { title: "Recuperar acceso · Salud Vital" };

export default function RecuperarPage() {
  return (
    <div className="animate-[var(--animate-enter)] space-y-5">
      <div>
        <h1 className="text-[24px] font-bold text-navy">Recupera tu acceso</h1>
        <p className="mt-1 text-[13.5px] text-muted">
          Te enviamos un código de un solo uso al correo con el que te
          registraste.
        </p>
      </div>

      <RecoverForm />

      <p className="text-center text-[13px] text-muted">
        <Link href="/login" className="font-semibold text-blue underline-offset-2 hover:underline">
          Volver a iniciar sesión
        </Link>
      </p>
    </div>
  );
}

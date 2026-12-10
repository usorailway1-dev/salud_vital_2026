import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser, homePathFor, SIN_ACCESO } from "@/lib/auth";
import { LoginForm } from "./login-form";
import { DemoAccounts } from "./demo-accounts";

export const metadata = { title: "Iniciar sesión · Salud Vital" };

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect(homePathFor(user) ?? SIN_ACCESO);

  return (
    <div className="animate-[var(--animate-enter)] space-y-5">
      <div>
        <h1 className="text-[24px] font-bold text-navy">Inicia sesión</h1>
        <p className="mt-1 text-[13.5px] text-muted">
          Accede a tus citas, tu expediente y tus resultados.
        </p>
      </div>

      <LoginForm />

      <p className="text-center text-[13px] text-muted">
        ¿Primera vez aquí?{" "}
        <Link href="/registro" className="font-semibold text-blue underline-offset-2 hover:underline">
          Crea tu cuenta
        </Link>
      </p>

      {process.env.NODE_ENV === "development" && <DemoAccounts />}
    </div>
  );
}

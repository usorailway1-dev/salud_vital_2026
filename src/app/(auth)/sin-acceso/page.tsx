import { redirect } from "next/navigation";

import { faltaParaEntrar, getCurrentUser, homePathFor } from "@/lib/auth";
import { logoutAction } from "@/server/actions/auth";

export const dynamic = "force-dynamic";

export const metadata = { title: "Cuenta sin acceso · Salud Vital" };

/**
 * Fin de trayecto para una sesión que no puede abrir ninguna entrada.
 *
 * Es la única pantalla del sistema que no redirige a ningún lado cuando hay
 * sesión: justamente existe porque el resto sí lo hace. Un profesional con el
 * rol puesto y la ficha todavía sin crear rebotaba entre `/` y `/pro` hasta
 * que el navegador cortaba, y como `/login` también echa a quien tiene
 * sesión, no había forma de cerrarla y volver a entrar con otra cuenta.
 *
 * Así que aquí la sesión se queda quieta, se dice qué falta y se ofrece la
 * salida. En cuanto administración complete lo que falte, la propia pantalla
 * manda al usuario a su entrada: no hay que acordarse de volver a esta URL.
 */
export default async function SinAccesoPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const destino = homePathFor(user);
  if (destino) redirect(destino);

  return (
    <div className="animate-[var(--animate-enter)] space-y-5">
      <div>
        <h1 className="text-[24px] font-bold text-navy">
          Tu cuenta todavía no está lista
        </h1>
        <p className="mt-2 text-[13.5px] text-muted">{faltaParaEntrar(user)}</p>
      </div>

      <div className="rounded-[14px] border border-line bg-ice/40 p-4">
        <p className="sv-label text-muted">Sesión iniciada como</p>
        <p className="mt-1 text-[14px] font-semibold text-navy">{user.name}</p>
        <p className="text-[13px] text-muted">{user.email}</p>
      </div>

      <p className="text-[13.5px] text-muted">
        Pídele a administración que complete tu alta en{" "}
        <strong className="font-semibold text-navy">
          Usuarios y catálogos
        </strong>
        . Cuando esté lista, vuelve a entrar con este mismo correo.
      </p>

      <form action={logoutAction}>
        <button type="submit" className="sv-btn sv-btn-primary w-full">
          Cerrar sesión
        </button>
      </form>
    </div>
  );
}

import type { Role } from "@/lib/enums";

/**
 * A dónde entra cada quien (spec §2: `/` redirige por rol).
 *
 * Vive aparte de `auth.ts`, y sin tocar la base, porque es una regla pura y
 * conviene poder probarla sola: es la que decide si una sesión tiene dónde
 * aterrizar, y equivocarse aquí no da un error, da un ciclo de redirecciones.
 */

/** Lo que hace falta saber del usuario para elegir su entrada. */
export type LandingUser = {
  roles: Role[];
  patientId: string | null;
  professional: { id: string } | null;
};

/** A dónde va quien inicia sesión sin una entrada propia que abrir. */
export const SIN_ACCESO = "/sin-acceso";

/**
 * Ruta de inicio del usuario, o `null` si no hay ninguna que pueda abrir.
 *
 * Mira al usuario y no solo a sus roles porque el rol no alcanza: `/app`
 * exige expediente y `/pro` exige ficha de profesional, y las dos pantallas
 * rebotan a quien no la tenga. Mientras esto prometía un destino solo por el
 * rol, un profesional recién dado de alta —que tiene el rol desde que se crea
 * su usuario, pero la ficha hasta un paso después— entraba en un ciclo:
 * `/` lo mandaba a `/pro`, `/pro` lo devolvía a `/`. El navegador cortaba con
 * ERR_TOO_MANY_REDIRECTS y la cuenta quedaba atrapada, porque `/login`
 * también echa a quien ya tiene sesión: no se podía ni cerrarla.
 *
 * Devolver `null` es decir la verdad —esta cuenta todavía no tiene dónde
 * aterrizar— y deja que quien llama mande a `SIN_ACCESO`, que explica qué
 * falta y permite salir.
 */
export function homePathFor(user: LandingUser): string | null {
  const { roles } = user;
  if (roles.includes("PATIENT") && user.patientId) return "/app";
  if (roles.includes("PROFESSIONAL") && user.professional) return "/pro";
  if (roles.includes("RECEPTION")) return "/admin/recepcion";
  if (roles.includes("PHARMACY")) return "/admin/farmacia";
  if (roles.includes("LAB")) return "/admin/laboratorio";
  if (roles.includes("MARKETING")) return "/admin/marketing";
  if (roles.includes("DIRECTOR")) return "/admin/operacion";
  if (roles.includes("SUPERADMIN")) return "/admin/configuracion";
  return null;
}

/**
 * Qué le falta a la cuenta para tener entrada, en palabras para quien la usa.
 * `null` cuando sí tiene a dónde entrar.
 */
export function faltaParaEntrar(user: LandingUser): string | null {
  if (homePathFor(user)) return null;
  if (user.roles.includes("PROFESSIONAL") && !user.professional) {
    return "Tu cuenta es de profesional, pero todavía no tiene ficha: falta registrar tu especialidad, tu cédula y tu agenda.";
  }
  if (user.roles.includes("PATIENT") && !user.patientId) {
    return "Tu cuenta es de paciente, pero todavía no tiene expediente abierto.";
  }
  return "Tu cuenta todavía no tiene ninguna sección asignada.";
}

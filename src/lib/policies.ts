/**
 * Políticas de negocio (spec §6.1, §18).
 *
 * Son **reglas puras**: reciben los números por parámetro y nunca leen la base
 * ni el entorno. El valor vivo lo resuelve `server/queries/settings.ts` con lo
 * que superadministración haya guardado (spec §9.8); las constantes de aquí
 * son el valor por defecto documentado y el que usan las pruebas.
 *
 * Separar la regla del dato es lo que permite que `policies.test.ts` compruebe
 * las tres políticas de cancelación sin montar una base de datos.
 */

/** Por defecto; el valor vivo es `ClinicSettings.cancellationWindowHours`. */
export const CANCELLATION_WINDOW_HOURS = 24;

export type LateCancellationPolicy =
  | "NO_CREDIT"
  | "FULL_CREDIT"
  | "PARTIAL_CREDIT";

/** Por defecto; el valor vivo es `ClinicSettings.partialCreditPercent`. */
export const PARTIAL_CREDIT_RATE = 0.5;

export function hoursUntil(startsAt: Date, now = new Date()): number {
  return (startsAt.getTime() - now.getTime()) / 3_600_000;
}

export function isEarlyCancellation(
  startsAt: Date,
  now = new Date(),
  windowHours = CANCELLATION_WINDOW_HOURS,
): boolean {
  return hoursUntil(startsAt, now) >= windowHours;
}

export type CancellationOutcome = {
  /** Monto que se convierte en saldo a favor (0 si no aplica). */
  creditAmount: number;
  /** Texto que ve el paciente en el bottom sheet y en el toast. */
  message: string;
  early: boolean;
};

/** "24 h", "48 h", "12 h" — para que el mensaje diga la ventana real. */
function windowLabel(hours: number): string {
  return `${hours} h`;
}

/**
 * El párrafo que el paciente lee **antes** de cancelar.
 *
 * Vive aquí y no en el componente porque tiene que decir exactamente lo que
 * va a pasar. Cuando estaba escrito a mano en la hoja de cancelación decía
 * "24 horas" pasara lo que pasara: mover la ventana desde el panel habría
 * dejado a la app prometiéndole al paciente una cosa y haciéndole otra.
 */
export function cancellationNotice(input: {
  windowHours: number;
  policy: LateCancellationPolicy;
  partialRate: number;
}): string {
  const dentro = `Si cancelas con más de ${input.windowHours} horas de anticipación y ya pagaste en línea, el monto queda como saldo a favor para tu próxima cita.`;

  const fuera = {
    NO_CREDIT: `Con menos de ${input.windowHours} horas de anticipación no se genera saldo a favor.`,
    FULL_CREDIT: `Con menos de ${input.windowHours} horas también se genera el saldo completo.`,
    PARTIAL_CREDIT: `Con menos de ${input.windowHours} horas se abona el ${Math.round(input.partialRate * 100)} % como saldo a favor.`,
  }[input.policy];

  return `${dentro} ${fuera}`;
}

/**
 * Resultado de cancelar una cita.
 * - Dentro de la ventana de antelación y pago en línea ⇒ saldo a favor.
 * - Fuera de la ventana ⇒ según la política configurada (por defecto, nada).
 * - Pago en recepción ⇒ nunca hay saldo, porque no se cobró nada.
 *
 * El mensaje cita la ventana y el porcentaje reales, no un "24 h" fijo: si
 * superadministración los mueve, lo que lee el paciente se mueve con ellos.
 */
export function resolveCancellation(input: {
  startsAt: Date;
  paidAmount: number;
  now?: Date;
  policy?: LateCancellationPolicy;
  windowHours?: number;
  /** Fracción (0–1) que se abona con la política parcial. */
  partialRate?: number;
}): CancellationOutcome {
  const now = input.now ?? new Date();
  const policy = input.policy ?? "NO_CREDIT";
  const windowHours = input.windowHours ?? CANCELLATION_WINDOW_HOURS;
  const partialRate = input.partialRate ?? PARTIAL_CREDIT_RATE;
  const early = isEarlyCancellation(input.startsAt, now, windowHours);

  if (input.paidAmount <= 0) {
    return {
      creditAmount: 0,
      early,
      message: "Cita cancelada. Te avisamos por correo.",
    };
  }

  if (early) {
    return {
      creditAmount: input.paidAmount,
      early,
      message:
        "Cita cancelada. El monto quedó como saldo a favor para tu próxima cita.",
    };
  }

  switch (policy) {
    case "FULL_CREDIT":
      return {
        creditAmount: input.paidAmount,
        early,
        message:
          "Cita cancelada. El monto quedó como saldo a favor para tu próxima cita.",
      };
    case "PARTIAL_CREDIT":
      return {
        creditAmount: Math.round(input.paidAmount * partialRate),
        early,
        message: `Cita cancelada con menos de ${windowLabel(windowHours)}. Se abonó el ${Math.round(partialRate * 100)} % del monto como saldo a favor.`,
      };
    default:
      return {
        creditAmount: 0,
        early,
        message: `Cita cancelada con menos de ${windowLabel(windowHours)} de anticipación, por lo que no genera saldo a favor.`,
      };
  }
}

/** Vigencia de una referencia según la opción elegida (spec §6.2). */
export function referralExpiry(
  validity: "30D" | "90D" | "UNTIL_DISCHARGE",
  from = new Date(),
): Date | null {
  if (validity === "UNTIL_DISCHARGE") return null;
  const days = validity === "30D" ? 30 : 90;
  return new Date(from.getTime() + days * 86_400_000);
}

/** Por defecto; el valor vivo es `ClinicSettings.prescriptionValidDays`. */
export const PRESCRIPTION_VALID_DAYS = 30;

export function prescriptionValidUntil(
  from = new Date(),
  days = PRESCRIPTION_VALID_DAYS,
): Date {
  return new Date(from.getTime() + days * 86_400_000);
}

/** Por defecto; el valor vivo es `ClinicSettings.homeDeliveryFee`. */
export const HOME_DELIVERY_FEE = 49;

/**
 * Días que farmacia tiene para contestar una solicitud especial antes de que
 * expire (spec §6.3: "Expira si no hay respuesta en X días (configurable)").
 * Por defecto; el valor vivo es `ClinicSettings.specialRequestTtlDays`.
 */
export const SPECIAL_REQUEST_TTL_DAYS = 3;

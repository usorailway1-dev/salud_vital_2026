"use client";

import { longDate, money, moneyMXN, time } from "@/lib/format";
import { Card, Notice } from "@/components/ui/primitives";
import { Checkbox, Field, RadioCard } from "@/components/ui/controls";
import { IconAlert, IconShield } from "@/components/ui/icons";
import type {
  PaymentContext,
  ProfessionalOption,
  ServiceOption,
} from "@/server/queries/citas";

/**
 * Paso 3: resumen, forma de pago y saldo a favor (spec §7.3).
 * Nunca se escriben datos de tarjeta: solo se usa el token guardado y el CVV,
 * que viaja a la pasarela y no se persiste.
 */
export function StepPayment({
  service,
  professional,
  startsAt,
  payment,
  paymentMode,
  onPaymentMode,
  cardId,
  onCard,
  cvv,
  onCvv,
  applyCredit,
  onApplyCredit,
  error,
  rescheduling,
}: {
  service: ServiceOption;
  professional: ProfessionalOption | null;
  startsAt: string;
  payment: PaymentContext;
  paymentMode: "ONLINE" | "AT_DESK";
  onPaymentMode: (mode: "ONLINE" | "AT_DESK") => void;
  cardId: string | null;
  onCard: (id: string) => void;
  cvv: string;
  onCvv: (value: string) => void;
  applyCredit: boolean;
  onApplyCredit: (value: boolean) => void;
  error: string | null;
  rescheduling: boolean;
}) {
  const date = new Date(startsAt);
  const credit = applyCredit
    ? Math.min(payment.creditTotal, service.priceMXN)
    : 0;
  const dueNow = Math.max(0, service.priceMXN - credit);

  return (
    <div className="space-y-4">
      {error && (
        <Notice tone="danger" icon={<IconAlert size={16} />}>
          <span role="alert">{error}</span>
        </Notice>
      )}

      <Card className="divide-y divide-line">
        <Row label="Servicio" value={service.name} />
        <Row
          label="Profesional"
          value={
            professional
              ? `${professional.title} ${professional.name}`
              : "Por asignar"
          }
        />
        <Row label="Fecha y hora" value={`${longDate(date)} · ${time(date)}`} />
        <Row
          label="Total"
          value={moneyMXN(service.priceMXN)}
          strong
        />
      </Card>

      {service.requiresFasting && (
        <Notice tone="warn" icon={<IconAlert size={16} />}>
          Para este estudio se recomienda ayuno de 8 horas. Puedes tomar agua
          simple antes de la toma de muestra.
        </Notice>
      )}

      {rescheduling ? (
        <Notice tone="info" icon={<IconShield size={16} />}>
          Estás cambiando el horario de una cita que ya existe: conservamos tu
          pago y no se hace ningún cobro adicional.
        </Notice>
      ) : (
        <>
          {payment.creditTotal > 0 && (
            <Card className="p-3.5">
              <Checkbox
                checked={applyCredit}
                onChange={onApplyCredit}
                label={`Aplicar mi saldo a favor (${money(payment.creditTotal)})`}
                description={
                  applyCredit
                    ? `Se descuentan ${money(credit)} de esta cita.`
                    : "Quedó de una cita cancelada con más de 24 horas."
                }
              />
            </Card>
          )}

          <fieldset className="space-y-2.5">
            <legend className="sv-label mb-2 text-muted">Forma de pago</legend>

            <RadioCard
              name="forma-de-pago"
              checked={paymentMode === "ONLINE"}
              onChange={() => onPaymentMode("ONLINE")}
              title="Pagar en línea ahora"
              subtitle="Tu cita queda confirmada al instante"
            >
              <div className="space-y-3">
                {payment.cards.length === 0 ? (
                  <p className="text-[12.5px] text-muted">
                    No tienes tarjetas guardadas. Elige pago en recepción o
                    agrega una tarjeta desde tu perfil.
                  </p>
                ) : (
                  <div
                    className="space-y-2"
                    role="radiogroup"
                    aria-label="Tarjeta guardada"
                  >
                    {payment.cards.map((card) => (
                      <button
                        key={card.id}
                        type="button"
                        role="radio"
                        aria-checked={card.id === cardId}
                        onClick={() => onCard(card.id)}
                        className={`sv-press flex min-h-11 w-full items-center gap-2.5 rounded-[12px] border px-3 py-2 text-left text-[13px] font-semibold ${
                          card.id === cardId
                            ? "border-blue bg-white text-navy"
                            : "border-line-2 bg-white text-ink-2"
                        }`}
                      >
                        <span
                          className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
                            card.id === cardId
                              ? "border-blue bg-blue"
                              : "border-line-2"
                          }`}
                          aria-hidden="true"
                        />
                        {card.label}
                      </button>
                    ))}
                  </div>
                )}

                {dueNow > 0 && payment.cards.length > 0 && (
                  <Field label="CVV" hint="Los 3 dígitos del reverso de tu tarjeta">
                    <input
                      type="password"
                      inputMode="numeric"
                      autoComplete="cc-csc"
                      maxLength={4}
                      value={cvv}
                      onChange={(e) =>
                        onCvv(e.target.value.replace(/\D/g, "").slice(0, 4))
                      }
                      className="sv-input w-28 tracking-[0.3em]"
                      placeholder="•••"
                    />
                  </Field>
                )}

                <p className="flex items-center gap-1.5 text-[12px] text-muted">
                  <IconShield size={14} />
                  Pago cifrado mediante pasarela segura
                </p>
              </div>
            </RadioCard>

            <RadioCard
              name="forma-de-pago"
              checked={paymentMode === "AT_DESK"}
              onChange={() => onPaymentMode("AT_DESK")}
              title="Pago en recepción"
              subtitle="Pagas al llegar a la clínica"
            >
              <Notice tone="warn">
                Reservamos tu lugar sin cobro. Paga al llegar a recepción; te
                pediremos confirmar tu asistencia 24 horas antes de la cita.
              </Notice>
            </RadioCard>
          </fieldset>
        </>
      )}
    </div>
  );
}

function Row({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-4 py-3">
      <span className="text-[12.5px] text-muted">{label}</span>
      <span
        className={
          strong
            ? "font-display text-[16px] font-bold text-navy"
            : "text-right text-[13.5px] font-semibold text-navy"
        }
      >
        {value}
      </span>
    </div>
  );
}

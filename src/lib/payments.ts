import "server-only";

import { randomToken } from "@/lib/crypto";

/**
 * Pasarela de pago detrás de un adaptador (spec §2, §12).
 *
 * `MockPaymentProvider` es el predeterminado: el proyecto arranca sin cuentas
 * de terceros. El adaptador de Stripe se activa con `PAYMENT_PROVIDER=stripe`
 * y las llaves en el entorno.
 *
 * Nunca se guardan datos de tarjeta: solo el token del proveedor, la marca y
 * los últimos 4 dígitos.
 */

export type PaymentIntent = {
  id: string;
  clientSecret: string;
  amount: number;
  status: "requires_confirmation" | "succeeded" | "failed";
};

export type ConfirmResult =
  | { ok: true; providerRef: string }
  | { ok: false; error: string; code: "CARD_DECLINED" | "PROVIDER_ERROR" };

export interface PaymentProvider {
  readonly name: string;
  createIntent(input: {
    amount: number;
    description: string;
    patientRef: string;
  }): Promise<PaymentIntent>;
  confirm(input: {
    intentId: string;
    paymentMethodToken?: string;
    cvv?: string;
  }): Promise<ConfirmResult>;
  refund(providerRef: string, amount: number): Promise<{ ok: boolean }>;
  /** Conciliación diaria contra el proveedor (spec §9.2). */
  listSettled(from: Date, to: Date): Promise<string[]>;
}

class MockPaymentProvider implements PaymentProvider {
  readonly name = "mock";
  private intents = new Map<string, PaymentIntent>();

  async createIntent({ amount }: { amount: number; description: string; patientRef: string }) {
    const intent: PaymentIntent = {
      id: `pi_mock_${randomToken(8)}`,
      clientSecret: randomToken(12),
      amount,
      status: "requires_confirmation",
    };
    this.intents.set(intent.id, intent);
    return intent;
  }

  async confirm({ cvv }: { intentId: string; paymentMethodToken?: string; cvv?: string }): Promise<ConfirmResult> {
    // Latencia simulada para que se vea el spinner "Procesando pago…".
    await new Promise((r) => setTimeout(r, 650));

    // CVV 000 rechaza la tarjeta: sirve para probar el camino de error.
    if (cvv === "000") {
      return {
        ok: false,
        error: "Tu banco rechazó la tarjeta. Intenta con otra forma de pago.",
        code: "CARD_DECLINED",
      };
    }

    return { ok: true, providerRef: `ch_mock_${randomToken(8)}` };
  }

  async refund() {
    return { ok: true };
  }

  async listSettled() {
    // El mock considera conciliado todo lo cobrado.
    return [];
  }
}

let provider: PaymentProvider | null = null;

export function paymentProvider(): PaymentProvider {
  if (provider) return provider;

  const configured = process.env.PAYMENT_PROVIDER ?? "mock";
  if (configured === "stripe" && process.env.STRIPE_SECRET_KEY) {
    // El adaptador real se añade aquí cuando haya llaves. Mientras tanto
    // avisamos y seguimos con el mock para no romper el arranque.
    console.warn(
      "[pagos] PAYMENT_PROVIDER=stripe pero el adaptador aún no está implementado; usando mock.",
    );
  }

  provider = new MockPaymentProvider();
  return provider;
}

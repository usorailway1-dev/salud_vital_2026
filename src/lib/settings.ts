import type { LateCancellationPolicy } from "@/lib/policies";

/**
 * Políticas editables de la clínica (spec §9.8: "políticas (cancelación,
 * vigencias)").
 *
 * Este módulo solo describe **qué** se puede configurar: nombre, ayuda,
 * límites y valor por defecto. No lee la base ni el entorno, así que lo puede
 * importar tanto el formulario del panel como el servidor.
 *
 * El valor vivo lo resuelve `server/queries/settings.ts`. Las funciones de
 * `lib/policies.ts` siguen siendo puras y reciben el número por parámetro: así
 * la regla y el dato quedan separados, y las pruebas no dependen de lo que
 * haya en la base.
 */

export type ClinicSettings = {
  /** Horas de antelación para cancelar sin penalización (spec §6.1). */
  cancellationWindowHours: number;
  /** Qué pasa al cancelar dentro de esa ventana. */
  lateCancellationPolicy: LateCancellationPolicy;
  /** Porcentaje que se abona con la política parcial. */
  partialCreditPercent: number;
  /** Días que vale una receta desde que se emite (spec §5). */
  prescriptionValidDays: number;
  /** Días que farmacia tiene para cotizar una solicitud (spec §6.3). */
  specialRequestTtlDays: number;
  /** Costo del envío a domicilio en farmacia (spec §6.4). */
  homeDeliveryFee: number;
};

export type SettingKey = keyof ClinicSettings;

/**
 * Los valores de arranque.
 *
 * `CANCELLATION_LATE_POLICY` se sigue leyendo del entorno, pero ahora solo
 * como **valor inicial**: en cuanto alguien guarda la política desde el panel,
 * manda la base. Así ninguna instalación cambia de comportamiento al
 * actualizar, y a la vez deja de hacer falta un despliegue para moverla.
 */
export function defaultSettings(
  env: Record<string, string | undefined> = {},
): ClinicSettings {
  const raw = env.CANCELLATION_LATE_POLICY;
  const fromEnv: LateCancellationPolicy =
    raw === "FULL_CREDIT" || raw === "PARTIAL_CREDIT" ? raw : "NO_CREDIT";

  return {
    cancellationWindowHours: 24,
    lateCancellationPolicy: fromEnv,
    partialCreditPercent: 50,
    prescriptionValidDays: 30,
    specialRequestTtlDays: 3,
    homeDeliveryFee: 49,
  };
}

// ------------------------------------------------------------- Descripción

type NumberField = {
  key: SettingKey;
  kind: "number";
  label: string;
  hint: string;
  unit: string;
  min: number;
  max: number;
};

type ChoiceField = {
  key: SettingKey;
  kind: "choice";
  label: string;
  hint: string;
  options: { value: string; label: string; hint: string }[];
};

export type SettingField = NumberField | ChoiceField;

export type SettingGroup = {
  title: string;
  description: string;
  fields: SettingField[];
};

/**
 * Cómo se presentan en el panel, agrupadas por el momento del que hablan.
 *
 * Los rangos no son decorativos: el servidor valida contra estos mismos
 * límites, así que una ventana de cancelación de 900 horas no entra ni
 * escribiéndola a mano en la petición.
 */
export const SETTING_GROUPS: SettingGroup[] = [
  {
    title: "Cancelación de citas",
    description:
      "Lo que ve el paciente al cancelar y si recupera lo que pagó. Afecta solo a las cancelaciones nuevas.",
    fields: [
      {
        key: "cancellationWindowHours",
        kind: "number",
        label: "Antelación sin penalización",
        hint: "Cancelando antes de este margen, lo pagado siempre queda como saldo a favor.",
        unit: "horas",
        min: 1,
        max: 168,
      },
      {
        key: "lateCancellationPolicy",
        kind: "choice",
        label: "Si cancela con menos antelación",
        hint: "Es la decisión §18 de la spec. Quedó en «sin saldo» por defecto.",
        options: [
          {
            value: "NO_CREDIT",
            label: "Sin saldo a favor",
            hint: "Pierde lo pagado.",
          },
          {
            value: "PARTIAL_CREDIT",
            label: "Saldo parcial",
            hint: "Se le abona el porcentaje de abajo.",
          },
          {
            value: "FULL_CREDIT",
            label: "Saldo completo",
            hint: "Se le abona todo, igual que cancelando a tiempo.",
          },
        ],
      },
      {
        key: "partialCreditPercent",
        kind: "number",
        label: "Porcentaje del saldo parcial",
        hint: "Solo se aplica con la política «Saldo parcial».",
        unit: "%",
        min: 1,
        max: 99,
      },
    ],
  },
  {
    title: "Vigencias",
    description:
      "Cuánto dura lo que se emite. Los documentos ya emitidos conservan la fecha con la que nacieron.",
    fields: [
      {
        key: "prescriptionValidDays",
        kind: "number",
        label: "Vigencia de una receta",
        hint: "Pasado este plazo el paciente ya no la puede usar en farmacia.",
        unit: "días",
        min: 1,
        max: 365,
      },
      {
        key: "specialRequestTtlDays",
        kind: "number",
        label: "Plazo para cotizar en farmacia",
        hint: "Una solicitud especial sin respuesta expira a los tantos días (spec §6.3).",
        unit: "días",
        min: 1,
        max: 30,
      },
    ],
  },
  {
    title: "Farmacia",
    description: "Lo que el paciente ve al pagar su pedido.",
    fields: [
      {
        key: "homeDeliveryFee",
        kind: "number",
        label: "Costo del envío a domicilio",
        hint: "Tarifa única, sin zonas. Se suma al total del pedido.",
        unit: "pesos",
        min: 0,
        max: 999,
      },
    ],
  },
];

/** Todos los campos en una lista plana, para validar y para recorrer. */
export const SETTING_FIELDS: SettingField[] = SETTING_GROUPS.flatMap(
  (group) => group.fields,
);

export function fieldFor(key: SettingKey): SettingField | undefined {
  return SETTING_FIELDS.find((field) => field.key === key);
}

/**
 * Normaliza un valor que llega del formulario.
 *
 * Devuelve `null` cuando no es utilizable, para que quien llama decida si eso
 * es un error del usuario o un valor que simplemente se ignora.
 */
export function coerceSetting(
  key: SettingKey,
  raw: unknown,
): number | string | null {
  const field = fieldFor(key);
  if (!field) return null;

  if (field.kind === "choice") {
    const value = String(raw);
    return field.options.some((option) => option.value === value) ? value : null;
  }

  const value = Number(raw);
  if (!Number.isFinite(value) || !Number.isInteger(value)) return null;
  if (value < field.min || value > field.max) return null;
  return value;
}

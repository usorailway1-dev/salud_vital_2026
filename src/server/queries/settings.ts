import "server-only";

import { cache } from "react";

import { prisma } from "@/lib/db";
import {
  coerceSetting,
  defaultSettings,
  SETTING_FIELDS,
  type ClinicSettings,
  type SettingKey,
} from "@/lib/settings";

/**
 * Lectura de las políticas vivas (spec §9.8).
 *
 * `AppSetting` es una tabla clave/valor, así que aquí es donde el texto se
 * vuelve el tipo que espera el resto del código. Un valor corrupto o fuera de
 * rango no tumba la pantalla: se descarta y manda el valor por defecto, que es
 * lo que había antes de que esto fuera configurable.
 *
 * Va envuelto en `cache()` de React: dentro de una misma petición se consulta
 * una vez aunque lo pidan la página, un cargador y una acción.
 */
export const getSettings = cache(async (): Promise<ClinicSettings> => {
  const base = defaultSettings(process.env);

  const rows = await prisma.appSetting.findMany({
    where: { key: { in: SETTING_FIELDS.map((field) => field.key) } },
  });

  const settings = { ...base };
  for (const row of rows) {
    const value = coerceSetting(row.key as SettingKey, row.value);
    if (value === null) continue;
    // El `coerce` ya garantizó que el valor corresponde al tipo de la clave.
    (settings as Record<string, unknown>)[row.key] = value;
  }

  return settings;
});

/** Los valores guardados tal cual, para saber cuáles están personalizados. */
export async function getStoredSettingKeys(): Promise<Set<string>> {
  const rows = await prisma.appSetting.findMany({ select: { key: true } });
  return new Set(rows.map((row) => row.key));
}

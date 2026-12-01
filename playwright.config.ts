import { defineConfig, devices } from "@playwright/test";

/**
 * Pruebas de extremo a extremo (spec §17).
 *
 * Corren contra una base de datos aparte (`e2e.db`) que se crea y siembra en
 * `tests/e2e/global-setup.ts`, para no tocar los datos de desarrollo.
 */

const PORT = 3100;
// `localhost` y no `127.0.0.1`: el servidor de desarrollo de Next bloquea sus
// propios recursos cuando el origen no coincide, y sin ellos React no hidrata.
const BASE_URL = `http://localhost:${PORT}`;
const E2E_DATABASE_URL = "file:./e2e.db";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : [["list"]],
  timeout: 60_000,
  expect: { timeout: 10_000 },

  use: {
    baseURL: BASE_URL,
    locale: "es-MX",
    timezoneId: "America/Mexico_City",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },

  projects: [
    {
      name: "escritorio",
      use: { ...devices["Desktop Chrome"] },
      testIgnore: /movil\./,
    },
    {
      name: "movil",
      use: { ...devices["Pixel 7"] },
      testMatch: /movil\./,
    },
  ],

  webServer: {
    command: `npm run dev -- --port ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    stdout: "pipe",
    stderr: "pipe",
    env: {
      DATABASE_URL: E2E_DATABASE_URL,
      NODE_ENV: "development",
    },
  },
});

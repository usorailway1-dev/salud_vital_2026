import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    // Las pruebas de integración usan una base SQLite temporal compartida.
    fileParallelism: false,
    globals: false,
  },
  resolve: {
    alias: {
      "@": path.resolve(root, "src"),
    },
  },
});

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Playwright y los navegadores de prueba entran por 127.0.0.1; sin esto el
  // servidor de desarrollo bloquea sus propios recursos y React no hidrata.
  allowedDevOrigins: ["127.0.0.1", "localhost"],

  turbopack: {
    // El proyecto vive dentro de una carpeta que tiene otro package-lock.json
    // más arriba; sin esto Turbopack infiere mal la raíz.
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },

  // La app es casi toda dinámica (sesión + base de datos), así que no usamos
  // cacheComponents ni partialPrefetching: todo se renderiza por petición.
  serverExternalPackages: ["@node-rs/argon2"],
};

export default nextConfig;

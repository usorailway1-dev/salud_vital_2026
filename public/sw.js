/**
 * Service worker de la PWA del paciente (spec §14).
 *
 * Regla de privacidad: **no se guarda offline ningún dato clínico**. Solo se
 * cachea el shell estático (marca, manifiesto) y se recibe web push.
 */

const SHELL_CACHE = "salud-vital-shell-v1";
const SHELL_ASSETS = [
  "/brand/isotipo.svg",
  "/brand/logo.svg",
  "/manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS)),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== SHELL_CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Nunca interceptamos datos: API, documentos, archivos ni navegaciones.
  if (
    event.request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    event.request.mode === "navigate"
  ) {
    return;
  }

  if (SHELL_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.match(event.request).then((hit) => hit ?? fetch(event.request)),
    );
  }
});

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let payload = { title: "Salud Vital", body: "Tienes una actualización.", link: "/app" };
  try {
    payload = { ...payload, ...event.data.json() };
  } catch {
    payload.body = event.data.text();
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/brand/isotipo.svg",
      badge: "/brand/isotipo.svg",
      data: { link: payload.link },
      lang: "es-MX",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = event.notification.data?.link ?? "/app";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const open = clients.find((c) => c.url.includes(link));
      if (open) return open.focus();
      return self.clients.openWindow(link);
    }),
  );
});

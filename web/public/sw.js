// Service worker NEXUS : installation, mode hors connexion et notifications push.
//
// Règle de sécurité : les données (Supabase, autre origine) ne sont JAMAIS mises en cache ni
// interceptées. Seuls sont conservés les fichiers statiques de l'interface et une page hors
// connexion : aucune donnée de portefeuille ne reste sur l'appareil après une déconnexion.

const VERSION = "nexus-v1";
const SHELL_CACHE = `${VERSION}-shell`;
const STATIC_CACHE = `${VERSION}-static`;
const SHELL_FILES = ["/offline.html", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // Supabase et tout le reste : réseau direct

  // Fichiers statiques versionnés par Next.js : on les sert depuis le cache s'ils y sont.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      }),
    );
    return;
  }

  // Pages : le réseau d'abord ; hors connexion, la page d'explication.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => (await caches.match("/offline.html")) ?? Response.error()),
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const target = typeof data.url === "string" && data.url.startsWith("/") && !data.url.startsWith("//") ? data.url : "/etat";
  event.waitUntil(
    self.registration.showNotification(String(data.title || "NEXUS").slice(0, 80), {
      body: String(data.body || "").slice(0, 300),
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: "nexus-alert",
      renotify: true,
      data: { url: target },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Défense en profondeur : un lien qui ne mène pas vers ce panel est ignoré.
  let target = new URL("/etat", self.location.origin);
  try {
    const wanted = new URL(event.notification.data?.url || "/etat", self.location.origin);
    if (wanted.origin === self.location.origin) target = wanted;
  } catch {
    // lien invalide : on reste sur /etat
  }
  target = target.href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          return client.focus().then((focused) => ("navigate" in focused ? focused.navigate(target) : focused));
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});

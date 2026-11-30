import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

// Exécute public/sw.js avec un faux environnement de service worker.
const ORIGIN = "https://panel.test";
const code = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");

function load() {
  const handlers: Record<string, (event: unknown) => void> = {};
  const shown: Array<{ title: string; options: Record<string, unknown> }> = [];
  const opened: string[] = [];
  const cacheOps: string[] = [];
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, fn: (event: unknown) => void) => (handlers[type] = fn),
    skipWaiting: () => Promise.resolve(),
    registration: {
      showNotification: (title: string, options: Record<string, unknown>) => {
        shown.push({ title, options });
        return Promise.resolve();
      },
    },
    clients: {
      claim: () => Promise.resolve(),
      matchAll: () => Promise.resolve([]),
      openWindow: (url: string) => {
        opened.push(url);
        return Promise.resolve(null);
      },
    },
  };
  const caches = {
    open: (name: string) => {
      cacheOps.push(`open:${name}`);
      return Promise.resolve({ addAll: () => Promise.resolve(), match: () => Promise.resolve(undefined), put: () => Promise.resolve() });
    },
    keys: () => Promise.resolve([]),
    delete: () => Promise.resolve(true),
    match: () => Promise.resolve(undefined),
  };
  runInNewContext(code, { self, caches, URL, Response, fetch: () => Promise.resolve(new Response("")) });
  return { handlers, shown, opened, cacheOps };
}

function push(handlers: Record<string, (e: unknown) => void>, data: unknown) {
  const waits: Promise<unknown>[] = [];
  handlers.push!({
    data: { json: () => (typeof data === "string" ? JSON.parse(data) : data), text: () => String(data) },
    waitUntil: (p: Promise<unknown>) => waits.push(p),
  });
  return Promise.all(waits);
}

describe("service worker : notifications", () => {
  it("affiche une alerte avec titre, texte, icône et lien vers l'état du système", async () => {
    const { handlers, shown } = load();
    await push(handlers, { title: "NEXUS", body: "Moteur en pause", url: "/etat" });
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ title: "NEXUS", options: { body: "Moteur en pause", icon: "/icons/icon-192.png", data: { url: "/etat" } } });
  });

  it("limite la taille des textes et accepte un message brut", async () => {
    const { handlers, shown } = load();
    await push(handlers, { title: "T".repeat(500), body: "B".repeat(5000) });
    expect(shown[0]!.title.length).toBe(80);
    expect((shown[0]!.options.body as string).length).toBe(300);
    const raw = load();
    raw.handlers.push!({ data: { json: () => { throw new Error("pas du JSON"); }, text: () => "Message brut" }, waitUntil: () => {} });
    expect(raw.shown).toHaveLength(1); // un message qui n'est pas du JSON est tout de même affiché
    expect(raw.shown[0]).toMatchObject({ title: "NEXUS", options: { body: "Message brut", data: { url: "/etat" } } });
  });

  it("remplace un lien externe piégé par la page d'état", async () => {
    const { handlers, shown } = load();
    await push(handlers, { title: "X", body: "y", url: "//evil.example.com/phishing" });
    expect((shown[0]!.options.data as { url: string }).url).toBe("/etat");
    await push(handlers, { title: "X", body: "y", url: "https://evil.example.com" });
    expect((shown[1]!.options.data as { url: string }).url).toBe("/etat");
  });

  it("au clic, n'ouvre jamais un lien extérieur au panel", async () => {
    for (const [url, expected] of [
      ["/portefeuilles", `${ORIGIN}/portefeuilles`],
      ["//evil.example.com", `${ORIGIN}/etat`],
      ["https://evil.example.com/x", `${ORIGIN}/etat`],
      [undefined, `${ORIGIN}/etat`],
    ] as const) {
      const { handlers, opened } = load();
      const waits: Promise<unknown>[] = [];
      handlers.notificationclick!({ notification: { close: () => {}, data: url ? { url } : undefined }, waitUntil: (p: Promise<unknown>) => waits.push(p) });
      await Promise.all(waits);
      expect(opened).toEqual([expected]);
    }
  });
});

describe("service worker : cache", () => {
  it("n'intercepte ni les requêtes d'écriture ni les autres origines (données Supabase)", () => {
    const { handlers } = load();
    let responded = false;
    const event = (method: string, url: string, mode = "cors") => ({ request: { method, url, mode }, respondWith: () => (responded = true) });
    handlers.fetch!(event("POST", `${ORIGIN}/api`));
    handlers.fetch!(event("GET", "https://projet.supabase.co/rest/v1/portfolios"));
    handlers.fetch!(event("GET", `${ORIGIN}/portefeuilles`, "cors")); // ni navigation, ni statique
    expect(responded).toBe(false);
    handlers.fetch!(event("GET", `${ORIGIN}/etat`, "navigate"));
    expect(responded).toBe(true);
  });
});

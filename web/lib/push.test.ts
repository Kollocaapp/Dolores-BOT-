import { describe, expect, it } from "vitest";
import { extractKeys, pushState, urlBase64ToUint8Array, type PushEnv } from "./push";

const base: PushEnv = {
  configured: true,
  isIos: false,
  standalone: false,
  hasServiceWorker: true,
  hasPushManager: true,
  hasNotification: true,
  permission: "default",
  subscribed: false,
};

describe("prise en charge des notifications", () => {
  it("prêt, abonné, bloqué ou non configuré", () => {
    expect(pushState(base)).toBe("ready");
    expect(pushState({ ...base, subscribed: true })).toBe("subscribed");
    expect(pushState({ ...base, permission: "denied" })).toBe("denied");
    expect(pushState({ ...base, configured: false })).toBe("not-configured");
  });

  it("iPhone : l'installation sur l'écran d'accueil passe avant tout", () => {
    // Dans Safari, PushManager n'existe pas : il faut d'abord installer l'application.
    const safari = { ...base, isIos: true, standalone: false, hasPushManager: false };
    expect(pushState(safari)).toBe("ios-install");
    expect(pushState({ ...safari, standalone: true, hasPushManager: true })).toBe("ready");
  });

  it("navigateur sans notifications", () => {
    expect(pushState({ ...base, hasPushManager: false })).toBe("unsupported");
    expect(pushState({ ...base, hasServiceWorker: false })).toBe("unsupported");
    expect(pushState({ ...base, hasNotification: false })).toBe("unsupported");
  });
});

describe("clés et abonnements", () => {
  it("convertit une clé base64url en octets, avec ou sans remplissage", () => {
    // Clé publique non compressée : « 04 » puis 64 octets, dont des valeurs qui donnent « - » et « _ ».
    const original = new Uint8Array(65);
    original[0] = 4;
    for (let i = 1; i < 65; i++) original[i] = (i * 7 + 250) % 256;
    const encoded = Buffer.from(original).toString("base64url");
    expect(encoded).toMatch(/[-_]/);
    expect(Array.from(urlBase64ToUint8Array(encoded))).toEqual(Array.from(original));
    expect(urlBase64ToUint8Array("AQID").length).toBe(3);
  });

  it("extrait point d'accès et clés, ou refuse un abonnement incomplet", () => {
    const ok = { toJSON: () => ({ endpoint: "https://push.example/abc", keys: { p256dh: "P", auth: "A" } }) };
    expect(extractKeys(ok)).toEqual({ endpoint: "https://push.example/abc", p256dh: "P", auth: "A" });
    expect(() => extractKeys({ toJSON: () => ({ endpoint: "https://push.example/abc" }) })).toThrow();
  });
});

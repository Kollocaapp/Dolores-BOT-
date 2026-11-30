// Notifications push : détection de la prise en charge, abonnement et désabonnement.
// Les abonnements sont enregistrés dans push_subscriptions : la base n'accepte que ceux d'un
// compte connecté avec la 2FA validée, et chacun ne voit que les siens.

import { supabase } from "./supabase";

export const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

export type PushState = "not-configured" | "ios-install" | "unsupported" | "denied" | "ready" | "subscribed";

export type PushEnv = {
  configured: boolean;
  isIos: boolean;
  standalone: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
  permission: NotificationPermission | "unsupported";
  subscribed: boolean;
};

/** Sur iPhone, les notifications n'existent que pour une application ajoutée à l'écran d'accueil. */
export function pushState(env: PushEnv): PushState {
  if (!env.configured) return "not-configured";
  if (env.isIos && !env.standalone) return "ios-install";
  if (!env.hasServiceWorker || !env.hasPushManager || !env.hasNotification) return "unsupported";
  if (env.permission === "denied") return "denied";
  return env.subscribed ? "subscribed" : "ready";
}

export function urlBase64ToUint8Array(value: string): Uint8Array<ArrayBuffer> {
  const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function extractKeys(subscription: { toJSON(): { endpoint?: string; keys?: Record<string, string> } }) {
  const json = subscription.toJSON();
  const endpoint = json.endpoint;
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!endpoint || !p256dh || !auth) throw new Error("Abonnement incomplet : réessaie.");
  return { endpoint, p256dh, auth };
}

export async function readEnv(): Promise<PushEnv> {
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  const hasServiceWorker = "serviceWorker" in navigator;
  const hasPushManager = "PushManager" in window;
  let subscribed = false;
  if (hasServiceWorker && hasPushManager) {
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      subscribed = Boolean(await registration?.pushManager.getSubscription());
    } catch {
      subscribed = false;
    }
  }
  return {
    configured: VAPID_PUBLIC_KEY.length > 0,
    isIos,
    standalone,
    hasServiceWorker,
    hasPushManager,
    hasNotification: "Notification" in window,
    permission: "Notification" in window ? Notification.permission : "unsupported",
    subscribed,
  };
}

export async function enablePush(): Promise<void> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Notifications refusées : autorise-les dans les réglages de l'appareil.");
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
  });
  const { error } = await supabase()
    .from("push_subscriptions")
    .insert({ ...extractKeys(subscription), user_agent: navigator.userAgent.slice(0, 250) });
  // 23505 : cet appareil est déjà enregistré, ce n'est pas une erreur.
  if (error && error.code !== "23505") {
    await subscription.unsubscribe();
    throw new Error("Enregistrement impossible. Vérifie ta connexion et réessaie.");
  }
}

export async function disablePush(): Promise<void> {
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;
  await supabase().from("push_subscriptions").delete().eq("endpoint", subscription.endpoint);
  await subscription.unsubscribe();
}

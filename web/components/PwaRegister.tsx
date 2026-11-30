"use client";

import { useEffect } from "react";

/** Enregistre le service worker (installation, hors connexion, notifications) en production. */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Sans service worker, le panel reste utilisable : seules l'installation et les notifications manquent.
    });
  }, []);
  return null;
}

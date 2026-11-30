"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Card } from "@/components/ui";
import { disablePush, enablePush, pushState, readEnv, type PushState } from "@/lib/push";

const MESSAGES: Record<PushState, string> = {
  "not-configured": "Les notifications ne sont pas encore configurées sur ce panel.",
  "ios-install":
    "Sur iPhone, les notifications fonctionnent après avoir ajouté NEXUS à l'écran d'accueil : appuie sur Partager, puis « Sur l'écran d'accueil », et ouvre NEXUS depuis cette icône.",
  unsupported: "Cet appareil ou ce navigateur ne prend pas en charge les notifications.",
  denied: "Les notifications sont bloquées. Autorise-les dans les réglages de l'appareil ou du navigateur, puis reviens ici.",
  ready: "Reçois une notification quand le moteur se met en pause ou s'arrête, ou qu'une alerte de sécurité survient.",
  subscribed: "Cet appareil reçoit les alertes du moteur.",
};

export function PushSettings() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const refresh = useCallback(async () => setState(pushState(await readEnv())), []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function toggle() {
    setBusy(true);
    setProblem(null);
    try {
      if (state === "subscribed") await disablePush();
      else await enablePush();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Échec.");
    }
    await refresh();
    setBusy(false);
  }

  return (
    <Card
      title="Notifications"
      aside={state === "subscribed" ? <Badge tone="ok">Activées</Badge> : <Badge>Désactivées</Badge>}
    >
      {state ? <p className="text-sm">{MESSAGES[state]}</p> : <p className="text-sm text-zinc-500">Vérification…</p>}
      {problem ? <p className="mt-2 text-sm text-red-600 dark:text-red-400">{problem}</p> : null}
      {state === "ready" || state === "subscribed" ? (
        <button
          onClick={() => void toggle()}
          disabled={busy}
          className="mt-3 rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
        >
          {busy ? "…" : state === "subscribed" ? "Désactiver sur cet appareil" : "Activer sur cet appareil"}
        </button>
      ) : null}
    </Card>
  );
}

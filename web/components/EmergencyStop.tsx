"use client";

import { useState } from "react";
import { sendCommand } from "@/lib/data";

/** Arrêt d'urgence, présent sur chaque page. Une seule confirmation (cahier, section 8). */
export function EmergencyStop() {
  const [state, setState] = useState<{ busy: boolean; message: string | null; error: boolean }>({
    busy: false,
    message: null,
    error: false,
  });

  async function stop() {
    if (!window.confirm("Arrêter le moteur maintenant ? Plus aucun achat ne sera fait.")) return;
    setState({ busy: true, message: null, error: false });
    try {
      await sendCommand("emergency_stop");
      setState({ busy: false, message: "Arrêt demandé : effectif en moins de 10 s.", error: false });
    } catch (e) {
      setState({ busy: false, message: e instanceof Error ? e.message : "Échec.", error: true });
    }
  }

  return (
    <div className="flex items-center gap-2">
      {state.message ? (
        <span className={`hidden text-xs sm:inline ${state.error ? "text-red-600" : "text-zinc-500"}`}>{state.message}</span>
      ) : null}
      <button
        onClick={() => void stop()}
        disabled={state.busy}
        className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
        title={state.message ?? "Arrêt d'urgence du moteur"}
      >
        {state.busy ? "Arrêt…" : "Arrêt d'urgence"}
      </button>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { sendCommand } from "@/lib/data";

type Phase = "idle" | "confirm" | "sending" | "sent" | "error";
const HOLD_MS = 1200;

/**
 * Arrêt d'urgence, présent sur chaque page. Un bouton discret ; un appui ouvre une fenêtre claire
 * où il faut maintenir le bouton rouge 1,2 s : impossible de le déclencher par accident, mais rapide
 * quand c'est vraiment nécessaire (cahier, section 8).
 */
export function EmergencyStop() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const holdStart = useRef<number | null>(null);
  const frame = useRef(0);

  const cancelHold = () => {
    holdStart.current = null;
    cancelAnimationFrame(frame.current);
    setProgress(0);
  };

  async function fire() {
    cancelHold();
    setPhase("sending");
    try {
      await sendCommand("emergency_stop");
      setMessage("Arrêt demandé : effectif en moins de 10 secondes. Plus aucun achat ne sera fait ; les ventes et stop-loss restent actifs.");
      setPhase("sent");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Échec de la demande.");
      setPhase("error");
    }
  }

  const startHold = () => {
    if (phase !== "confirm") return;
    holdStart.current = performance.now();
    const loop = (t: number) => {
      if (holdStart.current == null) return;
      const p = Math.min(1, (t - holdStart.current) / HOLD_MS);
      setProgress(p);
      if (p >= 1) void fire();
      else frame.current = requestAnimationFrame(loop);
    };
    frame.current = requestAnimationFrame(loop);
  };

  useEffect(() => {
    if (phase === "idle") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && phase !== "sending") {
        cancelHold();
        setPhase("idle");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase]);

  const close = () => {
    cancelHold();
    setPhase("idle");
    setMessage(null);
  };

  return (
    <>
      <button
        onClick={() => setPhase("confirm")}
        className="group flex items-center gap-1.5 rounded-full border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 transition hover:border-red-400 hover:bg-red-500/20"
        title="Arrêt d'urgence du moteur"
      >
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
          <path d="M8 1.5v6" />
          <path d="M4.2 3.8a5.5 5.5 0 1 0 7.6 0" />
        </svg>
        Arrêt
      </button>

      {phase !== "idle" && typeof document !== "undefined"
        ? createPortal(
        <div className="fixed inset-0 z-50 flex items-end justify-center overscroll-contain bg-black/70 p-4 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-label="Arrêt d'urgence">
          <div className="nx-in w-full max-w-sm rounded-3xl border border-white/10 bg-neutral-950 p-6 text-center shadow-2xl">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-500/15 text-red-400 ring-1 ring-red-500/40">
              <svg viewBox="0 0 16 16" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
                <path d="M8 1.5v6" />
                <path d="M4.2 3.8a5.5 5.5 0 1 0 7.6 0" />
              </svg>
            </div>

            {phase === "confirm" || phase === "sending" ? (
              <>
                <h2 className="text-lg font-semibold text-white">Arrêt d&apos;urgence</h2>
                <p className="mt-2 text-sm leading-relaxed text-neutral-400">
                  Le robot arrête tous les nouveaux achats. Les ventes et les stop-loss continuent de protéger tes positions. Seul un admin peut le relancer.
                </p>
                <button
                  onPointerDown={startHold}
                  onPointerUp={cancelHold}
                  onPointerLeave={cancelHold}
                  onPointerCancel={cancelHold}
                  onKeyDown={(e) => {
                    if ((e.key === " " || e.key === "Enter") && !e.repeat) startHold();
                  }}
                  onKeyUp={cancelHold}
                  disabled={phase === "sending"}
                  className="relative mt-5 w-full touch-none overflow-hidden rounded-2xl bg-red-600 py-3.5 text-sm font-semibold text-white select-none disabled:opacity-60"
                >
                  <span className="absolute inset-y-0 left-0 bg-red-400/60" style={{ width: `${progress * 100}%` }} />
                  <span className="relative">{phase === "sending" ? "Envoi…" : progress > 0 ? "Maintiens…" : "Maintenir pour arrêter"}</span>
                </button>
                <button onClick={close} disabled={phase === "sending"} className="mt-3 w-full rounded-2xl py-2.5 text-sm text-neutral-400 hover:text-white">
                  Annuler
                </button>
              </>
            ) : (
              <>
                <h2 className={`text-lg font-semibold ${phase === "sent" ? "text-emerald-300" : "text-red-300"}`}>
                  {phase === "sent" ? "Arrêt demandé" : "Échec"}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-neutral-400">{message}</p>
                <button onClick={close} className="mt-5 w-full rounded-2xl bg-white/10 py-3 text-sm font-medium text-white hover:bg-white/15">
                  Fermer
                </button>
              </>
            )}
          </div>
        </div>,
            document.body,
          )
        : null}
    </>
  );
}

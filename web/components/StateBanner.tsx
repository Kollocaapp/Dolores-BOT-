import { CommandButton } from "@/components/CommandButton";
import { formatUtc } from "@/lib/views";

/** Bandeau bien visible quand le robot n'achète plus : pourquoi, depuis quand, et comment relancer. */
export function StateBanner({ state, reason, since, canResume }: { state: string; reason: string | null; since: string | null; canResume: boolean }) {
  if (state === "running") return null;
  const stopped = state === "stopped";
  return (
    <div
      role="status"
      className={`nx-banner flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 ${canResume ? "py-3" : "py-1.5"} ${stopped ? "border-red-400/40 bg-red-500/10" : "border-amber-400/40 bg-amber-500/10"}`}
    >
      <div className={canResume ? "min-w-0" : "flex min-w-0 flex-wrap items-baseline gap-x-3"}>
        <p className={`font-semibold ${stopped ? "text-red-300" : "text-amber-200"}`}>
          {stopped ? "Arrêt d'urgence" : "Robot en pause"} : aucun nouvel achat
        </p>
        <p className="text-sm text-neutral-300">
          {reason ?? "Cause non précisée."}
          {since ? <span className="text-neutral-400"> · depuis le {formatUtc(since)}</span> : null}
        </p>
        {canResume ? <p className="text-xs text-neutral-400">Les ventes et les stop-loss continuent de protéger les positions.</p> : null}
      </div>
      {canResume ? <CommandButton command="resume_engine" label="Relancer le moteur" /> : null}
    </div>
  );
}

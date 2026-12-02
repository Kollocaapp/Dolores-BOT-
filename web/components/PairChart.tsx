"use client";

import { Badge } from "@/components/ui";
import { changePct, crossoverState, sma } from "@/lib/controlroom";
import { signedPct } from "@/lib/lab";
import type { CyclePair } from "@/lib/trace";
import { formatPrice } from "@/lib/views";

const W = 320;
const H = 96;
const SHOWN = 48; // heures affichées

/** Carte d'une crypto : cours, variation, et les deux moyennes du robot sur 48 heures. */
export function PairChart({ pair, closes, price, cycle }: { pair: string; closes: number[]; price: number | null; cycle: CyclePair | undefined }) {
  const fast = sma(closes, 20).slice(-SHOWN);
  const slow = sma(closes, 50).slice(-SHOWN);
  const shown = closes.slice(-SHOWN);
  const values = [...shown, ...fast, ...slow].filter((v): v is number => v != null);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (i: number) => 4 + (i * (W - 8)) / Math.max(1, shown.length - 1);
  const y = (v: number) => 6 + (1 - (v - min) / span) * (H - 12);
  const line = (vs: (number | null)[]) =>
    vs.map((v, i) => (v == null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`)).filter(Boolean).join(" ");
  const change = changePct(closes.slice(-24));
  const up = (change ?? 0) >= 0;
  const state = crossoverState(cycle);
  const sig = cycle?.signal ?? "hold";
  const priceLine = line(shown);
  const area = shown.length > 1 ? `${x(0)},${H} ${priceLine} ${x(shown.length - 1)},${H}` : "";
  const id = pair.replace("/", "");

  return (
    <div className={`rounded-2xl border bg-gradient-to-b from-white/[0.045] to-white/[0.01] p-3.5 ${sig === "buy" ? "border-emerald-400/50" : sig === "sell" ? "border-rose-400/40" : "border-white/10"}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-white">{pair}</span>
        <span className={`mono rounded-full px-2 py-0.5 text-[0.7rem] ${up ? "bg-emerald-400/10 text-emerald-300" : "bg-red-400/10 text-red-300"}`}>{signedPct(change)} · 24 h</span>
      </div>
      <p className="mono mt-1 text-xl font-semibold text-white">{price == null ? "—" : `${formatPrice(price)} €`}</p>
      {shown.length > 1 ? (
        <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 h-24 w-full" preserveAspectRatio="none" role="img" aria-label={`Cours de ${pair} sur 48 heures, avec les moyennes 20 et 50 heures`}>
          <defs>
            <linearGradient id={`pc-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={up ? "#34d399" : "#fb7185"} stopOpacity="0.28" />
              <stop offset="100%" stopColor={up ? "#34d399" : "#fb7185"} stopOpacity="0" />
            </linearGradient>
          </defs>
          <polygon points={area} fill={`url(#pc-${id})`} />
          <polyline points={priceLine} fill="none" stroke={up ? "#34d399" : "#fb7185"} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          <polyline points={line(fast)} fill="none" stroke="#fafaf9" strokeOpacity="0.75" strokeWidth="1.1" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
          <polyline points={line(slow)} fill="none" stroke="#c4b5fd" strokeOpacity="0.85" strokeWidth="1.1" vectorEffect="non-scaling-stroke" />
        </svg>
      ) : (
        <p className="mt-2 h-24 text-xs text-neutral-500">Historique en cours de chargement.</p>
      )}
      <div className="mt-1.5 flex items-center justify-between gap-2 text-[0.7rem]">
        <span className="flex items-center gap-2 text-neutral-500">
          <span className="flex items-center gap-1">
            <span className="inline-block h-px w-3 border-t border-dashed border-neutral-200" /> 20 h
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-px w-3 bg-violet-300" /> 50 h
          </span>
        </span>
        <Badge tone={sig === "buy" ? "ok" : sig === "sell" ? "alert" : state.tone === "warn" ? "warn" : "neutral"}>
          {sig === "buy" ? "Achat" : sig === "sell" ? "Vente" : state.headline}
        </Badge>
      </div>
    </div>
  );
}

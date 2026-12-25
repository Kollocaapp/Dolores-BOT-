"use client";

import { memo } from "react";
import { CandleChart } from "@/components/CandleChart";
import { changePct, crossoverState } from "@/lib/controlroom";
import { signedPct } from "@/lib/lab";
import type { CyclePair } from "@/lib/trace";
import type { Candle } from "@/lib/types";
import { formatPrice } from "@/lib/views";

/**
 * Carte d'une crypto, façon « coin chart » : bougies horaires (vertes en hausse, rouges en baisse),
 * les deux moyennes du robot par-dessus, le cours et le signal.
 */
function PairChartView({ pair, candles, price, cycle }: { pair: string; candles: Candle[]; price: number | null; cycle: CyclePair | undefined }) {
  const closes = candles.map((c) => c.close);
  const change = changePct(closes.slice(-24));
  const up = (change ?? 0) >= 0;
  const state = crossoverState(cycle);
  const sig = cycle?.signal ?? "hold";
  const tag = sig === "buy" ? { text: "achat", cls: "bg-emerald-400/15 text-emerald-300" } : sig === "sell" ? { text: "vente", cls: "bg-rose-400/15 text-rose-300" } : state.tone === "warn" ? { text: "proche", cls: "bg-amber-400/15 text-amber-300" } : null;

  return (
    <div className={`nx-glass rounded-2xl p-3 ${sig === "buy" ? "border-emerald-400/50 shadow-[0_0_24px_-8px_rgba(52,211,153,0.5)]" : sig === "sell" ? "border-rose-400/40" : "border-white/10"}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <span className={`flex h-6 w-6 items-center justify-center rounded-full text-[0.6rem] font-bold ${pair.startsWith("BTC") ? "bg-amber-400/20 text-amber-300" : "bg-violet-400/20 text-violet-300"}`}>{pair.slice(0, 1)}</span>
          <span className="text-sm font-semibold text-white">{pair.split("/")[0]}</span>
          {tag ? <span className={`rounded px-1.5 py-0.5 text-[0.6rem] font-semibold uppercase ${tag.cls}`}>{tag.text}</span> : null}
        </span>
        <span className={`mono text-[0.72rem] font-semibold ${up ? "text-emerald-400" : "text-rose-400"}`}>{signedPct(change, 1)}</span>
      </div>
      <p className="mono mt-0.5 text-[1.05rem] font-semibold text-white">{price == null ? "—" : `${formatPrice(price)} €`}</p>
      <CandleChart candles={candles} label={`Bougies horaires de ${pair}, avec les moyennes 20 et 50 heures. Glisser pour remonter dans le temps, molette ou pincement pour zoomer.`} />
      <div className="mono mt-1 flex items-center justify-between gap-2 text-[0.62rem] whitespace-nowrap text-neutral-500">
        <span>écart {state.spreadPct == null ? "—" : signedPct(state.spreadPct)}</span>
        <span>
          <span className="text-neutral-300">┄ 20 h</span> <span className="text-violet-300">— 50 h</span>
        </span>
      </div>
    </div>
  );
}

/** Mémorisé : l'horloge (1 s) ne redessine pas les bougies si rien n'a changé. */
export const PairChart = memo(PairChartView);

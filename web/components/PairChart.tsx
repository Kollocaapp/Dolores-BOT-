"use client";

import { changePct, crossoverState, sma } from "@/lib/controlroom";
import { signedPct } from "@/lib/lab";
import type { CyclePair } from "@/lib/trace";
import type { Candle } from "@/lib/types";
import { formatPrice } from "@/lib/views";

const W = 320;
const H = 104;
const SHOWN = 48; // heures affichées

/**
 * Carte d'une crypto, façon « coin chart » : bougies horaires (vertes en hausse, rouges en baisse),
 * les deux moyennes du robot par-dessus, le cours et le signal.
 */
export function PairChart({ pair, candles, price, cycle }: { pair: string; candles: Candle[]; price: number | null; cycle: CyclePair | undefined }) {
  const closes = candles.map((c) => c.close);
  const fast = sma(closes, 20).slice(-SHOWN);
  const slow = sma(closes, 50).slice(-SHOWN);
  const shown = candles.slice(-SHOWN);
  const hasOhlc = shown.length > 0 && shown.every((c) => c.open != null && c.high != null && c.low != null);
  const values = [
    ...shown.flatMap((c) => (hasOhlc ? [c.high as number, c.low as number] : [c.close])),
    ...fast.filter((v): v is number => v != null),
    ...slow.filter((v): v is number => v != null),
  ];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = (W - 8) / Math.max(1, shown.length);
  const x = (i: number) => 4 + step * (i + 0.5);
  const y = (v: number) => 6 + (1 - (v - min) / span) * (H - 12);
  const line = (vs: (number | null)[]) => vs.map((v, i) => (v == null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`)).filter(Boolean).join(" ");
  const change = changePct(closes.slice(-24));
  const up = (change ?? 0) >= 0;
  const state = crossoverState(cycle);
  const sig = cycle?.signal ?? "hold";
  const tag = sig === "buy" ? { text: "achat", cls: "bg-emerald-400/15 text-emerald-300" } : sig === "sell" ? { text: "vente", cls: "bg-rose-400/15 text-rose-300" } : state.tone === "warn" ? { text: "proche", cls: "bg-amber-400/15 text-amber-300" } : null;

  return (
    <div className={`rounded-2xl border bg-[#0d0c0b] p-3 ${sig === "buy" ? "border-emerald-400/50 shadow-[0_0_24px_-8px_rgba(52,211,153,0.5)]" : sig === "sell" ? "border-rose-400/40" : "border-white/10"}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <span className={`flex h-6 w-6 items-center justify-center rounded-full text-[0.6rem] font-bold ${pair.startsWith("BTC") ? "bg-amber-400/20 text-amber-300" : "bg-violet-400/20 text-violet-300"}`}>{pair.slice(0, 1)}</span>
          <span className="text-sm font-semibold text-white">{pair.split("/")[0]}</span>
          {tag ? <span className={`rounded px-1.5 py-0.5 text-[0.6rem] font-semibold uppercase ${tag.cls}`}>{tag.text}</span> : null}
        </span>
        <span className={`mono text-[0.72rem] font-semibold ${up ? "text-emerald-400" : "text-rose-400"}`}>{signedPct(change, 1)}</span>
      </div>
      <p className="mono mt-0.5 text-[1.05rem] font-semibold text-white">{price == null ? "—" : `${formatPrice(price)} €`}</p>
      {shown.length > 1 ? (
        <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 h-28 w-full" preserveAspectRatio="none" role="img" aria-label={`Bougies horaires de ${pair} sur 48 heures, avec les moyennes 20 et 50 heures`}>
          {[0.25, 0.5, 0.75].map((f) => (
            <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="#ffffff" strokeOpacity="0.04" />
          ))}
          {hasOhlc ? (
            shown.map((c, i) => {
              const green = (c.close ?? 0) >= (c.open ?? 0);
              const color = green ? "#34d399" : "#fb7185";
              const top = y(Math.max(c.open as number, c.close));
              const bottom = y(Math.min(c.open as number, c.close));
              return (
                <g key={c.open_time}>
                  <line x1={x(i)} x2={x(i)} y1={y(c.high as number)} y2={y(c.low as number)} stroke={color} strokeWidth="1" vectorEffect="non-scaling-stroke" />
                  <rect x={x(i) - step * 0.32} y={top} width={step * 0.64} height={Math.max(1, bottom - top)} fill={color} fillOpacity={green ? 0.85 : 0.9} />
                </g>
              );
            })
          ) : (
            <polyline points={line(shown.map((c) => c.close))} fill="none" stroke={up ? "#34d399" : "#fb7185"} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
          )}
          <polyline points={line(fast)} fill="none" stroke="#fafaf9" strokeOpacity="0.8" strokeWidth="1.1" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
          <polyline points={line(slow)} fill="none" stroke="#c4b5fd" strokeOpacity="0.9" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
        </svg>
      ) : (
        <p className="mt-2 h-28 text-xs text-neutral-500">Historique en cours de chargement.</p>
      )}
      <div className="mono mt-1 flex items-center justify-between gap-2 text-[0.62rem] whitespace-nowrap text-neutral-500">
        <span>écart {state.spreadPct == null ? "—" : signedPct(state.spreadPct)}</span>
        <span>
          <span className="text-neutral-300">┄ 20 h</span> <span className="text-violet-300">— 50 h</span>
        </span>
      </div>
    </div>
  );
}

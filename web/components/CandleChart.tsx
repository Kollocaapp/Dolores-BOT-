"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { type ChartView, clampView, indexAt, initialView, panView, visibleRange, zoomView } from "@/lib/chartView";
import { sma } from "@/lib/controlroom";
import type { Candle } from "@/lib/types";
import { formatPrice } from "@/lib/views";

const W = 320;
const H = 120;

/**
 * Bougies horaires interactives :
 * - glisser (souris ou doigt) pour remonter dans le temps ;
 * - molette ou pincement pour zoomer ; double-clic pour revenir à la vue de départ ;
 * - survol ou appui : croix et détail de la bougie (ouverture, haut, bas, clôture, moyennes).
 * Le glissement vertical reste libre sur téléphone : la page défile normalement.
 */
export function CandleChart({ candles, label }: { candles: Candle[]; label: string }) {
  const total = candles.length;
  const [view, setView] = useState<ChartView>(() => initialView(total));
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; view: ChartView } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; view: ChartView; mid: number } | null>(null);
  const following = useRef(true); // collé au présent tant qu'on n'a pas déplacé le graphique

  // Nouvelles bougies : la vue suit le présent, sauf si l'utilisateur regarde le passé.
  useEffect(() => {
    setView((v) => (following.current ? clampView({ end: total, count: v.count || 48 }, total) : clampView(v, total)));
  }, [total]);

  const closes = useMemo(() => candles.map((c) => c.close), [candles]);
  const fast = useMemo(() => sma(closes, 20), [closes]);
  const slow = useMemo(() => sma(closes, 50), [closes]);
  const [start, end] = visibleRange(view);
  const shown = candles.slice(start, end);
  const ohlc = shown.length > 0 && shown.every((c) => c.open != null && c.high != null && c.low != null);

  const values: number[] = [];
  shown.forEach((c, k) => {
    if (ohlc) values.push(c.high as number, c.low as number);
    else values.push(c.close);
    const f = fast[start + k];
    const s = slow[start + k];
    if (f != null) values.push(f);
    if (s != null) values.push(s);
  });
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = (max - min || 1) * 0.06;
  const lo = min - pad;
  const hi = max + pad;
  const step = W / Math.max(1, view.count);
  const x = (i: number) => (i - start + 0.5) * step;
  const y = (v: number) => (1 - (v - lo) / (hi - lo || 1)) * H;
  const line = (series: (number | null)[]) =>
    series
      .slice(start, end)
      .map((v, k) => (v == null ? null : `${x(start + k).toFixed(1)},${y(v).toFixed(1)}`))
      .filter(Boolean)
      .join(" ");

  // --- interactions ---------------------------------------------------------------------------
  const ratioAt = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    return r ? (clientX - r.left) / r.width : 0.5;
  };
  const pxPerCandle = () => (box.current?.getBoundingClientRect().width ?? W) / Math.max(1, view.count);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault(); // zoom du graphique, pas défilement de la page
      following.current = false;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        setView((v) => panView(v, e.deltaX / pxPerCandle(), total));
      } else {
        const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
        const r = el.getBoundingClientRect();
        setView((v) => zoomView(v, factor, (e.clientX - r.left) / r.width, total));
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, view.count]);

  function onPointerDown(e: React.PointerEvent) {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.abs(a!.x - b!.x) || 1, view, mid: ratioAt((a!.x + b!.x) / 2) };
      drag.current = null;
    } else {
      drag.current = { x: e.clientX, view };
    }
    setHover(indexAt(view, ratioAt(e.clientX)));
  }

  function onPointerMove(e: React.PointerEvent) {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.abs(a!.x - b!.x) || 1;
      following.current = false;
      setView(zoomView(pinch.current.view, dist / pinch.current.dist, pinch.current.mid, total));
      return;
    }
    if (drag.current) {
      const moved = e.clientX - drag.current.x;
      if (Math.abs(moved) > 3) {
        following.current = false;
        setView(panView(drag.current.view, moved / pxPerCandle(), total));
      }
    }
    setHover(indexAt(view, ratioAt(e.clientX)));
  }

  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) drag.current = null;
    if (e.pointerType === "mouse") return; // à la souris, le détail suit le curseur
  }

  function reset() {
    following.current = true;
    setView(initialView(total));
  }

  const zoomBy = (factor: number) => {
    following.current = false;
    setView((v) => zoomView(v, factor, 1, total));
  };

  const h = hover != null && hover >= start && hover < end ? candles[hover] : null;
  const hf = hover != null ? fast[hover] : null;
  const hs = hover != null ? slow[hover] : null;
  const atPresent = view.end >= total;

  if (total < 2) return <p className="mt-2 h-32 text-xs text-neutral-500">Historique en cours de chargement.</p>;

  return (
    <div className="relative mt-1">
      <div
        ref={box}
        className="relative h-32 cursor-grab touch-pan-y select-none active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setHover(null);
        }}
        onDoubleClick={reset}
      >
        <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" preserveAspectRatio="none" role="img" aria-label={label}>
          {[0.25, 0.5, 0.75].map((f) => (
            <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="#ffffff" strokeOpacity="0.05" />
          ))}
          {ohlc ? (
            shown.map((c, k) => {
              const i = start + k;
              const green = c.close >= (c.open as number);
              const color = green ? "#34d399" : "#fb7185";
              const top = y(Math.max(c.open as number, c.close));
              const bottom = y(Math.min(c.open as number, c.close));
              return (
                <g key={c.open_time} opacity={hover == null || hover === i ? 1 : 0.75}>
                  <line x1={x(i)} x2={x(i)} y1={y(c.high as number)} y2={y(c.low as number)} stroke={color} strokeWidth="1" vectorEffect="non-scaling-stroke" />
                  <rect x={x(i) - step * 0.32} y={top} width={Math.max(0.6, step * 0.64)} height={Math.max(0.8, bottom - top)} fill={color} />
                </g>
              );
            })
          ) : (
            <polyline points={line(closes)} fill="none" stroke="#34d399" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
          )}
          <polyline points={line(fast)} fill="none" stroke="#fafaf9" strokeOpacity="0.8" strokeWidth="1.1" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
          <polyline points={line(slow)} fill="none" stroke="#c4b5fd" strokeOpacity="0.9" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
          {h ? (
            <>
              <line x1={x(hover!)} x2={x(hover!)} y1="0" y2={H} stroke="#fafaf9" strokeOpacity="0.35" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
              <line x1="0" x2={W} y1={y(h.close)} y2={y(h.close)} stroke="#fafaf9" strokeOpacity="0.2" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
            </>
          ) : null}
        </svg>

        {h ? (
          <div className={`mono pointer-events-none absolute top-1 rounded-lg border border-white/10 bg-black/85 px-2 py-1 text-[0.62rem] leading-snug text-neutral-300 shadow-lg ${hover! - start > view.count / 2 ? "left-1" : "right-1"}`}>
            <p className="text-neutral-400">{new Date(h.open_time).toISOString().slice(5, 16).replace("T", " ")} UTC</p>
            {h.open != null ? (
              <p>
                O {formatPrice(h.open)} · H {formatPrice(h.high ?? null)}
                <br />B {formatPrice(h.low ?? null)} · C <span className={h.close >= h.open ? "text-emerald-300" : "text-rose-300"}>{formatPrice(h.close)}</span>
              </p>
            ) : (
              <p>clôture {formatPrice(h.close)}</p>
            )}
            <p>
              <span className="text-neutral-200">20 h {hf == null ? "—" : formatPrice(hf)}</span> · <span className="text-violet-300">50 h {hs == null ? "—" : formatPrice(hs)}</span>
            </p>
          </div>
        ) : null}
      </div>

      <div className="mt-1 flex items-center justify-between gap-2 text-[0.62rem] text-neutral-500">
        <span className="mono">
          {view.count} h · {atPresent ? "maintenant" : `il y a ${total - view.end} h`}
        </span>
        <span className="flex items-center gap-1">
          <button type="button" onClick={() => zoomBy(1 / 1.4)} className="rounded border border-white/10 px-1.5 leading-5 text-neutral-300 hover:bg-white/10" aria-label="Dézoomer">
            −
          </button>
          <button type="button" onClick={() => zoomBy(1.4)} className="rounded border border-white/10 px-1.5 leading-5 text-neutral-300 hover:bg-white/10" aria-label="Zoomer">
            +
          </button>
          <button type="button" onClick={reset} disabled={atPresent && view.count === initialView(total).count} className="rounded border border-white/10 px-1.5 leading-5 text-neutral-300 hover:bg-white/10 disabled:opacity-30" aria-label="Revenir à maintenant">
            ↺
          </button>
        </span>
      </div>
    </div>
  );
}

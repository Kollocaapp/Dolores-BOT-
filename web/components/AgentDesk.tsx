"use client";

import { useEffect, useRef, useState } from "react";
import { useClock, useOnScreen, useReducedMotion, useWidth } from "@/lib/anim";
import { CYCLE_MS, activeNodes, packetsAt, phaseAt, type Node } from "@/lib/cycle";
import { type DeskContext, deskLine, fit } from "@/lib/desk";
import { AGENTS } from "@/lib/explain";
import { newMessages } from "@/lib/lab";
import type { Trace } from "@/lib/trace";
import type { AgentMessageRow } from "@/lib/types";

/** Les cartes : quatre à gauche (observer, réfléchir), quatre à droite (décider, agir). */
type Card = "market" | "sources" | "strategy" | "learning" | "buy" | "risk" | "sell" | "portfolio";
const LEFT: Card[] = ["market", "sources", "strategy", "learning"];
const RIGHT: Card[] = ["buy", "risk", "sell", "portfolio"];
const CARDS: Card[] = [...LEFT, ...RIGHT];

const COLORS: Record<string, string> = {
  market: "#e7e5e4",
  sources: "#a8a29e",
  strategy: "#c4b5fd",
  learning: "#f472b6",
  buy: "#34d399",
  risk: "#fbbf24",
  sell: "#fb7185",
  portfolio: "#fb923c",
  core: "#f5f5f4",
};
const TONE: Record<string, string> = { ok: "#6ee7b7", warn: "#fcd34d", alert: "#fca5a5", neutral: "#d6d3d1" };

const TITLES: Record<Card, string> = {
  market: "Marché",
  sources: "Sources",
  strategy: "Stratégie",
  learning: "Apprentissage",
  buy: "Achat",
  risk: "Risque",
  sell: "Vente",
  portfolio: "Portefeuille",
};

const GLYPHS: Record<Card, { d: string; fill?: boolean }> = {
  market: { d: "M-5 3 L-2 -0.5 L1 1.8 L5 -3.5 M2.4 -3.5 H5 V-0.9" },
  sources: { d: "M-5 -3.5 H5 M-5 0 H5 M-5 3.5 H5 M-2.5 -5 V5" },
  strategy: { d: "M0 -5 A5 5 0 1 1 -0.01 -5 M0 -2 A2 2 0 1 1 -0.01 -2" },
  learning: { d: "M0 -5.5 L1.3 -1.3 L5.5 0 L1.3 1.3 L0 5.5 L-1.3 1.3 L-5.5 0 L-1.3 -1.3 Z", fill: true },
  buy: { d: "M0 5 V-4.5 M-3.8 -0.8 L0 -4.6 L3.8 -0.8" },
  risk: { d: "M0 -5.5 L4.6 -3.6 V0.6 C4.6 3.4 2.6 5 0 6 C-2.6 5 -4.6 3.4 -4.6 0.6 V-3.6 Z M-1.9 0.3 L-0.4 1.8 L2.2 -1.1" },
  sell: { d: "M0 -5 V4.5 M-3.8 0.8 L0 4.6 L3.8 0.8" },
  portfolio: { d: "M-5.2 -2.2 H5.2 V4.8 H-5.2 Z M-2 -2.2 V-4 H2 V-2.2 M-5.2 0.8 H5.2" },
};

/** Ce que fait le robot pendant chaque étape du cycle, en deux mots. */
const STEP_WORDS: Record<string, string> = {
  core: "nouveau cycle",
  market: "lecture des prix",
  strategy: "calcul des moyennes",
  buy: "propositions",
  risk: "contrôle du risque",
  portfolio: "mise à jour",
};

/** Le cycle de lib/cycle.ts parle de nœuds ; les trois sources sont regroupées sur une carte. */
const NODE_TO_CARD: Partial<Record<Node, Card>> = {
  market: "market",
  coinbase: "sources",
  kraken: "sources",
  coingecko: "sources",
  strategy: "strategy",
  buy: "buy",
  sell: "sell",
  risk: "risk",
  portfolio: "portfolio",
  learning: "learning",
};

type Pt = { x: number; y: number };
type Box = { x: number; y: number; w: number; h: number; side: "left" | "right" };
type Layout = { W: number; H: number; hub: Pt; r: number; boxes: Record<Card, Box>; statusY: number; text: { title: number; line: number; chars: number }; twoLines?: boolean };

function wideLayout(): Layout {
  const W = 1000;
  const H = 372;
  const w = 296;
  const h = 64;
  const boxes = {} as Record<Card, Box>;
  LEFT.forEach((c, i) => (boxes[c] = { x: 14, y: 18 + i * 86, w, h, side: "left" }));
  RIGHT.forEach((c, i) => (boxes[c] = { x: W - 14 - w, y: 18 + i * 86, w, h, side: "right" }));
  return { W, H, hub: { x: W / 2, y: 166 }, r: 60, boxes, statusY: 270, text: { title: 10.5, line: 12.5, chars: 35 } };
}

function narrowLayout(): Layout {
  const W = 400;
  const w = 168;
  const h = 72;
  const top = 222;
  const boxes = {} as Record<Card, Box>;
  LEFT.forEach((c, i) => (boxes[c] = { x: 8, y: top + i * 82, w, h, side: "left" }));
  RIGHT.forEach((c, i) => (boxes[c] = { x: W - 8 - w, y: top + i * 82, w, h, side: "right" }));
  return { W, H: top + 4 * 82 + 4, hub: { x: W / 2, y: 104 }, r: 50, boxes, statusY: 186, text: { title: 9.5, line: 11, chars: 19 }, twoLines: true };
}

/** Point d'ancrage d'une carte : son bord intérieur, face au cœur. */
/** Coupe une ligne d'état en deux, de préférence au « · ». */
function splitLine(text: string): string[] {
  const i = text.indexOf(" · ");
  if (i > 0) return [text.slice(0, i), text.slice(i + 3)];
  if (text.length <= 19) return [text];
  const cut = text.lastIndexOf(" ", 19);
  return cut > 0 ? [text.slice(0, cut), text.slice(cut + 1)] : [text];
}

function anchor(b: Box): Pt {
  return { x: b.side === "left" ? b.x + b.w : b.x, y: b.y + b.h / 2 };
}

/** Courbe cubique carte → cœur (points de contrôle), pour les lignes et les paquets. */
function curve(L: Layout, b: Box): [Pt, Pt, Pt, Pt] {
  const a = anchor(b);
  const dir = b.side === "left" ? 1 : -1;
  const angle = Math.atan2(a.y - L.hub.y, a.x - L.hub.x);
  const end = { x: L.hub.x + (L.r + 6) * Math.cos(angle), y: L.hub.y + (L.r + 6) * Math.sin(angle) };
  const span = Math.abs(end.x - a.x);
  return [a, { x: a.x + dir * span * 0.45, y: a.y }, { x: end.x - dir * span * 0.35, y: end.y }, end];
}

function bezier([p0, p1, p2, p3]: [Pt, Pt, Pt, Pt], t: number): Pt {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
}

const path = ([p0, p1, p2, p3]: [Pt, Pt, Pt, Pt]) => `M ${p0.x} ${p0.y} C ${p1.x} ${p1.y} ${p2.x} ${p2.y} ${p3.x} ${p3.y}`;

/**
 * Bureau des agents : chaque agent est une carte qui dit ce qu'il fait, en direct, reliée au cœur.
 * Un cycle animé part à chaque vrai cycle du moteur ; sans moteur, l'animation est un aperçu.
 */
export function AgentDesk({
  messages,
  heartbeatAt,
  mode,
  iterations,
  trace,
  ctx,
  variant = "page",
}: {
  messages: AgentMessageRow[];
  heartbeatAt: string | null;
  mode: "direct" | "apercu";
  iterations: number | null;
  trace: Trace;
  ctx: DeskContext;
  variant?: "page" | "wall";
}) {
  const root = useRef<HTMLDivElement>(null);
  const width = useWidth(root);
  const reduce = useReducedMotion();
  const onScreen = useOnScreen(root);
  const now = useClock(!reduce && onScreen);
  const [cycleStart, setCycleStart] = useState<number | null>(null);
  const [flashes, setFlashes] = useState<{ card: Card; at: number }[]>([]);
  const [selected, setSelected] = useState<Card | null>(null);
  const lastCycle = useRef<number | null>(null);
  const lastBeat = useRef<string | null>(null);
  const lastId = useRef<number | null>(null);
  const live = mode === "direct";

  // Un cycle animé par vrai cycle du moteur (ou par signal de vie si la trace manque).
  useEffect(() => {
    if (!live) return;
    if (trace.cycleId != null) {
      if (lastCycle.current != null && trace.cycleId !== lastCycle.current) setCycleStart(performance.now());
      lastCycle.current = trace.cycleId;
      return;
    }
    if (heartbeatAt && lastBeat.current && heartbeatAt !== lastBeat.current) setCycleStart(performance.now());
    lastBeat.current = heartbeatAt;
  }, [heartbeatAt, live, trace.cycleId]);

  // Aperçu (moteur arrêté) : le cycle est rejoué en boucle, et c'est écrit.
  useEffect(() => {
    if (live || reduce) return;
    setCycleStart(performance.now());
    const t = setInterval(() => setCycleStart(performance.now()), CYCLE_MS + 3800);
    return () => clearInterval(t);
  }, [live, reduce]);

  // Vrais messages des agents : la carte concernée s'illumine.
  useEffect(() => {
    if (messages.length === 0) return;
    const max = Math.max(...messages.map((m) => m.id));
    if (lastId.current == null) {
      lastId.current = max;
      return;
    }
    const fresh = newMessages(messages, lastId.current);
    lastId.current = max;
    const cards = fresh.map((m) => NODE_TO_CARD[m.agent as Node]).filter((c): c is Card => Boolean(c));
    if (cards.length) setFlashes((f) => [...f.filter((x) => performance.now() - x.at < 2500), ...cards.map((card) => ({ card, at: performance.now() }))]);
  }, [messages]);

  const L = width > 0 && width < 620 ? narrowLayout() : wideLayout();
  const elapsed = cycleStart == null ? -1 : now - cycleStart;
  const running = elapsed >= 0 && elapsed <= CYCLE_MS;
  const glowing = new Set<Card>();
  let hubGlow = false;
  if (running) {
    for (const n of activeNodes(elapsed)) {
      if (n === "core") hubGlow = true;
      const c = NODE_TO_CARD[n];
      if (c) glowing.add(c);
    }
  }
  const phase = running ? phaseAt(elapsed) : null;
  const spin = reduce ? 0 : ((now / 30000) % 1) * 360;
  const curves = Object.fromEntries(CARDS.map((c) => [c, curve(L, L.boxes[c])])) as Record<Card, [Pt, Pt, Pt, Pt]>;

  // Paquets : de la carte vers le cœur, ou du cœur vers la carte ; carte → carte en passant par le cœur.
  const packetAt = (from: Node, to: Node, t: number): Pt | null => {
    const fromCard = NODE_TO_CARD[from];
    const toCard = NODE_TO_CARD[to];
    if (fromCard && toCard) return t < 0.5 ? bezier(curves[fromCard], t * 2) : bezier(curves[toCard], 1 - (t - 0.5) * 2);
    if (fromCard) return bezier(curves[fromCard], t);
    if (toCard) return bezier(curves[toCard], 1 - t);
    return null;
  };
  const TRAIL = [0, 0.025, 0.05, 0.08, 0.11, 0.15];
  const packets = (running ? packetsAt(elapsed) : []).map((pk) => ({
    key: pk.key,
    color: pk.color,
    points: TRAIL.map((lag) => packetAt(pk.from, pk.to, Math.max(0, pk.progress - lag))).filter((p): p is Pt => p != null),
  }));

  // Couleur du cœur : celle de l'agent qui travaille, sinon blanc.
  const hubColor = phase ? (COLORS[phase.agent] ?? "#f5f5f4") : "#f5f5f4";
  const t = reduce ? 0 : now / 1000;
  const statusWord = phase ? `${(AGENTS[phase.agent]?.label ?? "Cœur").toUpperCase()} · ${STEP_WORDS[phase.agent] ?? ""}` : live ? "EN ATTENTE DU PROCHAIN CYCLE" : "APERÇU · MOTEUR À L'ARRÊT";
  const wall = variant === "wall";

  return (
    <div ref={root} className={wall ? "flex h-full min-h-0 flex-col" : undefined}>
      <svg
        viewBox={`0 0 ${L.W} ${L.H}`}
        className={`dk w-full touch-manipulation select-none ${wall ? "min-h-0 flex-1" : ""}`}
        role="img"
        aria-label="Bureau des agents : chaque agent, ce qu'il fait, et les données qui circulent vers le cœur"
      >
        <defs>
          <radialGradient id="dk-hub" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={hubColor} stopOpacity={live ? 0.4 : 0.2} />
            <stop offset="60%" stopColor={hubColor} stopOpacity="0.06" />
            <stop offset="100%" stopColor={hubColor} stopOpacity="0" />
          </radialGradient>
          <radialGradient id="dk-disc" cx="40%" cy="32%" r="75%">
            <stop offset="0%" stopColor="#2b2826" />
            <stop offset="100%" stopColor="#0a0908" />
          </radialGradient>
          <radialGradient id="dk-vignette" cx="50%" cy="45%" r="60%">
            <stop offset="0%" stopColor="#1c1917" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#000" stopOpacity="0" />
          </radialGradient>
          {CARDS.map((c) => (
            <linearGradient key={`cg-${c}`} id={`dk-card-${c}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={COLORS[c]} stopOpacity="0.1" />
              <stop offset="55%" stopColor="#100e0d" stopOpacity="1" />
            </linearGradient>
          ))}
          {CARDS.map((c) => {
            const [a0, , , a3] = curves[c];
            return (
              <linearGradient key={`lg-${c}`} id={`dk-line-${c}`} gradientUnits="userSpaceOnUse" x1={a0.x} y1={a0.y} x2={a3.x} y2={a3.y}>
                <stop offset="0%" stopColor={COLORS[c]} stopOpacity="0.9" />
                <stop offset="100%" stopColor="#f5f5f4" stopOpacity="0.15" />
              </linearGradient>
            );
          })}
          <filter id="dk-glow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="dk-soft" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="2.2" />
          </filter>
          <pattern id="dk-dots" width="22" height="22" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.8" fill="#e7e5e4" opacity="0.07" />
          </pattern>
        </defs>

        <rect width={L.W} height={L.H} fill="url(#dk-dots)" />
        <ellipse cx={L.hub.x} cy={L.hub.y} rx={L.W * 0.45} ry={L.H * 0.55} fill="url(#dk-vignette)" />

        {/* liaisons carte → cœur : dégradé, lumière qui circule quand l'agent travaille */}
        {CARDS.map((c, i) => {
          const on = glowing.has(c);
          const d = path(curves[c]);
          return (
            <g key={`l-${c}`}>
              <path d={d} fill="none" stroke={`url(#dk-line-${c})`} strokeOpacity={on ? 0.9 : 0.28} strokeWidth={on ? 1.6 : 1} />
              {live || running ? (
                <path
                  d={d}
                  fill="none"
                  stroke={COLORS[c]}
                  strokeOpacity={on ? 0.95 : 0.35}
                  strokeWidth={on ? 2.4 : 1.4}
                  strokeLinecap="round"
                  strokeDasharray={on ? "26 240" : "6 300"}
                  strokeDashoffset={-((t * (on ? 220 : 40) + i * 47) % 306)}
                  filter={on ? "url(#dk-glow)" : undefined}
                />
              ) : null}
            </g>
          );
        })}

        {/* cœur : halo à la couleur de l'agent actif, cadran, anneaux et particules en orbite */}
        <circle cx={L.hub.x} cy={L.hub.y} r={L.r + 34} fill="url(#dk-hub)" className="nx-breathe" />
        {running && elapsed < 1600 ? (
          <circle cx={L.hub.x} cy={L.hub.y} r={L.r + (elapsed / 1600) * 110} fill="none" stroke={hubColor} strokeOpacity={0.75 * (1 - elapsed / 1600)} strokeWidth="1.6" />
        ) : null}
        <g transform={`rotate(${spin * 0.5} ${L.hub.x} ${L.hub.y})`} stroke="#f5f5f4">
          {Array.from({ length: 60 }, (_, k) => {
            const a = (k * Math.PI) / 30;
            const long = k % 5 === 0;
            const r1 = L.r + 10;
            const r2 = L.r + (long ? 16 : 13);
            return <line key={k} x1={L.hub.x + r1 * Math.cos(a)} y1={L.hub.y + r1 * Math.sin(a)} x2={L.hub.x + r2 * Math.cos(a)} y2={L.hub.y + r2 * Math.sin(a)} strokeOpacity={long ? 0.35 : 0.14} />;
          })}
        </g>
        <g transform={`rotate(${spin} ${L.hub.x} ${L.hub.y})`}>
          <circle cx={L.hub.x} cy={L.hub.y} r={L.r} fill="none" stroke="#f5f5f4" strokeOpacity="0.22" strokeDasharray="1.5 4.5" />
          <path d={`M ${L.hub.x + L.r} ${L.hub.y} A ${L.r} ${L.r} 0 0 1 ${L.hub.x} ${L.hub.y + L.r}`} fill="none" stroke={hubColor} strokeOpacity="0.9" strokeWidth="2" strokeLinecap="round" />
        </g>
        <g transform={`rotate(${-spin * 1.6} ${L.hub.x} ${L.hub.y})`}>
          <path d={`M ${L.hub.x - L.r + 9} ${L.hub.y} A ${L.r - 9} ${L.r - 9} 0 0 1 ${L.hub.x} ${L.hub.y - L.r + 9}`} fill="none" stroke={live ? "#34d399" : "#fbbf24"} strokeWidth="2" strokeLinecap="round" />
        </g>
        {!reduce
          ? [0, 1, 2].map((k) => {
              const r = L.r + 6 + k * 9;
              const a = t * (0.9 - k * 0.25) * (k % 2 ? -1 : 1) + k * 2.1;
              return <circle key={`o-${k}`} cx={L.hub.x + r * Math.cos(a)} cy={L.hub.y + r * Math.sin(a)} r={k === 0 ? 2.2 : 1.6} fill={k === 0 ? hubColor : "#f5f5f4"} opacity={0.85 - k * 0.2} />;
            })
          : null}
        <circle cx={L.hub.x} cy={L.hub.y} r={L.r - 18} fill="url(#dk-disc)" stroke={hubColor} strokeOpacity={hubGlow ? 1 : 0.5} strokeWidth={hubGlow ? 2.2 : 1.2} filter={hubGlow ? "url(#dk-glow)" : undefined} />
        <text x={L.hub.x} y={L.hub.y + 1} textAnchor="middle" fontSize={L.r * 0.22} fontWeight="700" letterSpacing="2.4" fill="#fafaf9">
          NEXUS
        </text>
        <text x={L.hub.x} y={L.hub.y + L.r * 0.26} textAnchor="middle" fontSize={L.r * 0.13} fill={live ? "#6ee7b7" : "#fcd34d"} letterSpacing="1">
          {live ? "● DIRECT" : "● APERÇU"}
        </text>
        <text key={statusWord} x={L.hub.x} y={L.statusY} textAnchor="middle" fontSize={L.text.line} fontWeight="600" letterSpacing="1.2" fill={phase ? hubColor : "#78716c"} className="mono nx-in">
          {statusWord}
        </text>
        {iterations != null ? (
          <text x={L.hub.x} y={L.statusY + L.text.line + 6} textAnchor="middle" fontSize={L.text.title} fill="#78716c" className="mono">
            cycle n° {iterations.toLocaleString("fr-FR")}
          </text>
        ) : null}

        {/* cartes */}
        {CARDS.map((c) => {
          const b = L.boxes[c];
          const on = glowing.has(c);
          const flashAge = Math.min(1, ...flashes.filter((f) => f.card === c).map((f) => (now - f.at) / 2000));
          const line = deskLine(c, ctx);
          const color = COLORS[c] ?? "#f5f5f4";
          const alarm = line.tone === "alert";
          const g = GLYPHS[c];
          const icon = b.h * 0.56;
          const perimeter = 2 * (b.w + b.h);
          return (
            <g
              key={c}
              className="dk-card"
              role="button"
              tabIndex={0}
              aria-label={`${TITLES[c]} : ${line.text}`}
              style={{ cursor: "pointer" }}
              onClick={() => setSelected((s) => (s === c ? null : c))}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") setSelected((s) => (s === c ? null : c));
              }}
            >
              {flashAge < 1 ? <rect x={b.x - 3} y={b.y - 3} width={b.w + 6} height={b.h + 6} rx={15} fill="none" stroke={color} strokeOpacity={1 - flashAge} strokeWidth="2" /> : null}
              {on ? <rect x={b.x - 2} y={b.y - 2} width={b.w + 4} height={b.h + 4} rx={14} fill={color} opacity={0.1} filter="url(#dk-soft)" /> : null}
              <rect
                className="dk-bg"
                x={b.x}
                y={b.y}
                width={b.w}
                height={b.h}
                rx={12}
                fill={`url(#dk-card-${c})`}
                stroke={alarm ? "#f87171" : color}
                strokeOpacity={on || selected === c ? 0.95 : 0.22}
                strokeWidth={on ? 1.4 : 1}
              />
              {on && !reduce ? (
                <rect
                  x={b.x}
                  y={b.y}
                  width={b.w}
                  height={b.h}
                  rx={12}
                  fill="none"
                  stroke={color}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeDasharray={`${perimeter * 0.18} ${perimeter * 0.82}`}
                  strokeDashoffset={-((t * 260) % perimeter)}
                  filter="url(#dk-glow)"
                />
              ) : null}
              <rect x={b.x + 10} y={b.y + (b.h - icon) / 2} width={icon} height={icon} rx={9} fill={color} fillOpacity={on ? 0.26 : 0.12} />
              <g transform={`translate(${b.x + 10 + icon / 2} ${b.y + b.h / 2}) scale(${icon / 12})`}>
                <path d={g.d} fill={g.fill ? color : "none"} stroke={color} strokeWidth={1.25 * (12 / icon) * 1.4} strokeLinecap="round" strokeLinejoin="round" />
              </g>
              <text x={b.x + 20 + icon} y={b.y + b.h * (L.twoLines ? 0.32 : 0.4)} fontSize={L.text.title} fontWeight="600" letterSpacing="1.3" fill={color}>
                {TITLES[c].toUpperCase()}
              </text>
              {(L.twoLines ? splitLine(line.text) : [line.text]).map((part, k) => (
                <text key={`${k}-${part}`} className="nx-in" x={b.x + 20 + icon} y={b.y + b.h * (L.twoLines ? 0.58 + k * 0.22 : 0.72)} fontSize={L.text.line} fill={TONE[line.tone]}>
                  {fit(part, L.text.chars)}
                </text>
              ))}
              <circle cx={b.x + b.w - 12} cy={b.y + 12} r={on ? 3.2 : 2} fill={on ? color : TONE[line.tone]} opacity={on ? 1 : 0.45} className={on ? "nx-blink" : undefined} />
            </g>
          );
        })}

        {/* paquets de données : comètes avec traînée */}
        {packets.map((p) => (
          <g key={p.key}>
            {p.points.slice(1).map((q, k) => (
              <circle key={k} cx={q.x} cy={q.y} r={Math.max(0.6, 3 - k * 0.5)} fill={p.color} opacity={0.5 - k * 0.08} />
            ))}
            {p.points[0] ? (
              <>
                <circle cx={p.points[0].x} cy={p.points[0].y} r={8} fill={p.color} opacity={0.22} filter="url(#dk-soft)" />
                <circle cx={p.points[0].x} cy={p.points[0].y} r={3.4} fill={p.color} filter="url(#dk-glow)" />
                <circle cx={p.points[0].x} cy={p.points[0].y} r={1.5} fill="#ffffff" />
              </>
            ) : null}
          </g>
        ))}
      </svg>

      {selected && !wall ? (
        <div className="nx-in mt-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs leading-relaxed text-neutral-300">
          <span className="font-semibold" style={{ color: COLORS[selected] }}>
            {TITLES[selected]}
          </span>{" "}
          · {selected === "sources" ? "Coinbase, Kraken et CoinGecko : trois sources croisées ; une donnée de plus de 60 s ou un écart trop grand bloque les décisions." : (AGENTS[selected]?.detail ?? "")}
        </div>
      ) : null}
    </div>
  );
}

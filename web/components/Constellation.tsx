"use client";

import { useEffect, useRef, useState } from "react";
import { CYCLE_MS, PHASES, SOURCES, activeNodes, curvePoint, packetsAt, phaseAt, type Node } from "@/lib/cycle";
import { AGENTS, MESSAGE_LABELS } from "@/lib/explain";
import { agentActivity, describeMessage, newMessages } from "@/lib/lab";
import { phaseDetail, sourceState, traceAge, type Trace } from "@/lib/trace";
import type { AgentMessageRow } from "@/lib/types";
import { formatAge, formatPrice } from "@/lib/views";

const SIZE = 440;
const C = SIZE / 2;
const R_AGENTS = 118;
const R_SOURCES = 178;
const R_CHIP = 204;
const RING: Node[] = ["market", "strategy", "buy", "risk", "sell", "portfolio", "learning"];
const AGENT_TURN_MS = 180_000; // un tour complet en 3 minutes
const SOURCE_TURN_MS = 240_000;
const DEMO_PERIOD_MS = CYCLE_MS + 3800;

/** Une couleur par rôle ; pas de bleu, en accord avec le fond noir. */
const COLORS: Record<string, string> = {
  core: "#f5f5f4",
  market: "#e7e5e4",
  strategy: "#c4b5fd",
  buy: "#34d399",
  risk: "#fbbf24",
  sell: "#fb7185",
  portfolio: "#fb923c",
  learning: "#f472b6",
  coinbase: "#d6d3d1",
  kraken: "#a8a29e",
  coingecko: "#86efac",
};

/** Pictogrammes dessinés autour de (0, 0), sur environ 10 unités. */
const GLYPHS: Record<string, { d: string; fill?: boolean }> = {
  market: { d: "M-5 3 L-2 -0.5 L1 1.8 L5 -3.5 M2.4 -3.5 H5 V-0.9" },
  strategy: { d: "M0 -5 A5 5 0 1 1 -0.01 -5 M0 -2 A2 2 0 1 1 -0.01 -2 M0 -6.5 V-3.6 M0 3.6 V6.5 M-6.5 0 H-3.6 M3.6 0 H6.5" },
  buy: { d: "M0 5 V-4.5 M-3.8 -0.8 L0 -4.6 L3.8 -0.8" },
  sell: { d: "M0 -5 V4.5 M-3.8 0.8 L0 4.6 L3.8 0.8" },
  risk: { d: "M0 -5.5 L4.6 -3.6 V0.6 C4.6 3.4 2.6 5 0 6 C-2.6 5 -4.6 3.4 -4.6 0.6 V-3.6 Z M-1.9 0.3 L-0.4 1.8 L2.2 -1.1" },
  portfolio: { d: "M-5.2 -2.2 H5.2 V4.8 H-5.2 Z M-2 -2.2 V-4 H2 V-2.2 M-5.2 0.8 H5.2" },
  learning: { d: "M0 -5.5 L1.3 -1.3 L5.5 0 L1.3 1.3 L0 5.5 L-1.3 1.3 L-5.5 0 L-1.3 -1.3 Z", fill: true },
};

const SOURCE_LABELS: Record<string, string> = { coinbase: "Coinbase", kraken: "Kraken", coingecko: "CoinGecko" };

const STARS = Array.from({ length: 70 }, (_, i) => {
  const a = (i * 137.508 * Math.PI) / 180;
  const r = 30 + ((i * 53) % 190);
  return { x: C + r * Math.cos(a), y: C + r * Math.sin(a), s: 0.35 + ((i * 7) % 10) / 16, d: (i % 11) * 0.4 };
});

const TICKS = Array.from({ length: 72 }, (_, i) => (i * 2 * Math.PI) / 72);

type Pt = { x: number; y: number };

function layout(now: number): Record<Node, Pt> {
  const a0 = -Math.PI / 2 + (now / AGENT_TURN_MS) * 2 * Math.PI;
  const s0 = -Math.PI / 2 - (now / SOURCE_TURN_MS) * 2 * Math.PI;
  const pos = { core: { x: C, y: C } } as Record<Node, Pt>;
  RING.forEach((id, i) => {
    const a = a0 + (i * 2 * Math.PI) / RING.length;
    pos[id] = { x: C + R_AGENTS * Math.cos(a), y: C + R_AGENTS * Math.sin(a) };
  });
  SOURCES.forEach((id, i) => {
    const a = s0 + (i * 2 * Math.PI) / SOURCES.length;
    pos[id] = { x: C + R_SOURCES * Math.cos(a), y: C + R_SOURCES * Math.sin(a) };
  });
  return pos;
}

/** Point situé sur le même rayon que p, à la distance r du centre (étiquettes, pastilles). */
function radial(p: Pt, r: number): Pt {
  const dx = p.x - C;
  const dy = p.y - C;
  const len = Math.hypot(dx, dy) || 1;
  return { x: C + (dx / len) * r, y: C + (dy / len) * r };
}

/** Point de contrôle : trajets légèrement arqués, plus vivants qu'une ligne droite. */
function control(a: Pt, b: Pt): Pt {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return { x: mx - dy * 0.18, y: my + dx * 0.18 };
}

/** Pastille de texte (étiquette d'agent ou de source), largeur estimée à partir du texte. */
function Pill({ at, text, sub, color, strong, warn }: { at: Pt; text: string; sub?: string | null; color: string; strong?: boolean; warn?: boolean }) {
  const width = Math.max(text.length * 5.7, (sub ?? "").length * 5.1) + 18;
  const height = sub ? 27 : 17;
  const x = Math.min(SIZE - width / 2 - 3, Math.max(width / 2 + 3, at.x));
  const y = Math.min(SIZE - height / 2 - 3, Math.max(height / 2 + 3, at.y));
  return (
    <g transform={`translate(${x} ${y})`} pointerEvents="none">
      <rect x={-width / 2} y={-height / 2} width={width} height={height} rx={height / 2} fill="#0c0c0d" fillOpacity={0.92} stroke={warn ? "#f87171" : color} strokeOpacity={strong ? 0.75 : 0.28} />
      <text y={sub ? -2.5 : 3.4} textAnchor="middle" fontSize="9.5" fontWeight={strong ? 600 : 500} fill={warn ? "#fca5a5" : strong ? "#fafaf9" : "#d6d3d1"} letterSpacing="0.2">
        {text}
      </text>
      {sub ? (
        <text y={9} textAnchor="middle" fontSize="8.2" fill={warn ? "#fca5a5" : "#a8a29e"} className="mono">
          {sub}
        </text>
      ) : null}
    </g>
  );
}

/** Horloge d'animation limitée à 30 images/s (assez fluide, deux fois moins coûteuse). */
function useClock(enabled: boolean, fps = 30): number {
  const [now, setNow] = useState(() => (typeof performance === "undefined" ? 0 : performance.now()));
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    let last = 0;
    const gap = 1000 / fps;
    const loop = (t: number) => {
      if (t - last >= gap) {
        last = t;
        setNow(t);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [enabled, fps]);
  return now;
}

/** Vrai quand l'élément est à l'écran : l'animation s'arrête sinon (économie de batterie). */
function useOnScreen(ref: React.RefObject<Element | null>): boolean {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setVisible(entry?.isIntersecting ?? true), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return visible;
}

function useReducedMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    setReduce(mq.matches);
    const on = () => setReduce(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return reduce;
}

/**
 * Le cœur et ses agents, en mouvement. En direct, un cycle animé part à chaque signal de vie du moteur
 * (environ une minute) et un anneau s'allume quand un agent publie réellement. Moteur arrêté : le même
 * cycle est montré en aperçu, et c'est écrit.
 */
export function Constellation({
  messages,
  heartbeatAt,
  mode,
  iterations,
  trace,
  pairs,
  variant = "page",
}: {
  messages: AgentMessageRow[];
  heartbeatAt: string | null;
  mode: "direct" | "apercu";
  iterations: number | null;
  trace: Trace;
  pairs: string[];
  /** « wall » : grand écran, la constellation remplit toute la hauteur disponible. */
  variant?: "page" | "wall";
}) {
  const reduce = useReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const onScreen = useOnScreen(root);
  const now = useClock(!reduce && onScreen);
  const wall = variant === "wall";
  const [selected, setSelected] = useState<Node | null>(null);
  const [cycleStart, setCycleStart] = useState<number | null>(null);
  const [flashes, setFlashes] = useState<{ agent: string; at: number }[]>([]);
  const lastId = useRef<number | null>(null);
  const lastBeat = useRef<string | null>(null);

  // Direct : un cycle animé à chaque nouveau message « cycle » réellement écrit par le moteur
  // (ou, si le moteur n'envoie pas encore de trace, à chaque signal de vie). Aperçu : démonstration.
  const lastCycle = useRef<number | null>(null);
  useEffect(() => {
    if (mode !== "direct") return;
    if (trace.cycleId != null) {
      if (lastCycle.current != null && trace.cycleId !== lastCycle.current) setCycleStart(performance.now());
      lastCycle.current = trace.cycleId;
      return;
    }
    if (heartbeatAt && lastBeat.current && heartbeatAt !== lastBeat.current) setCycleStart(performance.now());
    lastBeat.current = heartbeatAt;
  }, [heartbeatAt, mode, trace.cycleId]);

  useEffect(() => {
    if (mode !== "apercu" || reduce) return;
    setCycleStart(performance.now());
    const t = setInterval(() => setCycleStart(performance.now()), DEMO_PERIOD_MS);
    return () => clearInterval(t);
  }, [mode, reduce]);

  // Messages réels des agents : anneau lumineux sur l'agent concerné.
  useEffect(() => {
    if (messages.length === 0) return;
    const max = Math.max(...messages.map((m) => m.id));
    if (lastId.current == null) {
      lastId.current = max;
      return;
    }
    const fresh = newMessages(messages, lastId.current);
    lastId.current = max;
    if (fresh.length) setFlashes((f) => [...f.filter((x) => performance.now() - x.at < 2500), ...fresh.slice(-8).map((m) => ({ agent: m.agent, at: performance.now() }))]);
  }, [messages]);

  const pos = layout(reduce ? 0 : now);
  const elapsed = cycleStart == null ? -1 : now - cycleStart;
  const running = elapsed >= 0 && elapsed <= CYCLE_MS;
  const packets = running ? packetsAt(elapsed) : [];
  const glowing = running ? activeNodes(elapsed) : new Set<Node>();
  const phase = running ? phaseAt(elapsed) : null;
  const fetching = running && elapsed >= 1000 && elapsed <= 3100;
  const sweep = ((now / 4000) % 1) * 360;
  const spin = reduce ? 0 : ((now / 30000) % 1) * 360;
  const activity = agentActivity(messages, new Date());
  const info = selected && selected in AGENTS ? AGENTS[selected] : null;
  const last = selected ? activity.get(selected)?.last : null;
  const live = mode === "direct";
  const mainPair = pairs[0] ?? "BTC/EUR";
  const hasTrace = live && trace.cycleId != null;
  const sources = Object.fromEntries(SOURCES.map((id) => [id, sourceState(hasTrace ? trace.scan : null, mainPair, id)]));
  const detail = hasTrace && phase ? phaseDetail(phase.agent, trace, pairs) : null;
  const age = traceAge(trace, new Date());
  const riskBlocked = hasTrace && trace.cycle != null && !trace.cycle.buying_allowed;
  const paused = hasTrace && trace.cycle != null && Object.values(trace.cycle.portfolios).some((p) => p.paused);

  const toggle = (id: Node) => setSelected((s) => (s === id ? null : id));

  return (
    <div ref={root} className={wall ? "flex h-full min-h-0 flex-col" : undefined}>
      <div className={`mb-2 flex items-center justify-between ${wall ? "text-[clamp(11px,1vw,16px)]" : "text-[11px]"}`}>
        <span className={`flex items-center gap-1.5 font-semibold tracking-wider uppercase ${live ? "text-emerald-400" : "text-amber-300"}`}>
          <span className={`h-2 w-2 rounded-full bg-current ${live ? "nx-blink" : ""}`} />
          {live ? "En direct" : "Aperçu"}
        </span>
        <span className="mono text-neutral-500">
          {iterations == null ? "" : `cycle n° ${iterations.toLocaleString("fr-FR")}`}
          {age != null && live ? ` · mesuré il y a ${Math.round(age)} s` : ""}
        </span>
      </div>

      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className={`mx-auto touch-manipulation select-none ${wall ? "min-h-0 w-full flex-1" : "w-full max-w-lg"}`} role="img" aria-label="Le cœur NEXUS, ses agents et les sources de prix, en mouvement">
        <defs>
          <radialGradient id="nx-vignette" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#1c1917" stopOpacity="0.9" />
            <stop offset="55%" stopColor="#0c0a09" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="nx-core-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f5f5f4" stopOpacity={live ? 0.5 : 0.25} />
            <stop offset="45%" stopColor="#f5f5f4" stopOpacity="0.07" />
            <stop offset="100%" stopColor="#f5f5f4" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="nx-core-disc" cx="40%" cy="35%" r="70%">
            <stop offset="0%" stopColor="#292524" />
            <stop offset="100%" stopColor="#0c0a09" />
          </radialGradient>
          <linearGradient id="nx-sweep" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#f5f5f4" stopOpacity="0" />
            <stop offset="100%" stopColor="#f5f5f4" stopOpacity="0.16" />
          </linearGradient>
          {RING.map((id) => (
            <radialGradient key={`h-${id}`} id={`nx-halo-${id}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={COLORS[id]} stopOpacity="0.55" />
              <stop offset="100%" stopColor={COLORS[id]} stopOpacity="0" />
            </radialGradient>
          ))}
          {RING.map((id) => (
            <linearGradient key={`g-${id}`} id={`nx-link-${id}`} gradientUnits="userSpaceOnUse" x1={C} y1={C} x2={pos[id].x} y2={pos[id].y}>
              <stop offset="0%" stopColor="#f5f5f4" stopOpacity="0.05" />
              <stop offset="100%" stopColor={COLORS[id]} stopOpacity="0.9" />
            </linearGradient>
          ))}
          <filter id="nx-glow" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="nx-soft" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="1.4" />
          </filter>
        </defs>

        {/* fond : halo central et ciel étoilé */}
        <circle cx={C} cy={C} r={C} fill="url(#nx-vignette)" />
        {STARS.map((st, i) => (
          <circle key={i} cx={st.x} cy={st.y} r={st.s} fill="#e7e5e4" opacity={0.3} className="nx-blink" style={{ animationDelay: `${st.d}s`, animationDuration: "3.6s" }} />
        ))}

        {/* repères : croix fine, orbites, graduations */}
        <g stroke="rgba(231,229,228,0.05)">
          <line x1={C - R_SOURCES - 10} y1={C} x2={C + R_SOURCES + 10} y2={C} />
          <line x1={C} y1={C - R_SOURCES - 10} x2={C} y2={C + R_SOURCES + 10} />
        </g>
        <circle cx={C} cy={C} r={R_SOURCES} fill="none" stroke="rgba(231,229,228,0.1)" strokeDasharray="1 6" />
        <circle cx={C} cy={C} r={R_AGENTS} fill="none" stroke="rgba(231,229,228,0.12)" />
        <circle cx={C} cy={C} r={R_AGENTS - 54} fill="none" stroke="rgba(231,229,228,0.05)" />
        <g stroke="rgba(231,229,228,0.18)">
          {TICKS.map((a, i) => {
            const long = i % 6 === 0;
            const r1 = R_AGENTS + 4;
            const r2 = R_AGENTS + (long ? 10 : 6);
            return <line key={i} x1={C + r1 * Math.cos(a)} y1={C + r1 * Math.sin(a)} x2={C + r2 * Math.cos(a)} y2={C + r2 * Math.sin(a)} strokeOpacity={long ? 0.9 : 0.4} />;
          })}
        </g>

        {/* balayage radar */}
        {!reduce ? (
          <g transform={`rotate(${sweep} ${C} ${C})`} opacity={live || running ? 1 : 0.5}>
            <path d={`M ${C} ${C} L ${C + R_AGENTS} ${C} A ${R_AGENTS} ${R_AGENTS} 0 0 0 ${C + R_AGENTS * Math.cos(-0.55)} ${C + R_AGENTS * Math.sin(-0.55)} Z`} fill="url(#nx-sweep)" />
            <line x1={C} y1={C} x2={C + R_AGENTS} y2={C} stroke="#f5f5f4" strokeOpacity="0.22" />
          </g>
        ) : null}

        {/* liaisons cœur → agents : courbes en dégradé, le flux défile quand le moteur vit */}
        {RING.map((id) => {
          const p = pos[id];
          const k = control({ x: C, y: C }, p);
          const on = glowing.has(id);
          return (
            <path
              key={`l-${id}`}
              d={`M ${C} ${C} Q ${k.x} ${k.y} ${p.x} ${p.y}`}
              fill="none"
              stroke={`url(#nx-link-${id})`}
              strokeOpacity={on ? 1 : 0.35}
              strokeWidth={on ? 1.6 : 1}
              className={live || running ? "nx-flow" : undefined}
            />
          );
        })}
        {/* liaisons marché → sources, visibles quand il va chercher les prix */}
        {SOURCES.map((id) => {
          const a = pos.market;
          const b = pos[id];
          const k = control(a, b);
          return (
            <path
              key={`s-${id}`}
              d={`M ${a.x} ${a.y} Q ${k.x} ${k.y} ${b.x} ${b.y}`}
              fill="none"
              stroke={sources[id]?.ok === false ? "#f87171" : COLORS[id]}
              strokeOpacity={fetching ? 0.6 : 0.06}
              strokeWidth="1"
              strokeDasharray="2 5"
            />
          );
        })}

        {/* cœur : cadran à deux anneaux qui tournent en sens contraire */}
        <circle cx={C} cy={C} r={66} fill="url(#nx-core-glow)" className="nx-breathe" />
        {running && elapsed < 1500 ? (
          <circle cx={C} cy={C} r={32 + (elapsed / 1500) * 140} fill="none" stroke="#f5f5f4" strokeOpacity={0.8 * (1 - elapsed / 1500)} strokeWidth="1.5" />
        ) : null}
        <g transform={`rotate(${spin} ${C} ${C})`}>
          <circle cx={C} cy={C} r={47} fill="none" stroke="#f5f5f4" strokeOpacity="0.35" strokeDasharray="1.5 4.5" />
          <path d={`M ${C + 47} ${C} A 47 47 0 0 1 ${C} ${C + 47}`} fill="none" stroke="#f5f5f4" strokeOpacity="0.8" strokeWidth="1.6" strokeLinecap="round" />
        </g>
        <g transform={`rotate(${-spin * 1.6} ${C} ${C})`}>
          <circle cx={C} cy={C} r={39} fill="none" stroke="#f5f5f4" strokeOpacity="0.12" />
          <path d={`M ${C - 39} ${C} A 39 39 0 0 1 ${C} ${C - 39}`} fill="none" stroke={live ? "#34d399" : "#fbbf24"} strokeOpacity="0.85" strokeWidth="1.6" strokeLinecap="round" />
        </g>
        <circle cx={C} cy={C} r={31} fill="url(#nx-core-disc)" stroke="#f5f5f4" strokeOpacity={glowing.has("core") ? 0.95 : 0.55} strokeWidth={glowing.has("core") ? 2 : 1.2} filter={glowing.has("core") ? "url(#nx-glow)" : undefined} />
        <g onClick={() => toggle("core")} style={{ cursor: "pointer" }} role="button" aria-label="Cœur : chef d'orchestre">
          <circle cx={C} cy={C} r={31} fill="transparent" />
          <text x={C} y={C - 1} textAnchor="middle" fontSize="11" fill="#fafaf9" fontWeight="700" letterSpacing="2.6">
            NEXUS
          </text>
          <circle cx={C - 13} cy={C + 10.5} r="2" fill={live ? "#34d399" : "#fbbf24"} className={live ? "nx-blink" : undefined} />
          <text x={C + 3} y={C + 13} textAnchor="middle" fontSize="6.8" fill="#a8a29e" letterSpacing="1">
            {live ? "DIRECT" : "APERÇU"}
          </text>
        </g>

        {/* sources de prix réelles, avec leur cours */}
        {SOURCES.map((id) => {
          const p = pos[id];
          const on = glowing.has(id);
          const bad = sources[id]?.ok === false;
          const color: string = bad ? "#f87171" : (COLORS[id] ?? "#d6d3d1");
          return (
            <g key={id}>
              {on ? <circle cx={p.x} cy={p.y} r={14} fill={color} opacity={0.18} filter="url(#nx-soft)" /> : null}
              <rect x={p.x - 6} y={p.y - 6} width={12} height={12} rx={3.5} fill="#0c0a09" stroke={color} strokeWidth={on ? 1.8 : 1.1} transform={`rotate(45 ${p.x} ${p.y})`} />
              <circle cx={p.x} cy={p.y} r={1.8} fill={color} />
            </g>
          );
        })}

        {/* agents */}
        {RING.map((id, i) => {
          const p = pos[id];
          const c = COLORS[id] ?? "#f5f5f4";
          const on = glowing.has(id);
          const isSelected = selected === id;
          const alarm = (id === "risk" && riskBlocked) || (id === "portfolio" && paused);
          const stroke = alarm ? "#f87171" : c;
          const flash = flashes.some((f) => f.agent === id && now - f.at < 2000);
          const flashAge = Math.min(1, ...flashes.filter((f) => f.agent === id).map((f) => (now - f.at) / 2000));
          const glyph = GLYPHS[id];
          return (
            <g
              key={id}
              role="button"
              tabIndex={0}
              aria-label={`${AGENTS[id]?.label} : ${AGENTS[id]?.role}`}
              style={{ cursor: "pointer" }}
              onClick={() => toggle(id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") toggle(id);
              }}
            >
              <circle cx={p.x} cy={p.y} r={on ? 34 : 26} fill={`url(#nx-halo-${id})`} opacity={on ? 0.9 : 0.35} />
              {flash ? <circle cx={p.x} cy={p.y} r={19 + flashAge * 28} fill="none" stroke={c} strokeOpacity={1 - flashAge} strokeWidth="2" /> : null}
              {on || isSelected ? (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={23}
                  fill="none"
                  stroke={c}
                  strokeOpacity={isSelected ? 0.9 : 0.7}
                  strokeWidth="1.4"
                  strokeDasharray="10 6"
                  strokeLinecap="round"
                  transform={`rotate(${(now / 8) % 360} ${p.x} ${p.y})`}
                />
              ) : null}
              <circle cx={p.x} cy={p.y} r={18} fill="#0c0a09" stroke={stroke} strokeDasharray={alarm ? "3 3" : undefined} strokeWidth={on ? 2 : 1.3} filter={on ? "url(#nx-glow)" : undefined} />
              {glyph ? (
                <g transform={`translate(${p.x} ${p.y}) scale(1.15)`}>
                  <path
                    d={glyph.d}
                    fill={glyph.fill ? c : "none"}
                    stroke={c}
                    strokeWidth={1.25}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={id === "learning" ? "nx-breathe" : undefined}
                    style={id === "learning" ? { animationDelay: `${i * 0.45}s` } : undefined}
                  />
                </g>
              ) : null}
              {id === "learning" && !reduce
                ? [0, 1, 2].map((k) => {
                    const a = now / 900 + (k * 2 * Math.PI) / 3;
                    return <circle key={k} cx={p.x + 25 * Math.cos(a)} cy={p.y + 25 * Math.sin(a)} r={1.7} fill={c} opacity={0.85} />;
                  })
                : null}
            </g>
          );
        })}

        {/* paquets de données : comètes avec traînée */}
        {packets.map((pk) => {
          const a = pos[pk.from];
          const b = pos[pk.to];
          const ctrl = control(a, b);
          const bad = [pk.from, pk.to].some((n) => sources[n]?.ok === false);
          const color = bad ? "#f87171" : pk.color;
          const head = curvePoint(a, b, ctrl, pk.progress);
          return (
            <g key={pk.key}>
              {[0.14, 0.11, 0.08, 0.055, 0.035, 0.018].map((lag, k) => {
                const q = curvePoint(a, b, ctrl, Math.max(0, pk.progress - lag));
                return <circle key={k} cx={q.x} cy={q.y} r={0.8 + k * 0.45} fill={color} opacity={0.08 + k * 0.08} />;
              })}
              <circle cx={head.x} cy={head.y} r={7} fill={color} opacity={0.25} filter="url(#nx-soft)" />
              <circle cx={head.x} cy={head.y} r={3.4} fill={color} filter="url(#nx-glow)" />
              <circle cx={head.x} cy={head.y} r={1.5} fill="#ffffff" />
            </g>
          );
        })}

        {/* étiquettes au premier plan : toujours lisibles */}
        {SOURCES.map((id) => {
          const bad = sources[id]?.ok === false;
          const sub = sources[id]?.price != null ? `${formatPrice(sources[id]!.price)} €` : (sources[id]?.note ?? null);
          return (
            <Pill key={`p-${id}`} at={radial(pos[id], R_CHIP)} text={SOURCE_LABELS[id] ?? id} sub={sub || null} color={bad ? "#f87171" : (COLORS[id] ?? "#d6d3d1")} strong={glowing.has(id)} warn={bad} />
          );
        })}
        {RING.map((id) => {
          const p = pos[id];
          const alarm = (id === "risk" && riskBlocked) || (id === "portfolio" && paused);
          return (
            <Pill key={`p-${id}`} at={{ x: p.x, y: p.y + (p.y < C ? -32 : 32) }} text={AGENTS[id]?.label ?? id} color={COLORS[id] ?? "#f5f5f4"} strong={glowing.has(id) || selected === id} warn={alarm} />
          );
        })}
      </svg>

      {/* ce qui se passe, en clair */}
      <div className="mt-2 rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-3">
        <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="flex items-center gap-1.5 font-semibold tracking-wider text-neutral-300 uppercase">
            <span className="h-2 w-2 rounded-full" style={{ background: phase ? (COLORS[phase.agent] ?? "#f5f5f4") : "rgba(163,163,163,0.4)", boxShadow: phase ? `0 0 8px ${COLORS[phase.agent] ?? "#f5f5f4"}` : "none" }} />
            {phase ? (AGENTS[phase.agent]?.label ?? "Cœur") : "En attente"}
          </span>
          <span className="mono text-neutral-500">{phase ? `étape ${PHASES.findIndex((x) => x.start === phase.start) + 1}/${PHASES.length}` : ""}</span>
        </div>
        <div className="mb-2 flex gap-1">
          {PHASES.map((p) => (
            <span
              key={p.start}
              className="h-1.5 flex-1 rounded-full transition-colors duration-300"
              style={{ background: phase && phase.start >= p.start ? (COLORS[p.agent] ?? "#e5e5e5") : "rgba(163,163,163,0.15)" }}
            />
          ))}
        </div>
        <p key={phase?.start ?? "idle"} className={`nx-in leading-relaxed text-neutral-200 ${wall ? "text-[clamp(12px,0.95vw,18px)]" : "min-h-10 text-xs"}`}>
          {phase
            ? phase.text
            : live
              ? "En attente du prochain cycle : le moteur en lance un environ chaque minute."
              : "Le moteur est à l'arrêt : ce cycle est une illustration fidèle de la chaîne réelle. Il passera en direct dès que le serveur tournera."}
        </p>
        {detail ? (
          <p key={`d-${phase?.start}`} className={`nx-in mono mt-2 rounded-lg bg-black/40 p-2 leading-relaxed whitespace-pre-line text-emerald-200 ${wall ? "max-h-[13vh] overflow-hidden text-[clamp(10px,0.78vw,15px)]" : "text-[11px]"}`}>
            {detail}
          </p>
        ) : null}
        {live && !phase && hasTrace ? (
          <p className={`mono mt-2 rounded-lg bg-black/40 p-2 leading-relaxed whitespace-pre-line text-neutral-300 ${wall ? "max-h-[13vh] overflow-hidden text-[clamp(10px,0.78vw,15px)]" : "text-[11px]"}`}>
            {["Dernier cycle réel :", phaseDetail("market", trace, pairs), phaseDetail("portfolio", trace, pairs)].filter(Boolean).join("\n")}
          </p>
        ) : null}
      </div>

      {wall ? null : (
      <div className="mt-2 min-h-20 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm">
        {info && selected ? (
          <div className="nx-in">
            <p className="font-medium" style={{ color: COLORS[selected] }}>
              {info.label} <span className="text-neutral-400">· {info.role}</span>
            </p>
            <p className="mt-1 text-xs leading-relaxed text-neutral-300">{info.detail}</p>
            <p className="mt-2 text-xs text-neutral-500">
              {activity.get(selected)?.count24h ?? 0} message(s) sur 24 h
              {last ? ` · dernier : ${describeMessage(last, MESSAGE_LABELS)} (${formatAge((Date.now() - new Date(last.occurred_at).getTime()) / 1000)})` : ""}
            </p>
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-neutral-400">
            Touche un agent ou le cœur pour comprendre son rôle. Les agents tournent autour du cœur ; à chaque cycle, des paquets de données
            circulent dans l&apos;ordre réel : le Marché va chercher les prix chez Coinbase, Kraken et CoinGecko, puis la décision remonte la
            chaîne jusqu&apos;au Portefeuille, toujours après le Risque.
          </p>
        )}
      </div>
      )}
    </div>
  );
}

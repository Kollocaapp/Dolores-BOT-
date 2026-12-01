"use client";

import { useEffect, useRef, useState } from "react";
import { CYCLE_MS, PHASES, SOURCES, activeNodes, curvePoint, packetsAt, phaseAt, type Node } from "@/lib/cycle";
import { AGENTS, MESSAGE_LABELS } from "@/lib/explain";
import { agentActivity, describeMessage, newMessages } from "@/lib/lab";
import { phaseDetail, sourceState, traceAge, type Trace } from "@/lib/trace";
import type { AgentMessageRow } from "@/lib/types";
import { formatAge, formatPrice } from "@/lib/views";

const SIZE = 400;
const C = SIZE / 2;
const R_AGENTS = 112;
const R_SOURCES = 172;
const RING: Node[] = ["market", "strategy", "buy", "risk", "sell", "portfolio", "learning"];
const AGENT_TURN_MS = 180_000; // un tour complet en 3 minutes
const SOURCE_TURN_MS = 240_000;
const DEMO_PERIOD_MS = CYCLE_MS + 3800;

const COLORS: Record<string, string> = {
  core: "#e5e5e5",
  market: "#e5e5e5",
  strategy: "#c4b5fd",
  buy: "#34d399",
  risk: "#fbbf24",
  sell: "#f87171",
  portfolio: "#d4d4d8",
  learning: "#f472b6",
  coinbase: "#d4d4d8",
  kraken: "#a1a1aa",
  coingecko: "#86efac",
};

const SOURCE_LABELS: Record<string, string> = { coinbase: "Coinbase", kraken: "Kraken", coingecko: "CoinGecko" };

const STARS = Array.from({ length: 46 }, (_, i) => {
  const a = (i * 137.508 * Math.PI) / 180;
  const r = 40 + ((i * 53) % 160);
  return { x: C + r * Math.cos(a), y: C + r * Math.sin(a), s: 0.4 + ((i * 7) % 10) / 14, d: (i % 9) * 0.45 };
});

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

/** Point de contrôle : trajets légèrement arqués, plus vivants qu'une ligne droite. */
function control(a: Pt, b: Pt): Pt {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return { x: mx - dy * 0.18, y: my + dx * 0.18 };
}

function useClock(enabled: boolean): number {
  const [now, setNow] = useState(() => (typeof performance === "undefined" ? 0 : performance.now()));
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const loop = (t: number) => {
      setNow(t);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [enabled]);
  return now;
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
}: {
  messages: AgentMessageRow[];
  heartbeatAt: string | null;
  mode: "direct" | "apercu";
  iterations: number | null;
  trace: Trace;
  pairs: string[];
}) {
  const reduce = useReducedMotion();
  const now = useClock(!reduce);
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
    <div>
      <div className="mb-2 flex items-center justify-between text-[11px]">
        <span className={`flex items-center gap-1.5 font-semibold tracking-wider uppercase ${live ? "text-emerald-400" : "text-amber-300"}`}>
          <span className={`h-2 w-2 rounded-full bg-current ${live ? "nx-blink" : ""}`} />
          {live ? "En direct" : "Aperçu"}
        </span>
        <span className="mono text-neutral-500">
          {iterations == null ? "" : `cycle n° ${iterations.toLocaleString("fr-FR")}`}
          {age != null && live ? ` · mesuré il y a ${Math.round(age)} s` : ""}
        </span>
      </div>

      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="mx-auto w-full max-w-md touch-manipulation select-none" role="img" aria-label="Le cœur NEXUS, ses agents et les sources de prix, en mouvement">
        <defs>
          <radialGradient id="nx-core" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#e5e5e5" stopOpacity="0.6" />
            <stop offset="60%" stopColor="#e5e5e5" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#e5e5e5" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="nx-sweep" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#e5e5e5" stopOpacity="0" />
            <stop offset="100%" stopColor="#e5e5e5" stopOpacity="0.28" />
          </linearGradient>
          <filter id="nx-glow" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {STARS.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y} r={s.s} fill="#d4d4d4" opacity={0.35} className="nx-blink" style={{ animationDelay: `${s.d}s`, animationDuration: "3.2s" }} />
        ))}

        {/* orbites */}
        <circle cx={C} cy={C} r={R_SOURCES} fill="none" stroke="rgba(163,163,163,0.12)" strokeDasharray="1 7" />
        <circle cx={C} cy={C} r={R_AGENTS} fill="none" stroke="rgba(229,229,229,0.14)" />
        <circle cx={C} cy={C} r={R_AGENTS - 48} fill="none" stroke="rgba(163,163,163,0.07)" />

        {/* balayage radar autour du cœur */}
        {!reduce ? (
          <g transform={`rotate(${sweep} ${C} ${C})`} opacity={live || running ? 1 : 0.5}>
            <path d={`M ${C} ${C} L ${C + R_AGENTS} ${C} A ${R_AGENTS} ${R_AGENTS} 0 0 0 ${C + R_AGENTS * Math.cos(-0.5)} ${C + R_AGENTS * Math.sin(-0.5)} Z`} fill="url(#nx-sweep)" />
          </g>
        ) : null}

        {/* liaisons cœur → agents */}
        {RING.map((id) => (
          <line key={`l-${id}`} x1={C} y1={C} x2={pos[id].x} y2={pos[id].y} stroke={COLORS[id]} strokeOpacity={glowing.has(id) ? 0.7 : 0.18} strokeWidth="1" className="nx-flow" />
        ))}
        {/* liaisons marché → sources, visibles quand il va chercher les prix */}
        {SOURCES.map((id) => (
          <line
            key={`s-${id}`}
            x1={pos.market.x}
            y1={pos.market.y}
            x2={pos[id].x}
            y2={pos[id].y}
            stroke={COLORS[id]}
            strokeOpacity={fetching ? 0.55 : 0.07}
            strokeWidth="1"
            strokeDasharray="3 5"
          />
        ))}

        {/* cœur */}
        <circle cx={C} cy={C} r={58} fill="url(#nx-core)" className="nx-breathe" />
        {running && elapsed < 1400 ? (
          <circle cx={C} cy={C} r={30 + (elapsed / 1400) * 120} fill="none" stroke="#e5e5e5" strokeOpacity={1 - elapsed / 1400} strokeWidth="1.5" />
        ) : null}
        <circle cx={C} cy={C} r={30} fill="#0a0a0a" stroke="#e5e5e5" strokeWidth={glowing.has("core") ? 2.5 : 1.5} filter={glowing.has("core") ? "url(#nx-glow)" : undefined} />
        <g onClick={() => toggle("core")} style={{ cursor: "pointer" }}>
          <circle cx={C} cy={C} r={30} fill="transparent" />
          <text x={C} y={C - 2} textAnchor="middle" fontSize="10" fill="#e5e5e5" fontWeight="700" letterSpacing="2">
            NEXUS
          </text>
          <text x={C} y={C + 11} textAnchor="middle" fontSize="7" fill="#a3a3a3">
            cœur
          </text>
        </g>

        {/* sources de prix réelles */}
        {SOURCES.map((id) => {
          const p = pos[id];
          const on = glowing.has(id);
          return (
            <g key={id}>
              <circle cx={p.x} cy={p.y} r={on ? 9 : 7} fill="#0a0a0a" stroke={sources[id]?.ok === false ? "#f87171" : COLORS[id]} strokeWidth="1.2" filter={on ? "url(#nx-glow)" : undefined} />
              <circle cx={p.x} cy={p.y} r={2.2} fill={sources[id]?.ok === false ? "#f87171" : COLORS[id]} />
              <text x={p.x} y={p.y + (p.y < C ? -22 : 20)} textAnchor="middle" fontSize="8.5" fill={sources[id]?.ok === false ? "#fca5a5" : "#a3a3a3"}>
                {SOURCE_LABELS[id]}
              </text>
              {sources[id]?.price != null ? (
                <text x={p.x} y={p.y + (p.y < C ? -12 : 30)} textAnchor="middle" fontSize="8" fill="#e5e5e5" className="mono">
                  {formatPrice(sources[id]!.price)} €
                </text>
              ) : sources[id]?.note ? (
                <text x={p.x} y={p.y + (p.y < C ? -12 : 30)} textAnchor="middle" fontSize="7.5" fill="#fca5a5">
                  {sources[id]!.note}
                </text>
              ) : null}
            </g>
          );
        })}

        {/* agents */}
        {RING.map((id, i) => {
          const p = pos[id];
          const c = COLORS[id] ?? "#e5e5e5";
          const on = glowing.has(id);
          const flash = flashes.some((f) => f.agent === id && now - f.at < 2000);
          const flashAge = Math.min(1, ...flashes.filter((f) => f.agent === id).map((f) => (now - f.at) / 2000));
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
              {flash ? <circle cx={p.x} cy={p.y} r={18 + flashAge * 26} fill="none" stroke={c} strokeOpacity={1 - flashAge} strokeWidth="2" /> : null}
              <circle cx={p.x} cy={p.y} r={26} fill="transparent" />
              <circle
                cx={p.x}
                cy={p.y}
                r={on ? 20 : 17}
                fill="#0a0a0a"
                stroke={(id === "risk" && riskBlocked) || (id === "portfolio" && paused) ? "#f87171" : c}
                strokeDasharray={(id === "risk" && riskBlocked) || (id === "portfolio" && paused) ? "3 3" : undefined}
                strokeWidth={selected === id ? 2.6 : on ? 2.2 : 1.3}
                filter={on ? "url(#nx-glow)" : undefined}
              />
              <circle cx={p.x} cy={p.y} r={on ? 6 : 4} fill={c} className="nx-breathe" style={{ animationDelay: `${i * 0.45}s` }} />
              {id === "learning" && !reduce
                ? [0, 1, 2].map((k) => {
                    const a = now / 900 + (k * 2 * Math.PI) / 3;
                    return <circle key={k} cx={p.x + 25 * Math.cos(a)} cy={p.y + 25 * Math.sin(a)} r={1.8} fill={c} opacity={0.85} />;
                  })
                : null}
              <text x={p.x} y={p.y + (p.y < C ? -27 : 35)} textAnchor="middle" fontSize="10" fill={on ? "#f8fafc" : "#d4d4d4"} fontWeight={on ? 600 : 400}>
                {AGENTS[id]?.label}
              </text>
            </g>
          );
        })}

        {/* paquets de données en route, avec traînée */}
        {packets.map((pk) => {
          const a = pos[pk.from];
          const b = pos[pk.to];
          const ctrl = control(a, b);
          const bad = [pk.from, pk.to].some((n) => sources[n]?.ok === false);
          const color = bad ? "#f87171" : pk.color;
          return (
            <g key={pk.key}>
              {[0.12, 0.08, 0.04].map((lag, k) => {
                const q = curvePoint(a, b, ctrl, Math.max(0, pk.progress - lag));
                return <circle key={k} cx={q.x} cy={q.y} r={1.2 + k * 0.6} fill={color} opacity={0.15 + k * 0.15} />;
              })}
              {(() => {
                const q = curvePoint(a, b, ctrl, pk.progress);
                return <circle cx={q.x} cy={q.y} r={4.6} fill={color} filter="url(#nx-glow)" />;
              })()}
            </g>
          );
        })}
      </svg>

      {/* ce qui se passe, en clair */}
      <div className="mt-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
        <div className="mb-2 flex gap-1">
          {PHASES.map((p) => (
            <span
              key={p.start}
              className="h-1 flex-1 rounded-full transition-colors duration-300"
              style={{ background: phase && phase.start >= p.start ? (COLORS[p.agent] ?? "#e5e5e5") : "rgba(163,163,163,0.15)" }}
            />
          ))}
        </div>
        <p key={phase?.start ?? "idle"} className="nx-in min-h-10 text-xs leading-relaxed text-neutral-200">
          {phase
            ? phase.text
            : live
              ? "En attente du prochain cycle : le moteur en lance un environ chaque minute."
              : "Le moteur est à l'arrêt : ce cycle est une illustration fidèle de la chaîne réelle. Il passera en direct dès que le serveur tournera."}
        </p>
        {detail ? (
          <p key={`d-${phase?.start}`} className="nx-in mono mt-2 rounded-lg bg-black/40 p-2 text-[11px] leading-relaxed whitespace-pre-line text-emerald-200">
            {detail}
          </p>
        ) : null}
        {live && !phase && hasTrace ? (
          <p className="mono mt-2 rounded-lg bg-black/40 p-2 text-[11px] leading-relaxed whitespace-pre-line text-neutral-300">
            {["Dernier cycle réel :", phaseDetail("market", trace, pairs), phaseDetail("portfolio", trace, pairs)].filter(Boolean).join("\n")}
          </p>
        ) : null}
      </div>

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
    </div>
  );
}

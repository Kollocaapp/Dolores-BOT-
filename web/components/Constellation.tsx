"use client";

import { useEffect, useRef, useState } from "react";
import { AGENTS, MESSAGE_LABELS } from "@/lib/explain";
import { agentActivity, describeMessage, newMessages } from "@/lib/lab";
import type { AgentMessageRow } from "@/lib/types";
import { formatAge } from "@/lib/views";

const RING = ["market", "strategy", "buy", "risk", "sell", "portfolio", "learning"] as const;
const W = 360;
const H = 330;
const CX = W / 2;
const CY = H / 2;
const R = 122;

const COLORS: Record<string, string> = {
  market: "#22d3ee",
  strategy: "#a78bfa",
  buy: "#34d399",
  risk: "#fbbf24",
  sell: "#f87171",
  portfolio: "#60a5fa",
  learning: "#f472b6",
};

function position(index: number) {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / RING.length;
  return { x: CX + R * Math.cos(angle), y: CY + R * Math.sin(angle) };
}

type Pulse = { key: string; agent: string };

/** Le cœur et ses agents. Un anneau s'allume quand un agent publie ; une onde part du cœur à chaque cycle. */
export function Constellation({ messages, heartbeatAt, engineOn }: { messages: AgentMessageRow[]; heartbeatAt: string | null; engineOn: boolean }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [pulses, setPulses] = useState<Pulse[]>([]);
  const [wave, setWave] = useState(0);
  const lastId = useRef<number | null>(null);
  const lastBeat = useRef<string | null>(null);

  useEffect(() => {
    if (messages.length === 0) return;
    const max = Math.max(...messages.map((m) => m.id));
    if (lastId.current == null) {
      lastId.current = max; // premier chargement : pas de rejeu de l'historique
      return;
    }
    const fresh = newMessages(messages, lastId.current);
    lastId.current = max;
    if (fresh.length === 0) return;
    const added = fresh.slice(-6).map((m) => ({ key: `${m.id}`, agent: m.agent }));
    setPulses((p) => [...p, ...added]);
    const ids = new Set(added.map((a) => a.key));
    const t = setTimeout(() => setPulses((p) => p.filter((x) => !ids.has(x.key))), 2000);
    return () => clearTimeout(t);
  }, [messages]);

  useEffect(() => {
    if (heartbeatAt && lastBeat.current && heartbeatAt !== lastBeat.current) setWave((w) => w + 1);
    lastBeat.current = heartbeatAt;
  }, [heartbeatAt]);

  const activity = agentActivity(messages, new Date());
  const info = selected ? AGENTS[selected] : null;
  const last = selected ? activity.get(selected)?.last : null;
  const color = selected ? (COLORS[selected] ?? "#22d3ee") : "#22d3ee";

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto w-full max-w-md select-none" role="img" aria-label="Le cœur NEXUS et ses agents">
        <defs>
          <radialGradient id="hub" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#22d3ee" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx={CX} cy={CY} r={R + 26} fill="none" stroke="rgba(148,163,184,0.12)" strokeDasharray="2 6" />
        <circle cx={CX} cy={CY} r={R - 52} fill="none" stroke="rgba(148,163,184,0.08)" />
        {wave > 0 ? <circle key={wave} cx={CX} cy={CY} r={R + 20} fill="none" stroke="#22d3ee" strokeWidth="1.5" className="nx-wave" /> : null}

        {RING.map((id, i) => {
          const p = position(i);
          return (
            <line
              key={`l-${id}`}
              x1={CX}
              y1={CY}
              x2={p.x}
              y2={p.y}
              stroke={COLORS[id]}
              strokeOpacity={engineOn ? 0.45 : 0.15}
              strokeWidth="1"
              className={engineOn ? "nx-flow" : undefined}
            />
          );
        })}

        <circle cx={CX} cy={CY} r={44} fill="url(#hub)" className={engineOn ? "nx-breathe" : undefined} />
        <circle cx={CX} cy={CY} r={26} fill="#0b1220" stroke="#22d3ee" strokeWidth="1.5" />
        <text x={CX} y={CY - 1} textAnchor="middle" fontSize="9" fill="#67e8f9" fontWeight="600" letterSpacing="1.5">
          NEXUS
        </text>
        <text x={CX} y={CY + 10} textAnchor="middle" fontSize="7" fill="#94a3b8">
          cœur
        </text>

        {RING.map((id, i) => {
          const p = position(i);
          const c = COLORS[id] ?? "#22d3ee";
          const active = pulses.some((x) => x.agent === id);
          return (
            <g
              key={id}
              role="button"
              tabIndex={0}
              aria-label={`${AGENTS[id]?.label} : ${AGENTS[id]?.role}`}
              style={{ cursor: "pointer" }}
              onClick={() => setSelected((s) => (s === id ? null : id))}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") setSelected((s) => (s === id ? null : id));
              }}
            >
              {active ? <circle cx={p.x} cy={p.y} r={17} fill="none" stroke={c} strokeWidth="2" className="nx-ring" /> : null}
              <circle cx={p.x} cy={p.y} r={24} fill="transparent" />
              <circle
                cx={p.x}
                cy={p.y}
                r={17}
                fill="#0b1220"
                stroke={c}
                strokeWidth={selected === id ? 2.5 : 1.4}
                className={engineOn ? "nx-breathe" : undefined}
                style={{ animationDelay: `${i * 0.5}s` }}
              />
              <circle cx={p.x} cy={p.y} r={4} fill={c} />
              <text x={p.x} y={p.y + (p.y < CY ? -26 : 33)} textAnchor="middle" fontSize="10" fill="#cbd5e1">
                {AGENTS[id]?.label}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="mt-2 min-h-24 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm">
        {info && selected ? (
          <div className="nx-in">
            <p className="font-medium" style={{ color }}>
              {info.label} <span className="text-slate-400">· {info.role}</span>
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">{info.detail}</p>
            <p className="mt-2 text-xs text-slate-500">
              {activity.get(selected)?.count24h ?? 0} message(s) sur 24 h
              {last ? ` · dernier : ${describeMessage(last, MESSAGE_LABELS)} (${formatAge((Date.now() - new Date(last.occurred_at).getTime()) / 1000)})` : ""}
            </p>
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-slate-400">
            Touche un agent pour comprendre son rôle. Les traits qui défilent montrent un moteur en marche ; un anneau s&apos;allume quand un
            agent publie, et une onde part du cœur à chaque cycle d&apos;environ une minute.
          </p>
        )}
      </div>
    </div>
  );
}

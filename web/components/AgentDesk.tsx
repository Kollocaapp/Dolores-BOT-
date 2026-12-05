"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { type CSSProperties, Fragment, memo, useEffect, useMemo, useRef, useState } from "react";
import { useOnScreen, useReducedMotion, useWidth } from "@/lib/anim";
import { CYCLE_MS, type Node, PHASES, STEPS } from "@/lib/cycle";
import { type DeskContext, deskLine } from "@/lib/desk";
import { AGENTS } from "@/lib/explain";
import { newMessages } from "@/lib/lab";
import {
  CARDS,
  COLORS,
  type Card,
  type Leg,
  NODE_TO_CARD,
  STAGES,
  type Scene,
  TITLES,
  cardStyle,
  countdownRadius,
  layoutFor,
  narrationFor,
  packetColor,
  route,
  sceneFor,
  stars,
} from "@/lib/scene";
import type { Trace } from "@/lib/trace";
import type { AgentMessageRow } from "@/lib/types";

if (typeof window !== "undefined") gsap.registerPlugin(useGSAP);

// Scène des agents : un SVG décoratif (fond, liaisons, réacteur du cœur, paquets de données) sous des
// cartes HTML (de vrais boutons). Toutes les animations passent par GSAP : React ne redessine la scène
// que lorsque les données changent. Un seul exemplaire par page (identifiants SVG fixes).

const GLYPHS: Record<Card, { d: string; fill?: boolean }> = {
  market: { d: "M-5 3 L-2 -0.5 L1 1.8 L5 -3.5 M2.4 -3.5 H5 V-0.9" },
  sources: { d: "M-5 -3.5 H5 M-5 0 H5 M-5 3.5 H5 M-2.5 -5 V5" },
  strategy: { d: "M0 -5 A5 5 0 1 1 -0.01 -5 M0 -2 A2 2 0 1 1 -0.01 -2" },
  learning: { d: "M0 -5.5 L1.3 -1.3 L5.5 0 L1.3 1.3 L0 5.5 L-1.3 1.3 L-5.5 0 L-1.3 -1.3 Z", fill: true },
  buy: { d: "M0 5 V-4.5 M-3.8 -0.8 L0 -4.6 L3.8 -0.8" },
  sell: { d: "M0 -5 V4.5 M-3.8 0.8 L0 4.6 L3.8 0.8" },
  risk: { d: "M0 -5.5 L4.6 -3.6 V0.6 C4.6 3.4 2.6 5 0 6 C-2.6 5 -4.6 3.4 -4.6 0.6 V-3.6 Z M-1.9 0.3 L-0.4 1.8 L2.2 -1.1" },
  portfolio: { d: "M-5.2 -2.2 H5.2 V4.8 H-5.2 Z M-2 -2.2 V-4 H2 V-2.2 M-5.2 0.8 H5.2" },
};

const SOURCES_DETAIL =
  "Coinbase, Kraken et CoinGecko : trois sources croisées ; une donnée de plus de 60 s ou un écart trop grand bloque les décisions.";

const KEYS = [...CARDS, "core"] as const;
/** Paquets simultanés au plus pendant un cycle : trois (le Marché interroge les trois sources). */
const CYCLE_COMETS = 6;
const EVENT_COMETS = 2;
const END = CYCLE_MS / 1000;
const NEBULA = ["#7c3aed", "#0891b2", "#059669"];
const PLASMA = ["#22d3ee", "#a78bfa", "#f472b6"];
const fr = (v: number) => v.toLocaleString("fr-FR");

/** Arc de cercle (degrés, 0 = à droite, sens horaire). */
function arc(cx: number, cy: number, r: number, from: number, to: number): string {
  const p = (a: number) => `${(cx + r * Math.cos((a * Math.PI) / 180)).toFixed(1)} ${(cy + r * Math.sin((a * Math.PI) / 180)).toFixed(1)}`;
  return `M ${p(from)} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${p(to)}`;
}

/** Tout ce qui ne bouge que par GSAP : dessiné une fois par disposition. */
function Backdrop({ s, live }: { s: Scene; live: boolean }) {
  const { W, H, R } = s;
  const { x: cx, y: cy } = s.core;
  const cd = countdownRadius(R);
  const CD = 2 * Math.PI * cd;
  const PR = R - 8;
  const PC = 2 * Math.PI * PR;
  const disc = R - 16;
  const sky = stars(s.kind === "ring" ? 48 : 30, W, H);
  const nebulae =
    s.kind === "ring"
      ? [
          { x: 240, y: 110, rx: 330, ry: 170 },
          { x: 770, y: 300, rx: 330, ry: 175 },
          { x: 520, y: 410, rx: 280, ry: 120 },
        ]
      : [
          { x: 80, y: 110, rx: 230, ry: 200 },
          { x: 330, y: 340, rx: 230, ry: 230 },
          { x: 150, y: 520, rx: 210, ry: 150 },
        ];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="dk-svg" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="dk-halo">
          <stop offset="0%" stopColor="#7dd3fc" stopOpacity="0.3" />
          <stop offset="45%" stopColor="#6366f1" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#020617" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="dk-disc" cx="38%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#1e293b" />
          <stop offset="100%" stopColor="#020617" />
        </radialGradient>
        <radialGradient id="dk-flare">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.9" />
          <stop offset="55%" stopColor="#bae6fd" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#bae6fd" stopOpacity="0" />
        </radialGradient>
        {NEBULA.map((c, i) => (
          <radialGradient key={c} id={`dk-neb-${i}`}>
            <stop offset="0%" stopColor={c} stopOpacity="0.2" />
            <stop offset="100%" stopColor={c} stopOpacity="0" />
          </radialGradient>
        ))}
        {PLASMA.map((c, i) => (
          <radialGradient key={c} id={`dk-pl-${i}`}>
            <stop offset="0%" stopColor={c} stopOpacity="0.6" />
            <stop offset="100%" stopColor={c} stopOpacity="0" />
          </radialGradient>
        ))}
        {CARDS.map((c) => (
          <linearGradient key={c} id={`dk-lk-${c}`} gradientUnits="userSpaceOnUse" x1={s.ends[c].from.x} y1={s.ends[c].from.y} x2={s.ends[c].to.x} y2={s.ends[c].to.y}>
            <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.12" />
            <stop offset="100%" stopColor={COLORS[c]} stopOpacity="0.8" />
          </linearGradient>
        ))}
        {KEYS.map((k) => (
          <Fragment key={k}>
            <linearGradient id={`dk-tail-${k}`} x1="1" y1="0" x2="0" y2="0">
              <stop offset="0%" stopColor={COLORS[k]} stopOpacity="0.95" />
              <stop offset="100%" stopColor={COLORS[k]} stopOpacity="0" />
            </linearGradient>
            <radialGradient id={`dk-glow-${k}`}>
              <stop offset="0%" stopColor={COLORS[k]} stopOpacity="0.85" />
              <stop offset="100%" stopColor={COLORS[k]} stopOpacity="0" />
            </radialGradient>
          </Fragment>
        ))}
        <pattern id="dk-dots" width="24" height="24" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="0.8" fill="#cbd5e1" opacity="0.08" />
        </pattern>
        <clipPath id="dk-clip">
          <circle cx={cx} cy={cy} r={disc} />
        </clipPath>
      </defs>

      <g className="dk-bgfx">
        <rect width={W} height={H} fill="url(#dk-dots)" />
        {nebulae.map((n, i) => (
          <ellipse key={i} className="dk-nebula" cx={n.x} cy={n.y} rx={n.rx} ry={n.ry} fill={`url(#dk-neb-${i})`} />
        ))}
        {sky.map((p, i) => (
          <circle key={i} className="dk-star" cx={p.x} cy={p.y} r={p.r} fill="#e2e8f0" opacity={p.o} />
        ))}
        {s.orbit ? (
          <>
            <ellipse cx={cx} cy={cy} rx={s.orbit.rx * 1.12} ry={s.orbit.ry * 1.2} fill="none" stroke="#94a3b8" strokeOpacity="0.05" />
            <ellipse className="dk-orbit" cx={cx} cy={cy} rx={s.orbit.rx} ry={s.orbit.ry} fill="none" stroke="#94a3b8" strokeOpacity="0.16" strokeDasharray="2 10" />
          </>
        ) : null}
      </g>

      {/* liaisons : un dégradé, un flux de points vers le cœur, une lueur quand l'agent travaille */}
      {CARDS.map((c) => (
        <g key={c}>
          <path data-link={c} d={s.links[c]} fill="none" stroke={`url(#dk-lk-${c})`} strokeWidth="1.3" />
          <path data-flow={c} className="dk-flow" d={s.links[c]} fill="none" stroke={COLORS[c]} strokeWidth="1.8" strokeLinecap="round" strokeDasharray="0.1 21.9" />
          <g data-hot={c} opacity="0">
            <path d={s.links[c]} fill="none" stroke={COLORS[c]} strokeWidth="7" strokeOpacity="0.18" strokeLinecap="round" />
            <path d={s.links[c]} fill="none" stroke={COLORS[c]} strokeWidth="1.8" strokeLinecap="round" />
          </g>
        </g>
      ))}

      {/* réacteur du cœur : halo, ondes, compte à rebours, graduations, anneau du cycle, plasma */}
      <g className="dk-reactor">
        <circle className="dk-halo" cx={cx} cy={cy} r={R + 74} fill="url(#dk-halo)" />
        <circle className="dk-ripple" cx={cx} cy={cy} r={R} fill="none" stroke="#bae6fd" strokeWidth="1" opacity="0" />
        {[0, 1].map((k) => (
          <circle key={k} className="dk-shock" cx={cx} cy={cy} r={R} fill="none" stroke="#e0f2fe" strokeWidth={k ? 1 : 2} opacity="0" />
        ))}
        <circle cx={cx} cy={cy} r={cd} fill="none" stroke="#1e293b" strokeWidth="2.5" />
        <circle
          className="dk-countdown"
          cx={cx}
          cy={cy}
          r={cd}
          fill="none"
          stroke={live ? "#34d399" : "#fbbf24"}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={`${CD} ${CD}`}
          strokeDashoffset={CD}
          transform={`rotate(-90 ${cx} ${cy})`}
        />
        <g className="dk-ticks">
          {Array.from({ length: 72 }, (_, k) => {
            const a = (k * Math.PI) / 36;
            const long = k % 6 === 0;
            const r1 = R + 6;
            const r2 = R + (long ? 13 : 10);
            return (
              <line
                key={k}
                x1={(cx + r1 * Math.cos(a)).toFixed(1)}
                y1={(cy + r1 * Math.sin(a)).toFixed(1)}
                x2={(cx + r2 * Math.cos(a)).toFixed(1)}
                y2={(cy + r2 * Math.sin(a)).toFixed(1)}
                stroke="#cbd5e1"
                strokeOpacity={long ? 0.45 : 0.16}
              />
            );
          })}
        </g>
        <g className="dk-dashring">
          <circle cx={cx} cy={cy} r={R} fill="none" stroke="#e2e8f0" strokeOpacity="0.25" strokeDasharray="1.2 5" />
          <path d={arc(cx, cy, R, -50, 20)} fill="none" stroke="#7dd3fc" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
          <path d={arc(cx, cy, R, 130, 175)} fill="none" stroke="#c4b5fd" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
        </g>
        <circle cx={cx} cy={cy} r={PR} fill="none" stroke="#0f172a" strokeWidth="3" />
        <circle
          className="dk-progress"
          cx={cx}
          cy={cy}
          r={PR}
          fill="none"
          stroke={COLORS.core}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={`${PC} ${PC}`}
          strokeDashoffset={PC}
          opacity="0"
          transform={`rotate(-90 ${cx} ${cy})`}
        />
        <circle cx={cx} cy={cy} r={disc} fill="url(#dk-disc)" stroke="#bae6fd" strokeOpacity="0.35" />
        <g clipPath="url(#dk-clip)">
          {PLASMA.map((_, i) => (
            <g key={i} className="dk-plasma">
              <circle cx={cx + disc * ([0.45, -0.4, 0.1][i] ?? 0)} cy={cy + disc * ([-0.25, 0.3, 0.55][i] ?? 0)} r={disc * 0.85} fill={`url(#dk-pl-${i})`} />
            </g>
          ))}
        </g>
        <circle className="dk-flare" cx={cx} cy={cy} r={R - 10} fill="url(#dk-flare)" opacity="0" />
        <text x={cx + R * 0.02} y={cy + R * 0.06} textAnchor="middle" fontSize={R * 0.25} fontWeight="700" letterSpacing={R * 0.045} fill="#f8fafc">
          NEXUS
        </text>
        <circle className="dk-live-dot" cx={cx - R * 0.37} cy={cy + R * 0.27} r={R * 0.045} fill={live ? "#34d399" : "#fbbf24"} />
        <text x={cx + R * 0.05} y={cy + R * 0.315} textAnchor="middle" fontSize={R * 0.13} fontWeight="600" letterSpacing={R * 0.02} fill={live ? "#6ee7b7" : "#fcd34d"}>
          {live ? "DIRECT" : "APERÇU"}
        </text>
      </g>

      {/* paquets de données : une tête lumineuse et une traînée, orientées dans le sens du trajet */}
      {Array.from({ length: CYCLE_COMETS + EVENT_COMETS }, (_, i) => (
        <g key={i} className="dk-comet" data-pool={i < CYCLE_COMETS ? "cycle" : "event"} opacity="0">
          <path className="dk-tail" d="M 0 -3.2 L -58 0 L 0 3.2 Z" fill="url(#dk-tail-core)" />
          <circle className="dk-cglow" r="11" fill="url(#dk-glow-core)" />
          <circle r="2.3" fill="#ffffff" />
        </g>
      ))}
    </svg>
  );
}

/** Compte à rebours jusqu'au prochain cycle du moteur (un par minute). Seul ce texte se redessine. */
function Countdown({ at, periodS, live }: { at: string | null; periodS: number; live: boolean }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    if (!live) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [live]);
  let text = "";
  if (!live) text = "moteur à l'arrêt : cycle rejoué en boucle";
  else if (!at) text = "en attente du premier cycle";
  else if (now != null) {
    const left = Math.round(periodS - (now - Date.parse(at)) / 1000);
    text = left > 0 ? `prochain cycle dans ${left} s` : "prochain cycle imminent";
  }
  return <span className="dk-next mono">{text}</span>;
}

type Api = { play: () => void; flash: (cards: Card[]) => void; countdown: (remaining: number, period: number) => void };

type Props = {
  messages: AgentMessageRow[];
  heartbeatAt: string | null;
  mode: "direct" | "apercu";
  iterations: number | null;
  trace: Trace;
  ctx: DeskContext;
  variant?: "page" | "wall";
  /** Cadence du moteur, en secondes (une itération par minute). */
  periodS?: number;
};

/**
 * Bureau des agents : chaque agent est une carte qui dit ce qu'il fait, en direct, reliée au cœur.
 * Un cycle animé part à chaque vrai cycle du moteur (le dernier est rejoué à l'ouverture) ; sans
 * moteur, l'animation est un aperçu en boucle, signalé comme tel.
 */
function AgentDeskView({ messages, heartbeatAt, mode, iterations, trace, ctx, variant = "page", periodS = 60 }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const who = useRef<HTMLSpanElement>(null);
  const say = useRef<HTMLSpanElement>(null);
  const width = useWidth(root);
  const reduce = useReducedMotion();
  const onScreen = useOnScreen(root);
  const kind = layoutFor(width);
  const scene = sceneFor(kind);
  const live = mode === "direct";
  const wall = variant === "wall";
  const [selected, setSelected] = useState<Card | null>(null);

  const api = useRef<Api | null>(null);
  const ambient = useRef<gsap.core.Timeline | null>(null);
  const cycle = useRef<gsap.core.Timeline | null>(null);
  const visible = useRef(true);
  const playing = useRef(false);
  const data = useRef({ ctx, iterations, live });

  /** Console au repos : le bilan du dernier cycle (texte posé directement, hors de React). */
  const writeIdle = useRef(() => {
    const w = who.current;
    const t = say.current;
    if (!w || !t) return;
    const d = data.current;
    const n = !d.live
      ? { who: "Aperçu", color: "#fcd34d", text: "le moteur ne tourne pas : le cycle est rejoué en boucle, sans nouvelles données" }
      : !d.ctx.trace.cycle
        ? { who: "Cœur", color: COLORS.core, text: "en attente du premier cycle" }
        : (() => {
            const x = narrationFor(PHASES.length - 1, d.ctx, d.iterations);
            return { who: x.who, color: COLORS[x.agent], text: x.text };
          })();
    w.textContent = n.who;
    w.style.color = n.color;
    t.textContent = n.text;
  });

  useGSAP(
    (_context, contextSafe) => {
      const el = root.current;
      if (!el || !contextSafe) return;
      const q = gsap.utils.selector(el);
      const s = scene;
      const origin = `${s.core.x} ${s.core.y}`;
      const motion = !reduce;
      const one = <T extends Element>(sel: string) => el.querySelector<T>(sel) as T;

      const links = {} as Record<Card, SVGPathElement>;
      const lengths = {} as Record<Card, number>;
      const hot = {} as Record<Card, Element>;
      const parts = {} as Record<Card, { glow: Element; beam: Element; ping: Element }>;
      for (const c of CARDS) {
        links[c] = one<SVGPathElement>(`[data-link="${c}"]`);
        lengths[c] = links[c].getTotalLength();
        hot[c] = one(`[data-hot="${c}"]`);
        const card = one<HTMLElement>(`[data-card="${c}"]`);
        parts[c] = { glow: card.querySelector(".dk-card-glow")!, beam: card.querySelector(".dk-beam")!, ping: card.querySelector(".dk-ping")! };
      }
      const progress = one<SVGCircleElement>(".dk-progress");
      const countdownArc = one<SVGCircleElement>(".dk-countdown");
      const pills = q(".dk-pill") as HTMLElement[];
      const bars = pills.map((p) => p.querySelector(".dk-pill-bar")!);
      const cyclePool = Array.from(el.querySelectorAll<SVGGElement>('.dk-comet[data-pool="cycle"]'));
      const eventPool = Array.from(el.querySelectorAll<SVGGElement>('.dk-comet[data-pool="event"]'));
      let nextCycle = 0;
      let nextEvent = 0;
      const PC = 2 * Math.PI * (s.R - 8);
      const CD = 2 * Math.PI * countdownRadius(s.R);
      const flows: Partial<Record<Card, gsap.core.Tween>> = {};

      /** Place un paquet : les liaisons vont du cœur à la carte, on les parcourt à l'envers vers le cœur. */
      const place = (comet: SVGGElement, legs: Leg[], p: number) => {
        const k = Math.min(legs.length - 1, Math.floor(p * legs.length));
        const leg = legs[k]!;
        const t = p * legs.length - k;
        const path = links[leg.card];
        const len = lengths[leg.card];
        const d = leg.toCore ? len * (1 - t) : len * t;
        const dir = leg.toCore ? -1 : 1;
        const at = (v: number) => path.getPointAtLength(Math.max(0, Math.min(len, v)));
        const pt = at(d);
        const back = at(d - dir * 2);
        const ahead = at(d + dir * 2);
        const angle = (Math.atan2(ahead.y - back.y, ahead.x - back.x) * 180) / Math.PI;
        comet.setAttribute("transform", `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)}) rotate(${angle.toFixed(1)})`);
      };

      const travel = (comet: SVGGElement, legs: Leg[], color: Card | "core", duration: number) => {
        const proxy = { p: 0 };
        const tl = gsap.timeline();
        tl.set(comet.querySelector(".dk-tail"), { attr: { fill: `url(#dk-tail-${color})` } }, 0)
          .set(comet.querySelector(".dk-cglow"), { attr: { fill: `url(#dk-glow-${color})` } }, 0)
          .fromTo(proxy, { p: 0 }, { p: 1, duration, ease: "power1.inOut", onUpdate: () => place(comet, legs, proxy.p) }, 0)
          .fromTo(comet, { opacity: 0 }, { opacity: 1, duration: 0.1 }, 0)
          .to(comet, { opacity: 0, duration: 0.12 }, duration - 0.1);
        // d'une carte à l'autre, le paquet traverse le cœur : il s'y éteint un instant
        if (legs.length > 1) tl.to(comet, { opacity: 0, duration: 0.05 }, duration / 2 - 0.05).to(comet, { opacity: 1, duration: 0.05 }, duration / 2 + 0.02);
        return tl;
      };

      const pulse = (c: Card, strength = 1) => {
        const p = parts[c];
        const tl = gsap.timeline({ defaults: { overwrite: "auto" } });
        tl.to(p.glow, { opacity: strength, duration: 0.2, ease: "power2.out" }, 0)
          .to(p.glow, { opacity: 0, duration: 1.2, ease: "power2.inOut" }, 0.4)
          .fromTo(p.beam, { "--a": "0deg", opacity: 1 }, { "--a": "360deg", duration: 1.2, ease: "power1.inOut" }, 0)
          .to(p.beam, { opacity: 0, duration: 0.45 }, 0.85)
          .fromTo(p.ping, { scale: 0.7, opacity: 0.9 }, { scale: 2.3, opacity: 0, duration: 1, ease: "power2.out" }, 0)
          .to(hot[c], { opacity: strength, duration: 0.2 }, 0)
          .to(hot[c], { opacity: 0, duration: 1.1 }, 0.45);
        const flow = flows[c];
        if (flow) tl.to(flow, { timeScale: 6, duration: 0.25 }, 0).to(flow, { timeScale: 1, duration: 1.2 }, 0.5);
        return tl;
      };

      const corePulse = () =>
        gsap
          .timeline({ defaults: { overwrite: "auto" } })
          .to(q(".dk-flare"), { opacity: 0.85, duration: 0.18 }, 0)
          .to(q(".dk-flare"), { opacity: 0, duration: 0.9 }, 0.3);

      /** Étapes sous la scène : faites, en cours, à venir ; -1 = repos. */
      const setStages = (phase: number) => {
        pills.forEach((p, j) => {
          if (phase < 0) p.removeAttribute("data-state");
          else p.setAttribute("data-state", phase >= STAGES.length || j < phase ? "done" : j === phase ? "active" : "todo");
        });
      };

      if (motion) {
        // Entrée : le fond s'allume, le cœur s'ouvre, les liaisons se tracent, les cartes arrivent.
        const intro = gsap.timeline({ defaults: { ease: "power3.out" } });
        intro
          .from(q(".dk-bgfx"), { opacity: 0, duration: 1.4, ease: "power1.out" }, 0)
          .from(q(".dk-reactor"), { scale: 0.5, opacity: 0, svgOrigin: origin, duration: 1.1, ease: "back.out(1.5)" }, 0.05);
        CARDS.forEach((c, i) =>
          intro.fromTo(
            links[c],
            { strokeDasharray: `${lengths[c]} ${lengths[c]}`, strokeDashoffset: lengths[c] },
            { strokeDashoffset: 0, duration: 0.9, ease: "power2.inOut" },
            0.3 + i * 0.04,
          ),
        );
        intro
          .from(q(".dk-flow"), { opacity: 0, duration: 0.6, clearProps: "opacity" }, 1)
          .from(q(".dk-card"), { opacity: 0, y: 18, scale: 0.94, duration: 0.7, stagger: 0.05, clearProps: "opacity,transform" }, 0.5)
          .from(q(".dk-console"), { opacity: 0, y: 8, duration: 0.6, clearProps: "opacity,transform" }, 0.9);

        // Vie de fond : graduations et plasma qui tournent, étoiles, nébuleuses, flux vers le cœur.
        const amb = gsap.timeline();
        amb
          .to(q(".dk-ticks"), { rotation: 360, svgOrigin: origin, duration: 120, ease: "none", repeat: -1 }, 0)
          .to(q(".dk-dashring"), { rotation: -360, svgOrigin: origin, duration: 70, ease: "none", repeat: -1 }, 0)
          .to(q(".dk-halo"), { scale: 1.07, svgOrigin: origin, duration: 3.2, ease: "sine.inOut", yoyo: true, repeat: -1 }, 0)
          .to(q(".dk-live-dot"), { opacity: 0.25, duration: 0.9, ease: "sine.inOut", yoyo: true, repeat: -1 }, 0)
          .to(q(".dk-star"), { opacity: 0.06, duration: 2.4, ease: "sine.inOut", stagger: { each: 0.11, from: "random", repeat: -1, yoyo: true } }, 0);
        q(".dk-plasma").forEach((p, i) => amb.to(p, { rotation: i % 2 ? -360 : 360, svgOrigin: origin, duration: 8 + i * 3.5, ease: "none", repeat: -1 }, 0));
        q(".dk-nebula").forEach((n, i) =>
          amb.to(n, { x: [46, -38, 30][i] ?? 0, y: [20, -16, -22][i] ?? 0, scale: 1.1, transformOrigin: "50% 50%", duration: 15 + i * 4, ease: "sine.inOut", yoyo: true, repeat: -1 }, 0),
        );
        if (s.orbit) amb.to(q(".dk-orbit"), { strokeDashoffset: -240, duration: 36, ease: "none", repeat: -1 }, 0);
        for (const c of CARDS) {
          const flow = gsap.fromTo(q(`[data-flow="${c}"]`), { strokeDashoffset: 0 }, { strokeDashoffset: 22, duration: 1.5, ease: "none", repeat: -1 });
          flows[c] = flow;
          amb.add(flow, 0);
        }
        // Le cœur lit sa file de commandes toutes les 5 s : une onde discrète.
        const beat = gsap.timeline({ repeat: -1, repeatDelay: 3.8 });
        beat.fromTo(q(".dk-ripple"), { attr: { r: s.R }, opacity: 0.5 }, { attr: { r: s.R + 52 }, opacity: 0, duration: 1.2, ease: "power2.out" });
        amb.add(beat, 0);
        ambient.current = amb;
        if (!visible.current) amb.pause();
      }

      api.current = {
        play: contextSafe(() => {
          if (!motion) return;
          cycle.current?.progress(1, true).kill();
          const { ctx: c, iterations: n } = data.current;
          playing.current = true;
          const tl = gsap.timeline();
          // onde de choc et arc de progression du cycle
          tl.fromTo(q(".dk-shock"), { attr: { r: s.R * 0.9 }, opacity: 0.85 }, { attr: { r: s.R + 160 }, opacity: 0, duration: 1.9, ease: "expo.out", stagger: 0.25 }, 0)
            .add(corePulse(), 0)
            .fromTo(progress, { strokeDashoffset: PC, opacity: 1 }, { strokeDashoffset: 0, duration: END, ease: "none" }, 0)
            .to(progress, { opacity: 0, duration: 0.8 }, END + 0.4);
          // phases : couleur de l'anneau, étape en cours, narration tapée avec les vraies données
          PHASES.forEach((ph, i) => {
            const at = ph.start / 1000;
            const span = (ph.end - ph.start) / 1000;
            const line = narrationFor(i, c, n);
            const typed = { n: 0 };
            tl.to(progress, { stroke: COLORS[NODE_TO_CARD[ph.agent] ?? "core"], duration: 0.3 }, at)
              .call(setStages, [i], at)
              .call(
                () => {
                  if (!who.current) return;
                  who.current.textContent = line.who;
                  who.current.style.color = COLORS[line.agent];
                },
                [],
                at,
              )
              .fromTo(
                typed,
                { n: 0 },
                {
                  n: line.text.length,
                  duration: Math.min(span * 0.8, 0.2 + line.text.length / 60),
                  ease: "none",
                  onUpdate: () => {
                    if (say.current) say.current.textContent = line.text.slice(0, Math.round(typed.n));
                  },
                },
                at,
              );
            const bar = bars[i];
            if (bar) tl.fromTo(bar, { scaleX: 0 }, { scaleX: 1, duration: span, ease: "none" }, at);
          });
          // paquets : chaque trajet du cycle, l'émetteur puis le destinataire s'illuminent
          for (const st of STEPS) {
            const at = st.start / 1000;
            const dur = st.duration / 1000;
            const from = NODE_TO_CARD[st.from];
            const to = NODE_TO_CARD[st.to];
            tl.add(travel(cyclePool[nextCycle++ % cyclePool.length]!, route(st.from, st.to), packetColor(st.from, st.to), dur), at)
              .add(from ? pulse(from) : corePulse(), Math.max(0, at - 0.05))
              .add(to ? pulse(to, 0.85) : corePulse(), at + dur - 0.05);
          }
          // retour au repos
          tl.call(
            () => {
              playing.current = false;
              setStages(-1);
              writeIdle.current();
            },
            [],
            END + 2.5,
          ).to(bars, { scaleX: 0, duration: 0.5, stagger: 0.04 }, END + 2.5);
          cycle.current = tl;
          if (!visible.current) tl.pause();
        }),
        // Un vrai message d'agent : sa carte s'illumine et un paquet part vers le cœur.
        flash: contextSafe((list: Card[]) => {
          if (!motion) return;
          list.slice(0, 4).forEach((c, i) => {
            gsap
              .timeline({ delay: i * 0.3 })
              .add(pulse(c, 0.9), 0)
              .add(travel(eventPool[nextEvent++ % eventPool.length]!, [{ card: c, toCore: true }], c, 0.9), 0.15)
              .add(corePulse(), 1);
          });
        }),
        countdown: contextSafe((remaining: number, period: number) => {
          gsap.killTweensOf(countdownArc);
          const f = Math.max(0, Math.min(1, remaining / period));
          if (!motion || f === 0) gsap.set(countdownArc, { strokeDashoffset: CD * (1 - f) });
          else gsap.fromTo(countdownArc, { strokeDashoffset: CD * (1 - f) }, { strokeDashoffset: CD, duration: remaining, ease: "none" });
        }),
      };

      return () => {
        api.current = null;
        ambient.current = null;
        cycle.current = null;
        playing.current = false;
      };
    },
    { scope: root, dependencies: [kind, reduce], revertOnUpdate: true },
  );

  // Données les plus récentes pour la console ; au repos, elle affiche le bilan du dernier cycle.
  useEffect(() => {
    data.current = { ctx, iterations, live };
    if (!playing.current) writeIdle.current();
  }, [ctx, iterations, live, kind]);

  // Un cycle animé par vrai cycle du moteur (ou par signal de vie si la trace manque) ; à
  // l'ouverture, le dernier cycle est rejoué une fois, après l'entrée.
  const key = trace.cycleId ?? heartbeatAt;
  const lastKey = useRef<number | string | null>(null);
  const replayed = useRef(false);
  useEffect(() => {
    if (!live || reduce || key == null) return;
    if (lastKey.current !== key) {
      const first = lastKey.current === null;
      lastKey.current = key;
      if (!first) {
        api.current?.play();
        return;
      }
    } else if (replayed.current) return;
    const t = setTimeout(() => {
      replayed.current = true;
      api.current?.play();
    }, 1400);
    return () => clearTimeout(t);
  }, [live, reduce, key]);

  // Aperçu (moteur arrêté) : le cycle est rejoué en boucle, et c'est écrit.
  useEffect(() => {
    if (live || reduce) return;
    const first = setTimeout(() => api.current?.play(), 1400);
    const loop = setInterval(() => api.current?.play(), CYCLE_MS + 3800);
    return () => {
      clearTimeout(first);
      clearInterval(loop);
    };
  }, [live, reduce]);

  // Compte à rebours jusqu'au prochain cycle, recalé au retour sur l'onglet.
  const at = trace.at;
  useEffect(() => {
    const apply = () => api.current?.countdown(live && at ? periodS - (Date.now() - Date.parse(at)) / 1000 : 0, periodS);
    apply();
    document.addEventListener("visibilitychange", apply);
    return () => document.removeEventListener("visibilitychange", apply);
  }, [live, at, periodS, kind, reduce]);

  // Vrais messages des agents : la carte concernée s'illumine.
  const lastId = useRef<number | null>(null);
  useEffect(() => {
    if (messages.length === 0) return;
    const max = Math.max(...messages.map((m) => m.id));
    if (lastId.current == null) {
      lastId.current = max;
      return;
    }
    const fresh = newMessages(messages, lastId.current);
    lastId.current = max;
    const cards = [...new Set(fresh.map((m) => NODE_TO_CARD[m.agent as Node]).filter((c): c is Card => Boolean(c)))];
    if (cards.length) api.current?.flash(cards);
  }, [messages]);

  // Hors écran : plus aucune animation.
  useEffect(() => {
    visible.current = onScreen;
    for (const t of [ambient.current, cycle.current]) {
      if (!t) continue;
      if (onScreen) t.resume();
      else t.pause();
    }
  }, [onScreen]);

  const backdrop = useMemo(() => <Backdrop s={scene} live={live} />, [scene, live]);

  const stage = (
    <div
      className="dk-stage"
      data-kind={scene.kind}
      data-lines={scene.lines}
      style={{ aspectRatio: `${scene.W} / ${scene.H}`, "--W": scene.W, "--ar": scene.W / scene.H, "--ft": scene.font.title, "--fl": scene.font.line } as CSSProperties}
    >
      {backdrop}
      {CARDS.map((c) => {
        const line = deskLine(c, ctx);
        return (
          <button
            key={c}
            type="button"
            className="dk-card"
            data-card={c}
            data-tone={line.tone}
            aria-pressed={selected === c}
            style={{ ...cardStyle(scene.boxes[c], scene), "--c": COLORS[c] } as CSSProperties}
            onClick={() => setSelected((v) => (v === c ? null : c))}
          >
            <span className="dk-card-glow" aria-hidden="true" />
            <span className="dk-card-body">
              <span className="dk-ico" aria-hidden="true">
                <span className="dk-ping" />
                <svg viewBox="-7 -7 14 14">
                  <path d={GLYPHS[c].d} fill={GLYPHS[c].fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              <span className="dk-txt">
                <span className="dk-title">{TITLES[c]}</span>
                <span className="sr-only"> : </span>
                <span className="dk-line">{line.text}</span>
              </span>
              <span className="dk-dot" aria-hidden="true" />
            </span>
            <span className="dk-beam" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );

  // Narration du cycle : écrite par GSAP (hors de React), une seule fois dans la page.
  const narration = (
    <p className="dk-narr mono">
      <span ref={who} className="dk-who" />
      <span ref={say} className="dk-say" />
      <span className="dk-caret" aria-hidden="true" />
    </p>
  );

  return (
    <div ref={root} className={`dk-root${wall ? " flex h-full min-h-0 flex-col" : ""}`} data-scene="agents" data-live={live}>
      {wall ? <div className="dk-fit">{stage}</div> : stage}

      <div className={`dk-console${wall ? " dk-console-wall" : ""}`}>
        <div className="dk-console-top">
          <span className={`flex-none ${live ? "text-emerald-300" : "text-amber-300"}`}>
            <span className={`dk-mode-dot ${live ? "nx-blink" : ""}`} aria-hidden="true" />
            {live ? "Direct" : "Aperçu"}
            {iterations != null ? <span className="text-neutral-400"> · cycle n° {fr(iterations)}</span> : null}
          </span>
          {wall ? narration : null}
          <Countdown at={at} periodS={periodS} live={live} />
        </div>
        {wall ? null : (
          <>
            <ol className="dk-stages" aria-label="Étapes d'un cycle du robot">
              {STAGES.map((st, i) => (
                <li key={st.label} className="dk-pill" style={{ "--c": COLORS[st.agent] } as CSSProperties} title={PHASES[st.phase]?.text}>
                  <span className="dk-pill-n" aria-hidden="true">
                    {i + 1}
                  </span>
                  {st.label}
                  <span className="dk-pill-bar" aria-hidden="true" />
                </li>
              ))}
            </ol>
            {narration}
          </>
        )}
      </div>

      {selected && !wall ? (
        <div className="dk-detail nx-in" style={{ "--c": COLORS[selected] } as CSSProperties}>
          <div className="flex items-start justify-between gap-3">
            <p>
              <span className="dk-detail-title">{TITLES[selected]}</span>
              <span className="text-neutral-400"> · {selected === "sources" ? "Coinbase · Kraken · CoinGecko" : (AGENTS[selected]?.role ?? "")}</span>
            </p>
            <button type="button" className="dk-close" onClick={() => setSelected(null)} aria-label="Fermer le détail">
              ×
            </button>
          </div>
          <p className="mt-1 text-neutral-300">{selected === "sources" ? SOURCES_DETAIL : (AGENTS[selected]?.detail ?? "")}</p>
          <p className="mono mt-1.5 text-[0.75rem] text-neutral-400">En ce moment : {deskLine(selected, ctx).text}</p>
        </div>
      ) : null}
    </div>
  );
}

export const AgentDesk = memo(AgentDeskView);

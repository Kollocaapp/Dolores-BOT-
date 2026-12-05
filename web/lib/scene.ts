// Géométrie et textes de la scène des agents. Fonctions pures, testées dans scene.test.ts.
// Deux dispositions : « anneau » (écran large : les huit agents en orbite autour du cœur) et
// « pile » (téléphone : le cœur en haut, deux colonnes reliées par un bus de données).
// Les liaisons partent du cœur vers chaque carte ; les paquets du cycle les parcourent.

import type { Node } from "./cycle";
import { type DeskContext, deskLine } from "./desk";

export type Card = "market" | "sources" | "strategy" | "learning" | "buy" | "sell" | "risk" | "portfolio";
/** À gauche : observer et réfléchir. À droite : décider et agir. Lecture de haut en bas. */
export const LEFT: readonly Card[] = ["market", "sources", "strategy", "learning"];
export const RIGHT: readonly Card[] = ["buy", "sell", "risk", "portfolio"];
export const CARDS: readonly Card[] = [...LEFT, ...RIGHT];

export const COLORS: Record<Card | "core", string> = {
  market: "#22d3ee",
  sources: "#60a5fa",
  strategy: "#a78bfa",
  learning: "#f472b6",
  buy: "#34d399",
  sell: "#fb7185",
  risk: "#fbbf24",
  portfolio: "#fb923c",
  core: "#e0f2fe",
};

export const TITLES: Record<Card, string> = {
  market: "Marché",
  sources: "Sources",
  strategy: "Stratégie",
  learning: "Apprentissage",
  buy: "Achat",
  sell: "Vente",
  risk: "Risque",
  portfolio: "Portefeuille",
};

/** Le cycle de cycle.ts parle de nœuds ; les trois sources de prix sont regroupées sur une carte. */
export const NODE_TO_CARD: Partial<Record<Node, Card>> = {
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

export type Pt = { x: number; y: number };
export type Box = { x: number; y: number; w: number; h: number; side: "left" | "right" };
export type Scene = {
  kind: "ring" | "stack";
  W: number;
  H: number;
  core: Pt;
  /** Rayon de l'anneau du cœur ; tout le réacteur en dérive. */
  R: number;
  boxes: Record<Card, Box>;
  /** Tracés SVG des liaisons, du bord du cœur vers le bord intérieur de chaque carte. */
  links: Record<Card, string>;
  /** Extrémités de chaque liaison (dégradés de couleur). */
  ends: Record<Card, { from: Pt; to: Pt }>;
  /** Orbite dessinée derrière les cartes (anneau seulement). */
  orbit: { rx: number; ry: number } | null;
  /** Tailles de texte des cartes, en unités du viewBox. */
  font: { title: number; line: number };
  /** Lignes d'état par carte au plus (une seule si la scène est trop petite, voir globals.css). */
  lines: 1 | 2;
};

export const countdownRadius = (R: number) => R + 20;
/** Les liaisons partent au-delà du compte à rebours. */
export const linkStart = (R: number) => R + 26;

export const STACK_BELOW = 640;

/** Disposition selon la largeur réelle (0 = pas encore mesurée : l'anneau, cas le plus courant). */
export function layoutFor(width: number): Scene["kind"] {
  return width > 0 && width < STACK_BELOW ? "stack" : "ring";
}

export function sceneFor(kind: Scene["kind"]): Scene {
  return kind === "stack" ? STACK : RING;
}

/** Point d'arrivée d'une liaison : le milieu du bord de la carte tourné vers le cœur. */
export function anchor(b: Box): Pt {
  return { x: b.side === "left" ? b.x + b.w : b.x, y: b.y + b.h / 2 };
}

const r1 = (v: number) => Math.round(v * 10) / 10;

function ringScene(): Scene {
  const W = 1000;
  const H = 400;
  const core = { x: 500, y: 200 };
  const R = 78;
  const orbit = { rx: 372, ry: 164 };
  const w = 262;
  const h = 64;
  const angles = [232, 198, 162, 128];
  const boxes = {} as Record<Card, Box>;
  LEFT.forEach((c, i) => {
    const a = (angles[i]! * Math.PI) / 180;
    const cx = core.x + orbit.rx * Math.cos(a);
    const cy = core.y + orbit.ry * Math.sin(a);
    boxes[c] = { x: r1(cx - w / 2), y: r1(cy - h / 2), w, h, side: "left" };
  });
  RIGHT.forEach((c, i) => {
    const mirror = boxes[LEFT[i]!];
    boxes[c] = { x: r1(W - mirror.x - w), y: mirror.y, w, h, side: "right" };
  });
  const links = {} as Record<Card, string>;
  const ends = {} as Scene["ends"];
  for (const c of CARDS) {
    const b = boxes[c];
    const a = anchor(b);
    const len = Math.hypot(a.x - core.x, a.y - core.y);
    const u = { x: (a.x - core.x) / len, y: (a.y - core.y) / len };
    const s = { x: core.x + u.x * linkStart(R), y: core.y + u.y * linkStart(R) };
    const span = Math.hypot(a.x - s.x, a.y - s.y);
    const dir = b.side === "left" ? 1 : -1;
    // Sort du cœur dans l'axe du rayon, arrive à l'horizontale sur la carte.
    const c1 = { x: s.x + u.x * span * 0.45, y: s.y + u.y * span * 0.45 };
    const c2 = { x: a.x + dir * span * 0.5, y: a.y };
    links[c] = `M ${r1(s.x)} ${r1(s.y)} C ${r1(c1.x)} ${r1(c1.y)} ${r1(c2.x)} ${r1(c2.y)} ${r1(a.x)} ${r1(a.y)}`;
    ends[c] = { from: { x: r1(s.x), y: r1(s.y) }, to: { x: r1(a.x), y: r1(a.y) } };
  }
  return { kind: "ring", W, H, core, R, boxes, links, ends, orbit, font: { title: 10.5, line: 12.5 }, lines: 2 };
}

function stackScene(): Scene {
  const W = 400;
  const core = { x: 200, y: 98 };
  const R = 52;
  const w = 178;
  const h = 74;
  const gap = 14;
  const top = 206;
  const boxes = {} as Record<Card, Box>;
  LEFT.forEach((c, i) => (boxes[c] = { x: 8, y: top + i * (h + gap), w, h, side: "left" }));
  RIGHT.forEach((c, i) => (boxes[c] = { x: W - 8 - w, y: top + i * (h + gap), w, h, side: "right" }));
  const H = top + 4 * (h + gap) - gap + 12;
  // Bus de données : deux rails côte à côte sous le cœur, un coude arrondi vers chaque carte.
  const links = {} as Record<Card, string>;
  const ends = {} as Scene["ends"];
  for (const c of CARDS) {
    const b = boxes[c];
    const a = anchor(b);
    const dir = b.side === "left" ? -1 : 1;
    const rail = core.x + dir * 4;
    const startY = core.y + Math.sqrt(linkStart(R) ** 2 - 16);
    links[c] = `M ${rail} ${r1(startY)} V ${a.y - 8} Q ${rail} ${a.y} ${rail + dir * 8} ${a.y} L ${a.x} ${a.y}`;
    ends[c] = { from: { x: rail, y: r1(startY) }, to: a };
  }
  return { kind: "stack", W, H, core, R, boxes, links, ends, orbit: null, font: { title: 10.5, line: 12 }, lines: 2 };
}

const RING = ringScene();
const STACK = stackScene();

/** Position d'une carte en pourcentages de la scène (les cartes sont du HTML posé sur le SVG). */
export function cardStyle(b: Box, s: Pick<Scene, "W" | "H">) {
  const pct = (v: number) => `${Math.round(v * 10000) / 100}%`;
  return { left: pct(b.x / s.W), top: pct(b.y / s.H), width: pct(b.w / s.W), height: pct(b.h / s.H) };
}

/** Trajet d'un paquet : vers le cœur par la liaison de l'émetteur, puis vers le destinataire. */
export type Leg = { card: Card; toCore: boolean };
export function route(from: Node, to: Node): Leg[] {
  const legs: Leg[] = [];
  const a = NODE_TO_CARD[from];
  const b = NODE_TO_CARD[to];
  if (a) legs.push({ card: a, toCore: true });
  if (b) legs.push({ card: b, toCore: false });
  return legs;
}

/** Couleur d'un paquet : celle de l'agent qui l'envoie (celle du destinataire si c'est le cœur). */
export function packetColor(from: Node, to: Node): Card | "core" {
  return NODE_TO_CARD[from] ?? NODE_TO_CARD[to] ?? "core";
}

/** Les six étapes du cycle affichées sous la scène ; `phase` renvoie à PHASES de cycle.ts. */
export const STAGES: { label: string; agent: Card | "core"; phase: number }[] = [
  { label: "Réveil", agent: "core", phase: 0 },
  { label: "Prix", agent: "market", phase: 1 },
  { label: "Analyse", agent: "strategy", phase: 2 },
  { label: "Signaux", agent: "buy", phase: 3 },
  { label: "Contrôle", agent: "risk", phase: 4 },
  { label: "Bilan", agent: "portfolio", phase: 5 },
];

const fr = (v: number) => v.toLocaleString("fr-FR");

/** Bilan d'un cycle, à partir des compteurs écrits par le moteur. */
export function cycleSummary(ctx: DeskContext): string {
  const counts = ctx.trace.cycle?.counts;
  if (!counts) return "cycle terminé";
  const { decisions = 0, fills = 0, vetoes = 0, errors = 0 } = counts;
  return `cycle terminé · ${decisions} décision(s) · ${fills} ordre(s) exécuté(s) · ${vetoes} refus · ${errors} erreur(s)`;
}

/** Ce que dit la console pendant chaque phase du cycle : les vraies données, jamais inventées. */
export function narrationFor(phase: number, ctx: DeskContext, iterations: number | null): { who: string; agent: Card | "core"; text: string } {
  switch (phase) {
    case 0:
      return { who: "Cœur", agent: "core", text: `nouveau cycle${iterations != null ? ` n° ${fr(iterations)}` : ""} : les agents se réveillent` };
    case 1:
      return { who: "Marché", agent: "market", text: `${deskLine("market", ctx).text} · sources ${deskLine("sources", ctx).text}` };
    case 2:
      return { who: "Stratégie", agent: "strategy", text: deskLine("strategy", ctx).text };
    case 3:
      return { who: "Achat · Vente", agent: "buy", text: `${deskLine("buy", ctx).text} · ${deskLine("sell", ctx).text}` };
    case 4:
      return { who: "Risque", agent: "risk", text: deskLine("risk", ctx).text };
    case 5:
      return { who: "Portefeuille", agent: "portfolio", text: deskLine("portfolio", ctx).text };
    default:
      return { who: "Cœur", agent: "core", text: cycleSummary(ctx) };
  }
}

/** Positions des étoiles du fond : pseudo-aléatoires mais identiques au serveur et au client. */
export function stars(count: number, W: number, H: number, seed = 7): { x: number; y: number; r: number; o: number }[] {
  let s = seed >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Array.from({ length: count }, () => ({ x: r1(rand() * W), y: r1(rand() * H), r: r1(0.5 + rand() * 1.1), o: r1(0.2 + rand() * 0.5) }));
}

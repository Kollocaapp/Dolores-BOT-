// Chorégraphie d'un cycle du robot, dans l'ordre réel de la chaîne :
// cœur → marché → sources de prix (aller-retour) → stratégie → achat / vente → risque → portefeuille → cœur.
// Fonctions pures : testées dans cycle.test.ts.

export type Node = "core" | "market" | "strategy" | "buy" | "sell" | "risk" | "portfolio" | "learning" | "coinbase" | "kraken" | "coingecko";

export type Step = { from: Node; to: Node; start: number; duration: number; color: string };
export type Phase = { start: number; end: number; agent: Node; text: string };

export const SOURCES: Node[] = ["coinbase", "kraken", "coingecko"];

const C = { cyan: "#e5e5e5", violet: "#c4b5fd", green: "#34d399", red: "#f87171", amber: "#fbbf24", blue: "#d4d4d8" };

/** Trajets des paquets de données, en millisecondes depuis le début du cycle. */
export const STEPS: Step[] = [
  { from: "core", to: "market", start: 400, duration: 700, color: C.cyan },
  ...SOURCES.map((s, i) => ({ from: "market" as Node, to: s, start: 1100 + i * 120, duration: 800, color: C.cyan })),
  ...SOURCES.map((s, i) => ({ from: s, to: "market" as Node, start: 2100 + i * 120, duration: 800, color: "#ffffff" })),
  { from: "market", to: "core", start: 3100, duration: 600, color: C.cyan },
  { from: "core", to: "strategy", start: 3700, duration: 600, color: C.violet },
  { from: "strategy", to: "core", start: 4400, duration: 600, color: C.violet },
  { from: "core", to: "buy", start: 5000, duration: 600, color: C.green },
  { from: "core", to: "sell", start: 5000, duration: 600, color: C.red },
  { from: "buy", to: "risk", start: 5700, duration: 700, color: C.green },
  { from: "sell", to: "risk", start: 5700, duration: 700, color: C.red },
  { from: "risk", to: "portfolio", start: 6500, duration: 700, color: C.amber },
  { from: "portfolio", to: "core", start: 7300, duration: 700, color: C.blue },
];

export const CYCLE_MS = 8200;

export const PHASES: Phase[] = [
  { start: 0, end: 1100, agent: "core", text: "Le Cœur réveille les agents : nouveau cycle." },
  { start: 1100, end: 3100, agent: "market", text: "Le Marché interroge Coinbase, Kraken et CoinGecko, puis vérifie que les prix concordent et ont moins de 60 s." },
  { start: 3100, end: 5000, agent: "strategy", text: "La Stratégie lit les moyennes mobiles des heures terminées." },
  { start: 5000, end: 5700, agent: "buy", text: "Achat et Vente préparent leurs propositions (ou rien, si aucun signal)." },
  { start: 5700, end: 6500, agent: "risk", text: "Le Risque contrôle chaque proposition : taille, perte du jour, fraîcheur des données." },
  { start: 6500, end: 7300, agent: "portfolio", text: "Le Portefeuille enregistre le résultat en une seule transaction." },
  { start: 7300, end: CYCLE_MS, agent: "core", text: "Cycle terminé. Le robot attend la minute suivante." },
];

export type Packet = { key: string; from: Node; to: Node; progress: number; color: string };

/** Paquets visibles à l'instant `elapsed` (ms depuis le début du cycle). */
export function packetsAt(elapsed: number): Packet[] {
  if (elapsed < 0 || elapsed > CYCLE_MS) return [];
  return STEPS.filter((s) => elapsed >= s.start && elapsed <= s.start + s.duration).map((s) => ({
    key: `${s.from}-${s.to}-${s.start}`,
    from: s.from,
    to: s.to,
    progress: ease((elapsed - s.start) / s.duration),
    color: s.color,
  }));
}

export function phaseAt(elapsed: number): Phase | null {
  if (elapsed < 0 || elapsed > CYCLE_MS) return null;
  return PHASES.find((p) => elapsed >= p.start && elapsed < p.end) ?? PHASES[PHASES.length - 1] ?? null;
}

/** Agents qui viennent d'envoyer ou de recevoir un paquet : ils s'illuminent. */
export function activeNodes(elapsed: number, glowMs = 450): Set<Node> {
  const out = new Set<Node>();
  for (const s of STEPS) {
    if (elapsed >= s.start - 100 && elapsed <= s.start + glowMs) out.add(s.from);
    const arrive = s.start + s.duration;
    if (elapsed >= arrive - 100 && elapsed <= arrive + glowMs) out.add(s.to);
  }
  return out;
}

export function ease(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

/** Point sur une courbe de Bézier quadratique (trajet légèrement arqué entre deux agents). */
export function curvePoint(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }, t: number) {
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
}

/** Moteur « en direct » : signal de vie récent et moteur actif. Sinon, aperçu clairement signalé. */
export function liveMode(heartbeatIso: string | null, state: string, now: Date): "direct" | "apercu" {
  if (!heartbeatIso || state !== "running") return "apercu";
  const age = (now.getTime() - new Date(heartbeatIso).getTime()) / 1000;
  return age >= 0 && age <= 150 ? "direct" : "apercu";
}

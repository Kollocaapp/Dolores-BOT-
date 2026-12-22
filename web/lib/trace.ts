// Trace en direct écrite par le moteur à chaque cycle (messages « scan » et « cycle »).
// Tout ce que le panel affiche pendant l'animation vient de ces messages : rien n'est inventé.

import type { AgentMessageRow } from "./types";

export type SourceQuote = { price: string; age_s: number | null };
export type ScanPayload = {
  quotes: Record<string, Record<string, SourceQuote>>;
  reference: { name: string | null; prices: Record<string, string> };
  failed_sources: string[];
  issues: Record<string, number>;
};
export type CyclePair = {
  signal: "buy" | "sell" | "hold";
  price: string | null;
  age_s: number | null;
  explanation: string;
  fast_sma: string | null;
  slow_sma: string | null;
  last_close?: string | null;
  breakout_high?: string | null;
  breakout_low?: string | null;
};
export type CyclePayload = {
  pairs: Record<string, CyclePair>;
  portfolios: Record<string, { equity: string; cash: string; open_positions: number; paused: boolean }>;
  counts: Record<string, number>;
  buying_allowed: boolean;
};

export type Trace = { scan: ScanPayload | null; cycle: CyclePayload | null; cycleId: number | null; at: string | null };

export const TRACE_KINDS = ["scan", "cycle"];
export const SOURCE_NAMES: Record<string, string> = { coinbase: "Coinbase", kraken: "Kraken", coingecko: "CoinGecko" };
/** Au-delà, une donnée ne sert plus à décider (cahier, section 3). */
export const MAX_AGE_S = 60;

const num = (v: string | null | undefined): number | null => {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const fmt = (v: number | null, digits = 2): string =>
  v == null ? "—" : v.toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Dernier « scan » et dernier « cycle » parmi des messages quelconques. */
export function latestTrace(messages: AgentMessageRow[]): Trace {
  const newest = (kind: string) => messages.filter((m) => m.kind === kind).sort((a, b) => b.id - a.id)[0];
  const scan = newest("scan");
  const cycle = newest("cycle");
  return {
    scan: (scan?.payload as ScanPayload | undefined) ?? null,
    cycle: (cycle?.payload as CyclePayload | undefined) ?? null,
    cycleId: cycle?.id ?? null,
    at: cycle?.occurred_at ?? scan?.occurred_at ?? null,
  };
}

export type SourceState = { name: string; price: number | null; ageS: number | null; ok: boolean; note: string };

/** État d'une source de prix pour une paire : fonctionne, en retard ou en panne. */
export function sourceState(scan: ScanPayload | null, pair: string, source: string): SourceState {
  const name = SOURCE_NAMES[source] ?? source;
  if (!scan) return { name, price: null, ageS: null, ok: true, note: "" };
  if (source === "coingecko") {
    const price = num(scan.reference.prices[pair]);
    const failed = scan.failed_sources.includes("coingecko");
    return { name, price, ageS: null, ok: !failed && price != null, note: failed ? "ne répond pas" : price == null ? "pas de référence" : "référence" };
  }
  const q = scan.quotes[pair]?.[source];
  const failed = scan.failed_sources.includes(source);
  if (!q) return { name, price: null, ageS: null, ok: false, note: failed ? "ne répond pas" : "aucune donnée" };
  const stale = q.age_s != null && q.age_s > MAX_AGE_S * 2; // une bougie d'1 min est « fraîche » jusqu'à ~2 min après son ouverture
  return { name, price: num(q.price), ageS: q.age_s, ok: !failed && !stale, note: failed ? "ne répond pas" : stale ? "données trop anciennes" : "" };
}

/** Écart relatif (en %) entre les prix de deux sources, ou null si une seule répond. */
export function sourceSpread(scan: ScanPayload | null, pair: string): number | null {
  if (!scan) return null;
  const prices = Object.values(scan.quotes[pair] ?? {})
    .map((q) => num(q.price))
    .filter((p): p is number => p != null);
  if (prices.length < 2) return null;
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return ((max - min) / min) * 100;
}

export type TraceAgent = "core" | "market" | "strategy" | "buy" | "sell" | "risk" | "portfolio" | "learning";

/** Phrase « ce que l'agent vient de constater », à partir des vraies valeurs. Null si pas de trace. */
export function phaseDetail(agent: string, trace: Trace, pairs: string[]): string | null {
  const { scan, cycle } = trace;
  switch (agent) {
    case "market": {
      if (!scan) return null;
      return pairs
        .map((pair) => {
          const parts = ["coinbase", "kraken"].map((s) => {
            const st = sourceState(scan, pair, s);
            if (st.price == null) return `${st.name} : ${st.note || "aucune donnée"}`;
            const age = st.ageS == null ? "" : ` (il y a ${Math.round(st.ageS)} s)`;
            return `${st.name} ${fmt(st.price)} €${age}${st.ok ? "" : " ⚠ " + st.note}`;
          });
          const spread = sourceSpread(scan, pair);
          const ref = sourceState(scan, pair, "coingecko");
          const refText = ref.price != null ? ` · CoinGecko ${fmt(ref.price)} €` : "";
          return `${pair} : ${parts.join(" · ")}${refText}${spread == null ? "" : ` · écart ${fmt(spread, 3)} %`}`;
        })
        .join("\n");
    }
    case "strategy": {
      if (!cycle) return null;
      return pairs
        .filter((p) => cycle.pairs[p])
        .map((p) => `${p} : ${cycle.pairs[p]!.explanation}`)
        .join("\n");
    }
    case "buy":
    case "sell": {
      if (!cycle) return null;
      const signals = pairs.filter((p) => cycle.pairs[p] && cycle.pairs[p]!.signal !== "hold");
      if (signals.length === 0) return "Aucun signal d'achat ni de vente : rien à proposer ce cycle.";
      return signals.map((p) => `${p} : signal ${cycle.pairs[p]!.signal === "buy" ? "d'achat" : "de vente"}, proposition étudiée.`).join("\n");
    }
    case "risk": {
      if (!cycle) return null;
      const { decisions = 0, vetoes = 0, deferred = 0 } = cycle.counts;
      const base = cycle.buying_allowed ? "Achats autorisés" : "Achats suspendus (moteur en pause ou arrêté)";
      return `${base} · ${decisions} approuvé(e)(s) · ${vetoes} refusé(e)(s) · ${deferred} reporté(e)(s).`;
    }
    case "portfolio": {
      if (!cycle) return null;
      const ids = Object.keys(cycle.portfolios);
      const { fills = 0, stops = 0 } = cycle.counts;
      const lines = ids.map((id) => {
        const p = cycle.portfolios[id]!;
        return `Valeur ${fmt(num(p.equity))} € · ${p.open_positions} position(s) ouverte(s)${p.paused ? " · EN PAUSE" : ""}`;
      });
      return `${lines.join("\n")}\n${fills} exécution(s) · ${stops} stop-loss ce cycle.`;
    }
    default:
      return null;
  }
}

/** Âge de la trace, en secondes (null si absente). */
export function traceAge(trace: Trace, now: Date): number | null {
  if (!trace.at) return null;
  const t = new Date(trace.at).getTime();
  return Number.isNaN(t) ? null : (now.getTime() - t) / 1000;
}

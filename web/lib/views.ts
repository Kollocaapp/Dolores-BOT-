// Fonctions de présentation pures : elles transforment les lignes de la base en valeurs
// affichées, sans rien inventer. Testées dans views.test.ts (cohérence avec le journal).

import type {
  Heartbeat,
  JournalKind,
  Portfolio,
  Position,
  Snapshot,
  SystemInfo,
} from "./types";

export type Tone = "ok" | "warn" | "alert" | "neutral";

// --- formats --------------------------------------------------------------------------

const euro = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatEuro(value: number | null | undefined): string {
  return value == null || !Number.isFinite(value) ? "—" : euro.format(value);
}

export function formatPct(value: number | null | undefined, signed = true): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const text = value.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${signed && value > 0 ? "+" : ""}${text} %`;
}

export function formatPrice(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return value.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatQuantity(value: number): string {
  return value.toLocaleString("fr-FR", { maximumFractionDigits: 8 });
}

/** Date et heure en UTC, toujours indiquée comme telle. */
export function formatUtc(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ` +
    `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`
  );
}

export function formatAge(seconds: number | null): string {
  if (seconds == null || !Number.isFinite(seconds)) return "—";
  if (seconds < 0) return "à l'instant";
  if (seconds < 90) return `il y a ${Math.round(seconds)} s`;
  if (seconds < 5400) return `il y a ${Math.round(seconds / 60)} min`;
  if (seconds < 172800) return `il y a ${Math.round(seconds / 3600)} h`;
  return `il y a ${Math.round(seconds / 86400)} j`;
}

export function ageSeconds(iso: string | null | undefined, now: Date): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : (now.getTime() - t) / 1000;
}

// --- portefeuilles ----------------------------------------------------------------------

/** Dernier instantané de chaque portefeuille (les lignes peuvent arriver dans n'importe quel ordre). */
export function latestSnapshots(rows: Snapshot[]): Map<string, Snapshot> {
  const latest = new Map<string, Snapshot>();
  for (const row of rows) {
    const current = latest.get(row.portfolio_id);
    if (!current || row.at > current.at) latest.set(row.portfolio_id, row);
  }
  return latest;
}

export type PortfolioSummary = {
  id: string;
  equity: number | null;
  cash: number;
  pnl: number | null;
  pnlPct: number | null;
  paused: boolean;
  pauseReason: string | null;
  asOf: string | null;
};

/** Valeur affichée = dernier instantané écrit par le moteur, sans recalcul. */
export function summarize(portfolio: Portfolio, snapshot: Snapshot | undefined): PortfolioSummary {
  const equity = snapshot ? snapshot.equity : null;
  const pnl = equity == null ? null : equity - portfolio.initial_capital;
  return {
    id: portfolio.id,
    equity,
    cash: portfolio.cash,
    pnl,
    pnlPct: pnl == null ? null : (pnl / portfolio.initial_capital) * 100,
    paused: portfolio.paused,
    pauseReason: portfolio.pause_reason,
    asOf: snapshot ? snapshot.at : null,
  };
}

export type OpenPositionView = {
  id: number;
  pair: string;
  quantity: number;
  entryPrice: number;
  stopPrice: number;
  price: number | null;
  value: number | null;
  unrealized: number | null;
};

/** Valeur latente au dernier cours connu, frais de sortie non déduits (indiqué à l'écran). */
export function openPositionView(position: Position, price: number | null): OpenPositionView {
  const value = price == null ? null : position.quantity * price;
  return {
    id: position.id,
    pair: position.pair,
    quantity: position.quantity,
    entryPrice: position.entry_price,
    stopPrice: position.stop_price,
    price,
    value,
    unrealized: value == null ? null : value - position.cost,
  };
}

// --- moteur et données ------------------------------------------------------------------

export type EngineStatus = { label: string; tone: Tone; age: number | null };

/** Cahier, section 11 : sans signal pendant 10 minutes, le moteur est considéré arrêté. */
export function engineStatus(heartbeat: Heartbeat | null, now: Date): EngineStatus {
  if (!heartbeat) return { label: "Jamais démarré", tone: "neutral", age: null };
  const age = ageSeconds(heartbeat.last_seen, now);
  if (age == null) return { label: "Inconnu", tone: "neutral", age };
  if (age > 600) return { label: "Arrêté (aucun signal depuis plus de 10 min)", tone: "alert", age };
  if (heartbeat.last_status !== "ok") return { label: "En erreur", tone: "alert", age };
  if (age > 120) return { label: "En retard", tone: "warn", age };
  return { label: "En marche", tone: "ok", age };
}

/** Cahier, section 3 : une donnée de plus de 60 s n'est jamais utilisée pour décider. */
export function priceFreshness(closeTimeIso: string | null, now: Date): { tone: Tone; age: number | null } {
  const age = ageSeconds(closeTimeIso, now);
  if (age == null) return { tone: "neutral", age };
  return { tone: age <= 60 ? "ok" : age <= 300 ? "warn" : "alert", age };
}

export function closeTime(openTimeIso: string, intervalSeconds: number): string {
  return new Date(new Date(openTimeIso).getTime() + intervalSeconds * 1000).toISOString();
}

// --- journal ------------------------------------------------------------------------------

export const JOURNAL_LABELS: Record<JournalKind, { label: string; tone: Tone }> = {
  decision: { label: "Décision", tone: "neutral" },
  fill: { label: "Exécution", tone: "ok" },
  stop: { label: "Stop-loss", tone: "warn" },
  skip: { label: "Annulation", tone: "neutral" },
  pause: { label: "Pause", tone: "alert" },
  start: { label: "Démarrage", tone: "neutral" },
  error: { label: "Erreur", tone: "alert" },
  veto: { label: "Refus du risque", tone: "warn" },
};

export const ORDER_LABELS = {
  side: { buy: "Achat", sell: "Vente" },
  status: { pending: "En attente", filled: "Exécuté", cancelled: "Annulé", rejected: "Refusé" },
  exit: { signal: "Signal", stop_loss: "Stop-loss" },
} as const;

// --- pilotage du moteur -----------------------------------------------------------------

export function engineState(rows: SystemInfo[]): { state: string; label: string; tone: Tone; reason: string | null } {
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  const state = byKey.get("engine.state") ?? "running";
  const reason = byKey.get("engine.state_reason") || null;
  if (state === "stopped") return { state, label: "Arrêt d'urgence", tone: "alert", reason };
  if (state === "paused") return { state, label: "En pause", tone: "warn", reason };
  return { state, label: "Actif", tone: "ok", reason };
}

export const COMMAND_LABELS: Record<string, string> = {
  pause_engine: "Pause du moteur",
  resume_engine: "Relance du moteur",
  emergency_stop: "Arrêt d'urgence",
  pause_portfolio: "Pause du portefeuille",
  resume_portfolio: "Reprise du portefeuille",
};

export const ALERT_TONES: Record<string, Tone> = { info: "neutral", warning: "warn", critical: "alert" };

// --- paramètres ---------------------------------------------------------------------------

const PARAMETER_LABELS: Array<[string, string, string]> = [
  ["param.pairs", "Paires suivies", ""],
  ["param.portfolios", "Portefeuilles", ""],
  ["param.capital", "Capital fictif par portefeuille", " €"],
  ["param.fee_pct", "Frais par ordre", " %"],
  ["param.slippage_pct", "Glissement", " %"],
  ["param.position_pct", "Taille maximale par position", " % de l'équité"],
  ["param.stop_loss_pct", "Stop-loss", " % sous le prix d'entrée"],
  ["param.daily_loss_pct", "Perte journalière avant pause", " %"],
  ["param.strategy", "Stratégie", ""],
  ["param.breakout", "Cassure (achat / vente)", " heures"],
  ["param.sma", "Moyennes mobiles (courte/longue)", " heures"],
  ["param.sma_trend", "Filtre de tendance (achat au-dessus de la moyenne)", " heures"],
  ["param.price_deviation_pct", "Écart toléré entre sources", " %"],
  ["param.iteration_seconds", "Intervalle entre deux itérations", " s"],
  ["engine.version", "Version du moteur", ""],
];

export function parameterRows(rows: SystemInfo[]): Array<{ label: string; value: string; updatedAt: string | null }> {
  const byKey = new Map(rows.map((r) => [r.key, r]));
  return PARAMETER_LABELS.map(([key, label, unit]) => {
    const row = byKey.get(key);
    return { label, value: row ? `${row.value}${unit}` : "non publié", updatedAt: row ? row.updated_at : null };
  });
}

// --- graphique ----------------------------------------------------------------------------

export type ChartPoint = { x: number; y: number };

/** Projette des clôtures sur une zone de dessin. Les points restent dans l'ordre du temps. */
export function chartPoints(values: number[], width: number, height: number, padding = 4): ChartPoint[] {
  if (values.length === 0) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = values.length > 1 ? (width - 2 * padding) / (values.length - 1) : 0;
  return values.map((v, i) => ({
    x: padding + i * step,
    y: padding + (1 - (v - min) / span) * (height - 2 * padding),
  }));
}

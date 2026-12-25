// Indicateurs de la salle de contrôle : fonctions pures, testées dans controlroom.test.ts.
// Tout vient des lignes de la base ; rien n'est inventé ni estimé.

import type { CyclePair } from "./trace";
import type { Order, Portfolio, Position, SystemInfo } from "./types";
import type { Tone } from "./views";

const num = (v: string | number | null | undefined): number | null => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

// --- écart entre les deux moyennes : « pourquoi le robot n'achète pas » -----------------------

export type CrossoverState = {
  spreadPct: number | null;
  side: "above" | "below" | "unknown";
  /** 0 = très loin d'un croisement, 1 = au bord du croisement. */
  closeness: number;
  headline: string;
  detail: string;
  tone: Tone;
};

/** Distance (en % de la moyenne longue) à partir de laquelle on considère être « loin ». */
export const FAR_SPREAD_PCT = 1;
/** En dessous de cet écart, la moyenne courte est « proche » de croiser la longue. */
export const NEAR_SPREAD_PCT = 0.15;

type StatePair = Pick<CyclePair, "fast_sma" | "slow_sma"> & Partial<Pick<CyclePair, "last_close" | "breakout_high" | "breakout_low">>;

/** Stratégie « cassure » : distance entre le cours et le plus haut à dépasser pour acheter. */
function breakoutState(close: number, high: number, low: number | null): CrossoverState {
  const spread = ((close - high) / high) * 100;
  const closeness = Math.max(0, Math.min(1, 1 - Math.abs(spread) / FAR_SPREAD_PCT));
  const fmt = (v: number) => `${v.toLocaleString("fr-FR", { maximumFractionDigits: 0 })}\u00a0€`;
  const exit = low == null ? "" : ` Vente sous ${fmt(low)}.`;
  if (spread > 0) {
    return { spreadPct: spread, side: "above", closeness, headline: "Cassure à la hausse", detail: `Le cours a dépassé son plus haut de 20 jours : le robot achète.${exit}`, tone: "ok" };
  }
  const near = -spread < 1;
  return {
    spreadPct: spread,
    side: "below",
    closeness,
    headline: near ? "Proche d'un achat" : "En attente d'un achat",
    detail: `Achat si une heure clôture au-dessus de ${fmt(high)} (plus haut de 20 jours).${exit}`,
    tone: near ? "warn" : "neutral",
  };
}

export function crossoverState(pair: StatePair | undefined): CrossoverState {
  const close = num(pair?.last_close);
  const high = num(pair?.breakout_high);
  if (close != null && high) return breakoutState(close, high, num(pair?.breakout_low));
  const fast = num(pair?.fast_sma);
  const slow = num(pair?.slow_sma);
  if (fast == null || slow == null || slow === 0) {
    return {
      spreadPct: null,
      side: "unknown",
      closeness: 0,
      headline: "Moyennes indisponibles",
      detail: "Pas assez d'historique pour calculer les moyennes de 20 et 50 heures.",
      tone: "neutral",
    };
  }
  const spread = ((fast - slow) / slow) * 100;
  const closeness = Math.max(0, Math.min(1, 1 - Math.abs(spread) / FAR_SPREAD_PCT));
  const near = Math.abs(spread) < NEAR_SPREAD_PCT;
  if (spread < 0) {
    return {
      spreadPct: spread,
      side: "below",
      closeness,
      headline: near ? "Proche d'un achat" : "En attente d'un achat",
      detail: near
        ? "La moyenne courte est juste sous la longue : si elle repasse au-dessus, le robot achète."
        : "La moyenne courte est sous la longue (tendance baissière) : le robot reste en liquide.",
      tone: near ? "warn" : "neutral",
    };
  }
  return {
    spreadPct: spread,
    side: "above",
    closeness,
    headline: near ? "Proche d'un repli" : "Tendance haussière",
    detail: near
      ? "La moyenne courte redescend vers la longue : si elle passe dessous, le robot vend."
      : "La moyenne courte est au-dessus de la longue : le robot achète si le cours est aussi au-dessus de sa moyenne 200 h, ou garde sa position.",
    tone: near ? "warn" : "ok",
  };
}

// --- perte du jour face à la limite ------------------------------------------------------------

export type DailyLoss = { lossPct: number; limitPct: number; used: number; tone: Tone; todayPct: number | null };

/** `limitPct` : perte journalière maximale avant pause (param.daily_loss_pct). */
export function dailyLoss(portfolio: Pick<Portfolio, "day_start_equity">, equity: number | null, limitPct: number): DailyLoss {
  const start = portfolio.day_start_equity;
  if (start == null || start <= 0 || equity == null) return { lossPct: 0, limitPct, used: 0, tone: "neutral", todayPct: null };
  const todayPct = ((equity - start) / start) * 100;
  const lossPct = Math.max(0, -todayPct);
  const used = limitPct > 0 ? Math.min(1, lossPct / limitPct) : 0;
  const tone: Tone = used >= 1 ? "alert" : used >= 0.6 ? "warn" : "ok";
  return { lossPct, limitPct, used, tone, todayPct };
}

// --- exposition ------------------------------------------------------------------------------------

export type Exposure = { count: number; value: number; pctOfEquity: number | null; unrealized: number };

export function exposure(positions: Position[], prices: Record<string, number | null>, equity: number | null): Exposure {
  let value = 0;
  let unrealized = 0;
  for (const p of positions) {
    const price = prices[p.pair];
    const v = price == null ? p.cost : p.quantity * price;
    value += v;
    unrealized += v - p.cost;
  }
  return { count: positions.length, value, pctOfEquity: equity && equity > 0 ? (value / equity) * 100 : null, unrealized };
}

// --- temps ---------------------------------------------------------------------------------------------

/** Secondes jusqu'à la prochaine heure pleine UTC : moment où les moyennes sont recalculées. */
export function secondsToNextHour(now: Date): number {
  const next = new Date(now);
  next.setUTCMinutes(0, 0, 0);
  next.setUTCHours(next.getUTCHours() + 1);
  return Math.max(0, Math.round((next.getTime() - now.getTime()) / 1000));
}

export function formatDuration(seconds: number | null): string {
  if (seconds == null || !Number.isFinite(seconds)) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")} min`;
  return `${m} min ${String(s).padStart(2, "0")} s`;
}

export function utcClock(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}:${pad(now.getUTCSeconds())}`;
}

// --- paramètres et ordres ----------------------------------------------------------------------------

export function paramNumber(info: SystemInfo[], key: string, fallback: number): number {
  const row = info.find((r) => r.key === key);
  const n = row ? num(row.value) : null;
  return n ?? fallback;
}

export function pendingOrders(orders: Order[]): Order[] {
  return orders.filter((o) => o.status === "pending").sort((a, b) => (a.execute_at < b.execute_at ? -1 : 1));
}

// --- phrase d'état -----------------------------------------------------------------------------------------

export type Headline = { text: string; tone: Tone };

/** Une phrase qui résume ce que fait le robot en ce moment, pour que tout se comprenne d'un coup d'œil. */
export function headline(input: {
  engineState: string;
  engineLabel: string;
  engineTone: Tone;
  heartbeatAge: number | null;
  openPositions: number;
  pendingOrders: number;
  pairs: string[];
  nextHourSeconds: number;
}): Headline {
  if (input.engineState === "stopped") return { text: "Arrêt d'urgence : plus aucun achat. Les ventes et les stop-loss restent actifs.", tone: "alert" };
  if (input.engineState === "paused") return { text: "Robot en pause : plus aucun achat, ventes et stop-loss maintenus. Une relance par un administrateur est nécessaire.", tone: "warn" };
  if (input.heartbeatAge == null || input.heartbeatAge > 600) return { text: "Le moteur ne donne plus de signe de vie : vérifie le serveur.", tone: "alert" };
  const where = input.openPositions > 0 ? `${input.openPositions} position(s) ouverte(s) surveillée(s)` : "aucune position ouverte";
  const orders = input.pendingOrders > 0 ? `, ${input.pendingOrders} ordre(s) en attente` : "";
  return {
    text: `Le robot surveille ${input.pairs.join(" et ")} : ${where}${orders}. Prochain contrôle des moyennes dans ${formatDuration(input.nextHourSeconds)}.`,
    tone: "ok",
  };
}

/** Moyenne mobile simple ; null tant qu'il n'y a pas assez de valeurs. */
export function sma(values: number[], n: number): (number | null)[] {
  let sum = 0;
  return values.map((v, i) => {
    sum += v;
    if (i >= n) sum -= values[i - n] ?? 0;
    return i >= n - 1 ? sum / n : null;
  });
}

/** Variation en % entre la première et la dernière valeur. */
export function changePct(values: number[]): number | null {
  const first = values[0];
  const last = values[values.length - 1];
  return first == null || last == null || first === 0 ? null : ((last - first) / first) * 100;
}

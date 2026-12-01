// Rapport des achats et des pauses : calculé uniquement à partir des positions et du journal du moteur.

import type { Alert, JournalEntry, Position } from "./types";

export type TradeRow = {
  id: number;
  pair: string;
  openedAt: string;
  closedAt: string | null;
  quantity: number;
  entryPrice: number;
  exitPrice: number | null;
  pnl: number | null;
  pnlPct: number | null;
  exitReason: "signal" | "stop_loss" | null;
  status: "open" | "closed";
  fees: number;
};

export type TradeReport = {
  closed: number;
  open: number;
  wins: number;
  losses: number;
  flat: number;
  winRatePct: number | null;
  totalPnl: number;
  grossWin: number;
  grossLoss: number;
  fees: number;
  stopLossExits: number;
  best: TradeRow | null;
  worst: TradeRow | null;
  rows: TradeRow[];
};

export function tradeRow(p: Position): TradeRow {
  const pnl = p.pnl;
  return {
    id: p.id,
    pair: p.pair,
    openedAt: p.opened_at,
    closedAt: p.closed_at,
    quantity: p.quantity,
    entryPrice: p.entry_price,
    exitPrice: p.exit_price,
    pnl,
    pnlPct: pnl == null || p.cost === 0 ? null : (pnl / p.cost) * 100,
    exitReason: p.exit_reason,
    status: p.status,
    fees: p.entry_fee + (p.exit_fee ?? 0),
  };
}

/** `since` : n'inclure que les positions ouvertes ou clôturées après cette date (ISO). */
export function tradeReport(positions: Position[], since?: string | null): TradeReport {
  const keep = (p: Position) => !since || (p.closed_at ?? p.opened_at) >= since;
  const rows = positions
    .filter(keep)
    .map(tradeRow)
    .sort((a, b) => ((b.closedAt ?? b.openedAt) > (a.closedAt ?? a.openedAt) ? 1 : -1));
  const closed = rows.filter((r) => r.status === "closed" && r.pnl != null);
  const wins = closed.filter((r) => (r.pnl ?? 0) > 0);
  const losses = closed.filter((r) => (r.pnl ?? 0) < 0);
  const byPnl = [...closed].sort((a, b) => (b.pnl ?? 0) - (a.pnl ?? 0));
  return {
    closed: closed.length,
    open: rows.filter((r) => r.status === "open").length,
    wins: wins.length,
    losses: losses.length,
    flat: closed.length - wins.length - losses.length,
    winRatePct: closed.length === 0 ? null : (wins.length / closed.length) * 100,
    totalPnl: closed.reduce((s, r) => s + (r.pnl ?? 0), 0),
    grossWin: wins.reduce((s, r) => s + (r.pnl ?? 0), 0),
    grossLoss: losses.reduce((s, r) => s + (r.pnl ?? 0), 0),
    fees: rows.reduce((s, r) => s + r.fees, 0),
    stopLossExits: closed.filter((r) => r.exitReason === "stop_loss").length,
    best: byPnl[0] ?? null,
    worst: byPnl.length > 0 ? (byPnl[byPnl.length - 1] ?? null) : null,
    rows,
  };
}

export type PauseRow = { key: string; at: string; scope: string; message: string; kind: "portefeuille" | "moteur" };

/** Pauses de portefeuille (journal) et pauses ou arrêts du moteur (alertes), du plus récent au plus ancien. */
export function pauseRows(journal: JournalEntry[], alerts: Alert[]): PauseRow[] {
  const fromJournal = journal
    .filter((e) => e.kind === "pause")
    .map<PauseRow>((e) => ({ key: `j${e.id}`, at: e.occurred_at, scope: e.portfolio_id ?? "—", message: e.message, kind: "portefeuille" }));
  const fromAlerts = alerts
    .filter((a) => /pause|arr[êe]t/i.test(a.message) && a.source !== "security")
    .map<PauseRow>((a) => ({ key: `a${a.id}`, at: a.occurred_at, scope: "moteur", message: a.message, kind: "moteur" }));
  return [...fromJournal, ...fromAlerts].sort((a, b) => (a.at < b.at ? 1 : -1));
}

export const PERIODS = [
  { label: "7 jours", days: 7 },
  { label: "30 jours", days: 30 },
  { label: "Tout", days: null },
] as const;

export function sinceDays(days: number | null, now: Date): string | null {
  return days == null ? null : new Date(now.getTime() - days * 86400_000).toISOString();
}

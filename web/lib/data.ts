// Lectures Supabase. Toutes passent par la RLS : sans 2FA validée, elles renvoient vide.

import { supabase } from "./supabase";
import type {
  AgentMessageRow,
  Alert,
  LabResult,
  AuditEntry,
  Command,
  CommandName,
  BacktestRun,
  Candle,
  Heartbeat,
  JournalEntry,
  Order,
  Portfolio,
  Position,
  Profile,
  QualityEvent,
  Snapshot,
  SystemInfo,
} from "./types";

async function rows<T>(query: PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw new Error(`Lecture impossible : ${error.message}`);
  return data ?? [];
}

export const PRICE_SOURCE = "coinbase";

export function fetchPortfolios(): Promise<Portfolio[]> {
  return rows<Portfolio>(supabase().from("portfolios").select("*").order("id"));
}

export function fetchRecentSnapshots(limit = 200): Promise<Snapshot[]> {
  return rows<Snapshot>(
    supabase().from("equity_snapshots").select("portfolio_id, at, cash, equity").order("at", { ascending: false }).limit(limit),
  );
}

export function fetchPositions(status: "open" | "closed", limit = 50): Promise<Position[]> {
  return rows<Position>(
    supabase().from("positions").select("*").eq("status", status).order("opened_at", { ascending: false }).limit(limit),
  );
}

export function fetchOrders(limit = 100): Promise<Order[]> {
  return rows<Order>(
    supabase()
      .from("orders")
      .select("order_key, portfolio_id, pair, side, decided_at, execute_at, status, reason, fill_price, fee, filled_at")
      .order("decided_at", { ascending: false })
      .limit(limit),
  );
}

export function fetchJournal(limit = 200, kinds?: string[]): Promise<JournalEntry[]> {
  let query = supabase().from("journal").select("id, occurred_at, portfolio_id, pair, kind, message");
  if (kinds && kinds.length) query = query.in("kind", kinds);
  return rows<JournalEntry>(query.order("occurred_at", { ascending: false }).limit(limit));
}

export function fetchQualityEvents(limit = 100): Promise<QualityEvent[]> {
  return rows<QualityEvent>(
    supabase().from("data_quality_events").select("*").order("occurred_at", { ascending: false }).limit(limit),
  );
}

export async function fetchHeartbeat(): Promise<Heartbeat | null> {
  const list = await rows<Heartbeat>(supabase().from("heartbeats").select("*").limit(1));
  return list[0] ?? null;
}

/** Dernières bougies d'une série, renvoyées dans l'ordre du temps. */
export async function fetchCandles(pair: string, intervalS: number, limit: number, source = PRICE_SOURCE): Promise<Candle[]> {
  const list = await rows<Candle>(
    supabase()
      .from("candles")
      .select("source, pair, interval_s, open_time, open, high, low, close")
      .eq("source", source)
      .eq("pair", pair)
      .eq("interval_s", intervalS)
      .order("open_time", { ascending: false })
      .limit(limit),
  );
  return list.reverse();
}

export async function fetchLatestBacktest(): Promise<BacktestRun | null> {
  const list = await rows<BacktestRun>(supabase().from("backtest_runs").select("*").order("id", { ascending: false }).limit(1));
  return list[0] ?? null;
}

export function fetchSystemInfo(): Promise<SystemInfo[]> {
  return rows<SystemInfo>(supabase().from("system_info").select("key, value, updated_at"));
}

export async function fetchOwnProfile(userId: string): Promise<Profile | null> {
  const list = await rows<Profile>(supabase().from("profiles").select("user_id, role, portfolio_id").eq("user_id", userId));
  return list[0] ?? null;
}

export function fetchCommands(limit = 20): Promise<Command[]> {
  return rows<Command>(supabase().from("commands").select("*").order("created_at", { ascending: false }).limit(limit));
}

export function fetchAlerts(limit = 30): Promise<Alert[]> {
  return rows<Alert>(supabase().from("alerts").select("*").order("occurred_at", { ascending: false }).limit(limit));
}

/** Demande une action au moteur. La base vérifie le rôle et la 2FA ; le moteur l'applique sous 5 s. */
export async function sendCommand(command: CommandName, portfolioId: string | null = null): Promise<void> {
  const { error } = await supabase().from("commands").insert({ command, portfolio_id: portfolioId });
  if (!error) return;
  if (error.code === "42501") throw new Error("Action non autorisée pour ton rôle.");
  throw new Error(`Commande refusée : ${error.message}`);
}

export function fetchAudit(limit = 50): Promise<AuditEntry[]> {
  return rows<AuditEntry>(supabase().from("audit_log").select("*").order("occurred_at", { ascending: false }).limit(limit));
}

/** Messages d'événements des agents (la trace d'animation « scan » et « cycle » est lue à part). */
export function fetchAgentMessages(limit = 150): Promise<AgentMessageRow[]> {
  return rows<AgentMessageRow>(
    supabase()
      .from("agent_messages")
      .select("id, occurred_at, agent, kind, portfolio_id, pair, payload")
      .not("kind", "in", "(scan,cycle)")
      .order("id", { ascending: false })
      .limit(limit),
  );
}

/** Dernière trace en direct du moteur : le dernier « scan » et le dernier « cycle ». */
export function fetchLiveTrace(): Promise<AgentMessageRow[]> {
  return rows<AgentMessageRow>(
    supabase()
      .from("agent_messages")
      .select("id, occurred_at, agent, kind, portfolio_id, pair, payload")
      .in("kind", ["scan", "cycle"])
      .order("id", { ascending: false })
      .limit(6),
  );
}

export function fetchLabResults(): Promise<LabResult[]> {
  return rows<LabResult>(supabase().from("lab_results").select("*").order("pair").order("score", { ascending: false }));
}

/** Équité de tous les portefeuilles sur une période, du plus ancien au plus récent. */
export async function fetchEquityHistory(limit = 600): Promise<Snapshot[]> {
  const list = await fetchRecentSnapshots(limit);
  return list.reverse();
}

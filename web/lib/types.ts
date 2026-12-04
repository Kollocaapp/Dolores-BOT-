// Lignes renvoyées par Supabase (PostgREST). Les montants arrivent en nombres JSON,
// les dates en chaînes ISO 8601 (UTC).

export type Portfolio = {
  id: string;
  initial_capital: number;
  cash: number;
  paused: boolean;
  pause_reason: string | null;
  day_start_date: string | null;
  day_start_equity: number | null;
};

export type Snapshot = {
  portfolio_id: string;
  at: string;
  cash: number;
  equity: number;
};

export type Position = {
  id: number;
  portfolio_id: string;
  pair: string;
  status: "open" | "closed";
  quantity: number;
  entry_price: number;
  cost: number;
  entry_fee: number;
  stop_price: number;
  opened_at: string;
  exit_price: number | null;
  exit_fee: number | null;
  exit_reason: "signal" | "stop_loss" | null;
  closed_at: string | null;
  pnl: number | null;
};

export type Order = {
  order_key: string;
  portfolio_id: string;
  pair: string;
  side: "buy" | "sell";
  decided_at: string;
  execute_at: string;
  status: "pending" | "filled" | "cancelled" | "rejected";
  reason: string;
  fill_price: number | null;
  fee: number | null;
  filled_at: string | null;
};

export type JournalKind = "decision" | "fill" | "stop" | "skip" | "pause" | "start" | "error" | "veto";

export type JournalEntry = {
  id: number;
  occurred_at: string;
  portfolio_id: string | null;
  pair: string | null;
  kind: JournalKind;
  message: string;
};

export type QualityEvent = {
  id: number;
  occurred_at: string;
  source: string | null;
  pair: string | null;
  kind: string;
  detail: Record<string, unknown>;
};

export type Heartbeat = {
  engine_id: string;
  last_seen: string;
  iterations: number;
  last_status: string;
  last_error: string | null;
};

export type Candle = {
  source: string;
  pair: string;
  interval_s: number;
  open_time: string;
  close: number;
  open?: number;
  high?: number;
  low?: number;
};

export type BacktestRun = {
  id: number;
  created_at: string;
  strategy: string;
  pair: string;
  period_start: string;
  period_end: string;
  candle_count: number;
  result: {
    strategy: { total_return_pct: string; max_drawdown_pct: string; trades: number };
    buy_and_hold: { total_return_pct: string; max_drawdown_pct: string };
    random: { return_pct_median: string; strategy_beats_pct: string };
    summary_fr: string;
  };
  result_hash: string;
};

export type Profile = {
  user_id: string;
  role: "admin" | "user" | "readonly";
  portfolio_id: string | null;
};

export type AuditEntry = {
  id: number;
  occurred_at: string;
  actor: string | null;
  action: string;
  target: string | null;
  detail: Record<string, unknown>;
};

export type SystemInfo = { key: string; value: string; updated_at: string };

export type CommandName =
  | "pause_engine"
  | "resume_engine"
  | "emergency_stop"
  | "pause_portfolio"
  | "resume_portfolio";

export type Command = {
  id: number;
  created_at: string;
  command: CommandName;
  portfolio_id: string | null;
  status: "pending" | "done" | "rejected";
  processed_at: string | null;
  result: string | null;
};

export type Alert = {
  id: number;
  occurred_at: string;
  level: "info" | "warning" | "critical";
  source: string;
  message: string;
};

export type AgentMessageRow = {
  id: number;
  occurred_at: string;
  agent: string;
  kind: string;
  portfolio_id: string | null;
  pair: string | null;
  payload: Record<string, unknown>;
};

export type LabResult = {
  pair: string;
  variant: string;
  label: string;
  family: "sma" | "breakout" | "rsi" | "macd" | "bollinger" | "momentum" | "reference";
  explanation: string;
  params: Record<string, unknown>;
  is_champion: boolean;
  computed_at: string;
  window_days: number;
  in_sample_pct: number | null;
  out_of_sample_pct: number | null;
  fold_pcts: number[];
  forward_pct: number | null;
  forward_days: number | null;
  drawdown_pct: number | null;
  trades: number;
  fees: number;
  win_rate_pct: number | null;
  score: number | null;
  curve: number[];
  random_beaten_pct: number | null;
  cost_stress_pct: number | null;
  regimes: { regime: "hausse" | "baisse" | "plat"; market_pct: number; strategy_pct: number }[];
};

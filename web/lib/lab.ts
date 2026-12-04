// Présentation du laboratoire : fonctions pures, testées dans lab.test.ts.

import type { AgentMessageRow, LabResult } from "./types";

export type Tone = "ok" | "warn" | "alert" | "neutral";

export const STRATEGY_FAMILIES = ["sma", "breakout", "rsi", "macd", "bollinger", "momentum"];

export function strategyRows(rows: LabResult[], pair: string): LabResult[] {
  return rows
    .filter((r) => r.pair === pair && r.family !== "reference")
    .sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity));
}

export function reference(rows: LabResult[], pair: string, variant: "buy_and_hold" | "random_median"): LabResult | undefined {
  return rows.find((r) => r.pair === pair && r.variant === variant);
}

/** Écart apprentissage − période jamais vue, en points de % par 30 jours. */
export function overfitGap(row: Pick<LabResult, "in_sample_pct" | "out_of_sample_pct">): number | null {
  if (row.in_sample_pct == null || row.out_of_sample_pct == null) return null;
  return row.in_sample_pct - row.out_of_sample_pct;
}

export function overfitLabel(gap: number | null): { label: string; tone: Tone } {
  if (gap == null) return { label: "Pas assez de données", tone: "neutral" };
  if (gap > 3) return { label: "Mémorise le passé", tone: "alert" };
  if (gap > 1) return { label: "Léger écart", tone: "warn" };
  return { label: "Stable", tone: "ok" };
}

/** Bat le hasard sur la période jamais vue ? */
export function beatsRandom(row: LabResult, random: LabResult | undefined): boolean | null {
  if (!random || row.out_of_sample_pct == null || random.out_of_sample_pct == null) return null;
  return row.out_of_sample_pct > random.out_of_sample_pct;
}

/** Heure du prochain cycle : le laboratoire tourne une fois par heure pleine. */
export function secondsToNextCycle(lastRunIso: string | null | undefined, now: Date): number | null {
  if (!lastRunIso) return null;
  const last = new Date(lastRunIso);
  if (Number.isNaN(last.getTime())) return null;
  const next = new Date(last);
  next.setUTCMinutes(0, 0, 0);
  next.setUTCHours(next.getUTCHours() + 1);
  return Math.max(0, Math.round((next.getTime() - now.getTime()) / 1000));
}

/** Lecture de la part du hasard battue (seuil de 90 %). */
export function significanceLabel(pct: number | null | undefined): { label: string; tone: Tone } {
  if (pct == null) return { label: "Non mesuré", tone: "neutral" };
  if (pct >= 90) return { label: `Bat ${Math.round(pct)} % du hasard`, tone: "ok" };
  if (pct >= 50) return { label: `Bat ${Math.round(pct)} % du hasard (insuffisant)`, tone: "warn" };
  return { label: `Bat ${Math.round(pct)} % du hasard`, tone: "alert" };
}

export function formatCountdown(seconds: number | null): string {
  if (seconds == null) return "—";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m} min ${String(s).padStart(2, "0")} s`;
}

export function signedPct(value: number | null | undefined, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${value > 0 ? "+" : ""}${value.toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits })} %`;
}

export function tonePct(value: number | null | undefined): Tone {
  if (value == null || value === 0) return "neutral";
  return value > 0 ? "ok" : "alert";
}

/** Messages plus récents que le dernier identifiant déjà vu (pour déclencher les animations). */
export function newMessages(messages: AgentMessageRow[], lastSeenId: number): AgentMessageRow[] {
  return messages.filter((m) => m.id > lastSeenId).sort((a, b) => a.id - b.id);
}

export type AgentActivity = { count24h: number; last: AgentMessageRow | null };

export function agentActivity(messages: AgentMessageRow[], now: Date): Map<string, AgentActivity> {
  const since = now.getTime() - 24 * 3600 * 1000;
  const map = new Map<string, AgentActivity>();
  for (const m of messages) {
    const entry = map.get(m.agent) ?? { count24h: 0, last: null };
    if (new Date(m.occurred_at).getTime() >= since) entry.count24h += 1;
    if (!entry.last || m.id > entry.last.id) entry.last = m;
    map.set(m.agent, entry);
  }
  return map;
}

/** Phrase lisible pour un message d'agent, sans rien inventer : champs textuels connus, sinon le type. */
export function describeMessage(m: AgentMessageRow, labels: Record<string, string>): string {
  const p = m.payload ?? {};
  for (const key of ["verdict_fr", "summary_fr", "reason", "explanation"]) {
    const v = p[key];
    if (typeof v === "string" && v) return v;
  }
  const base = labels[m.kind] ?? m.kind;
  return m.pair ? `${base} · ${m.pair}` : base;
}

import { describe, expect, it } from "vitest";
import { GLOSSARY, AGENTS, MESSAGE_LABELS } from "./explain";
import {
  agentActivity,
  beatsRandom,
  describeMessage,
  formatCountdown,
  newMessages,
  overfitGap,
  overfitLabel,
  secondsToNextCycle,
  signedPct,
  strategyRows,
} from "./lab";
import { changePct, parseTick, reconnectDelayMs, subscribeMessage } from "./ticker";
import type { AgentMessageRow, LabResult } from "./types";

const row = (over: Partial<LabResult>): LabResult => ({
  pair: "BTC/EUR",
  variant: "x",
  label: "X",
  family: "sma",
  explanation: "",
  params: {},
  is_champion: false,
  computed_at: "2026-12-01T10:00:00Z",
  window_days: 180,
  in_sample_pct: 1,
  out_of_sample_pct: 0.5,
  fold_pcts: [],
  forward_pct: null,
  forward_days: 0,
  drawdown_pct: 2,
  trades: 3,
  fees: 1,
  win_rate_pct: 50,
  score: 0,
  curve: [],
  random_beaten_pct: null,
  cost_stress_pct: null,
  regimes: [],
  ...over,
});

const msg = (id: number, agent: string, over: Partial<AgentMessageRow> = {}): AgentMessageRow => ({
  id,
  occurred_at: "2026-12-01T10:00:00Z",
  agent,
  kind: "signal",
  portfolio_id: null,
  pair: "BTC/EUR",
  payload: {},
  ...over,
});

describe("laboratoire", () => {
  it("classe par score et écarte les références", () => {
    const rows = [
      row({ variant: "a", score: 1 }),
      row({ variant: "b", score: 3 }),
      row({ variant: "buy_and_hold", family: "reference", score: 99 }),
      row({ variant: "c", pair: "ETH/EUR", score: 9 }),
    ];
    expect(strategyRows(rows, "BTC/EUR").map((r) => r.variant)).toEqual(["b", "a"]);
  });

  it("écart d'apprentissage : seuils et valeurs absentes", () => {
    expect(overfitGap(row({ in_sample_pct: 5, out_of_sample_pct: 1 }))).toBe(4);
    expect(overfitGap(row({ in_sample_pct: null }))).toBeNull();
    expect(overfitLabel(4).tone).toBe("alert");
    expect(overfitLabel(2).tone).toBe("warn");
    expect(overfitLabel(0.2).tone).toBe("ok");
    expect(overfitLabel(null).tone).toBe("neutral");
  });

  it("compare au hasard sans inventer", () => {
    const random = row({ variant: "random_median", family: "reference", out_of_sample_pct: -1 });
    expect(beatsRandom(row({ out_of_sample_pct: 0 }), random)).toBe(true);
    expect(beatsRandom(row({ out_of_sample_pct: -2 }), random)).toBe(false);
    expect(beatsRandom(row({ out_of_sample_pct: null }), random)).toBeNull();
    expect(beatsRandom(row({}), undefined)).toBeNull();
  });

  it("compte à rebours jusqu'à l'heure pleine suivante", () => {
    const now = new Date("2026-12-01T10:50:00Z");
    expect(secondsToNextCycle("2026-12-01T10:05:00Z", now)).toBe(600);
    expect(secondsToNextCycle("2026-12-01T08:05:00Z", now)).toBe(0);
    expect(secondsToNextCycle(null, now)).toBeNull();
    expect(formatCountdown(605)).toBe("10 min 05 s");
  });

  it("pourcentages signés", () => {
    expect(signedPct(1.234)).toMatch(/^\+1,23\s%$/);
    expect(signedPct(null)).toBe("—");
  });
});

describe("agents", () => {
  it("détecte uniquement les nouveaux messages, dans l'ordre", () => {
    const list = [msg(5, "risk"), msg(3, "market"), msg(4, "buy")];
    expect(newMessages(list, 3).map((m) => m.id)).toEqual([4, 5]);
    expect(newMessages(list, 5)).toEqual([]);
  });

  it("activité sur 24 h par agent", () => {
    const now = new Date("2026-12-01T12:00:00Z");
    const map = agentActivity(
      [msg(1, "market"), msg(2, "market", { occurred_at: "2026-11-29T10:00:00Z" }), msg(3, "risk")],
      now,
    );
    expect(map.get("market")?.count24h).toBe(1);
    expect(map.get("market")?.last?.id).toBe(2);
    expect(map.get("learning")).toBeUndefined();
  });

  it("décrit un message avec le texte du moteur, sinon son type", () => {
    expect(describeMessage(msg(1, "learning", { payload: { verdict_fr: "Rien à changer." } }), MESSAGE_LABELS)).toBe(
      "Rien à changer.",
    );
    expect(describeMessage(msg(1, "market", { kind: "signal" }), MESSAGE_LABELS)).toBe("Signal de marché · BTC/EUR");
  });

  it("chaque agent du moteur est expliqué", () => {
    for (const id of ["core", "market", "strategy", "risk", "buy", "sell", "portfolio", "learning"]) {
      expect(AGENTS[id]?.detail.length).toBeGreaterThan(20);
    }
    expect(GLOSSARY.promotion).toMatch(/humain/);
  });
});

describe("cours en direct", () => {
  const raw = JSON.stringify({ type: "ticker", product_id: "BTC-EUR", price: "65000.12", open_24h: "64000", time: "2026-12-01T10:00:00Z" });

  it("lit un cours valide", () => {
    const tick = parseTick(raw);
    expect(tick).toMatchObject({ product: "BTC-EUR", price: 65000.12, open24h: 64000 });
    expect(changePct(tick!)).toBeCloseTo(1.5627, 3);
  });

  it("ignore tout le reste, sans planter", () => {
    expect(parseTick("pas du json")).toBeNull();
    expect(parseTick(JSON.stringify({ type: "subscriptions" }))).toBeNull();
    expect(parseTick(JSON.stringify({ type: "ticker", product_id: "BTC-EUR", price: "-1" }))).toBeNull();
    expect(parseTick(JSON.stringify({ type: "ticker", product_id: "BTC-EUR", price: "abc" }))).toBeNull();
    expect(parseTick(null)).toBeNull();
  });

  it("abonnement et reconnexion bornée", () => {
    expect(JSON.parse(subscribeMessage())).toMatchObject({ type: "subscribe", channels: ["ticker"] });
    expect(reconnectDelayMs(0)).toBe(1000);
    expect(reconnectDelayMs(99)).toBe(30_000);
  });
});

describe("solidité face au hasard", () => {
  it("seuil de 90 % et absence de mesure", async () => {
    const { significanceLabel } = await import("./lab");
    expect(significanceLabel(95).tone).toBe("ok");
    expect(significanceLabel(70).tone).toBe("warn");
    expect(significanceLabel(10).tone).toBe("alert");
    expect(significanceLabel(null).label).toBe("Non mesuré");
  });
});

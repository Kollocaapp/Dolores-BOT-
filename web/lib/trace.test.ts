import { describe, expect, it } from "vitest";
import { latestTrace, phaseDetail, sourceSpread, sourceState, traceAge, type CyclePayload, type ScanPayload } from "./trace";
import type { AgentMessageRow } from "./types";

const scan: ScanPayload = {
  quotes: {
    "BTC/EUR": { coinbase: { price: "65210.5", age_s: 20 }, kraken: { price: "65208.0", age_s: 22 } },
    "ETH/EUR": { coinbase: { price: "1488.2", age_s: 20 } },
  },
  reference: { name: "coingecko", prices: { "BTC/EUR": "65200" } },
  failed_sources: ["kraken"],
  issues: { source_error: 1 },
};
const cycle: CyclePayload = {
  pairs: {
    "BTC/EUR": { signal: "buy", price: "65210.5", age_s: 20, explanation: "Croisement haussier.", fast_sma: "1", slow_sma: "2" },
    "ETH/EUR": { signal: "hold", price: "1488.2", age_s: 20, explanation: "Pas de signal.", fast_sma: null, slow_sma: null },
  },
  portfolios: { "utilisateur-1": { equity: "1003.2", cash: "800", open_positions: 1, paused: false } },
  counts: { fills: 1, stops: 0, decisions: 1, vetoes: 0, deferred: 0 },
  buying_allowed: true,
};
const msg = (id: number, kind: string, payload: unknown): AgentMessageRow => ({
  id,
  occurred_at: "2026-12-01T10:00:00Z",
  agent: kind === "scan" ? "market" : "core",
  kind,
  portfolio_id: null,
  pair: null,
  payload: payload as Record<string, unknown>,
});

describe("trace en direct", () => {
  it("retient le dernier scan et le dernier cycle", () => {
    const t = latestTrace([msg(1, "cycle", {}), msg(5, "cycle", cycle), msg(4, "scan", scan), msg(6, "fill", {})]);
    expect(t.cycleId).toBe(5);
    expect(t.cycle?.buying_allowed).toBe(true);
    expect(t.scan?.failed_sources).toEqual(["kraken"]);
    expect(latestTrace([])).toMatchObject({ scan: null, cycle: null, cycleId: null });
  });

  it("signale une source en panne ou trop ancienne, sans inventer de prix", () => {
    expect(sourceState(scan, "BTC/EUR", "coinbase")).toMatchObject({ ok: true, price: 65210.5 });
    expect(sourceState(scan, "BTC/EUR", "kraken")).toMatchObject({ ok: false, note: "ne répond pas" });
    expect(sourceState(scan, "ETH/EUR", "kraken")).toMatchObject({ ok: false, price: null });
    const old: ScanPayload = { ...scan, failed_sources: [], quotes: { "BTC/EUR": { coinbase: { price: "1", age_s: 400 } } } };
    expect(sourceState(old, "BTC/EUR", "coinbase")).toMatchObject({ ok: false, note: "données trop anciennes" });
    expect(sourceState(scan, "BTC/EUR", "coingecko")).toMatchObject({ price: 65200, note: "référence" });
    expect(sourceState(null, "BTC/EUR", "coinbase").price).toBeNull();
  });

  it("écart entre sources", () => {
    expect(sourceSpread(scan, "BTC/EUR")).toBeCloseTo(0.0038, 3);
    expect(sourceSpread(scan, "ETH/EUR")).toBeNull();
  });

  it("phrases construites sur les vraies valeurs", () => {
    const trace = { scan, cycle, cycleId: 5, at: "2026-12-01T10:00:00Z" };
    const pairs = ["BTC/EUR", "ETH/EUR"];
    expect(phaseDetail("market", trace, pairs)).toMatch(/Coinbase 65.210,50 € \(il y a 20 s\)/);
    expect(phaseDetail("market", trace, pairs)).toMatch(/Kraken/);
    expect(phaseDetail("strategy", trace, pairs)).toMatch(/Croisement haussier/);
    expect(phaseDetail("buy", trace, pairs)).toMatch(/signal d'achat/);
    expect(phaseDetail("risk", trace, pairs)).toMatch(/Achats autorisés · 1 approuvé/);
    expect(phaseDetail("portfolio", trace, pairs)).toMatch(/1 exécution/);
    expect(phaseDetail("market", { ...trace, scan: null }, pairs)).toBeNull();
    expect(phaseDetail("core", trace, pairs)).toBeNull();
  });

  it("âge de la trace", () => {
    const t = { scan: null, cycle: null, cycleId: 1, at: "2026-12-01T10:00:00Z" };
    expect(traceAge(t, new Date("2026-12-01T10:01:00Z"))).toBe(60);
    expect(traceAge({ ...t, at: null }, new Date())).toBeNull();
  });
});

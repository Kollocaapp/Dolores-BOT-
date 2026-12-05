import { describe, expect, it } from "vitest";
import { deskLine, fit, type DeskContext } from "./desk";
import type { CyclePayload, ScanPayload } from "./trace";

const cycle = (over: Partial<CyclePayload["pairs"]> = {}): CyclePayload => ({
  pairs: {
    "BTC/EUR": { signal: "hold", price: "55134.5", age_s: 3, explanation: "", fast_sma: "55134.5", slow_sma: "55110.3" },
    "ETH/EUR": { signal: "sell", price: "1538.2", age_s: 3, explanation: "", fast_sma: "1538.05", slow_sma: "1538.9" },
    ...over,
  },
  portfolios: {},
  counts: {},
  buying_allowed: true,
});
const scan: ScanPayload = {
  quotes: { "BTC/EUR": { coinbase: { price: "55134", age_s: 3 }, kraken: { price: "55130", age_s: 4 } } },
  reference: { name: "coingecko", prices: { "BTC/EUR": "55120" } },
  failed_sources: [],
  issues: {},
};
const ctx = (over: Partial<DeskContext> = {}): DeskContext => ({
  trace: { scan, cycle: cycle(), cycleId: 1, at: "2026-12-02T16:00:00Z" },
  pairs: ["BTC/EUR", "ETH/EUR"],
  lab: [],
  equity: 1000,
  openPositions: 0,
  pendingOrders: 0,
  lossPct: 0,
  lossLimitPct: 5,
  buyingAllowed: true,
  paused: false,
  ...over,
});

describe("une ligne par agent, tirée des vraies données", () => {
  it("marché : les cours", () => {
    expect(deskLine("market", ctx()).text).toMatch(/^BTC\s55\s135\s€ · ETH\s1\s538\s€$/);
  });
  it("stratégie : l'écart entre les moyennes", () => {
    expect(deskLine("strategy", ctx()).text).toMatch(/^écart BTC \+0,04\s% · ETH -0,06\s%$/);
  });
  it("achat : proche d'un croisement, ou rien", () => {
    // BTC : moyenne courte déjà au-dessus (+0,04 %) ; ETH : juste en dessous (-0,06 %) -> proche d'un achat.
    expect(deskLine("buy", ctx()).text).toBe("proche d'un achat · ETH");
    const away = { signal: "hold" as const, price: "1", age_s: 1, explanation: "", fast_sma: "90", slow_sma: "100" };
    const far = ctx({ trace: { scan, cycle: cycle({ "BTC/EUR": away, "ETH/EUR": away }), cycleId: 1, at: null } });
    expect(deskLine("buy", far).text).toBe("aucun achat : pas de croisement");
    const buy = ctx({ trace: { scan, cycle: cycle({ "BTC/EUR": { signal: "buy", price: "1", age_s: 1, explanation: "", fast_sma: "101", slow_sma: "100" } }), cycleId: 1, at: null } });
    expect(deskLine("buy", buy)).toMatchObject({ text: "signal d'achat BTC", tone: "ok" });
  });
  it("vente : signal sans position = rien à vendre", () => {
    expect(deskLine("sell", ctx()).text).toBe("signal de vente ETH · rien à vendre");
    expect(deskLine("sell", ctx({ openPositions: 1 })).tone).toBe("warn");
  });
  it("risque et portefeuille", () => {
    expect(deskLine("risk", ctx()).text).toBe("perte du jour · 0\u00a0/\u00a05\u00a0%");
    expect(deskLine("risk", ctx({ buyingAllowed: false })).tone).toBe("alert");
    expect(deskLine("portfolio", ctx()).text).toMatch(/^1\s000,00\s€ · 0 position\(s\)$/);
    expect(deskLine("portfolio", ctx({ paused: true })).tone).toBe("alert");
  });
  it("sources : en ligne ou en panne", () => {
    expect(deskLine("sources", ctx())).toMatchObject({ text: "3/3 en ligne", tone: "ok" });
    const down = ctx({ trace: { scan: { ...scan, failed_sources: ["kraken"] }, cycle: cycle(), cycleId: 1, at: null } });
    expect(deskLine("sources", down)).toMatchObject({ text: "2/3 en ligne", tone: "warn" });
  });
  it("sans trace : rien d'inventé", () => {
    const empty = ctx({ trace: { scan: null, cycle: null, cycleId: null, at: null } });
    expect(deskLine("market", empty).text).toBe("en attente des prix");
    expect(deskLine("sources", empty).text).toBe("en attente");
  });
  it("coupe proprement les textes trop longs", () => {
    expect(fit("abcdef", 10)).toBe("abcdef");
    expect(fit("abcdefghijkl", 6)).toBe("abcde…");
  });
});

describe("filtre de tendance", () => {
  it("la carte Achat dit que le filtre bloque", () => {
    const blocked = ctx({
      trace: {
        scan,
        cycle: cycle({ "BTC/EUR": { signal: "hold", price: "1", age_s: 1, explanation: "tendance haussière. Achat bloqué par le filtre : cours sous la moyenne 200 h.", fast_sma: "101", slow_sma: "100" } }),
        cycleId: 1,
        at: null,
      },
    });
    expect(deskLine("buy", blocked)).toMatchObject({ text: "filtre 200 h · BTC sous la moyenne", tone: "warn" });
  });
});

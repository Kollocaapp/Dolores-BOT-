import { describe, expect, it } from "vitest";
import {
  crossoverState,
  dailyLoss,
  exposure,
  formatDuration,
  headline,
  paramNumber,
  pendingOrders,
  secondsToNextHour,
  utcClock,
} from "./controlroom";
import type { Order, Position, SystemInfo } from "./types";

describe("écart entre les moyennes", () => {
  it("moyenne courte sous la longue : attend un achat, et le dit", () => {
    const s = crossoverState({ fast_sma: "99", slow_sma: "100" });
    expect(s.side).toBe("below");
    expect(s.spreadPct).toBeCloseTo(-1, 10);
    expect(s.headline).toBe("En attente d'un achat");
    expect(s.closeness).toBe(0);
  });

  it("proche du croisement : signalé", () => {
    const s = crossoverState({ fast_sma: "99.9", slow_sma: "100" });
    expect(s.headline).toBe("Proche d'un achat");
    expect(s.tone).toBe("warn");
    expect(s.closeness).toBeGreaterThan(0.8);
  });

  it("moyenne courte au-dessus : explique pourquoi il n'achète pas", () => {
    const s = crossoverState({ fast_sma: "101", slow_sma: "100" });
    expect(s.side).toBe("above");
    expect(s.headline).toBe("Tendance haussière");
    expect(s.detail).toMatch(/le robot achète, ou garde sa position/);
    expect(s.tone).toBe("ok");
  });

  it("données absentes : aucune valeur inventée", () => {
    expect(crossoverState(undefined).side).toBe("unknown");
    expect(crossoverState({ fast_sma: null, slow_sma: "100" }).spreadPct).toBeNull();
    expect(crossoverState({ fast_sma: "1", slow_sma: "0" }).side).toBe("unknown");
  });
});

describe("perte du jour", () => {
  it("part de la limite consommée, avec seuils", () => {
    expect(dailyLoss({ day_start_equity: 1000 }, 975, 5)).toMatchObject({ lossPct: 2.5, used: 0.5, tone: "ok" });
    expect(dailyLoss({ day_start_equity: 1000 }, 960, 5).tone).toBe("warn");
    expect(dailyLoss({ day_start_equity: 1000 }, 940, 5)).toMatchObject({ used: 1, tone: "alert" });
  });

  it("un gain ne consomme rien", () => {
    const d = dailyLoss({ day_start_equity: 1000 }, 1020, 5);
    expect(d.lossPct).toBe(0);
    expect(d.todayPct).toBeCloseTo(2, 10);
  });

  it("sans référence du jour : neutre", () => {
    expect(dailyLoss({ day_start_equity: null }, 1000, 5)).toMatchObject({ used: 0, tone: "neutral", todayPct: null });
  });
});

describe("exposition", () => {
  const pos = (over: Partial<Position>): Position => ({
    id: 1,
    portfolio_id: "p",
    pair: "BTC/EUR",
    status: "open",
    quantity: 2,
    entry_price: 100,
    cost: 200,
    entry_fee: 1,
    stop_price: 95,
    opened_at: "2026-12-01T10:00:00Z",
    exit_price: null,
    exit_fee: null,
    exit_reason: null,
    closed_at: null,
    pnl: null,
    ...over,
  });

  it("valeur au dernier cours, gain latent et part de l'équité", () => {
    const e = exposure([pos({})], { "BTC/EUR": 110 }, 1000);
    expect(e).toMatchObject({ count: 1, value: 220, unrealized: 20 });
    expect(e.pctOfEquity).toBeCloseTo(22, 10);
  });

  it("sans cours : valeur au prix payé, pas de gain inventé", () => {
    expect(exposure([pos({})], { "BTC/EUR": null }, 1000)).toMatchObject({ value: 200, unrealized: 0 });
    expect(exposure([], {}, 1000)).toMatchObject({ count: 0, value: 0 });
  });
});

describe("temps et paramètres", () => {
  it("prochaine heure pleine", () => {
    expect(secondsToNextHour(new Date("2026-12-02T10:50:00Z"))).toBe(600);
    expect(secondsToNextHour(new Date("2026-12-02T10:59:59Z"))).toBe(1);
  });

  it("formats", () => {
    expect(formatDuration(600)).toBe("10 min 00 s");
    expect(formatDuration(3725)).toBe("1 h 02 min");
    expect(formatDuration(null)).toBe("—");
    expect(utcClock(new Date("2026-12-02T09:05:07Z"))).toBe("09:05:07");
  });

  it("paramètre publié par le moteur, ou valeur par défaut", () => {
    const info: SystemInfo[] = [{ key: "param.daily_loss_pct", value: "5", updated_at: "x" }];
    expect(paramNumber(info, "param.daily_loss_pct", 9)).toBe(5);
    expect(paramNumber(info, "param.absent", 9)).toBe(9);
  });

  it("ordres en attente, du plus proche au plus lointain", () => {
    const o = (key: string, status: Order["status"], at: string): Order => ({
      order_key: key,
      portfolio_id: "p",
      pair: "BTC/EUR",
      side: "buy",
      decided_at: at,
      execute_at: at,
      status,
      reason: "",
      fill_price: null,
      fee: null,
      filled_at: null,
    });
    const list = pendingOrders([o("b", "pending", "2026-12-02T11:00:00Z"), o("c", "filled", "x"), o("a", "pending", "2026-12-02T10:00:00Z")]);
    expect(list.map((x) => x.order_key)).toEqual(["a", "b"]);
  });
});

describe("phrase d'état", () => {
  const base = { engineState: "running", engineLabel: "Actif", engineTone: "ok" as const, heartbeatAge: 5, openPositions: 0, pendingOrders: 0, pairs: ["BTC/EUR", "ETH/EUR"], nextHourSeconds: 600 };

  it("robot actif sans position", () => {
    const h = headline(base);
    expect(h.tone).toBe("ok");
    expect(h.text).toContain("aucune position ouverte");
    expect(h.text).toContain("10 min 00 s");
  });

  it("pause, arrêt et silence du moteur sont dits clairement", () => {
    expect(headline({ ...base, engineState: "paused" }).tone).toBe("warn");
    expect(headline({ ...base, engineState: "stopped" }).tone).toBe("alert");
    expect(headline({ ...base, heartbeatAge: 900 }).tone).toBe("alert");
    expect(headline({ ...base, heartbeatAge: null }).tone).toBe("alert");
  });

  it("positions et ordres en attente", () => {
    expect(headline({ ...base, openPositions: 2, pendingOrders: 1 }).text).toMatch(/2 position\(s\) ouverte\(s\) surveillée\(s\), 1 ordre\(s\) en attente/);
  });
});

describe("graphiques", () => {
  it("moyenne mobile simple", async () => {
    const { sma, changePct } = await import("./controlroom");
    expect(sma([1, 2, 3, 4], 2)).toEqual([null, 1.5, 2.5, 3.5]);
    expect(sma([5], 3)).toEqual([null]);
    expect(changePct([100, 110])).toBeCloseTo(10, 10);
    expect(changePct([])).toBeNull();
  });
});

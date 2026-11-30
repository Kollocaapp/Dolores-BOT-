import { describe, expect, it } from "vitest";
import type { Heartbeat, Portfolio, Position, Snapshot, SystemInfo } from "./types";
import {
  JOURNAL_LABELS,
  chartPoints,
  closeTime,
  engineStatus,
  formatAge,
  formatEuro,
  formatPct,
  formatUtc,
  engineState,
  latestSnapshots,
  openPositionView,
  parameterRows,
  priceFreshness,
  summarize,
} from "./views";

const NOW = new Date("2026-11-30T12:00:00Z");

const portfolio: Portfolio = {
  id: "utilisateur-1",
  initial_capital: 1000,
  cash: 800,
  paused: false,
  pause_reason: null,
  day_start_date: "2026-11-30",
  day_start_equity: 1000,
};

describe("cohérence avec les données du moteur", () => {
  it("affiche l'équité du dernier instantané, sans recalcul", () => {
    const rows: Snapshot[] = [
      { portfolio_id: "utilisateur-1", at: "2026-11-30T11:58:00Z", cash: 800, equity: 1012.34 },
      { portfolio_id: "utilisateur-1", at: "2026-11-30T11:59:00Z", cash: 800, equity: 1009.87 },
      { portfolio_id: "utilisateur-2", at: "2026-11-30T11:59:00Z", cash: 1000, equity: 1000 },
      { portfolio_id: "utilisateur-1", at: "2026-11-30T11:57:00Z", cash: 800, equity: 999 },
    ];
    const latest = latestSnapshots(rows);
    const summary = summarize(portfolio, latest.get("utilisateur-1"));
    expect(summary.equity).toBe(1009.87);
    expect(summary.asOf).toBe("2026-11-30T11:59:00Z");
    expect(summary.pnl).toBeCloseTo(9.87, 10);
    expect(summary.pnlPct).toBeCloseTo(0.987, 10);
    expect(summary.cash).toBe(800);
  });

  it("n'invente pas de valeur quand aucun instantané n'existe", () => {
    const summary = summarize(portfolio, undefined);
    expect(summary.equity).toBeNull();
    expect(summary.pnl).toBeNull();
    expect(formatEuro(summary.equity)).toBe("—");
  });

  it("valorise une position au dernier cours, avant frais de sortie", () => {
    const position: Position = {
      id: 1,
      portfolio_id: "utilisateur-1",
      pair: "BTC/EUR",
      status: "open",
      quantity: 2,
      entry_price: 100.1,
      cost: 200,
      entry_fee: 1.2,
      stop_price: 95.095,
      opened_at: "2026-11-30T10:00:00Z",
      exit_price: null,
      exit_fee: null,
      exit_reason: null,
      closed_at: null,
      pnl: null,
    };
    expect(openPositionView(position, 110)).toMatchObject({ value: 220, unrealized: 20 });
    expect(openPositionView(position, null)).toMatchObject({ value: null, unrealized: null });
  });

  it("chaque type de journal du moteur a un libellé", () => {
    const engineKinds = ["decision", "fill", "stop", "skip", "pause", "start", "error", "veto"] as const;
    for (const kind of engineKinds) expect(JOURNAL_LABELS[kind].label).toBeTruthy();
  });

  it("affiche les paramètres publiés tels quels et signale les absents", () => {
    const rows: SystemInfo[] = [
      { key: "param.capital", value: "1000", updated_at: "2026-11-30T10:00:00Z" },
      { key: "param.sma", value: "20/50", updated_at: "2026-11-30T10:00:00Z" },
    ];
    const table = parameterRows(rows);
    expect(table.find((r) => r.label.startsWith("Capital"))?.value).toBe("1000 €");
    expect(table.find((r) => r.label.startsWith("Moyennes"))?.value).toBe("20/50 heures");
    expect(table.find((r) => r.label.startsWith("Frais"))?.value).toBe("non publié");
  });
});

describe("seuils du cahier", () => {
  const beat = (secondsAgo: number, status = "ok"): Heartbeat => ({
    engine_id: "nexus-engine",
    last_seen: new Date(NOW.getTime() - secondsAgo * 1000).toISOString(),
    iterations: 10,
    last_status: status,
    last_error: null,
  });

  it("moteur arrêté après 10 minutes sans signal", () => {
    expect(engineStatus(beat(30), NOW).tone).toBe("ok");
    expect(engineStatus(beat(300), NOW).tone).toBe("warn");
    expect(engineStatus(beat(601), NOW).tone).toBe("alert");
    expect(engineStatus(beat(30, "erreur"), NOW).tone).toBe("alert");
    expect(engineStatus(null, NOW).tone).toBe("neutral");
  });

  it("donnée de plus de 60 secondes signalée", () => {
    const at = (s: number) => new Date(NOW.getTime() - s * 1000).toISOString();
    expect(priceFreshness(at(60), NOW).tone).toBe("ok");
    expect(priceFreshness(at(61), NOW).tone).toBe("warn");
    expect(priceFreshness(at(301), NOW).tone).toBe("alert");
    expect(priceFreshness(null, NOW).tone).toBe("neutral");
  });

  it("heure de clôture d'une bougie", () => {
    expect(closeTime("2026-11-30T11:58:00.000Z", 60)).toBe("2026-11-30T11:59:00.000Z");
  });
});

describe("pilotage", () => {
  it("état du moteur lu tel que publié par le moteur", () => {
    const at = "2026-11-30T10:00:00Z";
    expect(engineState([]).state).toBe("running");
    const stopped = engineState([
      { key: "engine.state", value: "stopped", updated_at: at },
      { key: "engine.state_reason", value: "arrêt d'urgence demandé", updated_at: at },
    ]);
    expect(stopped).toMatchObject({ label: "Arrêt d'urgence", tone: "alert", reason: "arrêt d'urgence demandé" });
    expect(engineState([{ key: "engine.state", value: "paused", updated_at: at }]).tone).toBe("warn");
  });
});

describe("formats", () => {
  it("dates toujours en UTC et explicites", () => {
    expect(formatUtc("2026-11-30T09:05:00Z")).toBe("30/11/2026 09:05 UTC");
    expect(formatUtc(null)).toBe("—");
  });

  it("pourcentages signés et âges lisibles", () => {
    expect(formatPct(1.5)).toMatch(/^\+1,50\s%$/);
    expect(formatPct(-2)).toMatch(/^-2,00\s%$/);
    expect(formatAge(30)).toBe("il y a 30 s");
    expect(formatAge(600)).toBe("il y a 10 min");
  });

  it("graphique : points dans la zone et dans l'ordre du temps", () => {
    const points = chartPoints([10, 20, 15], 100, 50, 0);
    expect(points.map((p) => p.x)).toEqual([0, 50, 100]);
    expect(points[1]?.y).toBe(0); // maximum en haut
    expect(points[0]?.y).toBe(50); // minimum en bas
    expect(chartPoints([], 100, 50)).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { pauseRows, sinceDays, tradeReport } from "./report";
import type { Alert, JournalEntry, Position } from "./types";

const pos = (id: number, over: Partial<Position>): Position => ({
  id,
  portfolio_id: "utilisateur-1",
  pair: "BTC/EUR",
  status: "closed",
  quantity: 0.002,
  entry_price: 50000,
  cost: 100,
  entry_fee: 0.6,
  stop_price: 47500,
  opened_at: "2026-11-30T10:00:00Z",
  exit_price: 51000,
  exit_fee: 0.6,
  exit_reason: "signal",
  closed_at: "2026-11-30T14:00:00Z",
  pnl: 0.8,
  ...over,
});

describe("rapport des achats", () => {
  const positions = [
    pos(1, { pnl: 5, closed_at: "2026-11-30T12:00:00Z" }),
    pos(2, { pnl: -3, exit_reason: "stop_loss", closed_at: "2026-11-30T13:00:00Z" }),
    pos(3, { pnl: -1, closed_at: "2026-11-30T14:00:00Z" }),
    pos(4, { status: "open", pnl: null, exit_price: null, exit_fee: null, closed_at: null, exit_reason: null }),
  ];

  it("compte gagnants, perdants et résultat total sans rien recalculer", () => {
    const r = tradeReport(positions);
    expect(r).toMatchObject({ closed: 3, open: 1, wins: 1, losses: 2, flat: 0, stopLossExits: 1 });
    expect(r.totalPnl).toBeCloseTo(1, 10);
    expect(r.grossWin).toBe(5);
    expect(r.grossLoss).toBe(-4);
    expect(r.winRatePct).toBeCloseTo(33.33, 1);
    expect(r.best?.id).toBe(1);
    expect(r.worst?.id).toBe(2);
    expect(r.fees).toBeCloseTo(3 * 1.2 + 0.6, 10); // 3 clôturées (1,2 chacune) + 1 ouverte (0,6)
  });

  it("rapport vide : aucune valeur inventée", () => {
    const r = tradeReport([]);
    expect(r).toMatchObject({ closed: 0, winRatePct: null, best: null, worst: null, totalPnl: 0 });
  });

  it("filtre par période", () => {
    const now = new Date("2026-12-01T00:00:00Z");
    expect(tradeReport(positions, sinceDays(7, now)).closed).toBe(3);
    expect(tradeReport(positions, "2026-11-30T13:30:00Z").closed).toBe(1);
    expect(sinceDays(null, now)).toBeNull();
  });
});

describe("pauses", () => {
  it("réunit pauses de portefeuille et pauses du moteur, récentes d'abord", () => {
    const journal: JournalEntry[] = [
      { id: 1, occurred_at: "2026-11-30T10:00:00Z", portfolio_id: "utilisateur-1", pair: null, kind: "pause", message: "perte journalière" },
      { id: 2, occurred_at: "2026-11-30T11:00:00Z", portfolio_id: "utilisateur-1", pair: null, kind: "fill", message: "achat" },
    ];
    const alerts: Alert[] = [
      { id: 7, occurred_at: "2026-11-30T12:00:00Z", level: "critical", source: "system", message: "Moteur mis en pause : sources incohérentes" },
      { id: 8, occurred_at: "2026-11-30T13:00:00Z", level: "info", source: "security", message: "Changement de rôle" },
      { id: 9, occurred_at: "2026-11-30T09:00:00Z", level: "info", source: "system", message: "Données fraîches" },
    ];
    const rows = pauseRows(journal, alerts);
    expect(rows.map((r) => r.key)).toEqual(["a7", "j1"]);
    expect(rows[0]).toMatchObject({ kind: "moteur", scope: "moteur" });
  });
});

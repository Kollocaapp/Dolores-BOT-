import { describe, expect, it } from "vitest";
import { CYCLE_MS, PHASES, STEPS, activeNodes, curvePoint, ease, liveMode, packetsAt, phaseAt } from "./cycle";

describe("chorégraphie du cycle", () => {
  it("suit l'ordre réel de la chaîne : rien n'atteint le Portefeuille sans passer par le Risque", () => {
    const toPortfolio = STEPS.filter((s) => s.to === "portfolio");
    expect(toPortfolio.every((s) => s.from === "risk")).toBe(true);
    const intoRisk = Math.max(...STEPS.filter((s) => s.to === "risk").map((s) => s.start + s.duration));
    expect(Math.min(...toPortfolio.map((s) => s.start))).toBeGreaterThanOrEqual(intoRisk);
  });

  it("le Marché va chercher les prix aux trois sources puis revient", () => {
    const out = STEPS.filter((s) => s.from === "market" && s.to !== "core").map((s) => s.to);
    const back = STEPS.filter((s) => s.to === "market" && s.from !== "core").map((s) => s.from);
    expect(out.sort()).toEqual(["coinbase", "coingecko", "kraken"]);
    expect(back.sort()).toEqual(out.sort());
  });

  it("paquets bornés et progression entre 0 et 1", () => {
    expect(packetsAt(-1)).toEqual([]);
    expect(packetsAt(CYCLE_MS + 1)).toEqual([]);
    for (let t = 0; t <= CYCLE_MS; t += 100) {
      for (const p of packetsAt(t)) {
        expect(p.progress).toBeGreaterThanOrEqual(0);
        expect(p.progress).toBeLessThanOrEqual(1);
      }
    }
    expect(packetsAt(1500).some((p) => p.from === "market")).toBe(true);
  });

  it("chaque instant du cycle a une explication", () => {
    for (let t = 0; t < CYCLE_MS; t += 50) expect(phaseAt(t)?.text).toBeTruthy();
    expect(PHASES[0]?.start).toBe(0);
    expect(phaseAt(2000)?.agent).toBe("market");
    expect(activeNodes(1200).has("market")).toBe(true);
  });

  it("courbes et interpolation", () => {
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(2)).toBe(1);
    expect(curvePoint({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 10 }, 0.5)).toEqual({ x: 5, y: 5 });
  });

  it("le direct n'est affiché que si le moteur vit vraiment", () => {
    const now = new Date("2026-12-01T12:00:00Z");
    expect(liveMode("2026-12-01T11:59:30Z", "running", now)).toBe("direct");
    expect(liveMode("2026-12-01T11:50:00Z", "running", now)).toBe("apercu");
    expect(liveMode("2026-12-01T11:59:30Z", "paused", now)).toBe("apercu");
    expect(liveMode(null, "running", now)).toBe("apercu");
  });
});

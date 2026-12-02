import { describe, expect, it } from "vitest";
import { MIN_VISIBLE, clampView, indexAt, initialView, panView, visibleRange, zoomView } from "./chartView";

describe("graphique déplaçable", () => {
  it("vue de départ : les 48 dernières bougies", () => {
    expect(initialView(300)).toEqual({ end: 300, count: 48 });
    expect(initialView(20)).toEqual({ end: 20, count: 20 });
    expect(initialView(0)).toEqual({ end: 0, count: 0 });
  });

  it("glisser vers le passé, sans sortir de l'historique", () => {
    const v = initialView(300);
    expect(panView(v, 30, 300)).toEqual({ end: 270, count: 48 });
    expect(panView(v, 1000, 300)).toEqual({ end: 48, count: 48 }); // butée au début
    expect(panView(v, -50, 300)).toEqual({ end: 300, count: 48 }); // butée au présent
  });

  it("zoom autour du point visé, borné", () => {
    const v = { end: 300, count: 100 };
    const z = zoomView(v, 2, 1, 300); // zoom sur le bord droit : le présent reste visible
    expect(z).toEqual({ end: 300, count: 50 });
    const mid = zoomView(v, 2, 0.5, 300); // zoom au centre : le centre reste au centre
    expect(visibleRange(mid)).toEqual([225, 275]);
    expect(zoomView(v, 100, 0.5, 300).count).toBe(MIN_VISIBLE);
    expect(zoomView(v, 0.01, 0.5, 300)).toEqual({ end: 300, count: 300 });
  });

  it("bougie sous le curseur", () => {
    const v = { end: 100, count: 10 };
    expect(indexAt(v, 0)).toBe(90);
    expect(indexAt(v, 0.55)).toBe(95);
    expect(indexAt(v, 1)).toBe(99);
    expect(clampView({ end: 5, count: 50 }, 30)).toEqual({ end: 30, count: 30 });
  });
});

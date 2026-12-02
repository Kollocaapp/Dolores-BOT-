// Fenêtre visible d'un graphique déplaçable et zoomable. Fonctions pures (chartView.test.ts).

/** `end` : index (exclu) de la dernière bougie visible ; `count` : nombre de bougies visibles. */
export type ChartView = { end: number; count: number };

export const MIN_VISIBLE = 12;

export function initialView(total: number, count = 48): ChartView {
  return clampView({ end: total, count }, total);
}

export function clampView(v: ChartView, total: number): ChartView {
  if (total <= 0) return { end: 0, count: 0 };
  const count = Math.round(Math.min(total, Math.max(Math.min(MIN_VISIBLE, total), v.count)));
  const end = Math.round(Math.min(total, Math.max(count, v.end)));
  return { end, count };
}

/** Décale la fenêtre de `delta` bougies (positif : vers le passé, comme un glisser vers la droite). */
export function panView(v: ChartView, delta: number, total: number): ChartView {
  return clampView({ end: v.end - delta, count: v.count }, total);
}

/**
 * Zoom autour d'un point : `factor` > 1 rapproche (moins de bougies), < 1 éloigne.
 * `anchor` : position du point fixe dans la fenêtre, de 0 (gauche) à 1 (droite).
 */
export function zoomView(v: ChartView, factor: number, anchor: number, total: number): ChartView {
  const a = Math.min(1, Math.max(0, anchor));
  const start = v.end - v.count;
  const pivot = start + a * v.count;
  const count = v.count / factor;
  const newStart = pivot - a * count;
  return clampView({ end: newStart + count, count }, total);
}

export function visibleRange(v: ChartView): [number, number] {
  return [v.end - v.count, v.end];
}

/** Index de la bougie sous la position `ratio` (0 à 1) de la largeur du graphique. */
export function indexAt(v: ChartView, ratio: number): number {
  const [start] = visibleRange(v);
  return Math.min(v.end - 1, Math.max(start, start + Math.floor(Math.min(0.9999, Math.max(0, ratio)) * v.count)));
}

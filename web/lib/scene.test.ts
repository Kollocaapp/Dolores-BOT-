import { describe, expect, it } from "vitest";
import { STEPS } from "./cycle";
import type { DeskContext } from "./desk";
import {
  CARDS,
  LEFT,
  RIGHT,
  STAGES,
  anchor,
  cardStyle,
  countdownRadius,
  cycleSummary,
  layoutFor,
  linkStart,
  narrationFor,
  packetColor,
  route,
  sceneFor,
  stars,
  type Box,
} from "./scene";

const SCENES = [sceneFor("ring"), sceneFor("stack")];

const overlap = (a: Box, b: Box, gap: number) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/** Distance entre un point et un rectangle (0 si le point est dedans). */
const distance = (p: { x: number; y: number }, b: Box) => {
  const dx = Math.max(b.x - p.x, 0, p.x - (b.x + b.w));
  const dy = Math.max(b.y - p.y, 0, p.y - (b.y + b.h));
  return Math.hypot(dx, dy);
};

const numbers = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

describe("disposition de la scène", () => {
  it("choisit la pile sur téléphone, l'anneau ailleurs (et tant que la largeur est inconnue)", () => {
    expect(layoutFor(0)).toBe("ring");
    expect(layoutFor(390)).toBe("stack");
    expect(layoutFor(639)).toBe("stack");
    expect(layoutFor(640)).toBe("ring");
    expect(layoutFor(1440)).toBe("ring");
  });

  for (const s of SCENES) {
    describe(s.kind, () => {
      it("huit cartes dans le cadre, sans chevauchement, à l'écart du cœur", () => {
        expect(Object.keys(s.boxes).sort()).toEqual([...CARDS].sort());
        const boxes = CARDS.map((c) => s.boxes[c]);
        for (const b of boxes) {
          expect(b.x).toBeGreaterThanOrEqual(8);
          expect(b.y).toBeGreaterThanOrEqual(8);
          expect(b.x + b.w).toBeLessThanOrEqual(s.W - 8);
          expect(b.y + b.h).toBeLessThanOrEqual(s.H - 8);
          expect(distance(s.core, b)).toBeGreaterThan(countdownRadius(s.R) + 4);
        }
        boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(overlap(a, b, 8)).toBe(false)));
      });

      it("observer à gauche, agir à droite, en miroir", () => {
        for (const c of LEFT) expect(s.boxes[c].side).toBe("left");
        for (const c of RIGHT) expect(s.boxes[c].side).toBe("right");
        LEFT.forEach((c, i) => {
          const l = s.boxes[c];
          const r = s.boxes[RIGHT[i]!];
          expect(r.y).toBe(l.y);
          expect(r.x + r.w).toBeCloseTo(s.W - l.x, 1);
        });
      });

      it("chaque liaison part du bord du cœur et arrive au bord intérieur de sa carte", () => {
        for (const c of CARDS) {
          const n = numbers(s.links[c]);
          const start = { x: n[0]!, y: n[1]! };
          const end = { x: n[n.length - 2]!, y: n[n.length - 1]! };
          expect(s.ends[c]).toEqual({ from: start, to: end });
          expect(Math.hypot(start.x - s.core.x, start.y - s.core.y)).toBeCloseTo(linkStart(s.R), 0);
          const a = anchor(s.boxes[c]);
          expect(end.x).toBeCloseTo(a.x, 1);
          expect(end.y).toBeCloseTo(a.y, 1);
        }
      });
    });
  }

  it("positions des cartes en pourcentages de la scène", () => {
    expect(cardStyle({ x: 250, y: 105, w: 250, h: 42, side: "left" }, { W: 1000, H: 420 })).toEqual({ left: "25%", top: "25%", width: "25%", height: "10%" });
  });
});

describe("trajets des paquets", () => {
  it("d'une carte à l'autre en passant par le cœur ; le cœur n'a pas de liaison", () => {
    expect(route("market", "coinbase")).toEqual([
      { card: "market", toCore: true },
      { card: "sources", toCore: false },
    ]);
    expect(route("core", "market")).toEqual([{ card: "market", toCore: false }]);
    expect(route("portfolio", "core")).toEqual([{ card: "portfolio", toCore: true }]);
  });

  it("chaque étape du cycle a un trajet et une couleur d'agent", () => {
    for (const s of STEPS) {
      expect(route(s.from, s.to).length).toBeGreaterThan(0);
      expect(packetColor(s.from, s.to)).not.toBe("core");
    }
    expect(packetColor("core", "buy")).toBe("buy");
    expect(packetColor("kraken", "market")).toBe("sources");
  });
});

const ctx = (counts: Record<string, number> | null): DeskContext => ({
  trace: {
    scan: null,
    cycle: counts
      ? {
          pairs: { "BTC/EUR": { signal: "sell", price: "39780", age_s: 3, explanation: "", fast_sma: "41367", slow_sma: "45323" } },
          portfolios: {},
          counts,
          buying_allowed: true,
        }
      : null,
    cycleId: 1,
    at: null,
  },
  pairs: ["BTC/EUR"],
  lab: [],
  equity: 1000,
  openPositions: 0,
  pendingOrders: 0,
  lossPct: 0,
  lossLimitPct: 5,
  buyingAllowed: true,
  paused: false,
});

describe("console du cycle", () => {
  it("six étapes, dans l'ordre des phases", () => {
    expect(STAGES.map((s) => s.phase)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("raconte les vraies données de chaque phase", () => {
    expect(narrationFor(0, ctx({}), 1560).text).toContain("n° 1 560");
    expect(narrationFor(1, ctx({}), null).text).toMatch(/^BTC\s39\s780\s€/);
    expect(narrationFor(2, ctx({}), null).text).toContain("écart BTC");
    expect(narrationFor(4, ctx({}), null).text).toContain("perte du jour");
    expect(narrationFor(6, ctx({ decisions: 2, fills: 1, vetoes: 1, errors: 0 }), null).text).toBe(
      "cycle terminé · 2 décision(s) · 1 ordre(s) exécuté(s) · 1 refus · 0 erreur(s)",
    );
    expect(cycleSummary(ctx(null))).toBe("cycle terminé");
  });
});

describe("fond étoilé", () => {
  it("identique d'un rendu à l'autre (pas d'écart entre serveur et client), dans le cadre", () => {
    const a = stars(30, 1000, 420);
    expect(stars(30, 1000, 420)).toEqual(a);
    expect(a.every((p) => p.x >= 0 && p.x <= 1000 && p.y >= 0 && p.y <= 420 && p.r > 0)).toBe(true);
    expect(new Set(a.map((p) => p.x)).size).toBeGreaterThan(25);
  });
});

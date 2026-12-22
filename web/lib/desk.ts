// Une ligne d'état par agent : ce qu'il fait en ce moment, en quelques mots, à partir des vraies
// données. Fonctions pures, testées dans desk.test.ts. Espaces insécables avant % et € : une ligne
// coupée sur une carte étroite ne laisse jamais une unité seule.

import { crossoverState } from "./controlroom";
import type { Trace } from "./trace";
import { sourceState } from "./trace";
import type { LabResult } from "./types";

export type DeskContext = {
  trace: Trace;
  pairs: string[];
  lab: LabResult[];
  equity: number | null;
  openPositions: number;
  pendingOrders: number;
  lossPct: number;
  lossLimitPct: number;
  buyingAllowed: boolean;
  paused: boolean;
};

const euro0 = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: 0 });
const euro2 = (v: number) => v.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (v: number, d = 2) => `${v > 0 ? "+" : ""}${v.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d })}\u00a0%`;
const short = (pair: string) => pair.split("/")[0] ?? pair;

export type DeskLine = { text: string; tone: "ok" | "warn" | "alert" | "neutral" };

export function deskLine(agent: string, ctx: DeskContext): DeskLine {
  const cycle = ctx.trace.cycle;
  const scan = ctx.trace.scan;
  switch (agent) {
    case "market": {
      const prices = ctx.pairs
        .map((p) => {
          const price = Number(cycle?.pairs[p]?.price ?? NaN);
          return Number.isFinite(price) ? `${short(p)}\u00a0${euro0(price)}\u00a0€` : null;
        })
        .filter(Boolean);
      return prices.length ? { text: prices.join(" · "), tone: "neutral" } : { text: "en attente des prix", tone: "neutral" };
    }
    case "strategy": {
      const parts = ctx.pairs.map((p) => {
        const s = crossoverState(cycle?.pairs[p]);
        return s.spreadPct == null ? `${short(p)} —` : `${short(p)} ${pct(s.spreadPct)}`;
      });
      const breakout = ctx.pairs.some((p) => cycle?.pairs[p]?.breakout_high);
      return { text: `${breakout ? "distance à l'achat" : "écart"} ${parts.join(" · ")}`, tone: "neutral" };
    }
    case "buy": {
      const buying = ctx.pairs.filter((p) => cycle?.pairs[p]?.signal === "buy");
      if (buying.length) return { text: `signal d'achat ${buying.map(short).join(", ")}`, tone: "ok" };
      const filtered = ctx.pairs.filter((p) => (cycle?.pairs[p]?.explanation ?? "").includes("bloqué par le filtre"));
      if (filtered.length) return { text: `filtre 200 h · ${filtered.map(short).join(", ")} sous la moyenne`, tone: "warn" };
      const near = ctx.pairs.filter((p) => crossoverState(cycle?.pairs[p]).headline === "Proche d'un achat");
      if (near.length) return { text: `proche d'un achat · ${near.map(short).join(", ")}`, tone: "warn" };
      const cut = ctx.pairs.some((p) => cycle?.pairs[p]?.breakout_high);
      return { text: `aucun achat : pas de ${cut ? "cassure" : "croisement"}`, tone: "neutral" };
    }
    case "sell": {
      const selling = ctx.pairs.filter((p) => cycle?.pairs[p]?.signal === "sell");
      if (ctx.openPositions === 0) return { text: selling.length ? `signal de vente ${selling.map(short).join(", ")} · rien à vendre` : "rien à vendre", tone: "neutral" };
      return { text: `${ctx.openPositions} position(s) surveillée(s)`, tone: selling.length ? "warn" : "neutral" };
    }
    case "risk": {
      if (!ctx.buyingAllowed) return { text: "achats suspendus", tone: "alert" };
      return { text: `perte du jour · ${ctx.lossPct.toLocaleString("fr-FR", { maximumFractionDigits: 2 })}\u00a0/\u00a0${ctx.lossLimitPct}\u00a0%`, tone: ctx.lossPct >= ctx.lossLimitPct * 0.6 ? "warn" : "ok" };
    }
    case "portfolio": {
      if (ctx.paused) return { text: "en pause", tone: "alert" };
      const value = ctx.equity == null ? "—" : `${euro2(ctx.equity)}\u00a0€`;
      const extra = ctx.pendingOrders ? ` · ${ctx.pendingOrders} ordre(s)` : "";
      return { text: `${value} · ${ctx.openPositions} position(s)${extra}`, tone: "neutral" };
    }
    case "learning": {
      const methods = new Set(ctx.lab.filter((r) => r.family !== "reference").map((r) => r.variant)).size;
      const best = ctx.lab
        .filter((r) => r.pair === ctx.pairs[0] && r.family !== "reference")
        .sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity))[0];
      return methods ? { text: `${methods} méthodes · ${best?.label ?? "—"} en tête`, tone: "neutral" } : { text: "premier cycle en attente", tone: "neutral" };
    }
    case "sources": {
      if (!scan) return { text: "en attente", tone: "neutral" };
      const ids = ["coinbase", "kraken", "coingecko"];
      const ok = ids.filter((id) => sourceState(scan, ctx.pairs[0] ?? "", id).ok).length;
      return { text: `${ok}/${ids.length} en ligne`, tone: ok === ids.length ? "ok" : ok === 0 ? "alert" : "warn" };
    }
    default:
      return { text: "", tone: "neutral" };
  }
}

/** Coupe un texte trop long pour sa carte, avec une ellipse. */
export function fit(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

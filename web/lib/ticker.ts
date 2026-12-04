import { PAIRS, productOf } from "./pairs";

// Cours en direct (Coinbase, WebSocket public). Affichage seulement : le robot n'en dépend pas.

export const TICKER_URL = "wss://ws-feed.exchange.coinbase.com";
export const TICKER_PRODUCTS: readonly string[] = PAIRS.map(productOf);

export type LiveTick = { product: string; price: number; time: string; open24h: number | null };

export function subscribeMessage(products: readonly string[] = TICKER_PRODUCTS): string {
  return JSON.stringify({ type: "subscribe", product_ids: products, channels: ["ticker"] });
}

/** Analyse un message du flux. Renvoie null pour tout ce qui n'est pas un cours valide. */
export function parseTick(raw: unknown): LiveTick | null {
  let data: unknown = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== "object") return null;
  const m = data as Record<string, unknown>;
  if (m.type !== "ticker" || typeof m.product_id !== "string") return null;
  const price = Number(m.price);
  if (!Number.isFinite(price) || price <= 0) return null;
  const open = Number(m.open_24h);
  return {
    product: m.product_id,
    price,
    time: typeof m.time === "string" ? m.time : new Date().toISOString(),
    open24h: Number.isFinite(open) && open > 0 ? open : null,
  };
}

export function changePct(tick: Pick<LiveTick, "price" | "open24h">): number | null {
  return tick.open24h == null ? null : ((tick.price - tick.open24h) / tick.open24h) * 100;
}

/** Délai de reconnexion : exponentiel, plafonné à 30 s. */
export function reconnectDelayMs(attempt: number): number {
  return Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5));
}

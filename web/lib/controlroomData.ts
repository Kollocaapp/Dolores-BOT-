// Chargement unique des données de la salle de contrôle (page d'accueil et grand écran).

import {
  fetchAgentMessages,
  fetchAlerts,
  fetchCandles,
  fetchEquityHistory,
  fetchHeartbeat,
  fetchJournal,
  fetchLabResults,
  fetchLatestBacktest,
  fetchLiveTrace,
  fetchOrders,
  fetchPortfolios,
  fetchPositions,
  fetchQualityEvents,
  fetchSystemInfo,
} from "./data";
import { latestTrace } from "./trace";
import type { Candle } from "./types";

export const PAIRS = ["BTC/EUR", "ETH/EUR"];

/** Bougies horaires : rechargées au plus une fois par minute (elles ne bougent pas plus vite). */
let hourlyCache: { at: number; data: Candle[][] } | null = null;
const HOURLY_TTL_MS = 60_000;

async function hourlyHistory(): Promise<Candle[][]> {
  if (hourlyCache && Date.now() - hourlyCache.at < HOURLY_TTL_MS) return hourlyCache.data;
  const data = await Promise.all(PAIRS.map((pair) => fetchCandles(pair, 3600, 400)));
  hourlyCache = { at: Date.now(), data };
  return data;
}

export async function loadControlRoom() {
  const [portfolios, history, heartbeat, journal, backtest, messages, info, lab, traceRows, positions, orders, alerts, quality, hourlyRows, ...prices] =
    await Promise.all([
      fetchPortfolios(),
      fetchEquityHistory(),
      fetchHeartbeat(),
      fetchJournal(8),
      fetchLatestBacktest(),
      fetchAgentMessages(),
      fetchSystemInfo(),
      fetchLabResults(),
      fetchLiveTrace(),
      fetchPositions("open", 20),
      fetchOrders(30),
      fetchAlerts(8),
      fetchQualityEvents(100),
      hourlyHistory(),
      ...PAIRS.map((pair) => fetchCandles(pair, 60, 1)),
    ]);
  const hourly: Record<string, number[]> = {};
  const hourlyCandles: Record<string, Candle[]> = {};
  const lastPrice: Record<string, number | null> = {};
  PAIRS.forEach((pair, i) => {
    lastPrice[pair] = prices[i]?.[prices[i].length - 1]?.close ?? null;
    hourlyCandles[pair] = hourlyRows[i] ?? [];
    hourly[pair] = hourlyCandles[pair].map((c) => c.close);
  });
  return { portfolios, history, heartbeat, journal, backtest, messages, info, lab, trace: latestTrace(traceRows), positions, orders, alerts, quality, prices, lastPrice, hourly, hourlyCandles };
}

export type ControlRoomData = Awaited<ReturnType<typeof loadControlRoom>>;

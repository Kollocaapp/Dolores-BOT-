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

export async function loadControlRoom() {
  const [portfolios, history, heartbeat, journal, backtest, messages, info, lab, traceRows, positions, orders, alerts, quality, ...candles] =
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
      ...PAIRS.map((pair) => fetchCandles(pair, 60, 1)),
      ...PAIRS.map((pair) => fetchCandles(pair, 3600, 100)),
    ]);
  const prices = candles.slice(0, PAIRS.length);
  const hourly: Record<string, number[]> = {};
  const hourlyCandles: Record<string, Candle[]> = {};
  const lastPrice: Record<string, number | null> = {};
  PAIRS.forEach((pair, i) => {
    lastPrice[pair] = prices[i]?.[prices[i].length - 1]?.close ?? null;
    hourlyCandles[pair] = candles[PAIRS.length + i] ?? [];
    hourly[pair] = hourlyCandles[pair].map((c) => c.close);
  });
  return { portfolios, history, heartbeat, journal, backtest, messages, info, lab, trace: latestTrace(traceRows), positions, orders, alerts, quality, prices, lastPrice, hourly, hourlyCandles };
}

export type ControlRoomData = Awaited<ReturnType<typeof loadControlRoom>>;

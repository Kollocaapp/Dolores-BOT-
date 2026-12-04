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
import { cached } from "./poller";
import { latestTrace } from "./trace";
import type { Candle } from "./types";

import { PAIRS } from "./pairs";
export { PAIRS };

/**
 * Données qui changent au plus une fois par heure (bougies horaires, laboratoire, dernier
 * backtest) : relues au plus une fois par minute au lieu de toutes les 5 s. Une nouvelle valeur
 * apparaît donc au plus 60 s après son écriture ; les valeurs elles-mêmes sont inchangées.
 */
const HOURLY_TTL_MS = 60_000;
const hourlyHistory = cached((): Promise<Candle[][]> => Promise.all(PAIRS.map((pair) => fetchCandles(pair, 3600, 400))), HOURLY_TTL_MS);
const labResults = cached(fetchLabResults, HOURLY_TTL_MS);
const latestBacktest = cached(fetchLatestBacktest, HOURLY_TTL_MS);

export async function loadControlRoom() {
  const [portfolios, history, heartbeat, journal, backtest, messages, info, lab, traceRows, positions, orders, alerts, quality, hourlyRows, ...prices] =
    await Promise.all([
      fetchPortfolios(),
      fetchEquityHistory(),
      fetchHeartbeat(),
      fetchJournal(8),
      latestBacktest(),
      fetchAgentMessages(),
      fetchSystemInfo(),
      labResults(),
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

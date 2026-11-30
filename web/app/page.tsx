"use client";

import Link from "next/link";
import { Badge, Card, Empty, ErrorNote, Loading, PageHeader, SourceNote, Stat } from "@/components/ui";
import {
  PRICE_SOURCE,
  fetchCandles,
  fetchHeartbeat,
  fetchJournal,
  fetchLatestBacktest,
  fetchPortfolios,
  fetchRecentSnapshots,
} from "@/lib/data";
import { useData } from "@/lib/useData";
import {
  JOURNAL_LABELS,
  closeTime,
  engineStatus,
  formatAge,
  formatEuro,
  formatPct,
  formatPrice,
  formatUtc,
  latestSnapshots,
  priceFreshness,
  summarize,
} from "@/lib/views";

const PAIRS = ["BTC/EUR", "ETH/EUR"];

async function load() {
  const [portfolios, snapshots, heartbeat, journal, backtest, ...prices] = await Promise.all([
    fetchPortfolios(),
    fetchRecentSnapshots(),
    fetchHeartbeat(),
    fetchJournal(5),
    fetchLatestBacktest(),
    ...PAIRS.map((pair) => fetchCandles(pair, 60, 1)),
  ]);
  return { portfolios, snapshots, heartbeat, journal, backtest, prices };
}

export default function DashboardPage() {
  const { data, error, loading } = useData(load);
  const now = new Date();

  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorNote message={error} />;
  if (!data) return null;

  const status = engineStatus(data.heartbeat, now);
  const latest = latestSnapshots(data.snapshots);

  return (
    <>
      <PageHeader title="Tableau de bord" description="Valeur des portefeuilles fictifs, état du robot et dernières décisions." />
      {error ? <ErrorNote message={error} /> : null}

      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Robot" aside={<Badge tone={status.tone}>{status.label}</Badge>}>
          <Stat
            label="Dernier signal de vie"
            value={formatAge(status.age)}
            hint={data.heartbeat ? `${data.heartbeat.iterations} itérations` : "Le moteur n'a jamais écrit de battement de cœur."}
          />
        </Card>
        {data.prices.map((series, i) => {
          const last = series[series.length - 1];
          const pair = PAIRS[i] ?? "";
          const closeIso = last ? closeTime(last.open_time, last.interval_s) : null;
          const fresh = priceFreshness(closeIso, now);
          return (
            <Card key={pair} title={pair} aside={<Badge tone={fresh.tone}>{formatAge(fresh.age)}</Badge>}>
              <Stat label="Dernier cours (clôture 1 min)" value={last ? `${formatPrice(last.close)} €` : "—"} />
              <SourceNote source={PRICE_SOURCE} at={closeIso} />
            </Card>
          );
        })}
      </div>

      <h2 className="mt-8 mb-3 text-sm font-medium text-zinc-600 dark:text-zinc-300">Portefeuilles</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {data.portfolios.length === 0 ? <Empty>Aucun portefeuille visible.</Empty> : null}
        {data.portfolios.map((p) => {
          const s = summarize(p, latest.get(p.id));
          return (
            <Card key={p.id} title={p.id} aside={s.paused ? <Badge tone="alert">En pause</Badge> : <Badge tone="ok">Actif</Badge>}>
              <div className="grid grid-cols-3 gap-3">
                <Stat label="Valeur" value={formatEuro(s.equity)} />
                <Stat label="Résultat" value={formatPct(s.pnlPct)} tone={s.pnl == null ? undefined : s.pnl >= 0 ? "ok" : "alert"} hint={formatEuro(s.pnl)} />
                <Stat label="Disponible" value={formatEuro(s.cash)} />
              </div>
              {s.paused && s.pauseReason ? <p className="mt-3 text-xs text-red-600 dark:text-red-400">{s.pauseReason}</p> : null}
              <p className="mt-3 text-xs text-zinc-500">Valeur calculée par le moteur le {formatUtc(s.asOf)}.</p>
            </Card>
          );
        })}
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <Card title="Dernières décisions" aside={<Link className="text-xs underline" href="/operations">Tout voir</Link>}>
          {data.journal.length === 0 ? <Empty>Aucune entrée dans le journal.</Empty> : null}
          <ul className="space-y-3">
            {data.journal.map((e) => (
              <li key={e.id} className="text-sm">
                <div className="mb-0.5 flex items-center gap-2">
                  <Badge tone={JOURNAL_LABELS[e.kind].tone}>{JOURNAL_LABELS[e.kind].label}</Badge>
                  <span className="text-xs text-zinc-500">{formatUtc(e.occurred_at)}</span>
                </div>
                <p>{e.message}</p>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Dernier backtest">
          {data.backtest ? (
            <>
              <div className="grid grid-cols-3 gap-3">
                <Stat label="Stratégie" value={`${data.backtest.result.strategy.total_return_pct} %`} />
                <Stat label="Buy & hold" value={`${data.backtest.result.buy_and_hold.total_return_pct} %`} />
                <Stat label="Hasard (médiane)" value={`${data.backtest.result.random.return_pct_median} %`} />
              </div>
              <p className="mt-3 text-xs text-zinc-500">
                {data.backtest.pair}, du {formatUtc(data.backtest.period_start)} au {formatUtc(data.backtest.period_end)},{" "}
                {data.backtest.candle_count} bougies. Résultat simulé, frais et glissement inclus.
              </p>
            </>
          ) : (
            <Empty>Aucun backtest enregistré.</Empty>
          )}
        </Card>
      </div>
    </>
  );
}

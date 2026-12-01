"use client";

import Link from "next/link";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import { AreaChart } from "@/components/EquityChart";
import { Constellation } from "@/components/Constellation";
import { Info } from "@/components/Info";
import { LiveTicker } from "@/components/LiveTicker";
import { Badge, Card, Empty, ErrorNote, Loading, PageHeader, SourceNote, Stat } from "@/components/ui";
import {
  PRICE_SOURCE,
  fetchAgentMessages,
  fetchCandles,
  fetchEquityHistory,
  fetchHeartbeat,
  fetchJournal,
  fetchLabResults,
  fetchLiveTrace,
  fetchLatestBacktest,
  fetchPortfolios,
  fetchSystemInfo,
} from "@/lib/data";
import { liveMode } from "@/lib/cycle";
import { AGENTS, MESSAGE_LABELS } from "@/lib/explain";
import { describeMessage, signedPct, strategyRows } from "@/lib/lab";
import { latestTrace } from "@/lib/trace";
import { useData } from "@/lib/useData";
import {
  JOURNAL_LABELS,
  closeTime,
  engineState,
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
  const [portfolios, history, heartbeat, journal, backtest, messages, info, lab, traceRows, ...prices] = await Promise.all([
    fetchPortfolios(),
    fetchEquityHistory(),
    fetchHeartbeat(),
    fetchJournal(8),
    fetchLatestBacktest(),
    fetchAgentMessages(),
    fetchSystemInfo(),
    fetchLabResults(),
    fetchLiveTrace(),
    ...PAIRS.map((pair) => fetchCandles(pair, 60, 1)),
  ]);
  return { portfolios, history, heartbeat, journal, backtest, messages, info, lab, trace: latestTrace(traceRows), prices };
}

type FeedItem = { key: string; at: string; tag: string; tone: "ok" | "warn" | "alert" | "neutral"; text: string };

export default function DashboardPage() {
  const { data, error, loading } = useData(load, 5_000);
  const now = new Date();

  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorNote message={error} />;
  if (!data) return null;

  const status = engineStatus(data.heartbeat, now);
  const control = engineState(data.info);
  const latest = latestSnapshots([...data.history].reverse());
  const infoMap = new Map(data.info.map((r) => [r.key, r.value]));
  const engineOn = status.tone === "ok" && control.state === "running";
  const since24h = now.getTime() - 24 * 3600 * 1000;
  const messages24h = data.messages.filter((m) => new Date(m.occurred_at).getTime() >= since24h).length;

  const feed: FeedItem[] = [
    ...data.journal.map<FeedItem>((e) => ({
      key: `j${e.id}`,
      at: e.occurred_at,
      tag: JOURNAL_LABELS[e.kind].label,
      tone: JOURNAL_LABELS[e.kind].tone,
      text: e.message,
    })),
    ...data.messages.slice(0, 12).map<FeedItem>((m) => ({
      key: `m${m.id}`,
      at: m.occurred_at,
      tag: AGENTS[m.agent]?.label ?? m.agent,
      tone: m.agent === "learning" ? "ok" : "neutral",
      text: describeMessage(m, MESSAGE_LABELS),
    })),
  ]
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .slice(0, 12);

  const champion = data.lab.find((r) => r.is_champion && r.pair === PAIRS[0]);
  const best = strategyRows(data.lab, PAIRS[0] ?? "")[0];

  return (
    <>
      <PageHeader
        title="Salle de contrôle"
        description="Le robot travaille en continu sur des fonds fictifs. Touche les ⓘ pour comprendre chaque élément."
      />
      {error ? <ErrorNote message={error} /> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card
          title="Le robot en direct"
          info={<Info text="Chaque rond est un agent : un programme avec un seul rôle. Aucun ne peut passer un ordre seul, tout passe par le Risque puis le Portefeuille." />}
          aside={<Badge tone={engineOn ? status.tone : control.state === "running" ? status.tone : control.tone}>{control.state === "running" ? status.label : control.label}</Badge>}
        >
          <Constellation
            messages={data.messages}
            heartbeatAt={data.heartbeat?.last_seen ?? null}
            mode={liveMode(data.heartbeat?.last_seen ?? null, control.state, now)}
            iterations={data.heartbeat?.iterations ?? null}
            trace={data.trace}
            pairs={PAIRS}
          />
        </Card>

        <div className="space-y-4">
          <Card title="Cours en direct" info={<Info term="live_price" />}>
            <LiveTicker />
          </Card>
          <Card title="Compteurs">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat
                label="Cycles du robot"
                value={<AnimatedNumber value={data.heartbeat?.iterations ?? null} format={(v) => (v == null ? "—" : Math.round(v).toLocaleString("fr-FR"))} />}
                hint={`signal ${formatAge(status.age)}`}
              />
              <Stat label="Messages (24 h)" value={<AnimatedNumber value={messages24h} format={(v) => String(Math.round(v ?? 0))} />} hint="entre agents" />
              <Stat
                label="Simulations du labo"
                value={<AnimatedNumber value={Number(infoMap.get("lab.sims") ?? 0)} format={(v) => Math.round(v ?? 0).toLocaleString("fr-FR")} />}
                hint={`${infoMap.get("lab.cycles") ?? 0} cycles`}
              />
              <Stat label="Mode" value="Simulation" hint="fonds fictifs" />
            </div>
          </Card>
        </div>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        {data.prices.map((series, i) => {
          const last = series[series.length - 1];
          const pair = PAIRS[i] ?? "";
          const closeIso = last ? closeTime(last.open_time, last.interval_s) : null;
          const fresh = priceFreshness(closeIso, now);
          return (
            <Card key={pair} title={`${pair} · vu par le robot`} aside={<Badge tone={fresh.tone}>{formatAge(fresh.age)}</Badge>}>
              <Stat label="Dernière clôture (1 min)" value={last ? `${formatPrice(last.close)} €` : "—"} />
              <SourceNote source={PRICE_SOURCE} at={closeIso} />
            </Card>
          );
        })}
        <Card title="Laboratoire" info={<Info text="Le robot teste en permanence d'autres méthodes que la sienne. Rien n'est appliqué sans décision humaine." />} aside={<Link className="text-xs text-emerald-300 underline" href="/laboratoire">Ouvrir</Link>}>
          {champion && best ? (
            <>
              <p className="text-sm">
                En tête : <span className="font-medium text-emerald-200">{best.label}</span>
              </p>
              <p className="mono mt-1 text-xs text-neutral-400">
                Champion {signedPct(champion.out_of_sample_pct)} · en tête {signedPct(best.out_of_sample_pct)} (par 30 j, jamais vu)
              </p>
            </>
          ) : (
            <Empty>Premier cycle en attente (le moteur le lance chaque heure).</Empty>
          )}
        </Card>
      </div>

      <h2 className="mt-8 mb-3 text-xs font-semibold tracking-wider text-neutral-400 uppercase">
        Portefeuille fictif commun
        <Info term="equity" />
      </h2>
      <div className="grid gap-4 md:grid-cols-2">
        {data.portfolios.length === 0 ? <Empty>Aucun portefeuille visible.</Empty> : null}
        {data.portfolios.map((p) => {
          const s = summarize(p, latest.get(p.id));
          const curve = data.history.filter((h) => h.portfolio_id === p.id).map((h) => h.equity);
          return (
            <Card key={p.id} title={p.id} aside={s.paused ? <Badge tone="alert">En pause</Badge> : <Badge tone="ok">Actif</Badge>}>
              <div className="grid grid-cols-3 gap-3">
                <Stat label="Valeur" value={<AnimatedNumber value={s.equity} format={formatEuro} />} />
                <Stat label="Résultat" value={formatPct(s.pnlPct)} tone={s.pnl == null ? undefined : s.pnl >= 0 ? "ok" : "alert"} hint={formatEuro(s.pnl)} />
                <Stat label="Disponible" value={formatEuro(s.cash)} />
              </div>
              <div className="mt-3">
                <AreaChart series={[{ name: "Valeur", values: curve }]} label={`Courbe de valeur de ${p.id}`} />
              </div>
              {s.paused && s.pauseReason ? <p className="mt-2 text-xs text-red-400">{s.pauseReason}</p> : null}
              <p className="mt-2 text-xs text-neutral-500">Valeur calculée par le moteur le {formatUtc(s.asOf)}.</p>
            </Card>
          );
        })}
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <Card title="Activité récente" info={<Info text="Ce que les agents et le journal viennent de faire, du plus récent au plus ancien." />} aside={<Link className="text-xs text-emerald-300 underline" href="/operations">Tout voir</Link>}>
          {feed.length === 0 ? <Empty>Aucune activité pour l&apos;instant.</Empty> : null}
          <ul className="space-y-3">
            {feed.map((e) => (
              <li key={e.key} className="nx-in text-sm">
                <div className="mb-0.5 flex items-center gap-2">
                  <Badge tone={e.tone}>{e.tag}</Badge>
                  <span className="text-xs text-neutral-500">{formatUtc(e.at)}</span>
                </div>
                <p className="text-neutral-200">{e.text}</p>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Dernier backtest" info={<Info text="Test sur le passé, frais et glissement inclus, comparé à un buy & hold et à des stratégies au hasard." />}>
          {data.backtest ? (
            <>
              <div className="grid grid-cols-3 gap-3">
                <Stat label="Stratégie" value={`${data.backtest.result.strategy.total_return_pct} %`} />
                <Stat label="Buy & hold" value={`${data.backtest.result.buy_and_hold.total_return_pct} %`} />
                <Stat label="Hasard (médiane)" value={`${data.backtest.result.random.return_pct_median} %`} />
              </div>
              <p className="mt-3 text-xs text-neutral-500">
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

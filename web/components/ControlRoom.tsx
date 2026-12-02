"use client";

import Link from "next/link";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import { Clock } from "@/components/Clock";
import { Constellation } from "@/components/Constellation";
import { AreaChart } from "@/components/EquityChart";
import { Gauge } from "@/components/Gauge";
import { Info } from "@/components/Info";
import { TickerCards, useLiveTicker } from "@/components/LiveTicker";
import { Badge } from "@/components/ui";
import {
  crossoverState,
  dailyLoss,
  exposure,
  formatDuration,
  headline,
  paramNumber,
  pendingOrders,
  secondsToNextHour,
} from "@/lib/controlroom";
import { PAIRS, type ControlRoomData } from "@/lib/controlroomData";
import { liveMode } from "@/lib/cycle";
import { AGENTS, MESSAGE_LABELS } from "@/lib/explain";
import { describeMessage, signedPct, strategyRows } from "@/lib/lab";
import { SOURCE_NAMES, sourceState } from "@/lib/trace";
import {
  JOURNAL_LABELS,
  ORDER_LABELS,
  type Tone,
  ageSeconds,
  engineState,
  engineStatus,
  formatAge,
  formatEuro,
  formatPct,
  formatPrice,
  formatQuantity,
  formatUtc,
  latestSnapshots,
  parameterRows,
  summarize,
} from "@/lib/views";
import { useEffect, useState } from "react";

const TEXT: Record<Tone, string> = { ok: "text-emerald-400", warn: "text-amber-300", alert: "text-red-400", neutral: "text-neutral-300" };
const BANNER: Record<Tone, string> = {
  ok: "border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-100",
  warn: "border-amber-400/30 bg-amber-400/[0.08] text-amber-100",
  alert: "border-red-400/35 bg-red-400/[0.09] text-red-100",
  neutral: "border-white/10 bg-white/[0.04] text-neutral-200",
};
const signTone = (v: number | null | undefined): Tone => (v == null || v === 0 ? "neutral" : v > 0 ? "ok" : "alert");

/** Heure courante côté navigateur, rafraîchie chaque seconde (compte à rebours, âges). */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function Panel({ title, info, aside, children, className = "" }: { title: string; info?: React.ReactNode; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.045] to-white/[0.015] p-4 shadow-lg shadow-black/25 ${className}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-[0.6875rem] font-semibold tracking-[0.14em] text-neutral-400 uppercase">
          {title}
          {info}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Kpi({ label, value, hint, tone = "neutral", info, children }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: Tone; info?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-3.5">
      <p className="text-[0.6875rem] tracking-wide text-neutral-400">
        {label}
        {info}
      </p>
      <p className={`mono mt-1 text-xl font-semibold ${TEXT[tone]}`}>{value}</p>
      {hint ? <p className="mt-0.5 text-[0.6875rem] text-neutral-500">{hint}</p> : null}
      {children ? <div className="mt-2">{children}</div> : null}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-white/10 p-3 text-xs leading-relaxed text-neutral-500">{children}</p>;
}

type FeedItem = { key: string; at: string; tag: string; tone: Tone; text: string };

export function ControlRoom({ data, variant = "page" }: { data: ControlRoomData; variant?: "page" | "wall" }) {
  const wall = variant === "wall";
  const now = useNow();
  const { ticks, link } = useLiveTicker();

  const status = engineStatus(data.heartbeat, now);
  const control = engineState(data.info);
  const live = liveMode(data.heartbeat?.last_seen ?? null, control.state, now);
  const dailyLimit = paramNumber(data.info, "param.daily_loss_pct", 5);
  const infoMap = new Map(data.info.map((r) => [r.key, r.value]));

  // --- portefeuille ----------------------------------------------------------------------------
  const latest = latestSnapshots([...data.history].reverse());
  const portfolio = data.portfolios[0];
  const summary = portfolio ? summarize(portfolio, latest.get(portfolio.id)) : null;
  const equity = summary?.equity ?? null;
  const loss = portfolio ? dailyLoss(portfolio, equity, dailyLimit) : null;
  const expo = exposure(data.positions, data.lastPrice, equity);
  const pending = pendingOrders(data.orders);
  const nextHour = secondsToNextHour(now);
  const heartbeatAge = ageSeconds(data.heartbeat?.last_seen, now);

  const top = headline({
    engineState: control.state,
    engineLabel: control.label,
    engineTone: control.tone,
    heartbeatAge,
    openPositions: data.positions.length,
    pendingOrders: pending.length,
    pairs: PAIRS,
    nextHourSeconds: nextHour,
  });

  // --- fil d'activité ------------------------------------------------------------------------------
  const feed: FeedItem[] = [
    ...data.journal.map<FeedItem>((e) => ({ key: `j${e.id}`, at: e.occurred_at, tag: JOURNAL_LABELS[e.kind].label, tone: JOURNAL_LABELS[e.kind].tone, text: e.message })),
    ...data.messages.slice(0, 12).map<FeedItem>((m) => ({
      key: `m${m.id}`,
      at: m.occurred_at,
      tag: AGENTS[m.agent]?.label ?? m.agent,
      tone: m.agent === "learning" ? "ok" : "neutral",
      text: describeMessage(m, MESSAGE_LABELS),
    })),
  ]
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .slice(0, wall ? 6 : 10);

  // --- laboratoire -------------------------------------------------------------------------------------
  const ranking = strategyRows(data.lab, PAIRS[0] ?? "").slice(0, 5);
  const champion = data.lab.find((r) => r.is_champion && r.pair === PAIRS[0]);
  const labCycles = infoMap.get("lab.cycles") ?? "0";
  const methods = new Set(data.lab.filter((r) => r.family !== "reference").map((r) => r.variant)).size;

  // --- qualité des données (24 h) --------------------------------------------------------------------------
  const since = now.getTime() - 24 * 3600 * 1000;
  const qualityCounts = new Map<string, number>();
  for (const q of data.quality) if (new Date(q.occurred_at).getTime() >= since) qualityCounts.set(q.kind, (qualityCounts.get(q.kind) ?? 0) + 1);

  const mainPair = PAIRS[0] ?? "BTC/EUR";
  const cyclePairs = data.trace.cycle?.pairs ?? {};

  // =========================================================================================================
  const constellation = (
    <Constellation
      messages={data.messages}
      heartbeatAt={data.heartbeat?.last_seen ?? null}
      mode={live}
      iterations={data.heartbeat?.iterations ?? null}
      trace={data.trace}
      pairs={PAIRS}
      variant={variant}
    />
  );

  const kpis = (
    <div className={`grid gap-3 ${wall ? "grid-cols-3" : "grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6"}`}>
      <Kpi label="Valeur du portefeuille" info={<Info term="equity" />} value={<AnimatedNumber value={equity} format={formatEuro} />} hint={portfolio ? `capital de départ ${formatEuro(portfolio.initial_capital)}` : "—"} />
      <Kpi label="Résultat depuis le départ" tone={signTone(summary?.pnl)} value={formatPct(summary?.pnlPct ?? null)} hint={summary?.pnl == null ? "—" : `${summary.pnl > 0 ? "+" : ""}${formatEuro(summary.pnl)}`} />
      <Kpi label="Aujourd'hui" tone={signTone(loss?.todayPct)} value={loss?.todayPct == null ? "—" : formatPct(loss.todayPct)} hint="depuis 00 h UTC" />
      <Kpi
        label="Positions ouvertes"
        value={String(expo.count)}
        tone={expo.count > 0 ? signTone(expo.unrealized) : "neutral"}
        hint={expo.count === 0 ? "tout en liquide" : `${formatEuro(expo.value)} · ${expo.pctOfEquity == null ? "—" : `${expo.pctOfEquity.toFixed(0)} %`} du portefeuille`}
      />
      <Kpi label="Perte du jour / limite" info={<Info text="Le robot se met en pause (plus aucun achat) si le portefeuille perd plus que cette limite en une journée." />} tone={loss?.tone ?? "neutral"} value={`${(loss?.lossPct ?? 0).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} % / ${dailyLimit} %`}>
        <Gauge value={loss?.used ?? 0} tone={loss?.tone ?? "neutral"} label="Part de la limite de perte journalière utilisée" marks={[0.6]} />
      </Kpi>
      <Kpi
        label="Moteur"
        tone={status.tone}
        value={status.tone === "ok" ? "En marche" : status.label.split(" (")[0] ?? status.label}
        hint={`${(data.heartbeat?.iterations ?? 0).toLocaleString("fr-FR")} cycles · signal ${formatAge(heartbeatAge)}`}
      />
    </div>
  );

  const signals = (
    <Panel
      title="Signaux du robot"
      info={<Info text="Chaque heure, le robot compare la moyenne des 20 dernières heures à celle des 50 dernières. Il n'achète que lorsque la courte passe au-dessus de la longue." />}
      aside={<span className="mono text-[0.6875rem] text-neutral-500">prochain contrôle dans {formatDuration(nextHour)}</span>}
    >
      <div className={`grid gap-3 ${wall ? "grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2"}`}>
        {PAIRS.map((pair) => {
          const cp = cyclePairs[pair];
          const state = crossoverState(cp);
          const tick = ticks[pair.replace("/", "-")];
          const price = tick?.price ?? data.lastPrice[pair] ?? null;
          const sig = cp?.signal ?? "hold";
          return (
            <div key={pair} className="rounded-xl border border-white/10 bg-black/25 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-white">{pair}</span>
                <Badge tone={sig === "buy" ? "ok" : sig === "sell" ? "alert" : "neutral"}>{sig === "buy" ? "Signal d'achat" : sig === "sell" ? "Signal de vente" : "Aucun signal"}</Badge>
              </div>
              <p className="mono mt-1 text-lg font-semibold text-white">{price == null ? "—" : `${formatPrice(price)} €`}</p>
              <p className="mono mt-0.5 text-[0.6875rem] text-neutral-500">
                moyenne 20 h {cp?.fast_sma ? formatPrice(Number(cp.fast_sma)) : "—"} · moyenne 50 h {cp?.slow_sma ? formatPrice(Number(cp.slow_sma)) : "—"}
              </p>
              <div className="mt-2.5">
                <div className="mb-1 flex justify-between text-[0.6875rem]">
                  <span className={TEXT[state.tone]}>{state.headline}</span>
                  <span className="mono text-neutral-500">{state.spreadPct == null ? "—" : `${signedPct(state.spreadPct)} d'écart`}</span>
                </div>
                <Gauge value={state.closeness} tone={state.tone === "warn" ? "warn" : "neutral"} label={`Proximité d'un croisement sur ${pair}`} />
                {wall ? null : <p className="mt-2 text-[0.6875rem] leading-relaxed text-neutral-500">{state.detail}</p>}
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );

  const feedPanel = (
    <Panel title="Activité récente" info={<Info text="Ce que les agents et le journal viennent de faire, du plus récent au plus ancien." />} aside={wall ? null : <Link className="text-xs text-emerald-300 underline" href="/journaux">Rapport</Link>} className={wall ? "min-h-0 overflow-hidden" : ""}>
      {feed.length === 0 ? <Empty>Aucune activité pour l&apos;instant.</Empty> : null}
      <ul className="space-y-2.5">
        {feed.map((e) => (
          <li key={e.key} className="nx-in text-sm">
            <div className="mb-0.5 flex items-center gap-2">
              <Badge tone={e.tone}>{e.tag}</Badge>
              <span className="text-[0.6875rem] text-neutral-500">{formatUtc(e.at)}</span>
            </div>
            <p className="line-clamp-2 text-[0.8125rem] text-neutral-200">{e.text}</p>
          </li>
        ))}
      </ul>
    </Panel>
  );

  // ===================== grand écran ============================================================================
  if (wall) {
    return (
      <div className="grid h-full min-h-0 grid-cols-1 grid-rows-[minmax(0,1fr)_auto] gap-[clamp(8px,1vw,20px)] landscape:lg:grid-cols-12 landscape:lg:grid-rows-none">
        <section className="flex min-h-[55vh] flex-col rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-white/[0.01] p-[clamp(10px,1.2vw,26px)] shadow-2xl shadow-black/40 landscape:lg:col-span-7 landscape:lg:min-h-0">
          {constellation}
        </section>
        <div className="grid min-h-0 grid-rows-[auto_auto_auto_1fr] gap-[clamp(8px,1vw,20px)] landscape:lg:col-span-5 portrait:[&_.feed_li:nth-child(n+4)]:hidden">
          <div className={`rounded-2xl border px-4 py-3 text-sm leading-relaxed ${BANNER[top.tone]}`}>{top.text}</div>
          {kpis}
          {signals}
          <div className="feed min-h-0">{feedPanel}</div>
        </div>
      </div>
    );
  }

  // ===================== page ===============================================================================
  return (
    <div className="space-y-4">
      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${BANNER[top.tone]}`}>
        <p className="min-w-0 flex-1 text-sm leading-relaxed">{top.text}</p>
        <div className="flex items-center gap-4">
          <Clock />
          <Link href="/ecran" className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10">
            Grand écran ⤢
          </Link>
        </div>
      </div>

      {kpis}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Panel title="Le robot en direct" info={<Info text="Chaque rond est un agent : un programme avec un seul rôle. Aucun ne peut passer un ordre seul, tout passe par le Risque puis le Portefeuille." />} aside={<Badge tone={control.state === "running" ? status.tone : control.tone}>{control.state === "running" ? status.label.split(" (")[0] : control.label}</Badge>}>
          {constellation}
        </Panel>
        <div className="space-y-4">
          {signals}
          <Panel title="Cours en direct" info={<Info term="live_price" />}>
            <TickerCards ticks={ticks} link={link} />
          </Panel>
          <Panel title="Sources de prix" info={<Info text="Le robot croise trois sources. Un écart trop grand entre elles, ou une donnée de plus de 60 secondes, bloque les décisions." />}>
          <ul className="space-y-2">
            {["coinbase", "kraken", "coingecko"].map((id) => {
              const st = sourceState(data.trace.scan, mainPair, id);
              return (
                <li key={id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex items-center gap-2 text-neutral-200">
                    <span className={`h-2 w-2 rounded-full ${st.ok ? "bg-emerald-400" : "bg-red-400"}`} />
                    {SOURCE_NAMES[id] ?? id}
                  </span>
                  <span className="mono text-[0.75rem] text-neutral-400">
                    {st.price == null ? st.note || "aucune donnée" : `${formatPrice(st.price)} €${st.ageS == null ? "" : ` · ${Math.round(st.ageS)} s`}`}
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 border-t border-white/10 pt-2 text-[0.6875rem] text-neutral-500">
            {qualityCounts.size === 0 ? (
              "Aucune anomalie de données sur 24 h."
            ) : (
              <>
                Anomalies sur 24 h :{" "}
                {[...qualityCounts.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} (${n})`).join(", ")}.
              </>
            )}
          </div>
          </Panel>

        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Positions ouvertes" info={<Info text="Achats simulés encore en cours. La valeur est calculée au dernier cours, frais de sortie non déduits. Le stop-loss vend automatiquement si le prix chute jusqu'à lui." />}>
          {data.positions.length === 0 ? (
            <Empty>Aucune position ouverte. Le robot est entièrement en liquide : il achètera au prochain croisement haussier des moyennes (voir « Signaux du robot »).</Empty>
          ) : (
            <ul className="divide-y divide-white/5">
              {data.positions.map((p) => {
                const price = data.lastPrice[p.pair] ?? null;
                const value = price == null ? null : p.quantity * price;
                const gain = value == null ? null : value - p.cost;
                const gainPct = gain == null ? null : (gain / p.cost) * 100;
                const toStop = price == null ? null : ((price - p.stop_price) / price) * 100;
                return (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                    <div>
                      <p className="font-medium text-white">{p.pair}</p>
                      <p className="text-[0.6875rem] text-neutral-500">
                        {formatQuantity(p.quantity)} unités · achetée à <span className="mono">{formatPrice(p.entry_price)} €</span> le {formatUtc(p.opened_at)}
                      </p>
                      <p className="text-[0.6875rem] text-neutral-500">
                        stop-loss <span className="mono">{formatPrice(p.stop_price)} €</span>
                        {toStop == null ? "" : ` · à ${toStop.toFixed(1)} % sous le cours`}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className={`mono font-semibold ${TEXT[signTone(gain)]}`}>{gain == null ? "—" : `${gain > 0 ? "+" : ""}${formatEuro(gain)}`}</p>
                      <p className={`mono text-[0.6875rem] ${TEXT[signTone(gainPct)]}`}>{formatPct(gainPct)}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title="Ordres en attente" info={<Info text="Un ordre est décidé à la clôture d'une heure puis exécuté à l'ouverture de la suivante, après un dernier contrôle du Risque." />}>
          {pending.length === 0 ? (
            <Empty>Aucun ordre en attente. Un ordre n&apos;apparaît ici qu&apos;entre sa décision (clôture d&apos;une heure) et son exécution (ouverture de l&apos;heure suivante).</Empty>
          ) : (
            <ul className="divide-y divide-white/5">
              {pending.map((o) => (
                <li key={o.order_key} className="py-2.5 text-sm">
                  <div className="flex items-center gap-2">
                    <Badge tone={o.side === "buy" ? "ok" : "alert"}>{ORDER_LABELS.side[o.side]}</Badge>
                    <span className="font-medium text-white">{o.pair}</span>
                    <span className="text-[0.6875rem] text-neutral-500">exécution prévue {formatUtc(o.execute_at)}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[0.75rem] text-neutral-400">{o.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-3">
        {feedPanel}

        <Panel title="Laboratoire" info={<Info text="Le robot teste en permanence d'autres méthodes que la sienne. Rien n'est appliqué sans décision humaine." />} aside={<Link className="text-xs text-emerald-300 underline" href="/laboratoire">Ouvrir</Link>}>
          {ranking.length === 0 ? (
            <Empty>Premier cycle en attente (le moteur en lance un chaque heure).</Empty>
          ) : (
            <>
              <p className="mb-2 text-[0.6875rem] text-neutral-500">
                {methods} méthodes comparées · {labCycles} cycles · résultats par 30 jours sur la période jamais vue ({mainPair})
              </p>
              <ol className="space-y-1.5">
                {ranking.map((r, i) => (
                  <li key={r.variant} className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate text-neutral-200">
                      <span className="mono mr-1.5 text-neutral-500">#{i + 1}</span>
                      {r.label}
                      {r.is_champion ? <span className="ml-1.5 text-[0.625rem] text-emerald-300">champion</span> : null}
                    </span>
                    <span className={`mono ${TEXT[signTone(r.out_of_sample_pct)]}`}>{signedPct(r.out_of_sample_pct)}</span>
                  </li>
                ))}
              </ol>
              {champion && !ranking.some((r) => r.is_champion) ? (
                <p className="mt-2 border-t border-white/10 pt-2 text-[0.75rem] text-neutral-400">
                  Champion actuel ({champion.label}) : <span className={`mono ${TEXT[signTone(champion.out_of_sample_pct)]}`}>{signedPct(champion.out_of_sample_pct)}</span>
                </p>
              ) : null}
              <p className="mt-2 text-[0.6875rem] text-neutral-500">Aucune promotion automatique : une méthode ne remplace le champion que sur décision humaine.</p>
            </>
          )}
        </Panel>

        <Panel title="Alertes" aside={<Link className="text-xs text-emerald-300 underline" href="/etat">État du système</Link>}>
          {data.alerts.length === 0 ? (
            <Empty>Aucune alerte. Le robot t&apos;en envoie une s&apos;il se met en pause, si une source de prix se tait ou si le serveur ne répond plus.</Empty>
          ) : (
            <ul className="space-y-2.5">
              {data.alerts.slice(0, 5).map((a) => (
                <li key={a.id} className="text-sm">
                  <div className="mb-0.5 flex items-center gap-2">
                    <Badge tone={a.level === "critical" ? "alert" : a.level === "warning" ? "warn" : "neutral"}>{a.level === "critical" ? "Critique" : a.level === "warning" ? "Attention" : "Info"}</Badge>
                    <span className="text-[0.6875rem] text-neutral-500">{formatUtc(a.occurred_at)}</span>
                  </div>
                  <p className="line-clamp-3 text-[0.8125rem] text-neutral-200">{a.message}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Réglages du robot" info={<Info text="Valeurs réellement utilisées par le moteur, publiées par lui. Elles ne changent pas pendant la période de validation." />} aside={<Link className="text-xs text-emerald-300 underline" href="/parametres">Tout voir</Link>}>
          <ul className="space-y-1.5 text-sm">
            {parameterRows(data.info)
              .filter((r) => ["Frais par ordre", "Glissement", "Taille maximale par position", "Stop-loss", "Perte journalière avant pause", "Moyennes mobiles (courte/longue)"].includes(r.label))
              .map((r) => (
                <li key={r.label} className="flex items-baseline justify-between gap-3">
                  <span className="text-neutral-400">{r.label}</span>
                  <span className="mono shrink-0 whitespace-nowrap text-neutral-200">{r.value}</span>
                </li>
              ))}
          </ul>
          <p className="mt-3 text-[0.6875rem] text-neutral-500">Moteur {infoMap.get("engine.version") ?? "—"} · simulation uniquement, aucun ordre réel.</p>
        </Panel>

        <Panel title="Portefeuille fictif" aside={portfolio ? <Badge tone={portfolio.paused ? "alert" : "ok"}>{portfolio.paused ? "En pause" : "Actif"}</Badge> : null}>
          {portfolio ? (
            <>
              <AreaChart series={[{ name: "Valeur", values: data.history.filter((h) => h.portfolio_id === portfolio.id).map((h) => h.equity) }]} label={`Courbe de valeur de ${portfolio.id}`} height={110} />
              <div className="mt-2 grid grid-cols-2 gap-2 text-[0.75rem]">
                <p className="text-neutral-400">
                  Disponible : <span className="mono text-neutral-200">{formatEuro(summary?.cash ?? null)}</span>
                </p>
                <p className="text-right text-neutral-400">
                  Valeur calculée <span className="mono text-neutral-300">{formatUtc(summary?.asOf)}</span>
                </p>
              </div>
              {portfolio.paused && portfolio.pause_reason ? <p className="mt-2 text-xs text-red-400">{portfolio.pause_reason}</p> : null}
            </>
          ) : (
            <Empty>Aucun portefeuille visible.</Empty>
          )}
          {data.backtest ? (
            <p className="mt-3 border-t border-white/10 pt-2 text-[0.6875rem] text-neutral-500">
              Dernier backtest ({data.backtest.pair}) : stratégie {data.backtest.result.strategy.total_return_pct} % · acheter et garder {data.backtest.result.buy_and_hold.total_return_pct} % · hasard {data.backtest.result.random.return_pct_median} %.
            </p>
          ) : null}
        </Panel>
      </div>
    </div>
  );
}

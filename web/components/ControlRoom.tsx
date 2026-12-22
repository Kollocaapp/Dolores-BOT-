"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import { Clock } from "@/components/Clock";
import { StateBanner } from "@/components/StateBanner";
import { AreaChart } from "@/components/EquityChart";
import { Info } from "@/components/Info";
import { useLiveTicker } from "@/components/LiveTicker";
import { PairChart } from "@/components/PairChart";
import { dailyLoss, exposure, formatDuration, paramNumber, pendingOrders, secondsToNextHour } from "@/lib/controlroom";
import { PAIRS, type ControlRoomData } from "@/lib/controlroomData";
import { liveMode } from "@/lib/cycle";
import type { DeskContext } from "@/lib/desk";
import { AGENTS, MESSAGE_LABELS } from "@/lib/explain";
import { describeMessage, signedPct, strategyRows } from "@/lib/lab";
import { SOURCE_NAMES, sourceState } from "@/lib/trace";
import {
  JOURNAL_LABELS,
  type Tone,
  ageSeconds,
  engineState,
  engineStatus,
  formatAge,
  formatEuro,
  formatPct,
  formatPrice,
  formatQuantity,
  latestSnapshots,
  summarize,
} from "@/lib/views";

// La scène animée (GSAP) est le plus gros morceau : chargée après le reste de la page.
const AgentDesk = dynamic(() => import("@/components/AgentDesk").then((m) => m.AgentDesk), {
  ssr: false,
  loading: () => <div className="nx-skel min-h-[18rem] flex-1" aria-hidden />,
});

const TEXT: Record<Tone, string> = { ok: "text-emerald-400", warn: "text-amber-300", alert: "text-red-400", neutral: "text-neutral-200" };
const DOT: Record<Tone, string> = { ok: "bg-emerald-400", warn: "bg-amber-400", alert: "bg-red-400", neutral: "bg-neutral-500" };
const signTone = (v: number | null | undefined): Tone => (v == null || v === 0 ? "neutral" : v > 0 ? "ok" : "alert");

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
    <section className={`nx-glass flex min-h-0 flex-col rounded-2xl p-3.5 ${className}`}>
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h2 className="text-[0.68rem] font-semibold tracking-[0.14em] text-neutral-400 uppercase">
          {title}
          {info}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

const Quiet = ({ children }: { children: React.ReactNode }) => <p className="py-2 text-center text-xs text-neutral-500">{children}</p>;

/** « il y a 3 min » à partir d'une date ISO. */
const ago = (iso: string, now: Date) => formatAge((now.getTime() - new Date(iso).getTime()) / 1000);

export function ControlRoom({ data, variant = "page" }: { data: ControlRoomData; variant?: "page" | "wall" }) {
  const wall = variant === "wall";
  const now = useNow();
  const { ticks } = useLiveTicker();

  const status = engineStatus(data.heartbeat, now);

  // Tout ce qui ne dépend que des données est calculé une fois par chargement (toutes les 5 s),
  // et non à chaque rendu : l'horloge (1 s) et les cours en direct (plusieurs par seconde) font
  // re-rendre ce composant sans rien changer à ces chiffres.
  const derived = useMemo(() => {
    const control = engineState(data.info);
    const limit = paramNumber(data.info, "param.daily_loss_pct", 5);
    const portfolio = data.portfolios[0];
    const latest = latestSnapshots([...data.history].reverse());
    const summary = portfolio ? summarize(portfolio, latest.get(portfolio.id)) : null;
    const equity = summary?.equity ?? null;
    const loss = portfolio ? dailyLoss(portfolio, equity, limit) : null;
    const pending = pendingOrders(data.orders);
    const history = portfolio ? data.history.filter((h) => h.portfolio_id === portfolio.id) : [];
    const ctx: DeskContext = {
      trace: data.trace,
      pairs: PAIRS,
      lab: data.lab,
      equity,
      openPositions: data.positions.length,
      pendingOrders: pending.length,
      lossPct: loss?.lossPct ?? 0,
      lossLimitPct: limit,
      buyingAllowed: control.state === "running" && (data.trace.cycle?.buying_allowed ?? true),
      paused: portfolio?.paused ?? false,
    };
    // Fil en direct : une ligne par événement, court.
    const feed = [
      ...data.journal.map((e) => ({ key: `j${e.id}`, at: e.occurred_at, tag: JOURNAL_LABELS[e.kind].label, tone: JOURNAL_LABELS[e.kind].tone, text: e.message })),
      ...data.messages
        .filter((m) => m.kind !== "comparison")
        .slice(0, 15)
        .map((m) => ({
          key: `m${m.id}`,
          at: m.occurred_at,
          tag: AGENTS[m.agent]?.label ?? m.agent,
          tone: (m.agent === "learning" ? "ok" : "neutral") as Tone,
          text: describeMessage(m, MESSAGE_LABELS),
        })),
    ]
      .sort((a, b) => (a.at < b.at ? 1 : -1))
      .slice(0, wall ? 7 : 8);
    return {
      control,
      limit,
      portfolio,
      summary,
      equity,
      loss,
      expo: exposure(data.positions, data.lastPrice, equity),
      pending,
      ctx,
      feed,
      ranking: strategyRows(data.lab, PAIRS[0] ?? "").slice(0, 4),
      history,
      times: history.map((h) => new Date(h.at).getTime()), // dates lues une seule fois
      portfolioCurve: history.map((h) => h.equity),
    };
  }, [data, wall]);
  const { control, limit, portfolio, summary, equity, loss, expo, pending, ctx, feed, ranking, portfolioCurve } = derived;

  const live = liveMode(data.heartbeat?.last_seen ?? null, control.state, now);
  const nextHour = secondsToNextHour(now);
  const heartbeatAge = ageSeconds(data.heartbeat?.last_seen, now);
  const priceOf = (pair: string) => ticks[pair.replace("/", "-")]?.price ?? data.lastPrice[pair] ?? null;
  const cyclePairs = data.trace.cycle?.pairs ?? {};

  const engineTone: Tone = control.state !== "running" ? control.tone : status.tone;
  const engineLabel = control.state !== "running" ? control.label : status.tone === "ok" ? "En marche" : (status.label.split(" (")[0] ?? status.label);

  // ---------------------------------------------------------------------------------------------
  // Fenêtre glissante de 24 h : seule partie qui dépend de l'heure, sur des dates déjà lues.
  const since24 = now.getTime() - 24 * 3600 * 1000;
  const curve24 = derived.history.filter((_, i) => (derived.times[i] ?? 0) >= since24);
  const change24 = curve24.length > 1 && equity != null ? equity - (curve24[0]?.equity ?? equity) : null;

  const header = (
    <div className="nx-glass flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl px-4 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <span
          className="nx-orb flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-gradient-to-b from-neutral-800 to-black"
          style={{ "--orb": engineTone === "ok" ? "#34d399" : engineTone === "warn" ? "#fbbf24" : "#f87171" } as React.CSSProperties}
        >
          <span className={`h-3 w-3 rounded-full ${DOT[engineTone]} ${engineTone === "ok" ? "nx-blink" : ""}`} />
        </span>
        <div className="min-w-0">
          <p className="text-lg leading-tight font-bold tracking-tight text-white">
            NEXUS <span className="text-emerald-400">Agent Desk</span>
          </p>
          <p className="mono truncate text-[0.68rem] text-neutral-500">
            <span className={TEXT[engineTone]}>{engineLabel}</span> · contrôle dans {formatDuration(nextHour)} · perte du jour {(loss?.lossPct ?? 0).toLocaleString("fr-FR", { maximumFractionDigits: 2 })}/{limit} %
          </p>
        </div>
      </div>
      <div className="flex items-center gap-3 sm:gap-4">
        {wall ? null : (
          <span className="hidden lg:inline">
            <Clock />
          </span>
        )}
        <span className={`mono rounded-md px-2 py-1 text-xs font-semibold whitespace-nowrap ${change24 == null || change24 === 0 ? "bg-white/5 text-neutral-300" : change24 > 0 ? "bg-emerald-400/15 text-emerald-300" : "bg-red-400/15 text-red-300"}`}>
          {change24 == null ? formatPct(summary?.pnlPct ?? null) : `${change24 >= 0 ? "+" : ""}${formatEuro(change24)}`}
        </span>
        <div className="text-right">
          <p className="text-[0.6rem] tracking-[0.2em] text-neutral-500 uppercase">Solde fictif</p>
          <p className="mono nx-balance text-3xl leading-tight font-bold sm:text-4xl">
            <AnimatedNumber value={equity} format={formatEuro} />
          </p>
        </div>
        {wall ? null : (
          <Link href="/ecran" className="hidden rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs text-white hover:bg-white/10 xl:inline">
            Grand écran ⤢
          </Link>
        )}
      </div>
    </div>
  );

  /** Titre de section, façon « 10 AGENTS · 1 GROK · LIVE SIGNALS ». */
  const label = (left: React.ReactNode, right: React.ReactNode) => (
    <div className="flex items-center justify-between px-1 text-[0.62rem] font-semibold tracking-[0.18em] text-neutral-500 uppercase">
      <span>{left}</span>
      <span className="tracking-normal normal-case">{right}</span>
    </div>
  );
  const sourcesOk = ["coinbase", "kraken", "coingecko"].filter((id) => sourceState(data.trace.scan, PAIRS[0] ?? "", id).ok).length;

  const desk = (
    <AgentDesk
      messages={data.messages}
      heartbeatAt={data.heartbeat?.last_seen ?? null}
      mode={live}
      iterations={data.heartbeat?.iterations ?? null}
      trace={data.trace}
      ctx={ctx}
      variant={variant}
    />
  );

  const pairs = PAIRS.map((pair) => <PairChart key={pair} pair={pair} candles={data.hourlyCandles[pair] ?? []} price={priceOf(pair)} cycle={cyclePairs[pair]} />);

  const positions = (
    <Panel title="Positions ouvertes" info={<Info text="Achats simulés en cours, valorisés au dernier cours. Le stop-loss vend automatiquement si le prix chute jusqu'à lui." />} aside={<span className="mono text-[0.68rem] text-neutral-500">{expo.count}/{PAIRS.length}</span>}>
      {data.positions.length === 0 ? (
        <Quiet>Aucune · tout en liquide</Quiet>
      ) : (
        <ul className="space-y-2">
          {data.positions.map((p) => {
            const price = data.lastPrice[p.pair] ?? null;
            const gain = price == null ? null : p.quantity * price - p.cost;
            const gainPct = gain == null ? null : (gain / p.cost) * 100;
            return (
              <li key={p.id} className="rounded-xl border border-white/5 bg-black/25 px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-white">{p.pair}</span>
                  <span className={`mono text-sm font-semibold ${TEXT[signTone(gainPct)]}`}>{formatPct(gainPct)}</span>
                </div>
                <div className="mono mt-0.5 flex justify-between text-[0.68rem] text-neutral-500">
                  <span>
                    {formatQuantity(p.quantity)} @ {formatPrice(p.entry_price)} €
                  </span>
                  <span className={TEXT[signTone(gain)]}>{gain == null ? "—" : `${gain > 0 ? "+" : ""}${formatEuro(gain)}`}</span>
                </div>
                <p className="mono mt-0.5 text-[0.68rem] text-neutral-500">stop {formatPrice(p.stop_price)} € · ouverte {ago(p.opened_at, now)}</p>
              </li>
            );
          })}
        </ul>
      )}
      {pending.length > 0 ? (
        <ul className="mt-2 space-y-1 border-t border-white/10 pt-2">
          {pending.map((o) => (
            <li key={o.order_key} className="flex items-center justify-between text-[0.75rem]">
              <span className={o.side === "buy" ? "text-emerald-300" : "text-rose-300"}>
                {o.side === "buy" ? "Achat" : "Vente"} {o.pair}
              </span>
              <span className="mono text-neutral-500">exécution {ago(o.execute_at, now).replace("il y a", "dans").replace("à l'instant", "imminente")}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );

  const balance = (
    <Panel title="Solde · 24 h" info={<Info text="Évolution de la valeur du portefeuille fictif : argent disponible plus positions au dernier cours." />} aside={<span className="mono text-[0.68rem] text-neutral-500">départ {portfolio ? formatEuro(portfolio.initial_capital) : "—"}</span>}>
      <p className={`mono text-2xl font-bold ${TEXT[signTone(change24)]}`}>
        {change24 == null ? "—" : `${change24 >= 0 ? "+" : ""}${formatEuro(change24)}`}
        <span className="ml-2 text-[0.7rem] font-normal text-neutral-500">sur 24 h</span>
      </p>
      <div className="mt-2 min-h-0 flex-1">
        <AreaChart series={[{ name: "Solde", values: (curve24.length > 1 ? curve24 : derived.history).map((h) => h.equity) }]} label="Courbe du solde fictif sur 24 heures" height={wall ? 120 : 110} colors={[signTone(change24) === "alert" ? "#fb7185" : "#34d399"]} />
      </div>
      <div className="mono mt-1 grid grid-cols-3 gap-2 text-[0.65rem] text-neutral-500">
        <span>
          résultat <span className={TEXT[signTone(summary?.pnl)]}>{formatPct(summary?.pnlPct ?? null)}</span>
        </span>
        <span className="text-center">
          liquide <span className="text-neutral-300">{formatEuro(summary?.cash ?? null)}</span>
        </span>
        <span className="text-right">
          ordres <span className="text-neutral-300">{pending.length}</span>
        </span>
      </div>
    </Panel>
  );

  const feedPanel = (
    <Panel title="En direct" info={<Info text="Ce que les agents et le journal viennent de faire. Le détail complet est dans Journaux." />} aside={wall ? null : <Link className="text-[0.7rem] text-emerald-300 hover:underline" href="/journaux">tout voir</Link>} className="overflow-hidden">
      {feed.length === 0 ? <Quiet>Rien pour l&apos;instant</Quiet> : null}
      <ul className="space-y-1.5 overflow-hidden">
        {feed.map((e) => (
          <li key={e.key} className="nx-in flex items-start gap-2 text-[0.78rem]">
            <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${DOT[e.tone]}`} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-neutral-200">
                <span className="font-semibold text-neutral-400">{e.tag}</span> · {e.text}
              </p>
            </div>
            <span className="mono shrink-0 text-[0.65rem] text-neutral-600">{ago(e.at, now).replace("il y a ", "")}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );

  const lab = (
    <Panel title="Laboratoire" info={<Info text="Le robot teste en continu d'autres méthodes que la sienne, sur la période jamais vue (par 30 jours). Aucune promotion automatique." />} aside={wall ? null : <Link className="text-[0.7rem] text-emerald-300 hover:underline" href="/laboratoire">ouvrir</Link>}>
      {ranking.length === 0 ? (
        <Quiet>Premier cycle en attente</Quiet>
      ) : (
        <ol className="space-y-1.5">
          {ranking.map((r, i) => (
            <li key={r.variant} className="flex items-center justify-between gap-2 text-[0.8rem]">
              <span className="truncate text-neutral-200">
                <span className="mono mr-1.5 text-neutral-600">{i + 1}</span>
                {r.label}
                {r.is_champion ? <span className="ml-1 text-[0.65rem] text-emerald-300">● robot</span> : null}
              </span>
              <span className={`mono shrink-0 ${TEXT[signTone(r.out_of_sample_pct)]}`}>{signedPct(r.out_of_sample_pct, 1)}</span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );

  const system = (
    <Panel title="Système" aside={wall ? null : <Link className="text-[0.7rem] text-emerald-300 hover:underline" href="/etat">détails</Link>}>
      <ul className="space-y-1.5 text-[0.8rem]">
        {["coinbase", "kraken", "coingecko"].map((id) => {
          const st = sourceState(data.trace.scan, PAIRS[0] ?? "", id);
          return (
            <li key={id} className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-neutral-300">
                <span className={`h-1.5 w-1.5 rounded-full ${st.price == null && !data.trace.scan ? "bg-neutral-600" : st.ok ? "bg-emerald-400" : "bg-red-400"}`} />
                {SOURCE_NAMES[id] ?? id}
              </span>
              <span className="mono text-[0.7rem] text-neutral-500">{st.ageS == null ? (st.price == null ? "—" : "référence") : `${Math.round(st.ageS)} s`}</span>
            </li>
          );
        })}
        <li className="flex items-center justify-between gap-2 border-t border-white/10 pt-1.5">
          <span className="text-neutral-400">Alertes</span>
          <span className={`mono text-[0.75rem] ${data.alerts.length ? "text-amber-300" : "text-neutral-500"}`}>{data.alerts.length ? `${data.alerts.length} · ${ago(data.alerts[0]!.occurred_at, now)}` : "aucune"}</span>
        </li>
      </ul>
    </Panel>
  );

  const banner = (
    <StateBanner state={control.state} reason={control.reason} since={data.info.find((r) => r.key === "engine.state")?.updated_at ?? null} canResume={!wall} />
  );

  // ===================== grand écran ============================================================
  if (wall) {
    return (
      <div className="grid h-full min-h-0 grid-cols-1 gap-[clamp(6px,0.7vw,14px)] landscape:lg:grid-rows-[auto_auto_minmax(0,1fr)_auto_auto]">
        <div className="space-y-2">
          {header}
          {banner}
        </div>
        {label(<>8 agents · 1 cœur<span className="hidden sm:inline"> · signaux en direct</span></>, <span className={sourcesOk === 3 ? "text-emerald-400" : "text-amber-300"}>{sourcesOk}/3 sources</span>)}
        <section className="flex min-h-[45vh] flex-col rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.04] to-transparent p-[clamp(6px,0.8vw,16px)] landscape:lg:min-h-0">{desk}</section>
        {label(`Graphiques · ${PAIRS.length} cryptos · 1 h`, "en surveillance")}
        <div className="grid grid-cols-2 gap-[clamp(6px,0.7vw,14px)] landscape:lg:grid-cols-5">
          {pairs}
          {positions}
          {balance}
          {feedPanel}
        </div>
      </div>
    );
  }

  // ===================== page ===================================================================
  return (
    <div className="nx-stagger space-y-3">
      {header}
      {banner}
      {label(<>8 agents · 1 cœur<span className="hidden sm:inline"> · signaux en direct</span></>, <span className={sourcesOk === 3 ? "text-emerald-400" : "text-amber-300"}>{sourcesOk}/3 sources</span>)}
      <section className="rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.04] to-transparent p-2 sm:p-4">{desk}</section>
      {label(`Graphiques · ${PAIRS.length} cryptos · 1 h`, "en surveillance")}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {pairs}
        {lab}
        {system}
      </div>
      <div className="grid items-start gap-3 lg:grid-cols-3">
        {positions}
        {balance}
        {feedPanel}
      </div>
    </div>
  );

}

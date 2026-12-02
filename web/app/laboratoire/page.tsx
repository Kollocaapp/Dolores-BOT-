"use client";

import { useEffect, useState } from "react";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import { AreaChart } from "@/components/EquityChart";
import { Info } from "@/components/Info";
import { Badge, Card, Empty, ErrorNote, Loading, PageHeader, Stat } from "@/components/ui";
import { fetchAgentMessages, fetchLabResults, fetchSystemInfo } from "@/lib/data";
import { GLOSSARY } from "@/lib/explain";
import {
  formatCountdown,
  overfitGap,
  overfitLabel,
  reference,
  secondsToNextCycle,
  signedPct,
  significanceLabel,
  strategyRows,
  tonePct,
} from "@/lib/lab";
import { useData } from "@/lib/useData";
import { formatAge, formatUtc } from "@/lib/views";

// Nombres au format français (virgule décimale).
const fr = (v: number, d: number) => v.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });

const REGIME_LABELS = { hausse: "Marché en hausse", baisse: "Marché en baisse", plat: "Marché plat" } as const;

const PAIRS = ["BTC/EUR", "ETH/EUR"];

async function load() {
  const [results, info, messages] = await Promise.all([fetchLabResults(), fetchSystemInfo(), fetchAgentMessages(60)]);
  return { results, info, messages: messages.filter((m) => m.agent === "learning") };
}

function Bar({ value, max, positive }: { value: number | null; max: number; positive: boolean }) {
  const width = value == null ? 0 : Math.min(100, (Math.abs(value) / (max || 1)) * 100);
  return (
    <div className="h-1.5 w-full rounded-full bg-white/5">
      <div className={`h-full rounded-full ${positive ? "bg-emerald-400" : "bg-red-400"}`} style={{ width: `${width}%` }} />
    </div>
  );
}

function Countdown({ lastRun }: { lastRun: string | null }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="mono">{formatCountdown(secondsToNextCycle(lastRun, now))}</span>;
}

export default function LabPage() {
  const { data, error, loading } = useData(load, 30_000);
  const [pair, setPair] = useState(PAIRS[0] ?? "BTC/EUR");
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorNote message={error} />;
  if (!data) return null;

  const info = new Map(data.info.map((r) => [r.key, r.value]));
  const rows = strategyRows(data.results, pair);
  const random = reference(data.results, pair, "random_median");
  const hold = reference(data.results, pair, "buy_and_hold");
  const maxAbs = Math.max(1, ...rows.flatMap((r) => [Math.abs(r.in_sample_pct ?? 0), Math.abs(r.out_of_sample_pct ?? 0)]));
  const verdict = data.messages.find((m) => m.pair === pair);
  const curves = [
    ...rows.slice(0, 2).map((r) => ({ name: r.label, values: r.curve })),
    ...(hold ? [{ name: "Acheter et garder", values: hold.curve }] : []),
  ].filter((s) => s.values.length > 1);
  const lastRun = info.get("lab.last_run") ?? null;
  const started = info.get("lab.start") ?? null;

  return (
    <>
      <PageHeader
        title="Laboratoire d'entraînement"
        description="Le robot met 23 méthodes en concurrence chaque heure. Il apprend ce qui tient dans le temps, sans jamais modifier ses décisions tout seul."
      />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card>
          <Stat label="Cycles terminés" value={<AnimatedNumber value={Number(info.get("lab.cycles") ?? 0)} format={(v) => String(Math.round(v ?? 0))} />} hint={lastRun ? formatAge((Date.now() - new Date(lastRun).getTime()) / 1000) : "aucun"} />
        </Card>
        <Card>
          <Stat label="Simulations jouées" value={<AnimatedNumber value={Number(info.get("lab.sims") ?? 0)} format={(v) => Math.round(v ?? 0).toLocaleString("fr-FR")} />} hint="sur données réelles" />
        </Card>
        <Card>
          <Stat label="Prochain cycle" value={<Countdown lastRun={lastRun} />} hint="une fois par heure" />
        </Card>
        <Card>
          <Stat label="En essai depuis" value={started ? formatUtc(started).slice(0, 10) : "—"} hint="essai en avant" />
        </Card>
      </div>

      <div className="mb-4 flex gap-2">
        {PAIRS.map((p) => (
          <button
            key={p}
            onClick={() => setPair(p)}
            className={`rounded-lg px-3 py-1.5 text-sm ${p === pair ? "bg-emerald-400/15 text-emerald-200 ring-1 ring-emerald-300/30" : "text-neutral-400 hover:bg-white/5"}`}
          >
            {p}
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <Card>
          <Empty>
            Aucun résultat pour l&apos;instant. Le moteur lance un cycle chaque heure : le premier arrive peu après son démarrage.
          </Empty>
        </Card>
      ) : (
        <>
          <Card
            title="Verdict de l'agent Apprentissage"
            info={<Info term="promotion" />}
            aside={<Badge tone={verdict?.payload.promotion_candidate ? "warn" : "neutral"}>{verdict?.payload.promotion_candidate ? "Candidat" : "Aucune promotion"}</Badge>}
          >
            <p className="text-sm leading-relaxed text-neutral-200">
              {typeof verdict?.payload.verdict_fr === "string" ? verdict.payload.verdict_fr : "Verdict en attente du premier cycle."}
            </p>
            <p className="mt-2 text-xs text-neutral-500">
              Un verdict n&apos;est qu&apos;un avis : seul un humain peut changer la méthode utilisée par les portefeuilles.
            </p>
          </Card>

          <div className="mt-4 space-y-3">
            <h2 className="text-xs font-semibold tracking-wider text-neutral-400 uppercase">
              Classement
              <Info term="score" />
            </h2>
            {rows.map((r, i) => {
              const gap = overfitGap(r);
              const tag = overfitLabel(gap);
              const sig = significanceLabel(r.random_beaten_pct);
              return (
                <Card key={r.variant}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-white">
                        <span className="mono mr-2 text-neutral-500">#{i + 1}</span>
                        {r.label}
                        {r.is_champion ? <span className="ml-2 align-middle"><Badge tone="ok">Champion actuel</Badge></span> : null}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-neutral-400">{r.explanation}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] text-neutral-500 uppercase">Score</p>
                      <p className="mono text-lg font-semibold text-emerald-200">{r.score == null ? "—" : fr(r.score, 2)}</p>
                    </div>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <div className="flex justify-between text-xs text-neutral-400">
                        <span>
                          Apprentissage
                          <Info term="in_sample" />
                        </span>
                        <span className="mono">{signedPct(r.in_sample_pct)}</span>
                      </div>
                      <Bar value={r.in_sample_pct} max={maxAbs} positive={(r.in_sample_pct ?? 0) >= 0} />
                    </div>
                    <div>
                      <div className="flex justify-between text-xs text-neutral-400">
                        <span>
                          Jamais vu
                          <Info term="out_of_sample" />
                        </span>
                        <span className="mono">{signedPct(r.out_of_sample_pct)}</span>
                      </div>
                      <Bar value={r.out_of_sample_pct} max={maxAbs} positive={(r.out_of_sample_pct ?? 0) >= 0} />
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-400">
                    <span>
                      <Badge tone={tag.tone}>{tag.label}</Badge>
                      <Info term="overfit" />
                    </span>
                    <span>
                      Essai en avant : <span className={`mono ${tonePct(r.forward_pct) === "ok" ? "text-emerald-400" : tonePct(r.forward_pct) === "alert" ? "text-red-400" : ""}`}>{signedPct(r.forward_pct)}</span>
                      <Info term="forward" />
                    </span>
                    <span>
                      Baisse max : <span className="mono">{r.drawdown_pct == null ? "—" : `${fr(r.drawdown_pct, 1)} %`}</span>
                      <Info term="drawdown" />
                    </span>
                    <span>
                      {r.trades} trades · frais {fr(r.fees, 2)} €
                      {r.trades > 0 ? ` (${fr(r.fees / r.trades, 2)} € par trade)` : ""}
                    </span>
                    <span>
                      <Badge tone={sig.tone}>{sig.label}</Badge>
                      <Info term="significance" />
                    </span>
                    <span>
                      Frais doublés : <span className="mono">{signedPct(r.cost_stress_pct)}</span>
                      <Info term="cost_stress" />
                    </span>
                  </div>
                  {r.regimes && r.regimes.length > 0 ? (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-400">
                      {r.regimes.map((g, k) => (
                        <span key={k} className="rounded-md bg-white/5 px-2 py-0.5">
                          {REGIME_LABELS[g.regime]} ({signedPct(g.market_pct, 0)}) :{" "}
                          <span className={`mono ${g.strategy_pct >= 0 ? "text-emerald-400" : "text-red-400"}`}>{signedPct(g.strategy_pct, 1)}</span>
                        </span>
                      ))}
                      <Info term="regimes" />
                    </div>
                  ) : r.fold_pcts.length > 0 ? (
                    <p className="mono mt-2 text-[11px] text-neutral-500">Tranches de 30 j : {r.fold_pcts.map((f) => signedPct(f, 1)).join(" · ")}</p>
                  ) : null}
                </Card>
              );
            })}
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <Card title="Références" info={<Info text="Les deux repères qu'une méthode doit dépasser pour avoir un intérêt." />}>
              <div className="grid grid-cols-2 gap-3">
                <Stat label="Acheter et garder" value={signedPct(hold?.out_of_sample_pct)} hint="par 30 j, jamais vu" />
                <Stat label="Hasard (médiane)" value={signedPct(random?.out_of_sample_pct)} hint="par 30 j, jamais vu" />
              </div>
              <p className="mt-3 text-xs text-neutral-500">
                {GLOSSARY.buy_and_hold} {GLOSSARY.random}
              </p>
            </Card>
            <Card title="Parcours sur 90 jours" info={<Info text="Évolution du capital de 1 000 € fictifs, en %, pour les deux meilleures méthodes et la référence." />}>
              <AreaChart series={curves} label="Parcours des meilleures méthodes sur 90 jours" colors={["#e5e5e5", "#c4b5fd", "#64748b"]} />
            </Card>
          </div>
        </>
      )}

      <Card title="Comment le robot s'entraîne">
        <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-neutral-300">
          <li>
            <b className="text-neutral-100">Chaque heure</b>, 23 méthodes sont rejouées sur 180 jours de vrais prix, avec les frais et le glissement réels.
          </li>
          <li>
            <b className="text-neutral-100">Apprentissage contre jamais vu</b> : les 90 jours les plus anciens servent à « apprendre », les 90 plus récents à vérifier. Une méthode qui brille sur l&apos;ancien et s&apos;effondre sur le récent a seulement mémorisé le passé.
          </li>
          <li>
            <b className="text-neutral-100">Essai en avant</b> : depuis le démarrage du labo, chaque méthode est aussi jugée sur des heures qui n&apos;existaient pas encore. C&apos;est le seul test impossible à tricher.
          </li>
          <li>
            <b className="text-neutral-100">Promotion</b> : une méthode ne devient candidate que si elle bat le champion sur chaque tranche, bat le hasard et tient 14 jours. La décision finale reste humaine.
          </li>
        </ol>
        <p className="mt-3 text-xs text-neutral-500">
          Il est normal, et même sain, que la plupart des méthodes perdent : un laboratoire honnête ne fabrique pas de gagnants.
        </p>
      </Card>
    </>
  );
}

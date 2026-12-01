"use client";

import { useState } from "react";
import { Info } from "@/components/Info";
import { Badge, Card, Empty, ErrorNote, Loading, PageHeader, Stat } from "@/components/ui";
import { fetchAlerts, fetchJournal, fetchPositions } from "@/lib/data";
import { PERIODS, pauseRows, sinceDays, tradeReport, type TradeRow } from "@/lib/report";
import type { JournalKind } from "@/lib/types";
import { useData } from "@/lib/useData";
import { JOURNAL_LABELS, formatEuro, formatPct, formatPrice, formatQuantity, formatUtc } from "@/lib/views";

const FILTERS: Array<{ label: string; kinds: JournalKind[] | null }> = [
  { label: "Tout", kinds: null },
  { label: "Erreurs", kinds: ["error"] },
  { label: "Refus du risque", kinds: ["veto"] },
  { label: "Pauses", kinds: ["pause"] },
  { label: "Démarrages", kinds: ["start"] },
];

async function load() {
  const [journal, closed, open, alerts] = await Promise.all([
    fetchJournal(300),
    fetchPositions("closed", 500),
    fetchPositions("open", 50),
    fetchAlerts(100),
  ]);
  return { journal, positions: [...open, ...closed], alerts };
}

const tone = (v: number | null) => (v == null || v === 0 ? "text-neutral-300" : v > 0 ? "text-emerald-400" : "text-red-400");

function TradeLine({ r }: { r: TradeRow }) {
  const label = r.status === "open" ? "En cours" : r.pnl != null && r.pnl > 0 ? "Gain" : r.pnl != null && r.pnl < 0 ? "Perte" : "Nul";
  const badge = r.status === "open" ? "neutral" : r.pnl != null && r.pnl > 0 ? "ok" : r.pnl != null && r.pnl < 0 ? "alert" : "neutral";
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={badge}>{label}</Badge>
          <span className="font-medium text-white">{r.pair}</span>
          {r.exitReason === "stop_loss" ? <Badge tone="warn">Stop-loss</Badge> : null}
        </div>
        <p className="mt-1 text-xs text-neutral-400">
          Acheté {formatUtc(r.openedAt)} à <span className="mono">{formatPrice(r.entryPrice)} €</span>
          {r.closedAt ? (
            <>
              {" "}
              · vendu {formatUtc(r.closedAt)} à <span className="mono">{formatPrice(r.exitPrice)} €</span>
            </>
          ) : null}{" "}
          · {formatQuantity(r.quantity)} unités · frais {formatEuro(r.fees)}
        </p>
      </div>
      <div className="text-right">
        <p className={`mono text-base font-semibold ${tone(r.pnl)}`}>{r.pnl == null ? "—" : `${r.pnl > 0 ? "+" : ""}${formatEuro(r.pnl)}`}</p>
        <p className={`mono text-xs ${tone(r.pnlPct)}`}>{formatPct(r.pnlPct)}</p>
      </div>
    </li>
  );
}

export default function LogsPage() {
  const { data, error, loading } = useData(load);
  const [tab, setTab] = useState<"rapport" | "evenements">("rapport");
  const [filter, setFilter] = useState(0);
  const [period, setPeriod] = useState(2);
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorNote message={error} />;
  if (!data) return null;

  const since = sinceDays(PERIODS[period]?.days ?? null, new Date());
  const report = tradeReport(data.positions, since);
  const pauses = pauseRows(data.journal, data.alerts).filter((p) => !since || p.at >= since);
  const kinds = FILTERS[filter]?.kinds ?? null;
  const entries = kinds ? data.journal.filter((e) => kinds.includes(e.kind)) : data.journal;

  const pill = (active: boolean) =>
    `rounded-lg px-3 py-1.5 text-sm transition-colors ${active ? "bg-emerald-400/15 text-emerald-200 ring-1 ring-emerald-300/30" : "text-neutral-400 hover:bg-white/5"}`;

  return (
    <>
      <PageHeader title="Journaux" description="Le rapport de tous les achats (gains et pertes), les pauses du robot et les événements techniques." />
      <div className="mb-5 flex gap-2">
        <button className={pill(tab === "rapport")} onClick={() => setTab("rapport")}>
          Rapport
        </button>
        <button className={pill(tab === "evenements")} onClick={() => setTab("evenements")}>
          Événements
        </button>
      </div>

      {tab === "rapport" ? (
        <>
          <div className="mb-4 flex gap-2">
            {PERIODS.map((p, i) => (
              <button key={p.label} className={pill(i === period)} onClick={() => setPeriod(i)}>
                {p.label}
              </button>
            ))}
          </div>

          <Card title="Résultat" info={<Info text="Somme des gains et des pertes des positions déjà vendues, frais compris. Les positions en cours ne comptent pas encore." />}>
            <p className={`mono text-3xl font-semibold ${tone(report.closed === 0 ? null : report.totalPnl)}`}>
              {report.closed === 0 ? "—" : `${report.totalPnl > 0 ? "+" : ""}${formatEuro(report.totalPnl)}`}
            </p>
            <p className="mt-1 text-xs text-neutral-400">
              {report.closed} vente(s) terminée(s) · {report.open} position(s) en cours · fonds fictifs
            </p>
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat label="Gagnants" value={<span className="text-emerald-400">{report.wins}</span>} hint={`+${formatEuro(report.grossWin)}`} />
              <Stat label="Perdants" value={<span className="text-red-400">{report.losses}</span>} hint={formatEuro(report.grossLoss)} />
              <Stat label="Taux de réussite" value={report.winRatePct == null ? "—" : `${report.winRatePct.toFixed(0)} %`} hint="ventes gagnantes" />
              <Stat label="Frais payés" value={formatEuro(report.fees)} hint={`${report.stopLossExits} stop-loss`} />
            </div>
            {report.best && report.worst ? (
              <div className="mt-4 grid gap-3 border-t border-white/10 pt-4 text-xs sm:grid-cols-2">
                <p className="text-neutral-400">
                  Meilleure vente : <span className="mono text-emerald-400">+{formatEuro(report.best.pnl)}</span> · {report.best.pair}
                </p>
                <p className="text-neutral-400">
                  Pire vente : <span className="mono text-red-400">{formatEuro(report.worst.pnl)}</span> · {report.worst.pair}
                </p>
              </div>
            ) : null}
          </Card>

          <div className="mt-4">
            <Card title="Tous les achats" info={<Info text="Chaque achat simulé avec son prix d'entrée, son prix de sortie et son résultat. Vert : gain. Rouge : perte." />}>
              {report.rows.length === 0 ? <Empty>Aucun achat sur cette période.</Empty> : null}
              <ul className="divide-y divide-white/5">
                {report.rows.map((r) => (
                  <TradeLine key={r.id} r={r} />
                ))}
              </ul>
            </Card>
          </div>

          <div className="mt-4">
            <Card title="Pauses et arrêts" info={<Info text="Quand le robot s'est mis en pause tout seul (perte journalière, données douteuses) ou quand il a été arrêté. En pause, plus aucun achat ; ventes et stop-loss continuent." />}>
              {pauses.length === 0 ? <Empty>Aucune pause sur cette période.</Empty> : null}
              <ul className="divide-y divide-white/5">
                {pauses.map((p) => (
                  <li key={p.key} className="py-3 text-sm">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <Badge tone={p.kind === "moteur" ? "alert" : "warn"}>{p.kind === "moteur" ? "Moteur" : "Portefeuille"}</Badge>
                      <span className="text-xs text-neutral-500">{formatUtc(p.at)}</span>
                      <span className="text-xs text-neutral-500">{p.scope}</span>
                    </div>
                    <p className="text-neutral-200">{p.message}</p>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap gap-2">
            {FILTERS.map((f, i) => (
              <button key={f.label} onClick={() => setFilter(i)} className={pill(i === filter)}>
                {f.label}
              </button>
            ))}
          </div>
          <Card>
            {entries.length === 0 ? <Empty>Aucun événement.</Empty> : null}
            <ul className="divide-y divide-white/5">
              {entries.map((e) => (
                <li key={e.id} className="py-2.5 text-sm">
                  <div className="mb-0.5 flex flex-wrap items-center gap-2">
                    <Badge tone={JOURNAL_LABELS[e.kind].tone}>{JOURNAL_LABELS[e.kind].label}</Badge>
                    <span className="text-xs text-neutral-500">{formatUtc(e.occurred_at)}</span>
                    {e.portfolio_id ? <span className="text-xs text-neutral-500">{e.portfolio_id}</span> : null}
                  </div>
                  <p className="text-neutral-200">{e.message}</p>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </>
  );
}

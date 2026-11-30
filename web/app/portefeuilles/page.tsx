"use client";

import { CommandButton } from "@/components/CommandButton";
import { Badge, Card, Empty, ErrorNote, Loading, PageHeader, Stat, Table, Td } from "@/components/ui";
import { fetchCandles, fetchPortfolios, fetchPositions, fetchRecentSnapshots } from "@/lib/data";
import { useData } from "@/lib/useData";
import {
  ORDER_LABELS,
  formatEuro,
  formatPct,
  formatPrice,
  formatQuantity,
  formatUtc,
  latestSnapshots,
  openPositionView,
  summarize,
} from "@/lib/views";

const PAIRS = ["BTC/EUR", "ETH/EUR"];

async function load() {
  const [portfolios, snapshots, open, closed, ...minutes] = await Promise.all([
    fetchPortfolios(),
    fetchRecentSnapshots(),
    fetchPositions("open"),
    fetchPositions("closed", 50),
    ...PAIRS.map((pair) => fetchCandles(pair, 60, 1)),
  ]);
  const prices = new Map<string, number>();
  PAIRS.forEach((pair, i) => {
    const last = minutes[i]?.[0];
    if (last) prices.set(pair, last.close);
  });
  return { portfolios, snapshots, open, closed, prices };
}

export default function PortfoliosPage() {
  const { data, error, loading } = useData(load);
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorNote message={error} />;
  if (!data) return null;
  const latest = latestSnapshots(data.snapshots);

  return (
    <>
      <PageHeader title="Portefeuilles" description="Soldes, positions ouvertes et historique. Fonds fictifs." />
      <div className="space-y-6">
        {data.portfolios.map((p) => {
          const s = summarize(p, latest.get(p.id));
          const open = data.open.filter((o) => o.portfolio_id === p.id).map((o) => openPositionView(o, data.prices.get(o.pair) ?? null));
          const closed = data.closed.filter((c) => c.portfolio_id === p.id);
          return (
            <Card key={p.id} title={p.id} aside={s.paused ? <Badge tone="alert">En pause</Badge> : <Badge tone="ok">Actif</Badge>}>
              <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label="Capital initial" value={formatEuro(p.initial_capital)} />
                <Stat label="Valeur" value={formatEuro(s.equity)} hint={`au ${formatUtc(s.asOf)}`} />
                <Stat label="Résultat" value={formatPct(s.pnlPct)} hint={formatEuro(s.pnl)} tone={s.pnl == null ? undefined : s.pnl >= 0 ? "ok" : "alert"} />
                <Stat label="Disponible" value={formatEuro(s.cash)} />
              </div>

              <div className="mb-5">
                {s.paused ? (
                  <CommandButton command="resume_portfolio" portfolioId={p.id} label="Reprendre ce portefeuille" />
                ) : (
                  <CommandButton command="pause_portfolio" portfolioId={p.id} label="Mettre en pause" />
                )}
              </div>

              <h3 className="mb-2 text-xs font-medium text-zinc-500">Positions ouvertes</h3>
              {open.length === 0 ? (
                <Empty>Aucune position ouverte.</Empty>
              ) : (
                <>
                  <Table head={["Paire", "Quantité", "Entrée", "Stop-loss", "Cours", "Valeur", "Latent"]}>
                    {open.map((o) => (
                      <tr key={o.id}>
                        <Td>{o.pair}</Td>
                        <Td>{formatQuantity(o.quantity)}</Td>
                        <Td>{formatPrice(o.entryPrice)} €</Td>
                        <Td>{formatPrice(o.stopPrice)} €</Td>
                        <Td>{o.price == null ? "—" : `${formatPrice(o.price)} €`}</Td>
                        <Td>{formatEuro(o.value)}</Td>
                        <Td className={o.unrealized != null && o.unrealized < 0 ? "text-red-600 dark:text-red-400" : ""}>{formatEuro(o.unrealized)}</Td>
                      </tr>
                    ))}
                  </Table>
                  <p className="mt-2 text-xs text-zinc-500">Latent : valeur au dernier cours moins le montant engagé, avant frais de sortie.</p>
                </>
              )}

              <h3 className="mt-6 mb-2 text-xs font-medium text-zinc-500">Positions fermées</h3>
              {closed.length === 0 ? (
                <Empty>Aucune position fermée.</Empty>
              ) : (
                <Table head={["Paire", "Ouverture", "Fermeture", "Entrée", "Sortie", "Motif", "Résultat"]}>
                  {closed.map((c) => (
                    <tr key={c.id}>
                      <Td>{c.pair}</Td>
                      <Td>{formatUtc(c.opened_at)}</Td>
                      <Td>{formatUtc(c.closed_at)}</Td>
                      <Td>{formatPrice(c.entry_price)} €</Td>
                      <Td>{c.exit_price == null ? "—" : `${formatPrice(c.exit_price)} €`}</Td>
                      <Td>{c.exit_reason ? ORDER_LABELS.exit[c.exit_reason] : "—"}</Td>
                      <Td className={c.pnl != null && c.pnl < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}>
                        {formatEuro(c.pnl)}
                      </Td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>
          );
        })}
      </div>
    </>
  );
}

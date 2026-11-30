"use client";

import { Badge, Card, Empty, ErrorNote, Loading, PageHeader, Table, Td } from "@/components/ui";
import { fetchJournal, fetchOrders } from "@/lib/data";
import { useData } from "@/lib/useData";
import { JOURNAL_LABELS, ORDER_LABELS, formatEuro, formatPrice, formatUtc } from "@/lib/views";

async function load() {
  const [orders, explanations] = await Promise.all([
    fetchOrders(100),
    fetchJournal(100, ["decision", "veto", "fill", "stop", "skip", "pause"]),
  ]);
  return { orders, explanations };
}

export default function OperationsPage() {
  const { data, error, loading } = useData(load);
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorNote message={error} />;
  if (!data) return null;

  return (
    <>
      <PageHeader
        title="Historique des opérations"
        description="Chaque ordre simulé et l'explication de chaque décision, telles qu'écrites par le moteur."
      />
      <div className="space-y-6">
        <Card title="Explications">
          {data.explanations.length === 0 ? <Empty>Aucune décision pour l&apos;instant.</Empty> : null}
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {data.explanations.map((e) => (
              <li key={e.id} className="py-3 text-sm">
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <Badge tone={JOURNAL_LABELS[e.kind].tone}>{JOURNAL_LABELS[e.kind].label}</Badge>
                  {e.portfolio_id ? <span className="text-xs text-zinc-500">{e.portfolio_id}</span> : null}
                  <span className="text-xs text-zinc-500">{formatUtc(e.occurred_at)}</span>
                </div>
                <p>{e.message}</p>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Ordres simulés">
          {data.orders.length === 0 ? (
            <Empty>Aucun ordre pour l&apos;instant.</Empty>
          ) : (
            <Table head={["Décidé", "Portefeuille", "Paire", "Sens", "Statut", "Prix", "Frais", "Motif"]}>
              {data.orders.map((o) => (
                <tr key={o.order_key}>
                  <Td>{formatUtc(o.decided_at)}</Td>
                  <Td>{o.portfolio_id}</Td>
                  <Td>{o.pair}</Td>
                  <Td>{ORDER_LABELS.side[o.side]}</Td>
                  <Td>
                    <Badge tone={o.status === "filled" ? "ok" : o.status === "pending" ? "warn" : "neutral"}>
                      {ORDER_LABELS.status[o.status]}
                    </Badge>
                  </Td>
                  <Td>{o.fill_price == null ? "—" : `${formatPrice(o.fill_price)} €`}</Td>
                  <Td>{formatEuro(o.fee)}</Td>
                  <Td className="min-w-[16rem] text-zinc-600 dark:text-zinc-400">{o.reason}</Td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}

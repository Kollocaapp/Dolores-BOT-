"use client";

import { Badge, Card, Empty, ErrorNote, Loading, PageHeader, Stat, Table, Td } from "@/components/ui";
import { fetchCandles, fetchHeartbeat, fetchQualityEvents } from "@/lib/data";
import { useData } from "@/lib/useData";
import { closeTime, engineStatus, formatAge, formatUtc, priceFreshness } from "@/lib/views";

const SERIES = [
  { source: "coinbase", pair: "BTC/EUR" },
  { source: "coinbase", pair: "ETH/EUR" },
  { source: "kraken", pair: "BTC/EUR" },
  { source: "kraken", pair: "ETH/EUR" },
];

async function load() {
  const [heartbeat, events, ...latest] = await Promise.all([
    fetchHeartbeat(),
    fetchQualityEvents(50),
    ...SERIES.map((s) => fetchCandles(s.pair, 60, 1, s.source)),
  ]);
  return { heartbeat, events, latest: latest.map((l) => l[0] ?? null) };
}

export default function StatusPage() {
  const { data, error, loading } = useData(load);
  const now = new Date();
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorNote message={error} />;
  if (!data) return null;
  const status = engineStatus(data.heartbeat, now);

  return (
    <>
      <PageHeader title="État du système" description="Disponibilité du moteur, fraîcheur des données et anomalies détectées." />
      <div className="space-y-6">
        <Card title="Moteur" aside={<Badge tone={status.tone}>{status.label}</Badge>}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Dernier signal" value={formatAge(status.age)} hint={formatUtc(data.heartbeat?.last_seen)} />
            <Stat label="Itérations" value={data.heartbeat?.iterations ?? "—"} />
            <Stat label="Dernier état" value={data.heartbeat?.last_status ?? "—"} />
            <Stat label="Dernière erreur" value={data.heartbeat?.last_error ?? "aucune"} />
          </div>
          <p className="mt-3 text-xs text-zinc-500">Sans signal pendant 10 minutes, le moteur est considéré comme arrêté.</p>
        </Card>

        <Card title="Fraîcheur des cours (bougies d'une minute)">
          <Table head={["Source", "Paire", "Dernière bougie close", "Âge"]}>
            {SERIES.map((s, i) => {
              const candle = data.latest[i];
              const close = candle ? closeTime(candle.open_time, candle.interval_s) : null;
              const fresh = priceFreshness(close, now);
              return (
                <tr key={`${s.source}-${s.pair}`}>
                  <Td>{s.source}</Td>
                  <Td>{s.pair}</Td>
                  <Td>{formatUtc(close)}</Td>
                  <Td>
                    <Badge tone={fresh.tone}>{formatAge(fresh.age)}</Badge>
                  </Td>
                </tr>
              );
            })}
          </Table>
          <p className="mt-2 text-xs text-zinc-500">Une donnée de plus de 60 secondes n&apos;est jamais utilisée pour une décision.</p>
        </Card>

        <Card title="Anomalies de données récentes">
          {data.events.length === 0 ? (
            <Empty>Aucune anomalie enregistrée.</Empty>
          ) : (
            <Table head={["Date", "Type", "Source", "Paire", "Détail"]}>
              {data.events.map((e) => (
                <tr key={e.id}>
                  <Td>{formatUtc(e.occurred_at)}</Td>
                  <Td>{e.kind}</Td>
                  <Td>{e.source ?? "—"}</Td>
                  <Td>{e.pair ?? "—"}</Td>
                  <Td className="font-mono text-xs text-zinc-600 dark:text-zinc-400">{JSON.stringify(e.detail)}</Td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}

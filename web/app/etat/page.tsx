"use client";

import { CommandButton } from "@/components/CommandButton";
import { Badge, Card, Empty, ErrorNote, Loading, PageHeader, Stat, Table, Td } from "@/components/ui";
import { fetchAlerts, fetchCandles, fetchCommands, fetchHeartbeat, fetchQualityEvents, fetchSystemInfo } from "@/lib/data";
import { useData } from "@/lib/useData";
import { ALERT_TONES, COMMAND_LABELS, closeTime, engineState, engineStatus, formatAge, formatUtc, priceFreshness } from "@/lib/views";

const SERIES = [
  { source: "coinbase", pair: "BTC/EUR" },
  { source: "coinbase", pair: "ETH/EUR" },
  { source: "kraken", pair: "BTC/EUR" },
  { source: "kraken", pair: "ETH/EUR" },
];

async function load() {
  const [heartbeat, events, info, commands, alerts, ...latest] = await Promise.all([
    fetchHeartbeat(),
    fetchQualityEvents(50),
    fetchSystemInfo(),
    fetchCommands(20),
    fetchAlerts(30),
    ...SERIES.map((s) => fetchCandles(s.pair, 60, 1, s.source)),
  ]);
  return { heartbeat, events, info, commands, alerts, latest: latest.map((l) => l[0] ?? null) };
}

export default function StatusPage() {
  const { data, error, loading } = useData(load);
  const now = new Date();
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorNote message={error} />;
  if (!data) return null;
  const status = engineStatus(data.heartbeat, now);
  const control = engineState(data.info);

  return (
    <>
      <PageHeader title="État du système" description="Disponibilité du moteur, fraîcheur des données et anomalies détectées." />
      <div className="space-y-6">
        <Card title="Pilotage" aside={<Badge tone={control.tone}>{control.label}</Badge>}>
          {control.reason ? <p className="mb-3 text-sm">{control.reason}</p> : null}
          <div className="flex flex-wrap gap-3">
            {control.state === "running" ? (
              <CommandButton command="pause_engine" label="Mettre en pause" />
            ) : (
              <CommandButton command="resume_engine" label="Relancer le moteur" />
            )}
          </div>
          <p className="mt-3 text-xs text-zinc-500">
            En pause ou à l&apos;arrêt : plus aucun achat, mais les ventes et stop-loss continuent. Seul un
            administrateur relance le moteur.
          </p>
        </Card>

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

        <Card title="Alertes">
          {data.alerts.length === 0 ? (
            <Empty>Aucune alerte.</Empty>
          ) : (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {data.alerts.map((a) => (
                <li key={a.id} className="py-2.5 text-sm">
                  <div className="mb-0.5 flex flex-wrap items-center gap-2">
                    <Badge tone={ALERT_TONES[a.level] ?? "neutral"}>{a.level}</Badge>
                    <span className="text-xs text-zinc-500">{a.source} · {formatUtc(a.occurred_at)}</span>
                  </div>
                  <p>{a.message}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Commandes récentes">
          {data.commands.length === 0 ? (
            <Empty>Aucune commande.</Empty>
          ) : (
            <Table head={["Demandée", "Commande", "Portefeuille", "Statut", "Résultat"]}>
              {data.commands.map((c) => (
                <tr key={c.id}>
                  <Td>{formatUtc(c.created_at)}</Td>
                  <Td>{COMMAND_LABELS[c.command] ?? c.command}</Td>
                  <Td>{c.portfolio_id ?? "—"}</Td>
                  <Td>
                    <Badge tone={c.status === "done" ? "ok" : c.status === "pending" ? "warn" : "alert"}>
                      {c.status === "done" ? "Appliquée" : c.status === "pending" ? "En attente" : "Refusée"}
                    </Badge>
                  </Td>
                  <Td className="text-zinc-600 dark:text-zinc-400">{c.result ?? "—"}</Td>
                </tr>
              ))}
            </Table>
          )}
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

"use client";

import { useState } from "react";
import { Badge, Card, Empty, ErrorNote, Loading, PageHeader } from "@/components/ui";
import { fetchJournal } from "@/lib/data";
import type { JournalKind } from "@/lib/types";
import { useData } from "@/lib/useData";
import { JOURNAL_LABELS, formatUtc } from "@/lib/views";

const FILTERS: Array<{ label: string; kinds: JournalKind[] | null }> = [
  { label: "Tout", kinds: null },
  { label: "Erreurs", kinds: ["error"] },
  { label: "Refus du risque", kinds: ["veto"] },
  { label: "Pauses", kinds: ["pause"] },
  { label: "Démarrages", kinds: ["start"] },
];

export default function LogsPage() {
  const { data, error, loading } = useData(() => fetchJournal(300));
  const [filter, setFilter] = useState(0);
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorNote message={error} />;
  if (!data) return null;
  const kinds = FILTERS[filter]?.kinds ?? null;
  const entries = kinds ? data.filter((e) => kinds.includes(e.kind)) : data;

  return (
    <>
      <PageHeader title="Journaux techniques" description="Événements du moteur, du plus récent au plus ancien (300 derniers)." />
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f, i) => (
          <button
            key={f.label}
            onClick={() => setFilter(i)}
            className={`rounded-md px-3 py-1 text-sm ${
              i === filter ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "bg-zinc-100 dark:bg-zinc-800"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>
      <Card>
        {entries.length === 0 ? <Empty>Aucun événement.</Empty> : null}
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {entries.map((e) => (
            <li key={e.id} className="py-2.5 text-sm">
              <div className="mb-0.5 flex flex-wrap items-center gap-2">
                <Badge tone={JOURNAL_LABELS[e.kind].tone}>{JOURNAL_LABELS[e.kind].label}</Badge>
                <span className="text-xs text-zinc-500">{formatUtc(e.occurred_at)}</span>
                {e.portfolio_id ? <span className="text-xs text-zinc-500">{e.portfolio_id}</span> : null}
              </div>
              <p>{e.message}</p>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

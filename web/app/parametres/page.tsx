"use client";

import { Card, ErrorNote, Loading, PageHeader, Table, Td } from "@/components/ui";
import { fetchSystemInfo } from "@/lib/data";
import { useData } from "@/lib/useData";
import { formatUtc, parameterRows } from "@/lib/views";

export default function SettingsPage() {
  const { data, error, loading } = useData(fetchSystemInfo, 60_000);
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorNote message={error} />;
  if (!data) return null;
  const rows = parameterRows(data);

  return (
    <>
      <PageHeader
        title="Paramètres"
        description="Valeurs réellement utilisées par le moteur, publiées à son démarrage."
      />
      <Card>
        <Table head={["Paramètre", "Valeur", "Publié le"]}>
          {rows.map((r) => (
            <tr key={r.label}>
              <Td>{r.label}</Td>
              <Td className="font-medium">{r.value}</Td>
              <Td className="text-neutral-500">{formatUtc(r.updatedAt)}</Td>
            </tr>
          ))}
        </Table>
        <p className="mt-3 text-xs text-neutral-500">
          Lecture seule pour l&apos;instant : les paramètres se modifient dans la configuration du moteur. La
          modification depuis le panel arrivera avec les commandes du moteur (phase 6).
        </p>
      </Card>
    </>
  );
}

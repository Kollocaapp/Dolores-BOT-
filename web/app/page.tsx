"use client";

import { ControlRoom } from "@/components/ControlRoom";
import { ErrorNote, Loading, PageHeader } from "@/components/ui";
import { loadControlRoom } from "@/lib/controlroomData";
import { useData } from "@/lib/useData";

export default function DashboardPage() {
  const { data, error, loading } = useData(loadControlRoom, 5_000);
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorNote message={error} />;
  if (!data) return null;
  return (
    <>
      <PageHeader title="Salle de contrôle" description="Le robot travaille en continu sur des fonds fictifs. Touche les ⓘ pour comprendre chaque élément." />
      {error ? <ErrorNote message={error} /> : null}
      <ControlRoom data={data} />
    </>
  );
}

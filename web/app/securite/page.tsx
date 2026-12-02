"use client";

import { Badge, Card, Empty, ErrorNote, Loading, PageHeader, Stat, Table, Td } from "@/components/ui";
import { PushSettings } from "@/components/PushSettings";
import { useAuth } from "@/lib/auth";
import { fetchAudit, fetchOwnProfile } from "@/lib/data";
import { supabase } from "@/lib/supabase";
import { useData } from "@/lib/useData";
import { formatUtc } from "@/lib/views";

const ROLE_LABELS = { admin: "Administrateur", user: "Utilisateur", readonly: "Lecture seule" } as const;

async function load(userId: string) {
  const [profile, factors] = await Promise.all([fetchOwnProfile(userId), supabase().auth.mfa.listFactors()]);
  const audit = profile?.role === "admin" ? await fetchAudit(50) : [];
  return { profile, factors: factors.data?.totp ?? [], audit };
}

export default function SecurityPage() {
  const { state } = useAuth();
  const userId = state.status === "ready" ? state.user.id : "";
  const email = state.status === "ready" ? state.user.email : undefined;
  const { data, error, loading } = useData(() => load(userId), 60_000);
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorNote message={error} />;
  if (!data) return null;

  return (
    <>
      <PageHeader title="Centre de sécurité" description="Ton compte, ta double authentification et, pour l'admin, l'historique des changements de rôle." />
      <div className="space-y-6">
        <Card title="Mon compte">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label="Adresse" value={<span className="text-sm break-all">{email ?? "—"}</span>} />
            <Stat label="Rôle" value={data.profile ? ROLE_LABELS[data.profile.role] : "Aucun profil"} />
            <Stat label="Portefeuille" value={data.profile?.portfolio_id ?? "aucun"} />
          </div>
          {data.profile?.role === "readonly" ? (
            <p className="mt-3 text-xs text-neutral-500">Lecture seule : un administrateur peut t&apos;attribuer un rôle et un portefeuille.</p>
          ) : null}
        </Card>

        <PushSettings />

        <Card title="Double authentification" aside={<Badge tone="ok">Active pour cette session</Badge>}>
          {data.factors.length === 0 ? (
            <Empty>Aucun facteur vérifié.</Empty>
          ) : (
            <ul className="text-sm">
              {data.factors.map((f) => (
                <li key={f.id}>
                  Application d&apos;authentification « {f.friendly_name ?? "TOTP"} », ajoutée le {formatUtc(f.created_at)}
                </li>
              ))}
            </ul>
          )}
        </Card>

        {data.profile?.role === "admin" ? (
          <Card title="Historique des changements de rôle">
            {data.audit.length === 0 ? (
              <Empty>Aucun changement enregistré.</Empty>
            ) : (
              <Table head={["Date", "Action", "Auteur", "Compte", "Détail"]}>
                {data.audit.map((a) => (
                  <tr key={a.id}>
                    <Td>{formatUtc(a.occurred_at)}</Td>
                    <Td>{a.action}</Td>
                    <Td className="font-mono text-xs">{a.actor ? a.actor.slice(0, 8) : "console"}</Td>
                    <Td className="font-mono text-xs">{a.target ? a.target.slice(0, 8) : "—"}</Td>
                    <Td className="font-mono text-xs">{JSON.stringify(a.detail)}</Td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        ) : null}
      </div>
    </>
  );
}

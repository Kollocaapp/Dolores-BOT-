"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AuthGate } from "@/components/AuthGate";
import { EmergencyStop } from "@/components/EmergencyStop";
import { AuthProvider, useAuth } from "@/lib/auth";

const NAV = [
  { href: "/", label: "Tableau de bord" },
  { href: "/laboratoire", label: "Laboratoire" },
  { href: "/marche", label: "Marché" },
  { href: "/portefeuilles", label: "Portefeuilles" },
  { href: "/operations", label: "Opérations" },
  { href: "/etat", label: "État du système" },
  { href: "/journaux", label: "Journaux" },
  { href: "/securite", label: "Sécurité" },
  { href: "/parametres", label: "Paramètres" },
];

function Frame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { signOut } = useAuth();
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-10 border-b border-white/10 bg-[#0a0a0a]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold tracking-[0.3em] text-emerald-300">NEXUS</span>
            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
              SIMULATION
            </span>
          </div>
          <div className="flex items-center gap-3">
            <EmergencyStop />
            <button className="text-sm text-neutral-400 hover:text-white" onClick={() => void signOut()}>
              Déconnexion
            </button>
          </div>
        </div>
        <nav className="mx-auto max-w-6xl overflow-x-auto px-4">
          <ul className="flex gap-1 pb-2 text-sm whitespace-nowrap">
            {NAV.map((item) => {
              const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={`block rounded-md px-3 py-1.5 ${
                      active
                        ? "bg-emerald-400/15 text-emerald-200 ring-1 ring-emerald-300/30"
                        : "text-neutral-400 hover:bg-white/5 hover:text-neutral-200"
                    }`}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      <footer className="mx-auto max-w-6xl px-4 pb-8 text-xs text-neutral-500">
        Fonds fictifs uniquement. Aucun ordre réel n&apos;est passé. Les performances simulées ne
        garantissent aucun résultat futur.
      </footer>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <AuthGate>
        <Frame>{children}</Frame>
      </AuthGate>
    </AuthProvider>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AuthGate } from "@/components/AuthGate";
import { EmergencyStop } from "@/components/EmergencyStop";
import { AuthProvider, useAuth } from "@/lib/auth";

const NAV = [
  { href: "/", label: "Tableau de bord" },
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
      <header className="sticky top-0 z-10 border-b border-zinc-200 bg-white/90 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold tracking-widest">NEXUS</span>
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
              SIMULATION
            </span>
          </div>
          <div className="flex items-center gap-3">
            <EmergencyStop />
            <button className="text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100" onClick={() => void signOut()}>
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
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                        : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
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
      <footer className="mx-auto max-w-6xl px-4 pb-8 text-xs text-zinc-500">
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

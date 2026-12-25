"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AuthGate } from "@/components/AuthGate";
import { EmergencyStop } from "@/components/EmergencyStop";
import { AuthProvider, useAuth } from "@/lib/auth";

type Item = { href: string; label: string; icon: string };

/** Pictogrammes (tracés SVG de 16 x 16) : un repère visuel par page. */
const NAV: Item[] = [
  { href: "/", label: "Salle de contrôle", icon: "M2 9.5 8 3l6 6.5M4 8v5h8V8" },
  { href: "/laboratoire", label: "Laboratoire", icon: "M6 2h4M7 2v4.5L3.5 13a1 1 0 0 0 .9 1.5h7.2a1 1 0 0 0 .9-1.5L9 6.5V2M5 10h6" },
  { href: "/marche", label: "Marché", icon: "M2 12l3.5-4 3 2.5L14 4M10.5 4H14v3.5" },
  { href: "/portefeuilles", label: "Portefeuilles", icon: "M2 5h12v8H2zM5.5 5V3.5h5V5M2 8.5h12" },
  { href: "/operations", label: "Opérations", icon: "M3 4h10M3 8h10M3 12h6" },
  { href: "/etat", label: "État du système", icon: "M2 8h3l1.5-4 3 8L11 8h3" },
  { href: "/journaux", label: "Journaux", icon: "M4 2h7l2 2v10H4zM6 7h5M6 10h5" },
  { href: "/securite", label: "Sécurité", icon: "M8 2l5 2v4c0 3-2.2 5-5 6-2.8-1-5-3-5-6V4z" },
  { href: "/parametres", label: "Paramètres", icon: "M3 5h6M11 5h2M3 11h2M7 11h6M9 3v4M5 9v4" },
];

function Icon({ d, className = "" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={`h-4 w-4 shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2">
      <span className="text-sm font-semibold tracking-[0.3em] text-emerald-300">NEXUS</span>
      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">SIMULATION</span>
    </div>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { signOut } = useAuth();
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  // Grand écran : aucun menu, la page occupe toute la fenêtre.
  if (pathname.startsWith("/ecran")) return <>{children}</>;

  return (
    <div className="min-h-dvh lg:pl-60">
      <a href="#contenu" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-emerald-400 focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-black">
        Aller au contenu
      </a>
      {/* barre latérale (grands écrans) */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 flex-col border-r border-white/10 bg-[#0a0a0a]/90 p-4 backdrop-blur-xl lg:flex">
        <Brand />
        <nav aria-label="Navigation principale" className="mt-6 flex-1 space-y-0.5 overflow-y-auto">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(item.href) ? "page" : undefined}
              className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors ${
                isActive(item.href) ? "bg-gradient-to-r from-emerald-400/20 to-violet-400/10 text-emerald-100 ring-1 ring-emerald-300/30 shadow-[0_0_22px_-8px_rgb(52_211_153)]" : "text-neutral-400 hover:bg-white/5 hover:text-neutral-100"
              }`}
            >
              <Icon d={item.icon} />
              {item.label}
            </Link>
          ))}
          <Link href="/ecran" className="mt-3 flex items-center gap-2.5 rounded-lg border border-white/10 px-3 py-2 text-sm text-neutral-300 hover:bg-white/5">
            <Icon d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" />
            Grand écran
          </Link>
        </nav>
        <div className="space-y-3 border-t border-white/10 pt-3">
          <EmergencyStop />
          <button className="text-xs text-neutral-500 hover:text-white" onClick={() => void signOut()}>
            Déconnexion
          </button>
        </div>
      </aside>

      {/* barre du haut (téléphone et tablette) */}
      <header className="sticky top-0 z-10 pt-[env(safe-area-inset-top)] border-b border-white/10 bg-[#0a0a0a]/85 backdrop-blur-xl lg:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <Brand />
          <div className="flex items-center gap-3">
            <EmergencyStop />
            <button className="text-sm text-neutral-400 hover:text-white" onClick={() => void signOut()}>
              Déconnexion
            </button>
          </div>
        </div>
        <nav aria-label="Navigation principale" className="overflow-x-auto px-4">
          <ul className="flex gap-1 pb-2 text-sm whitespace-nowrap">
            {NAV.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={isActive(item.href) ? "page" : undefined}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
                    isActive(item.href) ? "bg-emerald-400/15 text-emerald-200 ring-1 ring-emerald-300/30" : "text-neutral-400 hover:bg-white/5 hover:text-neutral-200"
                  }`}
                >
                  <Icon d={item.icon} className="h-3.5 w-3.5" />
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <main id="contenu" tabIndex={-1} className="focus:outline-none mx-auto max-w-[1800px] px-4 py-6 lg:px-8">
        <div key={pathname} className="nx-stagger">{children}</div>
      </main>
      <footer className="mx-auto max-w-[1800px] px-4 pb-8 text-xs text-neutral-500 lg:px-8">
        Fonds fictifs uniquement. Aucun ordre réel n&apos;est passé. Les performances simulées ne garantissent aucun résultat futur.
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

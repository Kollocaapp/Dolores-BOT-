"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Clock } from "@/components/Clock";
import { ControlRoom } from "@/components/ControlRoom";
import { ErrorNote, Loading } from "@/components/ui";
import { loadControlRoom } from "@/lib/controlroomData";
import { useData } from "@/lib/useData";

/**
 * Grand écran : la salle de contrôle sans menu, qui remplit toute la fenêtre (télé, second écran).
 * Toute la typographie suit la largeur de l'écran ; le bouton plein écran passe en F11 du navigateur.
 */
export default function WallPage() {
  const { data, error, loading } = useData(loadControlRoom, 5_000);
  const [full, setFull] = useState(false);

  // Texte proportionnel à la largeur de l'écran (tout le panel est en rem).
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.style.fontSize;
    root.style.fontSize = "clamp(14px, 0.9vw + 4px, 30px)";
    return () => {
      root.style.fontSize = previous;
    };
  }, []);

  useEffect(() => {
    const on = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      /* non pris en charge (iPhone) : la page reste utilisable telle quelle */
    }
  }

  return (
    <div className="flex h-dvh flex-col gap-[clamp(6px,0.8vw,16px)] p-[clamp(8px,1vw,22px)]">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-[clamp(14px,1.4vw,26px)] font-semibold tracking-[0.3em] text-emerald-300">NEXUS</span>
          <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[clamp(9px,0.8vw,14px)] font-semibold text-amber-300">SIMULATION</span>
        </div>
        <div className="flex items-center gap-4">
          <Clock big />
          <button onClick={() => void toggleFullscreen()} className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-[clamp(10px,0.85vw,15px)] text-white hover:bg-white/10">
            {full ? "Quitter le plein écran" : "Plein écran"}
          </button>
          <Link href="/" className="text-[clamp(10px,0.85vw,15px)] text-neutral-400 hover:text-white">
            ← Panel
          </Link>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto lg:overflow-hidden">
        {loading && !data ? <Loading /> : null}
        {error && !data ? <ErrorNote message={error} /> : null}
        {data ? <ControlRoom data={data} variant="wall" /> : null}
      </div>
    </div>
  );
}

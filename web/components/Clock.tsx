"use client";

import { useEffect, useState } from "react";
import { utcClock } from "@/lib/controlroom";

/** Horloge UTC (heure du robot) et heure locale, mise à jour chaque seconde. */
export function Clock({ big = false }: { big?: boolean }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!now) return <span className="mono text-neutral-500">--:--:--</span>;
  return (
    <span className="mono flex items-baseline gap-2 text-neutral-300">
      <span className={big ? "text-[clamp(18px,2vw,34px)] font-semibold text-white" : "text-sm font-semibold text-white"}>{utcClock(now)}</span>
      <span className={big ? "text-[clamp(10px,0.9vw,15px)] text-neutral-500" : "text-[0.625rem] text-neutral-500"}>UTC · local {now.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</span>
    </span>
  );
}

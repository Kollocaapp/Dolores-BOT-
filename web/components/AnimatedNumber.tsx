"use client";

import { useEffect, useRef, useState } from "react";

/** Chiffre qui glisse vers sa nouvelle valeur (sans animation si l'utilisateur la refuse). */
export function AnimatedNumber({ value, format, ms = 700 }: { value: number | null; format: (v: number | null) => string; ms?: number }) {
  const [shown, setShown] = useState<number | null>(value);
  const from = useRef<number | null>(value);
  useEffect(() => {
    if (value == null || from.current == null || value === from.current) {
      from.current = value;
      setShown(value);
      return;
    }
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    const origin = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const eased = 1 - (1 - t) ** 3;
      setShown(origin + (value - origin) * eased);
      if (t < 1) frame = requestAnimationFrame(tick);
      else from.current = value;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, ms]);
  return <span className="mono">{format(shown)}</span>;
}

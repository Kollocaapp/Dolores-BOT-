import type { Tone } from "@/lib/views";

const FILL: Record<Tone, string> = {
  ok: "bg-emerald-400",
  warn: "bg-amber-400",
  alert: "bg-red-400",
  neutral: "bg-neutral-400",
};

/** Jauge horizontale : `value` entre 0 et 1. Accessible (role="meter"). */
export function Gauge({ value, tone = "neutral", label, marks }: { value: number; tone?: Tone; label: string; marks?: number[] }) {
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} className="relative h-2 w-full overflow-hidden rounded-full bg-white/[0.07]">
      <div className={`h-full rounded-full transition-[width] duration-700 ease-out ${FILL[tone]}`} style={{ width: `${v * 100}%` }} />
      {(marks ?? []).map((m) => (
        <span key={m} className="absolute top-0 h-full w-px bg-black/60" style={{ left: `${m * 100}%` }} />
      ))}
    </div>
  );
}

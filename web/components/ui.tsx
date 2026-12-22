import type { ReactNode } from "react";
import { chartPoints, formatPrice, formatUtc, type Tone } from "@/lib/views";

const TONES: Record<Tone, string> = {
  ok: "bg-emerald-500/10 text-emerald-300 ring-emerald-400/25",
  warn: "bg-amber-500/10 text-amber-300 ring-amber-400/25",
  alert: "bg-red-500/10 text-red-300 ring-red-400/25",
  neutral: "bg-neutral-500/10 text-neutral-300 ring-neutral-400/20",
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone]}`}>
      {children}
    </span>
  );
}

export function PageHeader({ title, description }: { title: string; description?: string }) {
  return (
    <header className="mb-6">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      {description ? <p className="mt-1 text-sm text-neutral-400">{description}</p> : null}
    </header>
  );
}

export function Card({ title, children, aside, info }: { title?: string; children: ReactNode; aside?: ReactNode; info?: ReactNode }) {
  return (
    <section className="nx-glass rounded-2xl p-4">
      {title || aside ? (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title ? <h2 className="text-xs font-semibold tracking-wider text-neutral-400 uppercase">
              {title}
              {info}
            </h2> : <span />}
          {aside}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone }) {
  const color =
    tone === "ok" ? "text-emerald-400" : tone === "alert" ? "text-red-400" : "";
  return (
    <div>
      <p className="text-xs text-neutral-400">{label}</p>
      <p className={`mt-1 mono text-lg font-semibold ${color}`}>{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-neutral-400">{hint}</p> : null}
    </div>
  );
}

export function Loading() {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">Chargement…</span>
      <div className="nx-skel h-20" />
      <div className="nx-skel h-64" />
      <div className="grid gap-3 md:grid-cols-3">
        <div className="nx-skel h-32" />
        <div className="nx-skel h-32" />
        <div className="nx-skel h-32" />
      </div>
    </div>
  );
}

export function ErrorNote({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-300">{message}</p>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-neutral-400">{children}</p>;
}

/** Source et horodatage : obligatoires sous chaque graphique et chaque cours (cahier, section 8). */
export function SourceNote({ source, at }: { source: string; at: string | null | undefined }) {
  return (
    <p className="mt-2 text-xs text-neutral-400">
      Source : {source} · Donnée du {formatUtc(at)}
    </p>
  );
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4">
      <table className="w-full min-w-[36rem] text-left text-sm">
        <thead>
          <tr className="border-b border-white/10 text-xs text-neutral-400">
            {head.map((h) => (
              <th key={h} scope="col" className="py-2 pr-4 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5 tabular-nums">{children}</tbody>
      </table>
    </div>
  );
}

export function Td({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <td className={`py-2 pr-4 align-top ${className}`}>{children}</td>;
}

export function LineChart({ values, label }: { values: number[]; label: string }) {
  const width = 600;
  const height = 160;
  const points = chartPoints(values, width, height);
  if (points.length < 2) return <Empty>Pas assez de données pour tracer le graphique.</Empty>;
  const path = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  return (
    <figure>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-40 w-full text-emerald-300" role="img" aria-label={label}>
        <polyline points={path} fill="none" stroke="currentColor" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="mt-1 flex justify-between text-xs text-neutral-400 tabular-nums">
        <span>Plus bas : {formatPrice(Math.min(...values))} €</span>
        <span>Plus haut : {formatPrice(Math.max(...values))} €</span>
      </figcaption>
    </figure>
  );
}

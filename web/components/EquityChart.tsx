import { useId } from "react";

/** Courbe d'équité en aire dégradée. Plusieurs séries possibles, toutes normalisées sur la même échelle. */
export function AreaChart({
  series,
  label,
  height = 140,
  colors = ["#e5e5e5", "#c4b5fd"],
}: {
  series: { name: string; values: number[] }[];
  label: string;
  height?: number;
  colors?: string[];
}) {
  const uid = useId();
  const width = 600;
  const all = series.flatMap((s) => s.values);
  if (all.length < 2) return <p className="text-sm text-neutral-500">Pas encore assez de points pour tracer la courbe.</p>;
  // Valeur constante : la courbe est tracée au milieu, pas collée en bas.
  const flat = Math.min(...all) === Math.max(...all);
  const min = Math.min(...all) - (flat ? 1 : 0);
  const max = Math.max(...all) + (flat ? 1 : 0);
  const span = max - min || 1;
  return (
    <figure>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label={label}>
        <defs>
          {series.map((s, i) => (
            <linearGradient key={s.name} id={`${uid}-area-${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={colors[i % colors.length]} stopOpacity="0.35" />
              <stop offset="100%" stopColor={colors[i % colors.length]} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1="0" x2={width} y1={height * f} y2={height * f} stroke="rgba(163,163,163,0.1)" />
        ))}
        {series.map((s, i) => {
          // même échelle pour toutes les séries : bornes communes
          const mapped = s.values.map((v, k) => ({
            x: 6 + (k * (width - 12)) / Math.max(1, s.values.length - 1),
            y: 6 + (1 - (v - min) / span) * (height - 12),
          }));
          const line = mapped.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
          const area = `${mapped[0]!.x},${height} ${line} ${mapped[mapped.length - 1]!.x},${height}`;
          const color = colors[i % colors.length];
          return (
            <g key={s.name}>
              <polygon points={area} fill={`url(#${uid}-area-${i})`} className="nx-fade" />
              <polyline points={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" pathLength={1} className="nx-draw" style={{ filter: `drop-shadow(0 0 5px ${color}88)` }} />
              <circle cx={mapped[mapped.length - 1]!.x} cy={mapped[mapped.length - 1]!.y} r="3.5" fill={color} className="nx-fade" />
            </g>
          );
        })}
      </svg>
      {series.length > 1 ? (
        <figcaption className="mt-1 flex flex-wrap gap-3 text-xs text-neutral-400">
          {series.map((s, i) => (
            <span key={s.name} className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full" style={{ background: colors[i % colors.length] }} />
              {s.name}
            </span>
          ))}
        </figcaption>
      ) : null}
    </figure>
  );
}

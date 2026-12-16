import { useState } from 'react';

/**
 * One series, one hue (#035EA1): columns ≤ 24px with a 4px rounded cap on a single baseline,
 * hairline grid, labels only on the highest and the last column, hover tooltip on every column.
 * The same figures are in the table next to it (table view).
 */
export function MonthBars({
  title,
  points,
  format,
  max: fixedMax,
}: {
  title: string;
  points: Array<{ label: string; value: number | null }>;
  format: (v: number) => string;
  max?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 560;
  const H = 180;
  const pad = { top: 18, right: 8, bottom: 24, left: 8 };
  const values = points.map((p) => p.value ?? 0);
  const max = fixedMax ?? Math.max(1, ...values);
  const slot = (W - pad.left - pad.right) / Math.max(1, points.length);
  const barW = Math.min(24, slot * 0.6);
  const plotH = H - pad.top - pad.bottom;
  const y = (v: number) => pad.top + plotH - (v / max) * plotH;
  const peak = values.indexOf(Math.max(...values));
  const last = points.length - 1;

  return (
    <figure className="rounded-xl border border-slate-200 bg-white p-4">
      <figcaption className="text-xs font-bold text-[#000000]">{title}</figcaption>
      <div className="relative mt-2">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={title}>
          {[0, 0.5, 1].map((f) => (
            <line key={f} x1={pad.left} x2={W - pad.right} y1={y(max * f)} y2={y(max * f)} stroke="#E5E7EB" strokeWidth={1} />
          ))}
          {points.map((p, i) => {
            const cx = pad.left + slot * i + slot / 2;
            const v = p.value ?? 0;
            const top = y(v);
            const h = pad.top + plotH - top;
            const r = Math.min(4, h, barW / 2);
            const x0 = cx - barW / 2;
            const base = pad.top + plotH;
            const d =
              h <= 0
                ? ''
                : `M${x0},${base} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + barW - r} Q${x0 + barW},${top} ${x0 + barW},${top + r} V${base} Z`;
            const showLabel = p.value !== null && (i === peak || i === last);
            return (
              <g key={p.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <rect x={pad.left + slot * i} y={pad.top} width={slot} height={plotH + pad.bottom} fill="transparent" />
                {d && <path d={d} fill="#035EA1" opacity={hover === null || hover === i ? 1 : 0.55} />}
                {showLabel && (
                  <text x={cx} y={top - 4} textAnchor="middle" fontSize="10" fill="#000000">
                    {format(v)}
                  </text>
                )}
                <text x={cx} y={H - 8} textAnchor="middle" fontSize="10" fill="#475569">
                  {p.label}
                </text>
              </g>
            );
          })}
        </svg>
        {hover !== null && (
          <div
            role="tooltip"
            className="pointer-events-none absolute top-0 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-[#000000] shadow-sm"
            style={{ left: `${((hover + 0.5) / Math.max(1, points.length)) * 100}%`, transform: 'translateX(-50%)' }}
          >
            {points[hover].label}: <strong>{points[hover].value === null ? '—' : format(points[hover].value ?? 0)}</strong>
          </div>
        )}
      </div>
    </figure>
  );
}

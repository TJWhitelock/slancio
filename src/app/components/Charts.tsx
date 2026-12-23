// Small, dependency-free SVG charts. Tap a point or bar to see its value.
import { placeLabels } from './chartLabels.ts';
import { type CSSProperties, useState, type ReactNode } from 'react';

const VW = 328,
  VH = 176,
  PL = 40,
  PR = 10,
  PT = 12,
  PB = 24;

function nice(min: number, max: number): { lo: number; hi: number; t: number[] } {
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const span = max - min,
    raw = span / 3,
    p = 10 ** Math.floor(Math.log10(raw)),
    f = raw / p;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p,
    lo = Math.floor(min / step) * step,
    hi = Math.ceil(max / step) * step,
    t: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) t.push(Math.round(v * 100) / 100);
  return { lo, hi: t[t.length - 1] ?? hi, t };
}

interface Tip {
  x: number;
  y: number;
  text: string;
}

function Frame({
  sc,
  children,
  xl,
  tip,
  label,
  rows,
}: {
  sc: ReturnType<typeof nice>;
  children: ReactNode;
  xl: ReactNode;
  tip: Tip | null;
  label: string;
  /** The values drawn, as [when, value] text, for screen readers. */
  rows: [string, string][];
}): ReactNode {
  const yAt = (v: number) => PT + (VH - PT - PB) * (1 - (v - sc.lo) / (sc.hi - sc.lo));
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${VW} ${VH}`} role="img" aria-label={label}>
        {sc.t.map((v) => (
          <g key={v}>
            <line x1={PL} x2={VW - PR} y1={yAt(v)} y2={yAt(v)} stroke="var(--line)" strokeWidth="1" />
            <text x={PL - 6} y={yAt(v) + 4} textAnchor="end">
              {v}
            </text>
          </g>
        ))}
        {children}
        {xl}
        {tip ? (
          <g pointerEvents="none">
            <rect
              x={Math.max(2, Math.min(VW - 152, tip.x - 75))}
              y={Math.max(0, tip.y - 32)}
              width="150"
              height="24"
              rx="6"
              fill="var(--ink)"
            />
            <text
              x={Math.max(77, Math.min(VW - 77, tip.x))}
              y={Math.max(0, tip.y - 32) + 16}
              textAnchor="middle"
              className="tiptext"
            >
              {tip.text}
            </text>
          </g>
        ) : null}
      </svg>
      {/* The table is for screen readers only. It sits in a 1px box: a table ignores its own width, and a wide one
          would let the page scroll sideways on a narrow phone. */}
      <div className="sr">
        <table>
          <caption>{label}</caption>
          <tbody>
            {rows.map(([k, v], i) => (
              <tr key={i}>
                <th scope="row">{k}</th>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export interface Series {
  name?: string;
  pts: { x: number; y: number }[];
  dots?: boolean;
  /** A CSS colour for this line (default: the accent). Named lines also get their name at the end of the line, so
   *  colour is never the only way to tell them apart. */
  color?: string;
  /** Draw the line dashed (a second cue besides colour when two lines share a chart). */
  dash?: boolean;
}

/**
 * minSpan stops a tiny change from filling the whole chart: a 0.4 cm wobble in waist size
 * is drawn on at least a minSpan-wide scale, so it looks as small as it is.
 */
export function LineChart({
  series,
  unit,
  fmtX,
  label,
  minSpan = 0,
  marks = [],
  markName = '',
}: {
  series: Series[];
  unit: string;
  fmtX: (x: number) => string;
  label: string;
  minSpan?: number;
  /** Days to mark behind the lines (period days, 15 Dec): hatched bands, not colour alone, and named in the hidden
   *  table as `markName`. */
  marks?: number[];
  markName?: string;
}): ReactNode {
  const [tip, setTip] = useState<Tip | null>(null);
  const pts = series.flatMap((s) => s.pts);
  if (!pts.length) return null;
  const xs = pts.map((p) => p.x),
    ys = pts.map((p) => p.y);
  let lo = Math.min(...ys),
    hi = Math.max(...ys);
  if (hi - lo < minSpan) {
    const mid = (lo + hi) / 2;
    lo = mid - minSpan / 2;
    hi = mid + minSpan / 2;
  }
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    sc = nice(lo, hi);
  const xAt = (x: number) => (x1 === x0 ? (PL + VW - PR) / 2 : PL + 6 + ((VW - PL - PR - 12) * (x - x0)) / (x1 - x0));
  const yAt = (y: number) => PT + (VH - PT - PB) * (1 - (y - sc.lo) / (sc.hi - sc.lo));
  const xl = (
    <>
      <text x={PL} y={VH - 5}>
        {fmtX(x0)}
      </text>
      {x1 !== x0 ? (
        <text x={VW - PR} y={VH - 5} textAnchor="end">
          {fmtX(x1)}
        </text>
      ) : null}
    </>
  );
  // Names at the ends of named lines (only when there is more than one line): above the last point when the line rises,
  // below it when it falls, then spread apart so two names never overlap.
  const named = series.map((ser) => !ser.dots && !!ser.name && series.length > 1 && ser.pts.length > 0);
  const wanted = series.map((ser, i) => {
    if (!named[i]) return 0;
    const last = ser.pts[ser.pts.length - 1],
      prev = ser.pts[ser.pts.length - 2];
    const falling = !!(last && prev && last.y < prev.y),
      y = yAt(last?.y ?? 0);
    // Below a falling line, unless that would leave the plot; then above it.
    return falling && y + 16 <= VH - PB - 3 ? y + 16 : y - 10;
  });
  const idx = named.flatMap((n, i) => (n ? [i] : []));
  const spread = placeLabels(
    idx.map((i) => wanted[i] ?? 0),
    14,
    PT + 9,
    VH - PB - 3,
  );
  const labelY: (number | undefined)[] = series.map(() => undefined);
  idx.forEach((i, k) => {
    labelY[i] = spread[k];
  });
  // Screen readers get the summary series (the 7-day average, say) rather than every single dot, when there is one.
  const told = series.some((s) => !s.dots) ? series.filter((s) => !s.dots) : series;
  const marked = new Set(marks);
  const rows = told.flatMap((s) =>
    s.pts.map((p): [string, string] => [
      fmtX(p.x) + (s.name ? ` ${s.name}` : '') + (marked.has(p.x) && markName ? `, ${markName}` : ''),
      `${p.y}${unit}`,
    ]),
  );
  // Runs of marked days as bands, each at least 6 units wide so a day or two still shows.
  const runs: [number, number][] = [];
  for (const x of [...marked].filter((m) => m >= x0 && m <= x1).sort((a, b) => a - b)) {
    const last = runs[runs.length - 1];
    if (last && x === last[1] + 1) last[1] = x;
    else runs.push([x, x]);
  }
  return (
    <Frame sc={sc} xl={xl} tip={tip} label={label} rows={rows}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: tapping the empty chart closes the pop-up; screen readers get the same values from the hidden table in Frame */}
      <rect x="0" y="0" width={VW} height={VH} fill="transparent" className="dismiss" onClick={() => setTip(null)} />
      {runs.length ? (
        <>
          <defs>
            <pattern id="markhatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="6" stroke="var(--ink-3)" strokeWidth="1.5" />
            </pattern>
          </defs>
          {runs.map(([a, b]) => {
            const l = xAt(a),
              r = xAt(b),
              w = Math.max(6, r - l);
            return (
              <rect
                key={a}
                className="markband"
                x={(l + r) / 2 - w / 2}
                y={PT}
                width={w}
                height={VH - PT - PB}
                fill="url(#markhatch)"
              />
            );
          })}
        </>
      ) : null}
      {series.map((s, si) =>
        s.dots ? (
          <g key={si}>
            {s.pts.map((p, i) => (
              <circle key={i} cx={xAt(p.x)} cy={yAt(p.y)} r="2.5" fill="var(--accent)" opacity=".35" />
            ))}
          </g>
        ) : (
          <g key={si}>
            <polyline
              fill="none"
              strokeDasharray={s.dash ? '6 4' : undefined}
              stroke={s.color ?? 'var(--accent)'}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={s.pts.map((p) => `${xAt(p.x)},${yAt(p.y)}`).join(' ')}
            />
            {s.pts.map((p, i) => (
              <g key={i}>
                <circle
                  cx={xAt(p.x)}
                  cy={yAt(p.y)}
                  r={i === s.pts.length - 1 ? 4.5 : 3}
                  fill={s.color ?? 'var(--accent)'}
                  stroke="var(--card)"
                  strokeWidth="2"
                />
                {/* biome-ignore lint/a11y/noStaticElementInteractions: a tap target for touch; screen readers get the same values from the hidden table in Frame */}
                <circle
                  cx={xAt(p.x)}
                  cy={yAt(p.y)}
                  r="13"
                  fill="transparent"
                  className="hit"
                  onClick={() =>
                    setTip({
                      x: xAt(p.x),
                      y: yAt(p.y),
                      text: `${s.name ? `${s.name}: ` : ''}${p.y}${unit} · ${fmtX(p.x)}`,
                    })
                  }
                />
              </g>
            ))}
          </g>
        ),
      )}
      {/* Names drawn last, with a card-coloured outline, so no line runs through them. */}
      {series.map((ser, si) =>
        labelY[si] != null ? (
          <text
            key={`l${si}`}
            className="lname"
            x={Math.max(PL + 30, xAt(ser.pts[ser.pts.length - 1]?.x ?? 0) - 8)}
            y={labelY[si]}
            textAnchor="end"
            style={{ fill: ser.color ?? 'var(--accent)' }}
          >
            {ser.name}
          </text>
        ) : null,
      )}
    </Frame>
  );
}

export function BarChart({
  items,
  unit,
  fmt,
  target,
  label,
}: {
  items: { l: string; v: number }[];
  unit: string;
  /** How a value is written in the tooltip and the table (the axis keeps `unit`): e.g. hours as "1 h 15 min". */
  fmt?: (v: number) => string;
  target?: number;
  label: string;
}): ReactNode {
  const [tip, setTip] = useState<Tip | null>(null);
  if (!items.length) return null;
  const mx = Math.max(...items.map((i) => i.v), target ?? 0),
    sc = nice(0, mx || 1),
    n = items.length;
  const w = (VW - PL - PR) / n,
    bw = Math.max(2, Math.min(26, w - 2));
  const yAt = (y: number) => PT + (VH - PT - PB) * (1 - (y - sc.lo) / (sc.hi - sc.lo));
  const xl = (
    <>
      <text x={PL} y={VH - 5}>
        {items[0]?.l}
      </text>
      {n > 1 ? (
        <text x={VW - PR} y={VH - 5} textAnchor="end">
          {items[n - 1]?.l}
        </text>
      ) : null}
    </>
  );
  return (
    <Frame sc={sc} xl={xl} tip={tip} label={label} rows={items.map((it) => [it.l, fmt ? fmt(it.v) : `${it.v}${unit}`])}>
      {items.map((it, i) => {
        const x = PL + i * w + (w - bw) / 2,
          y = yAt(it.v),
          hh = it.v > 0 ? Math.max(2, VH - PB - y) : 0,
          r = Math.min(4, bw / 2, hh);
        return (
          <g key={i}>
            {hh > 0 ? (
              // A small real value still shows (2px at least), never emptier than an empty week (polish review).
              <path
                d={`M${x},${VH - PB}V${y + r}q0,${-r} ${r},${-r}h${bw - 2 * r}q${r},0 ${r},${r}V${VH - PB}z`}
                fill="var(--accent)"
              />
            ) : (
              // Nothing that week: a stub on the axis, so the week is there and plainly empty (no made-up bars).
              <rect x={x} y={VH - PB - 2} width={bw} height={2} rx={1} fill="var(--line)" />
            )}
            {/* biome-ignore lint/a11y/noStaticElementInteractions: a tap target for touch; screen readers get the same values from the hidden table in Frame */}
            <rect
              x={PL + i * w}
              y={PT}
              width={w}
              height={VH - PT - PB}
              fill="transparent"
              className="hit"
              onClick={() =>
                setTip(
                  tip?.text.startsWith(`${it.l}:`)
                    ? null
                    : {
                        x: x + bw / 2,
                        y: Math.max(PT + 30, y),
                        text: `${it.l}: ${fmt ? fmt(it.v) : `${it.v}${unit}`}`,
                      },
                )
              }
            />
          </g>
        );
      })}
      {target ? (
        <line
          x1={PL}
          x2={VW - PR}
          y1={yAt(target)}
          y2={yAt(target)}
          stroke="var(--ink2)"
          strokeWidth="1.5"
          strokeDasharray="4 4"
          pointerEvents="none"
        />
      ) : null}
    </Frame>
  );
}

/** One figure in a strip of number tiles: a label, the figure, what it is out of, and a thin bar in the area's colour. */
export interface NumTile {
  k: string;
  l: string;
  v: string;
  /** What it is out of, or its unit: "/ 100 g", "min". */
  of?: string;
  /** How full the bar is (0 to 1); no bar without it. */
  f?: number;
  /** The target is met: the bar's colour stays, the figure reads as done. */
  ok?: boolean;
  /** The area colour of the bar: plan, train, eat, move or study. */
  area?: string;
}

/**
 * Number tiles (design review 3.2, "Tile / stat strip"): label 13, figure 20/700, an optional 3px bar. Up to three sit
 * in one strip split by hairlines; more wrap into a grid of separate tiles. Today's figures, Study, Eat and Progress
 * all use these.
 */
export function NumberTiles({
  tiles,
  label,
  stack = false,
}: {
  tiles: NumTile[];
  label?: string;
  /** What a figure is out of goes on its own line, so the tiles keep their height as the figures change. */
  stack?: boolean;
}): ReactNode {
  if (!tiles.length) return null;
  const wrap = tiles.length > 3;
  return (
    <dl
      className={`figs${wrap ? ' wrap' : ''}${stack ? ' stack' : ''}`}
      aria-label={label}
      style={wrap ? undefined : { gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))` }}
    >
      {tiles.map((t) => (
        <div key={t.k} className={`s-${t.area ?? t.k}${t.ok ? ' ok' : ''}`}>
          <dt>{t.l}</dt>
          <dd className="num">
            <b>{t.v}</b> {t.of ? <small>{t.of}</small> : null}
            {t.f == null ? null : (
              <i aria-hidden="true" style={{ '--p': `${Math.min(100, Math.round(t.f * 100))}%` } as CSSProperties} />
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * An empty state (review L8): a faint example of what fills in here (hidden from screen readers, and inert), one kind
 * line, and one action. Never an empty box, never worded as something missing.
 */
export function Ghost({
  line,
  action,
  children,
}: {
  line: string;
  action?: ReactNode;
  children: ReactNode;
}): ReactNode {
  return (
    <div className="sample">
      <div className="sampleart" aria-hidden="true" inert>
        {children}
      </div>
      <p>{line}</p>
      {action}
    </div>
  );
}

/** The axes of a chart with nothing on them, for an empty state (readiness P12: no made-up line or figures). */
export function EmptyChart(): ReactNode {
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${VW} ${VH}`} aria-hidden="true">
        {[0, 1, 2, 3].map((i) => {
          const y = PT + ((VH - PT - PB) * i) / 3;
          return <line key={i} x1={PL} x2={VW - PR} y1={y} y2={y} stroke="var(--line)" strokeWidth="1" />;
        })}
      </svg>
    </div>
  );
}

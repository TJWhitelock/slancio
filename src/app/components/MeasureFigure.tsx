// Where to measure (batch F, 28 Dec; mockup "body-mocks", Recommended): an original, simple line drawing of a female or
// a male figure from the front, with each tape place dashed across the body and numbered 1 to 5 as the sheet's rows
// are (1 waist, 2 hips, 3 chest, 4 upper arm, 5 thigh). Drawn in the page's own colours, so it reads in dark and light,
// and never moves. The figure's shape is not a judgement of any kind: it only shows where the tape goes.
import type { ReactNode } from 'react';
import { MEAS_POINTS } from '../lib/measures.ts';

type P = readonly [number, number];
export type FigureKind = 'female' | 'male';

/** A smooth line through the points (Catmull-Rom, as cubic Béziers). */
function smooth(pts: readonly P[]): string {
  const first = pts[0] ?? [0, 0];
  let d = `M${first[0]},${first[1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i] ?? first,
      p1 = pts[i] ?? first,
      p2 = pts[i + 1] ?? p1,
      p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6],
      c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0]?.toFixed(1)},${c1[1]?.toFixed(1)} ${c2[0]?.toFixed(1)},${c2[1]?.toFixed(1)} ${p2[0]},${p2[1]}`;
  }
  return d;
}
/** The other side: the figure is symmetrical about x = 80. */
const mirror = (pts: readonly P[]): P[] => pts.map(([x, y]) => [160 - x, y] as const);
/** The outline's x at height y, between its points. */
function xAt(pts: readonly P[], y: number): number {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i] ?? [0, 0],
      [x2, y2] = pts[i + 1] ?? [0, 0];
    if (y1 <= y && y <= y2) return x1 + ((x2 - x1) * (y - y1)) / (y2 - y1 || 1);
  }
  return pts[pts.length - 1]?.[0] ?? 0;
}

interface Shape {
  /** The left side from the neck down to the foot, then the inside of the leg up to the crotch. */
  side: readonly P[];
  inner: readonly P[];
  /** The left arm, down its outside and back up its inside. */
  arm: readonly P[];
  /** The height of each tape line. */
  at: { waist: number; hips: number; chest: number; arm: number; thigh: number };
}
const SHAPES: Record<FigureKind, Shape> = {
  female: {
    side: [
      [72, 54],
      [62, 60],
      [52, 66],
      [56, 90],
      [55, 104],
      [61, 124],
      [63, 140],
      [56, 162],
      [50, 182],
      [51, 210],
      [57, 240],
      [60, 264],
      [63, 292],
      [65, 316],
      [64, 324],
    ],
    inner: [
      [77, 324],
      [76, 316],
      [75, 290],
      [74, 264],
      [76, 236],
      [80, 212],
    ],
    arm: [
      [52, 66],
      [42, 92],
      [36, 118],
      [32, 142],
      [29, 170],
      [27, 196],
      [28, 210],
      [34, 214],
      [37, 204],
      [38, 184],
      [40, 160],
      [43, 140],
      [47, 116],
      [53, 94],
    ],
    at: { waist: 140, hips: 182, chest: 104, arm: 112, thigh: 226 },
  },
  male: {
    side: [
      [71, 54],
      [60, 60],
      [46, 66],
      [52, 90],
      [54, 108],
      [58, 130],
      [60, 150],
      [59, 168],
      [57, 186],
      [55, 212],
      [58, 240],
      [60, 264],
      [63, 292],
      [65, 316],
      [64, 324],
    ],
    inner: [
      [77, 324],
      [76, 316],
      [75, 290],
      [74, 264],
      [76, 236],
      [80, 214],
    ],
    arm: [
      [46, 66],
      [36, 92],
      [31, 118],
      [27, 142],
      [24, 170],
      [22, 196],
      [23, 210],
      [29, 214],
      [32, 204],
      [33, 184],
      [35, 160],
      [38, 140],
      [42, 116],
      [49, 94],
    ],
    at: { waist: 150, hips: 186, chest: 108, arm: 112, thigh: 228 },
  },
};

/** The drawing's parts, worked out once per figure: the outline, the five tape lines and their numbered badges. */
function parts(kind: FigureKind): {
  outline: string[];
  tapes: string[];
  leads: string[];
  badges: { n: number; x: number; y: number }[];
} {
  const s = SHAPES[kind],
    left = [...s.side, ...s.inner],
    right = [...mirror(left)].reverse();
  const outline = ['M72,47 L72,54 M88,47 L88,54', smooth(left), smooth(right), smooth(s.arm), smooth(mirror(s.arm))];
  const tapes: string[] = [],
    leads: string[] = [],
    badges: { n: number; x: number; y: number }[] = [];
  // 1 waist, 2 hips and 3 chest: across the body, the number on the right.
  (['waist', 'hips', 'chest'] as const).forEach((k, i) => {
    const y = s.at[k],
      x = xAt(s.side, y);
    tapes.push(`M${(x - 1).toFixed(1)},${y} L${(161 - x).toFixed(1)},${y}`);
    leads.push(`M${(162 - x).toFixed(1)},${y} L170,${y}`);
    badges.push({ n: i + 1, x: 180, y });
  });
  // 4 upper arm: across the left arm, the number on the left.
  const ya = s.at.arm,
    xo = xAt(s.arm.slice(0, 7), ya),
    xi = xAt([...s.arm.slice(7)].reverse(), ya);
  tapes.push(`M${(xo - 1).toFixed(1)},${ya} L${(xi + 1).toFixed(1)},${ya}`);
  leads.push(`M${(xo - 2).toFixed(1)},${ya} L14,${ya}`);
  badges.push({ n: 4, x: 4, y: ya });
  // 5 thigh: across the right thigh, the number on the right.
  const yt = s.at.thigh,
    xt = 160 - xAt(s.side, yt);
  tapes.push(`M80,${yt} L${(xt + 1).toFixed(1)},${yt}`);
  leads.push(`M${(xt + 2).toFixed(1)},${yt} L170,${yt}`);
  badges.push({ n: 5, x: 180, y: yt });
  return { outline, tapes, leads, badges };
}
const PARTS: Record<FigureKind, ReturnType<typeof parts>> = { female: parts('female'), male: parts('male') };

/** The words a screen reader hears for the drawing. */
export const figureLabel = (kind: FigureKind): string =>
  `${kind === 'female' ? 'Female' : 'Male'} figure, front view, showing where to measure: ${MEAS_POINTS}`;

/** One figure, as an image with its text alternative. */
export function MeasureFigure({ kind }: { kind: FigureKind }): ReactNode {
  const p = PARTS[kind];
  return (
    <svg className="mfig" viewBox="-8 0 200 336" role="img" aria-label={figureLabel(kind)} data-figure={kind}>
      <g className="mfig-line">
        <circle cx={80} cy={30} r={18} />
        {p.outline.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <g className="mfig-tape">
        {p.tapes.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <g className="mfig-lead">
        {p.leads.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      {p.badges.map((b) => (
        <g key={b.n} className="mfig-badge">
          <circle cx={b.x} cy={b.y} r={10} />
          <text x={b.x} y={b.y + 4.5} textAnchor="middle">
            {b.n}
          </text>
        </g>
      ))}
    </svg>
  );
}

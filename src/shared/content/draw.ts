// Turns a figure's joints and its equipment into simple shapes (lines and circles) for drawing. The app's demo and the
// tests both use this, so what is tested is what is drawn.
import type { Demo, Prop } from './demos.ts';
import { blendPose, joints } from './figure.ts';
import type { Joints, Pt, View } from './figure.ts';

export type Layer = 'far' | 'near' | 'kit' | 'weight';
export type Shape =
  | { k: 'line'; a: Pt; b: Pt; layer: Layer }
  | { k: 'circle'; c: Pt; r: number; layer: Layer }
  | { k: 'rect'; x: number; y: number; w: number; h: number; layer: Layer };

const at = (j: Joints, p: 'hand' | 'hand2' | 'foot' | 'foot2' | 'hip' | 'shoulder'): Pt => j[p];

export function shapes(j: Joints, view: View, props: readonly Prop[]): Shape[] {
  const out: Shape[] = [];
  const line = (a: Pt, b: Pt, layer: Layer) => out.push({ k: 'line', a, b, layer });
  // Equipment behind the person.
  for (const p of props) if (p.k === 'box') out.push({ k: 'rect', x: p.x, y: p.y, w: p.w, h: p.h, layer: 'kit' });
  for (const p of props) if (p.k === 'cable') line(p.from, at(j, p.to), 'kit');
  // In side view the far arm and leg are drawn behind and lighter; in front view both sides are the same.
  const far: Layer = view === 'side' ? 'far' : 'near';
  line(j.shoulder2, j.elbow2, far);
  line(j.elbow2, j.hand2, far);
  line(j.hip2, j.knee2, far);
  line(j.knee2, j.foot2, far);
  line(j.heel2, j.toe2, far);
  if (view === 'front') {
    line(j.shoulder, j.shoulder2, 'near');
    line(j.hip, j.hip2, 'near');
  }
  const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  line(j.neck, mid(j.hip, j.hip2), 'near');
  line(j.hip, j.knee, 'near');
  line(j.knee, j.foot, 'near');
  line(j.heel, j.toe, 'near');
  line(j.shoulder, j.elbow, 'near');
  line(j.elbow, j.hand, 'near');
  out.push({ k: 'circle', c: j.head, r: 5, layer: 'near' });
  for (const p of props) {
    if (p.k === 'bar') line(at(j, p.from), at(j, p.to), 'weight');
    if (p.k === 'pad') {
      const c = at(j, p.at);
      out.push({ k: 'rect', x: c[0] - p.w / 2, y: c[1] - p.h / 2, w: p.w, h: p.h, layer: 'weight' });
    }
    if (p.k === 'weight') {
      const c = at(j, p.at);
      out.push({ k: 'circle', c: [c[0] + (p.off?.[0] ?? 0), c[1] + (p.off?.[1] ?? 0)], r: p.r, layer: 'weight' });
    }
  }
  return out;
}

/** A square frame that fits the whole rep (and the floor) with a little room, so the figure fills the picture. */
export function frameFor(all: readonly Shape[][], pad = 6): [number, number, number, number] {
  let x0 = 100,
    y0 = 90,
    x1 = 0,
    y1 = 90;
  const take = (x: number, y: number) => {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  };
  for (const list of all)
    for (const s of list) {
      if (s.k === 'line') {
        take(...s.a);
        take(...s.b);
      } else if (s.k === 'circle') {
        take(s.c[0] - s.r, s.c[1] - s.r);
        take(s.c[0] + s.r, s.c[1] + s.r);
      } else {
        take(s.x, s.y);
        take(s.x + s.w, s.y + s.h);
      }
    }
  const size = Math.min(100, Math.max(x1 - x0, y1 - y0) + 2 * pad),
    cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2;
  const x = Math.min(Math.max(cx - size / 2, 0), 100 - size),
    y = Math.min(Math.max(cy - size / 2, 0), 100 - size);
  return [x, y, size, size];
}

/** The shapes at eleven moments through one rep, for framing the picture and for tests. */
export function repShapes(d: Demo): Shape[][] {
  return Array.from({ length: 11 }, (_, i) => shapes(joints(blendPose(d.a, d.b, i / 10), d.view), d.view, d.props));
}

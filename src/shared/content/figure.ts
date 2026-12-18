// A simple figure for exercise demos: give where the hips, hands and feet go, and the knees and elbows are worked out
// (two-bone IK), so every limb keeps its length in every position. Pure maths: no drawing, no screen.

export type Pt = [number, number];
/** Side view faces right (x grows forwards). Front view: x is left to right as you look at the person. */
export type View = 'side' | 'front';

/** `foot` is ankle to toes and `heel` is ankle to heel, so a foot is 8 long in all (owner, 17 Dec: a foot on every
 *  figure, so calf raises and stretches can be drawn and every demo matches). */
export const LEN = {
  torso: 24,
  upperArm: 14,
  forearm: 13,
  thigh: 19,
  shin: 19,
  neck: 3,
  head: 5,
  foot: 6.5,
  heel: 1.5,
} as const;
/** The floor, in the 100 × 100 box. */
export const FLOOR = 90;

/** One position. Angles are in degrees: torso 0 is upright, positive leans forward (right), 90 is lying face down with
 *  the head to the right, negative leans back. Hands are given relative to their shoulder; feet are given in the
 *  100 × 100 box (the floor is at y = 90). `knee`/`elbow` (where given) set a joint directly instead of working it out. */
export interface Pose {
  hip: Pt;
  t: number;
  hand: Pt;
  foot: Pt;
  /** The far side's hand and foot (side view) or the left ones (front view, `hand`/`foot` being the right). */
  hand2?: Pt;
  foot2?: Pt;
  /** Which way joints bend: a direction they should point (default knees forward, elbows down). */
  kneeDir?: Pt;
  elbowDir?: Pt;
  /** The far (side view) or left (front view) side's bend directions, when they differ. */
  kneeDir2?: Pt;
  elbowDir2?: Pt;
  knee?: Pt;
  knee2?: Pt;
  elbow?: Pt;
  elbow2?: Pt;
  /** Where the toes are (side view only; a front view ignores them), when the foot shouldn't simply follow the shin: a
   *  calf raise's toes stay on the floor as the heel lifts. `toe2` is the far foot's, given on its own: it never copies
   *  `toe`. Set in both positions of a demo or in neither, so the toes never snap mid-rep (tested). */
  toe?: Pt;
  toe2?: Pt;
}

export interface Joints {
  head: Pt;
  neck: Pt;
  shoulder: Pt;
  shoulder2: Pt;
  elbow: Pt;
  elbow2: Pt;
  hand: Pt;
  hand2: Pt;
  hip: Pt;
  hip2: Pt;
  knee: Pt;
  knee2: Pt;
  foot: Pt;
  foot2: Pt;
  heel: Pt;
  heel2: Pt;
  toe: Pt;
  toe2: Pt;
}

const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const len = (a: Pt): number => Math.hypot(a[0], a[1]);
const scale = (a: Pt, k: number): Pt => [a[0] * k, a[1] * k];
const rad = (d: number): number => (d * Math.PI) / 180;

/** The middle joint of a two-bone limb from `root` towards `target`, bending towards `prefer`. If the target is out of
 *  reach the limb points straight at it (and the end stops short), so lengths never stretch. */
export function bend(root: Pt, target: Pt, a: number, b: number, prefer: Pt): { mid: Pt; end: Pt } {
  // With the target on the root there is no direction to aim along: aim the way the joint should bend instead.
  const v0 = sub(target, root),
    v: Pt = len(v0) > 1e-6 ? v0 : len(prefer) > 1e-6 ? prefer : [0, 1];
  const d0 = len(v);
  const d = Math.min(Math.max(d0, Math.abs(a - b) + 1e-6), a + b - 1e-6);
  const u = scale(v, 1 / d0),
    end = add(root, scale(u, d));
  const cos = (a * a + d * d - b * b) / (2 * a * d),
    ang = Math.acos(Math.max(-1, Math.min(1, cos)));
  const rot = (s: number): Pt => {
    const c = Math.cos(s * ang),
      n = Math.sin(s * ang);
    return add(root, scale([u[0] * c - u[1] * n, u[0] * n + u[1] * c], a));
  };
  const m1 = rot(1),
    m2 = rot(-1),
    dot = (m: Pt) => (m[0] - root[0]) * prefer[0] + (m[1] - root[1]) * prefer[1];
  // A bend direction along the limb can't choose a side: then bend towards the person's front (x grows), or down.
  const tie = Math.abs(dot(m1) - dot(m2)) < 1e-9,
    side = (m: Pt) => (m[0] - root[0]) * 1 + (m[1] - root[1]) * 0.001;
  return { mid: tie ? (side(m1) >= side(m2) ? m1 : m2) : dot(m1) >= dot(m2) ? m1 : m2, end };
}

/** A foot's heel and toes. Side view: at right angles to the shin, toes forward, unless the toes are given; never
 *  through the floor (it tilts towards flat, toes forward, until the lower end rests on it; the toes always point
 *  forward there, so a shin passing level can't flip them. A kneeling foot that should point back gives its toes).
 *  Front view: a short flat line under the ankle, as a foot seen end-on. */
export function footOf(knee: Pt, ankle: Pt, view: View, toe?: Pt): { heel: Pt; toe: Pt } {
  if (view === 'front') return { heel: [ankle[0] - 2, ankle[1]], toe: [ankle[0] + 2, ankle[1]] };
  if (toe) {
    const v = sub(toe, ankle),
      l = len(v);
    const u: Pt = l > 1e-6 ? scale(v, 1 / l) : [1, 0];
    return { heel: sub(ankle, scale(u, LEN.heel)), toe };
  }
  const d = sub(ankle, knee),
    l = len(d);
  let u: Pt = l > 1e-6 ? [d[1] / l, -d[0] / l] : [1, 0];
  const room = Math.max(0, FLOOR - ankle[1]),
    clamp = (x: number) => Math.max(-1, Math.min(1, x));
  if (ankle[1] + u[1] * LEN.foot > FLOOR) {
    const dy = clamp(room / LEN.foot);
    u = [Math.sqrt(1 - dy * dy), dy];
  } else if (ankle[1] - u[1] * LEN.heel > FLOOR) {
    const dy = -clamp(room / LEN.heel);
    u = [Math.sqrt(1 - dy * dy), dy];
  }
  return { heel: sub(ankle, scale(u, LEN.heel)), toe: add(ankle, scale(u, LEN.foot)) };
}

/** Where every joint is for a pose. */
/** Which way knees and elbows bend when a position doesn't say: knees forward, elbows down and a little back (a
 *  hanging arm then still has a side to bend to, so it can't flip from one side to the other). */
const KNEE_DIR: Pt = [1, 0],
  ELBOW_DIR: Pt = [-0.3, 1];

/** Every optional part of a position filled in as the figure would draw it, so two positions blend smoothly even
 *  when only one of them names, say, which way the elbow bends. */
function filled(p: Pose): Pose {
  const kd = p.kneeDir ?? KNEE_DIR,
    ed = p.elbowDir ?? ELBOW_DIR;
  return {
    ...p,
    hand2: p.hand2 ?? p.hand,
    foot2: p.foot2 ?? p.foot,
    kneeDir: kd,
    elbowDir: ed,
    kneeDir2: p.kneeDir2 ?? kd,
    elbowDir2: p.elbowDir2 ?? ed,
  };
}

export function joints(p: Pose, view: View = 'side'): Joints {
  const up: Pt = [Math.sin(rad(p.t)), -Math.cos(rad(p.t))],
    spine = add(p.hip, scale(up, LEN.torso)),
    across: Pt = [-up[1], up[0]];
  const sh = view === 'front' ? 7 : 0,
    hp = view === 'front' ? 5 : 0;
  // Front view: shoulder and hip are to the person's right (left of the picture) for the first side.
  const shoulder = add(spine, scale(across, -sh)),
    shoulder2 = add(spine, scale(across, sh)),
    hip = add(p.hip, scale(across, -hp)),
    hip2 = add(p.hip, scale(across, hp));
  const neck = add(spine, scale(up, LEN.neck)),
    head = add(neck, scale(up, LEN.head));
  const kd = p.kneeDir ?? KNEE_DIR,
    ed = p.elbowDir ?? ELBOW_DIR;
  const arm = (s: Pt, rel: Pt, dir: Pt, el?: Pt): { mid: Pt; end: Pt } =>
    el ? { mid: el, end: add(s, rel) } : bend(s, add(s, rel), LEN.upperArm, LEN.forearm, dir);
  const leg = (h: Pt, f: Pt, dir: Pt, kn?: Pt): { mid: Pt; end: Pt } =>
    kn ? { mid: kn, end: f } : bend(h, f, LEN.thigh, LEN.shin, dir);
  const a1 = arm(shoulder, p.hand, ed, p.elbow),
    a2 = arm(shoulder2, p.hand2 ?? p.hand, p.elbowDir2 ?? ed, p.elbow2 ?? p.elbow),
    l1 = leg(hip, p.foot, kd, p.knee),
    l2 = leg(hip2, p.foot2 ?? p.foot, p.kneeDir2 ?? kd, p.knee2 ?? p.knee);
  const f1 = footOf(l1.mid, l1.end, view, p.toe),
    f2 = footOf(l2.mid, l2.end, view, p.toe2);
  return {
    head,
    neck,
    shoulder,
    shoulder2,
    elbow: a1.mid,
    elbow2: a2.mid,
    hand: a1.end,
    hand2: a2.end,
    hip,
    hip2,
    knee: l1.mid,
    knee2: l2.mid,
    foot: l1.end,
    foot2: l2.end,
    heel: f1.heel,
    heel2: f2.heel,
    toe: f1.toe,
    toe2: f2.toe,
  };
}

/** A smooth in-and-out blend from 0 to 1. */
export const ease = (x: number): number => (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, x)))) / 2;

const mix = (a: number, b: number, f: number): number => a + (b - a) * f;
const mixPt = (a: Pt, b: Pt, f: number): Pt => [mix(a[0], b[0], f), mix(a[1], b[1], f)];

/** A position part-way between two (f from 0 to 1). The positions are blended and the figure is worked out again, so
 *  limbs keep their length all through the rep (blending the joints themselves would shrink them mid-rep). A joint
 *  set directly is blended only when both positions set it; otherwise it is worked out. Missing parts are filled in
 *  first, so nothing snaps when only one position names them (toes are the exception: a demo sets them in both
 *  positions or neither, tested). */
export function blendPose(a: Pose, b: Pose, f: number): Pose {
  if (f <= 0) return a;
  const out: Pose = {
    hip: mixPt(a.hip, b.hip, f),
    t: mix(a.t, b.t, f),
    hand: mixPt(a.hand, b.hand, f),
    foot: mixPt(a.foot, b.foot, f),
  };
  const fa = filled(a),
    fb = filled(b);
  for (const k of ['hand2', 'foot2', 'kneeDir', 'elbowDir', 'kneeDir2', 'elbowDir2'] as const) {
    const p = fa[k],
      q = fb[k];
    if (p && q) out[k] = mixPt(p, q, f);
  }
  for (const k of ['knee', 'knee2', 'elbow', 'elbow2', 'toe', 'toe2'] as const) {
    const p = a[k],
      q = b[k];
    if (p && q) out[k] = mixPt(p, q, f);
  }
  return out;
}

/** Where one rep is at time `ms` for a rep lasting `period` ms: out (40%), hold (10%), back (40%), rest (10%). Four
 *  seconds a rep is slow enough to follow. */
export const REP_MS = 4000;
export function repAt(ms: number, period = REP_MS): number {
  const x = (((ms % period) + period) % period) / period;
  if (x < 0.4) return ease(x / 0.4);
  if (x < 0.5) return 1;
  if (x < 0.9) return 1 - ease((x - 0.5) / 0.4);
  return 0;
}

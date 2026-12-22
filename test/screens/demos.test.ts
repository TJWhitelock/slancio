// Exercise demos: every starter exercise has one; hands and feet land where they should; limbs keep their length all
// through the rep; everything stays inside the picture; the rep timing is right; and the video link is a plain search.
import { describe, expect, it } from 'vitest';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { ALL_DEMOS, DEMO_ALIASES, demoFor, videoUrl } from '../../src/shared/content/demos.ts';
import { LEN, bend, blendPose, footOf, joints, repAt, type Pt } from '../../src/shared/content/figure.ts';
import { frameFor, repShapes, shapes, type Shape } from '../../src/shared/content/draw.ts';

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const box = (s: Shape): [number, number, number, number] =>
  s.k === 'line'
    ? [Math.min(s.a[0], s.b[0]), Math.min(s.a[1], s.b[1]), Math.max(s.a[0], s.b[0]), Math.max(s.a[1], s.b[1])]
    : s.k === 'circle'
      ? [s.c[0] - s.r, s.c[1] - s.r, s.c[0] + s.r, s.c[1] + s.r]
      : [s.x, s.y, s.x + s.w, s.y + s.h];

describe('which exercises have demos', () => {
  it('has one for every exercise in the starter workouts', () => {
    const ids = Object.values(defaultCfg().workouts).flatMap((w) => w.items.map((e) => e.id));
    expect(ids.length).toBeGreaterThan(10);
    for (const id of ids) expect(demoFor(id), id).not.toBeNull();
  });
  it('has one for both calf raises (owner, 17 Dec: the figure has feet now)', () => {
    for (const id of ['calf', 'slcalf']) expect(demoFor(id), id).not.toBeNull();
  });
  it('has none for an exercise added by hand or a trick name, and aliases point at real demos', () => {
    for (const k of ['xk3j9a2', '__proto__', 'constructor', 'toString', 'hasOwnProperty'])
      expect(demoFor(k), k).toBeNull();
    for (const to of Object.values(DEMO_ALIASES)) expect(ALL_DEMOS[to]).toBeDefined();
  });
});

describe('each demo', () => {
  for (const [id, d] of Object.entries(ALL_DEMOS)) {
    it(`${id}: says where you feel it and gives 2 or 3 points`, () => {
      expect(d.feel.length).toBeGreaterThan(5);
      expect(d.points.length).toBeGreaterThanOrEqual(2);
      expect(d.points.length).toBeLessThanOrEqual(3);
    });
    it(`${id}: puts hands and feet where they are meant to be, start and end`, () => {
      for (const p of [d.a, d.b]) {
        const j = joints(p, d.view);
        if (!p.knee) expect(dist(j.foot, p.foot), `${id} foot`).toBeLessThan(0.1);
        if (!p.knee2 && p.foot2) expect(dist(j.foot2, p.foot2), `${id} foot2`).toBeLessThan(0.1);
        if (!p.elbow)
          expect(dist(j.hand, [j.shoulder[0] + p.hand[0], j.shoulder[1] + p.hand[1]]), `${id} hand`).toBeLessThan(0.1);
      }
    });
    it(`${id}: keeps every limb its length all through the rep`, () => {
      // A limb the engine works out keeps its true length. A joint set directly can look shorter (seen end-on), but
      // part-way through it is never shorter or longer than at the start or the end, so it can't collapse mid-rep.
      const at = (f: number) => {
        const p = blendPose(d.a, d.b, f),
          j = joints(p, d.view);
        return {
          p,
          seg: {
            upperArm: dist(j.shoulder, j.elbow),
            forearm: dist(j.elbow, j.hand),
            upperArm2: dist(j.shoulder2, j.elbow2),
            forearm2: dist(j.elbow2, j.hand2),
            thigh: dist(j.hip, j.knee),
            shin: dist(j.knee, j.foot),
            thigh2: dist(j.hip2, j.knee2),
            shin2: dist(j.knee2, j.foot2),
          },
        };
      };
      const s0 = at(0).seg,
        s1 = at(1).seg;
      // A still demo (Team and Racket sport's outward turns, 22 Dec) is only ever drawn at its start and end.
      for (const f of d.still ? [0, 1] : Array.from({ length: 21 }, (_, i) => i / 20)) {
        const i = f * 20;
        const { p, seg } = at(f);
        const free = {
          upperArm: !p.elbow,
          forearm: !p.elbow,
          upperArm2: !(p.elbow2 ?? p.elbow),
          forearm2: !(p.elbow2 ?? p.elbow),
          thigh: !p.knee,
          shin: !p.knee,
          thigh2: !(p.knee2 ?? p.knee),
          shin2: !(p.knee2 ?? p.knee),
        };
        const want = {
          upperArm: LEN.upperArm,
          forearm: LEN.forearm,
          upperArm2: LEN.upperArm,
          forearm2: LEN.forearm,
          thigh: LEN.thigh,
          shin: LEN.shin,
          thigh2: LEN.thigh,
          shin2: LEN.shin,
        };
        for (const k of Object.keys(seg) as (keyof typeof seg)[]) {
          if (free[k]) expect(seg[k], `${id} ${k} at ${i / 20}`).toBeCloseTo(want[k], 3);
          else {
            expect(seg[k], `${id} ${k} at ${i / 20}`).toBeGreaterThanOrEqual(Math.min(s0[k], s1[k]) - 0.3);
            expect(seg[k], `${id} ${k} at ${i / 20}`).toBeLessThanOrEqual(Math.max(s0[k], s1[k]) + 0.3);
          }
        }
        const j = joints(p, d.view),
          mid: Pt = [(j.hip[0] + j.hip2[0]) / 2, (j.hip[1] + j.hip2[1]) / 2];
        expect(dist(mid, j.neck), `${id} spine at ${i / 20}`).toBeCloseTo(LEN.torso + LEN.neck, 3);
      }
    });
    it(`${id}: moves smoothly, with no joint jumping between moments`, () => {
      // A still demo never moves: its two pictures only.
      if (d.still) return;
      let prev = joints(blendPose(d.a, d.b, 0), d.view);
      for (let i = 1; i <= 100; i++) {
        const j = joints(blendPose(d.a, d.b, i / 100), d.view);
        for (const k of Object.keys(j) as (keyof typeof j)[])
          expect(dist(j[k], prev[k]), `${id} ${k} at ${i / 100}`).toBeLessThanOrEqual(2);
        prev = j;
      }
    });
    it(`${id}: keeps every shape inside the picture all through the rep`, () => {
      for (const list of repShapes(d))
        for (const s of list) {
          const [l, t, r, b] = box(s);
          expect(Math.min(l, t), id).toBeGreaterThanOrEqual(0);
          expect(Math.max(r, b), id).toBeLessThanOrEqual(100);
        }
    });
  }
});

describe('Team and Racket sport (22 Dec, the team-racket plan 2.3)', () => {
  it('the side lunges move; the outward turns are start and end only; no drawing for the Pallof press, the side plank or the side-lying raise', () => {
    for (const id of ['gobletside', 'bwside']) {
      expect(ALL_DEMOS[id], id).toBeDefined();
      expect(ALL_DEMOS[id]?.still, id).toBeUndefined();
      expect(ALL_DEMOS[id]?.view, id).toBe('front');
    }
    for (const id of ['cableer', 'bander', 'dber']) expect(ALL_DEMOS[id]?.still, id).toBe(true);
    for (const id of ['pallof', 'sideadd', 'sideplank']) expect(demoFor(id), id).toBeNull();
    // Only these two are still: every other demo moves as before.
    expect(
      Object.entries(ALL_DEMOS)
        .filter(([, d]) => d.still)
        .map(([k]) => k)
        .sort(),
    ).toEqual(['bander', 'cableer', 'dber']);
    // The goblet side lunge holds a weight at the chest; the bodyweight one doesn't.
    expect(ALL_DEMOS.gobletside?.props.some((p) => p.k === 'weight')).toBe(true);
    expect(ALL_DEMOS.bwside?.props).toEqual([]);
  });
  it('the side lunge holding a support has its own demo: it holds a chair or a wall, as its cue says (review, 22 Dec)', () => {
    const d = ALL_DEMOS.sidesup;
    if (!d) throw new Error('no sidesup');
    expect(DEMO_ALIASES.sidesup).toBeUndefined();
    expect(demoFor('sidesup')).toBe(d);
    expect(d.points.join(' ')).toMatch(/sturdy chair or a wall/);
    expect(d.points.join(' ')).not.toMatch(/chest/);
    // The support is drawn in front, and both hands rest on its top at the start and the end.
    const box = d.props.find((p) => p.k === 'box');
    if (box?.k !== 'box') throw new Error('no support drawn');
    for (const p of [d.a, d.b]) {
      const j = joints(p, d.view);
      for (const h of [j.hand, j.hand2]) {
        expect(h[1]).toBeCloseTo(box.y, 0);
        expect(h[0]).toBeGreaterThanOrEqual(box.x);
        expect(h[0]).toBeLessThanOrEqual(box.x + box.w);
      }
    }
  });
  it('the side-lying dumbbell outward turn: lying down, the elbow pinned, the forearm down at the start and up at the end', () => {
    const d = ALL_DEMOS.dber;
    if (!d) throw new Error('no dber');
    const a = joints(d.a, d.view),
      b = joints(d.b, d.view);
    // Lying: the spine runs along the floor.
    expect(Math.abs(a.neck[1] - a.hip[1])).toBeLessThan(1);
    expect(a.elbow).toEqual(b.elbow);
    for (const j of [a, b]) expect(dist(j.shoulder, j.elbow)).toBeCloseTo(LEN.upperArm, 3);
    // Up at the end, its true length; down across the front at the start, so partly towards you and shorter, never longer.
    expect(dist(b.elbow, b.hand)).toBeCloseTo(LEN.forearm, 3);
    expect(dist(a.elbow, a.hand)).toBeLessThan(LEN.forearm);
    expect(a.hand[1]).toBeGreaterThan(a.elbow[1] + 4);
    expect(b.hand[1]).toBeLessThan(b.elbow[1] - 12);
    expect(d.props.some((p) => p.k === 'weight' && p.at === 'hand')).toBe(true);
    expect(d.points.join(' ')).toMatch(/side/);
  });
  it('a still demo’s elbow stays pinned at the side, its forearm its true length when turned out', () => {
    for (const id of ['cableer', 'bander']) {
      const d = ALL_DEMOS[id];
      if (!d) throw new Error(id);
      const a = joints(d.a, d.view),
        b = joints(d.b, d.view);
      expect(a.elbow, id).toEqual(b.elbow);
      expect(dist(b.elbow, b.hand), id).toBeCloseTo(LEN.forearm, 0);
      expect(dist(a.shoulder, a.elbow), id).toBeCloseTo(LEN.upperArm, 3);
      // Turned out: the hand ends further from the body's middle than it starts.
      expect(Math.abs(b.hand[0] - 50), id).toBeGreaterThan(Math.abs(a.hand[0] - 50));
    }
  });
  it('the side lunge: the feet stay put, the hips go down and to one side', () => {
    for (const id of ['gobletside', 'bwside']) {
      const d = ALL_DEMOS[id];
      if (!d) throw new Error(id);
      expect(d.a.foot, id).toEqual(d.b.foot);
      expect(d.a.foot2, id).toEqual(d.b.foot2);
      expect(d.b.hip[1], id).toBeGreaterThan(d.a.hip[1] + 8);
      expect(Math.abs(d.b.hip[0] - d.a.hip[0]), id).toBeGreaterThan(8);
    }
  });
});

describe('the figure engine', () => {
  it('bends a limb towards the side asked for, and never stretches it', () => {
    const fwd = bend([0, 0], [0, 30], 19, 19, [1, 0]),
      back = bend([0, 0], [0, 30], 19, 19, [-1, 0]);
    expect(fwd.mid[0]).toBeGreaterThan(0);
    expect(back.mid[0]).toBeLessThan(0);
    const far = bend([0, 0], [0, 100], 19, 19, [1, 0]);
    expect(dist([0, 0], far.end)).toBeLessThan(38);
    expect(dist([0, 0], far.mid)).toBeCloseTo(19, 3);
  });
  it('copes with a target on the root, or a bend direction along the limb', () => {
    const on = bend([10, 10], [10, 10], 19, 19, [1, 0]);
    expect(Number.isFinite(on.mid[0]) && Number.isFinite(on.mid[1])).toBe(true);
    expect(dist([10, 10], on.mid)).toBeCloseTo(19, 3);
    const along = bend([0, 0], [0, 30], 19, 19, [0, 1]);
    expect(Number.isFinite(along.mid[0]) && Number.isFinite(along.mid[1])).toBe(true);
    expect(dist([0, 0], along.mid)).toBeCloseTo(19, 3);
  });
  it('blends positions, not joints, so the start and end are exact', () => {
    const d = ALL_DEMOS.curl;
    if (!d) throw new Error('no curl');
    expect(blendPose(d.a, d.b, 0)).toEqual(d.a);
    expect(blendPose(d.a, d.b, 1).hand).toEqual(d.b.hand);
  });
  it('times a rep slowly enough to follow: out 40%, hold 10%, back 40%, rest 10% of 4 s', () => {
    expect(repAt(0)).toBe(0);
    expect(repAt(1600)).toBeCloseTo(1, 5);
    expect(repAt(1800)).toBe(1);
    expect(repAt(3600)).toBeCloseTo(0, 5);
    expect(repAt(3800)).toBe(0);
    expect(repAt(4000 + 1800)).toBe(1);
    expect(repAt(800)).toBeGreaterThan(0.4);
    expect(repAt(800)).toBeLessThan(0.6);
  });
});

describe('the feet (owner, 17 Dec: a foot on every figure, gym demos too)', () => {
  const footLen = (j: ReturnType<typeof joints>, n: '' | '2') => dist(j[`heel${n}` as 'heel'], j[`toe${n}` as 'toe']);
  for (const [id, d] of Object.entries(ALL_DEMOS)) {
    it(`${id}: both feet stay on or above the floor, all through the rep`, () => {
      for (let i = 0; i <= 20; i++) {
        const j = joints(blendPose(d.a, d.b, i / 20), d.view);
        for (const k of ['heel', 'toe', 'heel2', 'toe2'] as const)
          expect(j[k][1], `${id} ${k} at ${i / 20}`).toBeLessThanOrEqual(90.001);
      }
    });
    it(`${id}: a foot keeps its length (side view), and toes set by the demo land exactly there`, () => {
      for (const f of [0, 0.5, 1]) {
        const p = blendPose(d.a, d.b, f),
          j = joints(p, d.view);
        for (const n of ['', '2'] as const) {
          const toe = n ? p.toe2 : p.toe;
          if (toe && (f === 0 || f === 1)) expect(dist(j[`toe${n}` as 'toe'], toe), `${id} toe${n}`).toBeLessThan(0.01);
          if (!toe && d.view === 'side')
            expect(footLen(j, n), `${id} foot${n} at ${f}`).toBeCloseTo(LEN.foot + LEN.heel, 3);
        }
      }
    });
    it(`${id}: draws a foot on each leg`, () => {
      const j = joints(d.a, d.view),
        s = shapes(j, d.view, d.props),
        has = (a: Pt, b: Pt) => s.some((x) => x.k === 'line' && dist(x.a, a) < 1e-9 && dist(x.b, b) < 1e-9);
      expect(has(j.heel, j.toe), `${id} near foot`).toBe(true);
      expect(has(j.heel2, j.toe2), `${id} far foot`).toBe(true);
    });
  }
  it('standing, the foot lies flat on the floor and points forwards', () => {
    const j = joints({ hip: [50, 52.5], t: 0, hand: [0, 26], foot: [50, 90] });
    expect(j.heel[1]).toBeCloseTo(90, 3);
    expect(j.toe[1]).toBeCloseTo(90, 3);
    expect(j.toe[0]).toBeGreaterThan(j.foot[0]);
    expect(j.heel[0]).toBeLessThan(j.foot[0]);
  });
  it('seen from the front, each foot is a short flat line under the ankle', () => {
    const j = joints({ hip: [50, 52.5], t: 0, hand: [0, 26], foot: [45, 90], foot2: [55, 90] }, 'front');
    for (const [h, t, a] of [
      [j.heel, j.toe, j.foot],
      [j.heel2, j.toe2, j.foot2],
    ] as const) {
      expect(h[1]).toBeCloseTo(a[1], 6);
      expect(t[1]).toBeCloseTo(a[1], 6);
      expect(dist(h, t)).toBeCloseTo(4, 6);
    }
  });
  it('a calf raise keeps its toes put all through the rep while the heel rises steadily', () => {
    for (const id of ['calf', 'slcalf']) {
      const d = demoFor(id);
      if (!d) throw new Error(id);
      let heel = Number.POSITIVE_INFINITY;
      for (let i = 0; i <= 20; i++) {
        const j = joints(blendPose(d.a, d.b, i / 20), d.view);
        expect(j.toe[0], `${id} toe x at ${i / 20}`).toBeCloseTo(56.5, 6);
        expect(j.toe[1], `${id} toe y at ${i / 20}`).toBeCloseTo(90, 6);
        if (id === 'calf') expect(dist(j.toe2, [56.5, 90]), `${id} toe2 at ${i / 20}`).toBeLessThan(1e-6);
        expect(j.heel[1], `${id} heel at ${i / 20}`).toBeLessThanOrEqual(heel + 1e-9);
        heel = j.heel[1];
      }
    }
  });
  it('every demo sets its toes in both positions or in neither, so they never snap mid-rep', () => {
    for (const [id, d] of Object.entries(ALL_DEMOS))
      for (const k of ['toe', 'toe2'] as const) expect(!!d.a[k], `${id} ${k}`).toBe(!!d.b[k]);
  });
  it('every foot moves smoothly: no heel or toe jumps between moments of a rep', () => {
    for (const [id, d] of Object.entries(ALL_DEMOS)) {
      let prev = joints(blendPose(d.a, d.b, 0), d.view);
      for (let i = 1; i <= 400; i++) {
        const j = joints(blendPose(d.a, d.b, i / 400), d.view);
        for (const k of ['heel', 'toe', 'heel2', 'toe2'] as const)
          expect(dist(j[k], prev[k]), `${id} ${k} at ${i / 400}`).toBeLessThanOrEqual(1.2);
        prev = j;
      }
    }
  });
  it('a foot near the floor points forwards whichever way the shin leans, so it never flips', () => {
    for (let deg = -80; deg <= 80; deg += 0.5) {
      const r = (deg * Math.PI) / 180,
        ankle: Pt = [50, 90],
        knee: Pt = [50 - 19 * Math.sin(r), 90 - 19 * Math.cos(r)],
        f = footOf(knee, ankle, 'side');
      expect(f.toe[0], `${deg}`).toBeGreaterThan(ankle[0]);
      expect(f.toe[1], `${deg}`).toBeLessThanOrEqual(90.001);
      expect(f.heel[1], `${deg}`).toBeLessThanOrEqual(90.001);
    }
    // A shin lying level just above the floor (a kneeling leg): the toes still point forwards, never flipping.
    const a = footOf([30, 88.9], [49, 89], 'side'),
      b = footOf([30, 89.1], [49, 89], 'side');
    expect(dist(a.toe, b.toe)).toBeLessThan(0.5);
  });
  it('a calf raise lifts the heel and keeps the toes on the floor', () => {
    for (const id of ['calf', 'slcalf']) {
      const d = demoFor(id);
      if (!d) throw new Error(id);
      const a = joints(d.a, d.view),
        b = joints(d.b, d.view);
      expect(a.heel[1] - b.heel[1], id).toBeGreaterThan(3);
      expect(b.toe[1], id).toBeGreaterThan(89.9);
      expect(Math.abs(b.toe[0] - a.toe[0]), id).toBeLessThan(1);
    }
  });
});

describe('framing the picture', () => {
  it('fits every shape of the whole rep inside a square frame within the box', () => {
    for (const [id, d] of Object.entries(ALL_DEMOS)) {
      const all = repShapes(d),
        [x, y, w, h] = frameFor(all);
      expect(w, id).toBe(h);
      expect(Math.min(x, y), id).toBeGreaterThanOrEqual(0);
      expect(Math.max(x + w, y + h), id).toBeLessThanOrEqual(100.0001);
      for (const list of all)
        for (const s of list) {
          const [l, t, r, b] = box(s);
          expect(l, id).toBeGreaterThanOrEqual(x - 0.001);
          expect(t, id).toBeGreaterThanOrEqual(y - 0.001);
          expect(r, id).toBeLessThanOrEqual(x + w + 0.001);
          expect(b, id).toBeLessThanOrEqual(y + h + 0.001);
        }
    }
    const hip = ALL_DEMOS.hipthrust;
    if (!hip) throw new Error('no hip thrust');
    expect(frameFor(repShapes(hip))[2]).toBeLessThan(90);
  });
});

describe('the video link', () => {
  it('is a YouTube search for the exercise, with the name safely encoded', () => {
    expect(videoUrl('Hip thrust')).toBe(
      'https://www.youtube.com/results?search_query=Hip%20thrust%20exercise%20how%20to',
    );
    const u = new URL(videoUrl('Cable kickback (per leg) & "glutes" <b>'));
    expect(u.origin).toBe('https://www.youtube.com');
    expect(u.searchParams.get('search_query')).toBe('Cable kickback (per leg) & "glutes" <b> exercise how to');
  });
});

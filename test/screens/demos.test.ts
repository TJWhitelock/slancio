// Exercise demos: every starter exercise has one; hands and feet land where they should; limbs keep their length all
// through the rep; everything stays inside the picture; the rep timing is right; and the video link is a plain search.
import { describe, expect, it } from 'vitest';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { ALL_DEMOS, DEMO_ALIASES, demoFor, videoUrl } from '../../src/shared/content/demos.ts';
import { LEN, bend, blendPose, joints, repAt, type Pt } from '../../src/shared/content/figure.ts';
import { frameFor, repShapes, type Shape } from '../../src/shared/content/draw.ts';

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
      for (let i = 0; i <= 20; i++) {
        const { p, seg } = at(i / 20);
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

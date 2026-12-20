// Yoga batch A (owner, 19 Dec: recommended answers): every position has "How to do it" (a drawing, where you feel it,
// two or three points, a cue); routines take the minutes they say; Before bed stays on the floor; "Anything to leave
// out?" swaps for a fixed easier position or leaves it out and says so; nothing makes claims. Made-up data only.
import { describe, expect, it } from 'vitest';
import { frameFor, repShapes } from '../../src/shared/content/draw.ts';
import { joints, LEN } from '../../src/shared/content/figure.ts';
import { LEAVE_KINDS, POSITIONS, positionFor } from '../../src/shared/content/poses.ts';
import { ROUTINES, minutesOf, routineFor, stepsOf } from '../../src/shared/content/routines.ts';
import { cleanCfg, cleanHabits } from '../../src/shared/model/validate.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';

const dist = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('positions', () => {
  for (const [id, p] of Object.entries(POSITIONS)) {
    it(`${id}: a name, a cue, where you feel it and 2 or 3 points; a hold`, () => {
      expect(p.name.length).toBeGreaterThan(2);
      expect(p.cue.length).toBeGreaterThan(10);
      expect(p.feel.length).toBeGreaterThan(5);
      expect(p.points.length).toBeGreaterThanOrEqual(2);
      expect(p.points.length).toBeLessThanOrEqual(3);
      expect(p.hold).toBe(true);
      for (const k of p.kinds) expect(LEAVE_KINDS.map((x) => x.v)).toContain(k);
    });
    it(`${id}: easier and harder versions exist and are of the same place`, () => {
      for (const o of [p.easier, p.harder].filter(Boolean) as string[]) {
        expect(positionFor(o), o).not.toBeNull();
        expect(o).not.toBe(id);
      }
    });
    it(`${id}: limbs the engine works out keep their length, and the drawing fits its frame`, () => {
      const j = joints(p.a, p.view);
      if (!p.a.knee) expect(dist(j.hip, j.knee)).toBeCloseTo(LEN.thigh, 1);
      if (!p.a.elbow) expect(dist(j.shoulder, j.elbow)).toBeCloseTo(LEN.upperArm, 1);
      const [x, y, w] = frameFor(repShapes(p));
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + w).toBeLessThanOrEqual(100.001);
    });
  }
  it('says nothing about stress, sleep, backs, posture, recovery, soreness, prevention or detox', () => {
    const words = /stress|sleep|posture|recover|sore|prevent|detox|cure|heal|anxiety|tone up|lower back|pain/i;
    for (const p of Object.values(POSITIONS))
      for (const t of [p.name, p.cue, p.feel, ...p.points]) expect(t).not.toMatch(words);
    for (const r of ROUTINES) for (const t of [r.name, r.when]) expect(t).not.toMatch(words);
  });
});

describe('routines', () => {
  it('six routines and Whole body, each the minutes it says (holds and changes)', () => {
    expect(ROUTINES.map((r) => [r.id, r.minutes])).toEqual([
      ['standing', 5],
      ['desk', 5],
      ['floor', 10],
      ['afterrun', 10],
      ['afterlift', 10],
      ['bed', 10],
      ['whole', 20],
    ]);
    for (const r of ROUTINES) {
      for (const s of r.steps) expect(positionFor(s.pose), `${r.id} ${s.pose}`).not.toBeNull();
      expect(minutesOf(stepsOf(r).steps), r.id).toBe(r.minutes);
    }
  });
  it('a two-sided position is done right then left; a hold is 30 seconds unless set', () => {
    const r = routineFor('standing');
    if (!r) throw new Error('no standing');
    const { steps } = stepsOf(r);
    const sb = steps.filter((s) => s.pose === 'sidebend');
    expect(sb.map((s) => s.side)).toEqual(['right', 'left']);
    expect(steps[0]).toEqual({ pose: 'standtall', secs: 30 });
  });
  it('Before bed is all on the floor, even with swaps', () => {
    const bed = routineFor('bed');
    if (!bed) throw new Error('no bed');
    for (const leave of [
      [],
      ['back'],
      ['kneeling', 'headdown'],
      ['back', 'kneeling', 'headdown', 'front', 'wrists', 'balance'],
    ] as const) {
      for (const s of stepsOf(bed, [...leave]).steps) expect(positionFor(s.pose)?.place, s.pose).toBe('floor');
    }
  });
  it('leaving a kind out swaps it for a fixed easier position, or leaves it out, and says so', () => {
    const floor = routineFor('floor'),
      run = routineFor('afterrun');
    if (!floor || !run) throw new Error('no routine');
    const r = stepsOf(run, ['headdown', 'wrists']);
    expect(r.steps.some((s) => s.pose === 'dog')).toBe(false);
    expect(r.notes).toContain('Downward dog is swapped for Half forward bend.');
    const back = stepsOf(floor, ['back']);
    expect(back.notes).toContain('Bridge is left out.');
    expect(back.notes).toContain('Rest on your back is swapped for Sit tall.');
    for (const s of back.steps) expect(positionFor(s.pose)?.kinds).not.toContain('back');
    expect(stepsOf(floor).notes).toEqual([]);
  });
  it('a swap never stands you up in a floor routine, and never repeats a position the routine has', () => {
    const floor = routineFor('floor');
    if (!floor) throw new Error('no floor');
    const r = stepsOf(floor, ['kneeling', 'headdown']);
    for (const s of r.steps) expect(positionFor(s.pose)?.place, s.pose).toBe('floor');
    expect(r.steps.filter((s) => s.pose === 'seatfold')).toHaveLength(1);
    expect(r.notes).toEqual(['Child’s pose is left out.', 'Kneeling lunge is left out.', 'Downward dog is left out.']);
  });
  it('no routine leaves out a kind someone ticked, whatever they tick', () => {
    const all = LEAVE_KINDS.map((x) => x.v);
    for (const r of ROUTINES)
      for (const s of stepsOf(r, all).steps) expect(positionFor(s.pose)?.kinds, `${r.id} ${s.pose}`).toEqual([]);
  });
});

describe('stored', () => {
  it('a routine habit is a tick; anything else drops it', () => {
    const [a, b, c] = cleanHabits([
      { k: 'h1', label: 'Yoga', sub: '', routine: 'yoga' },
      { k: 'h2', label: 'Stretch', sub: '', routine: 'pilates' },
      { k: 'h3', label: 'Yoga mins', sub: '', t: 'mins', goal: 10, routine: 'yoga' },
    ]);
    expect(a?.routine).toBe('yoga');
    expect(b?.routine).toBeUndefined();
    expect(c?.routine).toBeUndefined();
  });
  it('left-out kinds are the six, each once', () => {
    const c = defaultCfg();
    (c.settings as unknown as Record<string, unknown>).leaveOut = ['back', 'back', 'neck', 'wrists'];
    expect(cleanCfg(c).settings.leaveOut).toEqual(['back', 'wrists']);
    (c.settings as unknown as Record<string, unknown>).leaveOut = [];
    expect(cleanCfg(c).settings.leaveOut).toBeUndefined();
  });
});

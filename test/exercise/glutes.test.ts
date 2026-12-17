// "Extra glute work" (splits review C, 16 Dec): a switch on any split, not an aim of its own. It only ever adds glute
// sets, within the level's cap for every muscle, 4 sets an exercise (2 for new lifters) and 20 a session; it never
// changes which days are legs days; and a plan with it is saved as version 2, so an older app keeps it read-only rather
// than dropping the switch.
import { describe, expect, it } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanExercise, planVersion, type SplitChoice } from '../../src/shared/model/exercise.ts';
import { chooseSplit, legsDays } from '../../src/shared/model/exerciseplan.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import { fromSplit } from '../../src/shared/model/ownsplit.ts';
import { buildSplit, heavyLegs, SET_BANDS, SPLIT_KEYS, splitSets } from '../../src/shared/model/splits.ts';
import { cleanAnswers, gluteSets, recommend } from '../../src/shared/model/trainer.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON } from '../fixtures.ts';

const D = (n: number): string => addD(MON, n);
const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
const base = (): Cfg => {
  const c = defaultCfg();
  c.settings.start = MON;
  return c;
};
const LEVELS = ['new', 'some', 'experienced'] as const,
  PLACES = ['gym', 'home'] as const,
  AIMS = ['general', 'muscle', 'strength'] as const;

describe('Extra glute work', () => {
  it('never lowers the glutes, never passes a cap, and leaves the legs days as they were', () => {
    for (const id of SPLIT_KEYS)
      for (const level of LEVELS)
        for (const place of PLACES)
          for (const aim of AIMS) {
            const at = `${id} ${level} ${place} ${aim}`,
              o = { level, place, aim },
              off = buildSplit(id, o),
              on = buildSplit(id, { ...o, glutes: true });
            if (!off || !on) throw new Error(at);
            const band = SET_BANDS[level],
              before = splitSets(id, o),
              after = splitSets(id, { ...o, glutes: true });
            expect(after.glutes, at).toBeGreaterThanOrEqual(before.glutes);
            for (const [m, n] of Object.entries(after)) expect(n, `${at} ${m}`).toBeLessThanOrEqual(band.cap);
            for (const k of on.order) {
              const items = on.workouts[k]?.items ?? [];
              expect(
                items.reduce((n, e) => n + e.sets, 0),
                `${at} ${k}`,
              ).toBeLessThanOrEqual(20);
              for (const e of items) expect(e.sets, `${at} ${e.id}`).toBeLessThanOrEqual(band.perExercise);
              // Hip thrusts only where a heavy legs lift was already: the legs days don't move.
              expect(heavyLegs(items), `${at} ${k}`).toBe(heavyLegs(off.workouts[k]?.items ?? []));
            }
          }
  });
  it('adds glute sets where there is room: Full body 2 at the gym, some experience', () => {
    const o = { level: 'some' as const, place: 'gym' as const, aim: 'general' as const };
    expect(splitSets('fb2', { ...o, glutes: true }).glutes).toBeGreaterThan(splitSets('fb2', o).glutes);
    const ids = buildSplit('fb2', { ...o, glutes: true })?.workouts.fba?.items.map((e) => e.id) ?? [];
    expect(ids).toContain('hipthrust');
    // After the bigger lifts, before the small ones.
    expect(ids.indexOf('hipthrust')).toBeLessThan(ids.indexOf('latraise'));
    // At home, the home version.
    const home = buildSplit('fb2', { ...o, place: 'home', glutes: true })?.workouts.fba?.items.map((e) => e.id) ?? [];
    expect(home).not.toContain('hipthrust');
    expect(home.some((id) => /hipthrust/.test(id))).toBe(true);
  });
  it('the switch says the glutes’ weekly sets, and when it can add none', () => {
    const a = cleanAnswers({ days: 2, level: 'some', aim: 'general', place: 'gym' });
    const off = gluteSets('fb2', a),
      on = gluteSets('fb2', { ...a, glutes: true });
    expect(off.adds).toBe(true);
    expect(on.sets).toBeGreaterThan(off.sets);
    // New lifters on Upper/lower 4 already have about the most for their level.
    expect(gluteSets('ul4', cleanAnswers({ days: 4, level: 'new', place: 'home' })).adds).toBe(false);
  });
  it('is kept with the answers only when on, and the cards show the hip thrust', () => {
    expect(cleanAnswers({ glutes: true }).glutes).toBe(true);
    expect('glutes' in cleanAnswers({ glutes: 'yes' })).toBe(false);
    expect('glutes' in cleanAnswers({})).toBe(false);
    const a = cleanAnswers({ days: 2, level: 'some', aim: 'general', place: 'gym', glutes: true }),
      fb2 = recommend(a).cards.find((c) => c.id === 'fb2');
    expect(fb2?.workouts.flatMap((w) => w.items)).toContain('Hip thrust');
  });
  it('is stored with the split as version 2; switching it off goes back to version 1; Your own never has it', () => {
    const on = ok(chooseSplit(base(), { id: 'fb3', glutes: true }, D(7)));
    expect(on.exercise).toMatchObject({ v: 2, split: { id: 'fb3', glutes: true } });
    // Some experience at the gym on Full body 3 already has about the most it can, so nothing is added there; with
    // plenty of experience (a higher cap) there is room.
    const exp = ok(chooseSplit(base(), { id: 'fb3', level: 'experienced', glutes: true }, D(7)));
    expect(Object.values(exp.workouts).some((w) => w.items.some((e) => e.id === 'hipthrust'))).toBe(true);
    // Left out, it stays as it was (a new weekday or level keeps it).
    const kept = ok(chooseSplit(on, { id: 'fb3', level: 'experienced' }, D(7)));
    expect(kept.exercise).toMatchObject({ v: 2, split: { glutes: true } });
    const off = ok(chooseSplit(kept, { id: 'fb3', glutes: false }, D(7)));
    expect((off.exercise as { v: number; split: object }).v).toBe(1);
    expect('glutes' in (off.exercise as { split: object }).split).toBe(false);
    expect(legsDays(cleanExercise(off.exercise) as never)).toEqual(legsDays(cleanExercise(on.exercise) as never));
    const own = ok(chooseSplit(on, { id: 'own', own: fromSplit('fb3', { glutes: true }) }, D(7)));
    expect('glutes' in ((own.exercise as { split: object }).split ?? {})).toBe(false);
  });
  it('a stored plan keeps the switch only as true, and its version follows', () => {
    const split = { id: 'fb3', aim: 'general', level: 'some', place: 'gym', weekdays: [1, 3, 5], from: MON };
    expect(cleanExercise({ v: 2, split: { ...split, glutes: true } })).toMatchObject({ v: 2, split: { glutes: true } });
    const junk = cleanExercise({ v: 1, split: { ...split, glutes: 'yes' } }) as { v: number; split: object };
    expect(junk.v).toBe(1);
    expect('glutes' in junk.split).toBe(false);
    expect(planVersion({ split: { ...(junk.split as SplitChoice), glutes: true } })).toBe(2);
  });
});

describe('splits review r1 (16 Dec)', () => {
  it('a version-2 plan on the other device is merged like any other, never taking over this phone’s', () => {
    const mine = ok(chooseSplit(base(), { id: 'fb3', glutes: true }, D(7))),
      theirs = ok(chooseSplit(base(), { id: 'fb1' }, D(7)));
    expect(mine.exercise).toMatchObject({ v: 2 });
    expect(theirs.exercise).toMatchObject({ v: 2 });
    // This phone's plan stands from today, whichever side holds version 2.
    expect(mergePlan(mine, theirs, D(9)).exercise).toMatchObject({ v: 2, split: { id: 'fb3', glutes: true } });
    const old = ok(chooseSplit(base(), { id: 'ppl3' }, D(7)));
    expect(mergePlan(old, theirs, D(9)).exercise).toMatchObject({ v: 1, split: { id: 'ppl3' } });
    // A version this app can't read still comes over untouched.
    const newer = base();
    (newer as { exercise?: unknown }).exercise = { v: 3, x: 1 };
    expect(mergePlan(mine, newer, D(9)).exercise).toEqual({ v: 3, x: 1 });
  });
  it('Your own built from a split added later is version 2, so an older app can’t turn its base into Full body 3', () => {
    for (const b of ['fb1', 'ulfb3'] as const) {
      const c = ok(chooseSplit(base(), { id: 'own', own: fromSplit(b) }, D(7)));
      expect(c.exercise, b).toMatchObject({ v: 2, own: { base: b } });
      expect(cleanExercise(c.exercise), b).toMatchObject({ v: 2, own: { base: b } });
    }
    const fb3 = ok(chooseSplit(base(), { id: 'own', own: fromSplit('fb3') }, D(7)));
    expect(fb3.exercise).toMatchObject({ v: 1 });
  });
});

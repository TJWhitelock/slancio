// The weekly score (the owner, 14 Dec): one percentage for the week, the average of each target kept (each capped at
// 100%), and a good week at 75% or more. It replaces "days on plan", which needed 80% of every tick in a day (meals and
// habits included), so a month of workouts could read "0 of 28". Past weeks are scored the same way; good weeks
// already banked never drop. Made-up data only.
import { describe, expect, it } from 'vitest';
import { _setDocsForTest } from '../../src/app/lib/docs.ts';
import { GOOD_WEEK, goodWeek, weekScore } from '../../src/app/lib/dated.ts';
import { review, weekTargets } from '../../src/app/lib/week.ts';
import { goodWeeks, weekResult } from '../../src/app/lib/logbook.ts';
import { appSource } from '../../src/app/lib/logsource.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanBody } from '../../src/shared/model/validate.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';

// A fixed past week: Mon 16 to Sun 22 Nov 2026. Two workouts, 5 h study, protein 100 g, 150 brisk minutes a week.
const MON = '2026-11-16',
  SUN = '2026-11-22',
  NEXT_MON = '2026-11-23';
function seed(days: Record<string, Day> = {}, tweak: (c: Cfg) => void = () => {}): void {
  const c = defaultCfg();
  c.settings.start = '2026-11-09';
  c.settings.lifts = 2;
  c.settings.pilates = 0;
  c.settings.protein = 100;
  c.settings.track = { ...c.settings.track, food: 'meals', habits: true, study: true, train: true };
  tweak(c);
  const months: Record<string, { t: number; data: Record<string, Day> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: cleanBody({}) }, ...months });
}
const lift = (choice: string): Day => ({ gym: { choice, done: true } });
const study = (m: number): Day => ({ t: { s: { m, k: 'study', l: 'Study' } } });
const protein = (p: number): Day => ({ meals: { lunch: { id: 'x', n: 'Lentil soup', kcal: 400, p, done: true } } });
const merge = (...ds: Day[]): Day => Object.assign({}, ...ds);
/** A week where the workouts, study and walking were done and protein was hit on 4 days, but no other meal or habit was
 *  ticked: under the old rule, not one day on plan. */
function strongWeek(): Record<string, Day> {
  return {
    [MON]: merge(lift('lowerA'), study(120), protein(110), { brisk: 50 }),
    [addD(MON, 1)]: merge(study(60), protein(100), { brisk: 50 }),
    [addD(MON, 2)]: merge(lift('upper'), study(60), protein(95), { brisk: 50 }),
    [addD(MON, 3)]: merge(study(60), protein(100)),
  };
}

describe('the weekly score', () => {
  it('is the average of each target kept, each capped at 100%', () => {
    seed(strongWeek());
    const s = weekScore(MON, NEXT_MON);
    expect(s?.parts.map((x) => x.k)).toEqual(['lifts', 'study', 'protein', 'brisk']);
    // Workouts 2 of 2 (1), study 300 of 300 min (1), protein 4 of 7 days (0.571), brisk 150 of 150 (1).
    expect(s?.pct).toBeCloseTo((1 + 1 + 4 / 7 + 1) / 4, 2);
    expect(s?.good).toBe(true);
  });
  it('doing more than planned never counts for more than 100% of that target', () => {
    seed({ ...strongWeek(), [addD(MON, 4)]: merge(lift('lowerB'), study(240)) });
    const s = weekScore(MON, NEXT_MON);
    expect(s?.parts.find((x) => x.k === 'lifts')?.done).toBe(3);
    expect(s?.pct).toBeCloseTo((1 + 1 + 4 / 7 + 1) / 4, 2);
  });
  it('a good week is 75% or more', () => {
    expect(GOOD_WEEK).toBe(0.75);
    // Workouts 1 of 2, study 2 h of 5 h, protein 2 of 7, brisk 50 of 150: about 40%.
    seed({
      [MON]: merge(lift('lowerA'), study(120), protein(110), { brisk: 50 }),
      [addD(MON, 1)]: protein(100),
    });
    expect(weekScore(MON, NEXT_MON)?.good).toBe(false);
    expect(goodWeek(MON, NEXT_MON)).toBe(false);
    seed(strongWeek());
    expect(goodWeek(MON, NEXT_MON)).toBe(true);
  });
  it('meals count only through the protein target: unticked meals and habits don’t pull it down', () => {
    seed(strongWeek());
    // Nothing was ticked on the schedule or the habits, and only lunch was logged: still a good week.
    expect(weekScore(MON, NEXT_MON)?.good).toBe(true);
  });
  it('counts only the areas switched on that week', () => {
    seed(strongWeek(), (c) => {
      c.settings.track = { ...c.settings.track, study: false, habits: false };
    });
    expect(weekScore(MON, NEXT_MON)?.parts.map((x) => x.k)).toEqual(['lifts', 'protein']);
  });
  it('is null when nothing in the week has a target', () => {
    seed({}, (c) => {
      c.settings.track = { ...c.settings.track, train: false, study: false, food: 'off', habits: false };
    });
    expect(weekScore(MON, NEXT_MON)).toBeNull();
    expect(goodWeek(MON, NEXT_MON)).toBe(false);
  });
});

describe('where the score shows', () => {
  it('the week’s targets no longer carry "days on plan"', () => {
    seed(strongWeek());
    expect(weekTargets(MON, NEXT_MON).map((x) => x.k)).not.toContain('plan');
  });
  it('Monday’s review gives the percentage, whether it was good, and a tip for the weakest area', () => {
    seed(strongWeek());
    const r = review(NEXT_MON, 9);
    expect(r).toMatchObject({ ws: MON, title: 'Last week', good: true });
    expect(r?.pct).toBeCloseTo((1 + 1 + 4 / 7 + 1) / 4, 2);
    expect(r?.tip).toBe('Add a protein snack you like to your plan, for the days that fall short.');
  });
  it('no review when nothing had a target', () => {
    seed({}, (c) => {
      c.settings.track = { ...c.settings.track, train: false, study: false, food: 'off', habits: false };
    });
    expect(review(NEXT_MON, 9)).toBeNull();
  });
  it('good weeks are counted by the score, so a strong week with unticked meals is one (re-scored, 14 Dec)', () => {
    seed(strongWeek());
    const g = goodWeeks(appSource(addD(SUN, 3)));
    expect(g.weeks).toContain(MON);
  });
  it('a good week already banked stays counted', () => {
    seed({});
    expect(goodWeeks(appSource(addD(SUN, 3)), [MON]).weeks).toContain(MON);
  });
});

describe('the score review’s fixes (14 Dec)', () => {
  it('scores a plan starting mid-week on its own days: a perfect Thursday-to-Sunday start is a good week (#1)', () => {
    const THU = addD(MON, 3);
    seed(
      {
        [THU]: merge(lift('lowerA'), study(60), protein(110), { brisk: 30 }),
        [addD(THU, 1)]: merge(study(60), protein(100), { brisk: 30 }),
        [addD(THU, 2)]: merge(lift('upper'), study(60), protein(100), { brisk: 30 }),
        [addD(THU, 3)]: merge(study(60), protein(100)),
      },
      (c) => {
        c.settings.start = THU;
      },
    );
    const s = weekScore(MON, NEXT_MON);
    // Protein 4 of the 4 days, workouts 2 of 1 (2 × 4/7, rounded), study 240 of 170 min, brisk 90 of 85.
    expect(s?.parts.find((x) => x.k === 'protein')?.of).toBe(4);
    expect(s?.good).toBe(true);
    // The week's own targets, shown on its pages, are still the whole week's.
    expect(weekTargets(MON, NEXT_MON).find((x) => x.k === 'protein')?.of).toBe(7);
  });
  it('a good week keeps the day it became good, whatever day it is now (#2)', () => {
    // Good by Wednesday: workouts 2 of 2, study 5 h, protein 3 of 7, brisk 150.
    seed({
      [MON]: merge(lift('lowerA'), study(180), protein(110), { brisk: 75 }),
      [addD(MON, 1)]: merge(study(120), protein(100), { brisk: 75 }),
      [addD(MON, 2)]: merge(lift('upper'), protein(100)),
    });
    const dated = (now: string) => weekResult(appSource(now), MON).earned;
    expect(dated(addD(MON, 3))).toBe(addD(MON, 2));
    expect(dated(SUN)).toBe(addD(MON, 2));
    expect(dated('2026-12-10')).toBe(addD(MON, 2));
  });
  it('no score for a week still to come or over before the plan began', () => {
    seed(strongWeek());
    expect(weekScore(NEXT_MON, MON)).toBeNull();
    expect(weekScore('2026-11-02', '2026-12-10')).toBeNull();
    expect(goodWeek('2026-11-02', '2026-12-10')).toBe(false);
  });
});

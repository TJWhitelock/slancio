// The Logbook on the app's own rules (logsource.ts): days on plan, new bests, study and protein come from the same
// functions Today, Train, Study and Eat use. Made-up data only.
import { describe, expect, it } from 'vitest';
import { appSource, bestsByDay } from '../../src/app/lib/logsource.ts';
import { dayMark, goodWeeks, shelf, stamps, surprise } from '../../src/app/lib/logbook.ts';
import { onPlan } from '../../src/app/lib/plan.ts';
import { allDays } from '../../src/app/lib/docs.ts';
import { newBests } from '../../src/app/lib/train.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Block, Cfg, Day } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

/** A small plan: one study hour every day, protein on, nothing else asked for. */
function small(c: Cfg): void {
  const study: Block = { id: 's', s: '19:00', e: '20:00', label: 'Study', kind: 'study' };
  for (let w = 0; w < 7; w++) c.schedule[w] = [study];
  c.settings.track = { ...c.settings.track, habits: false, weight: false, food: 'off' };
  c.settings.protein = 100;
}
const studied = (m = 60, sub?: string): Day => ({ t: { s: { m, k: 'study', l: 'Study', ...(sub ? { sub } : {}) } } });

describe('the Logbook on the app’s rules', () => {
  it('a day is on plan exactly when onPlan says so, with days off kept apart', () => {
    useDocs({ [MON]: studied(), [addD(MON, 1)]: { off: 'Sick day' } }, small);
    const src = appSource(addD(MON, 3));
    expect(dayMark(src, MON)).toBe('on');
    expect(onPlan(addD(MON, 1))).toBe(true);
    expect(dayMark(src, addD(MON, 1))).toBe('off');
    expect(dayMark(src, addD(MON, 2))).toBe('missed');
    expect(dayMark(src, addD(MON, 3))).toBe('open');
  });
  it('counts a good week from the week’s score: 75% of the plan or more (14 Dec)', () => {
    // Study is the only target here (5 h a week). Six hours done is good; three is not.
    useDocs(Object.fromEntries([0, 1, 2, 3, 4, 5].map((i) => [addD(MON, i), studied()])), small);
    const g = goodWeeks(appSource(addD(MON, 9)));
    expect(g.weeks).toEqual([MON]);
    useDocs(Object.fromEntries([0, 1, 2].map((i) => [addD(MON, i), studied()])), small);
    expect(goodWeeks(appSource(addD(MON, 9))).weeks).toEqual([]);
  });
  it('stamps workouts, new bests and study from the stored days', () => {
    useDocs(
      {
        [MON]: {
          ...studied(90, 'Subject A'),
          gym: { choice: 'lowerB', done: true, sets: { squat: [{ w: 40, r: 8 }] } },
        },
        [addD(MON, 2)]: { gym: { choice: 'lowerB', done: true, sets: { squat: [{ w: 42.5, r: 8 }] } } },
      },
      small,
    );
    const st = stamps(appSource(addD(MON, 6))).map((x) => [x.kind, x.d, x.label]);
    expect(st).toEqual([
      ['workout', MON, 'Workout finished'],
      ['study', MON, 'Study: 1 h 30 min'],
      ['workout', addD(MON, 2), 'Workout finished'],
      ['best', addD(MON, 2), 'New best: Squat'],
    ]);
    expect(shelf(appSource(addD(MON, 6)))?.books).toEqual([{ sub: 'Subject A', fill: 0.15 }]);
  });
  it('stamps a protein day at 90% of the target, with food tracked', () => {
    const meal = (p: number): Day => ({ meals: { lunch: { id: 'x', n: 'Lentil soup', kcal: 400, p, done: true } } });
    useDocs({ [MON]: meal(90), [addD(MON, 1)]: meal(80) }, (c) => {
      small(c);
      c.settings.track.food = 'meals';
    });
    expect(
      stamps(appSource(addD(MON, 6)))
        .filter((x) => x.kind === 'protein')
        .map((x) => x.d),
    ).toEqual([MON]);
  });
});

describe('round 1 review fixes, on the app’s rules', () => {
  it('a week is good as soon as its score gets there, not on Sunday (r1b 1, 14 Dec)', () => {
    useDocs({ [MON]: studied(100), [addD(MON, 1)]: studied(100), [addD(MON, 2)]: studied(100) }, (c) => {
      small(c);
      for (const w of [0, 4, 5, 6]) c.schedule[w] = [];
    });
    const g = goodWeeks(appSource(addD(MON, 2)));
    expect(g.thisWeek).toMatchObject({ good: true, earned: addD(MON, 2) });
    expect(g.total).toBe(1);
  });

  /** Three years of made-up workouts: three a week, five lifts each, the weights creeping up and sometimes down. */
  function years(n: number): Record<string, Day> {
    const days: Record<string, Day> = {};
    // Saved in a different order from the workout, with one lift from another workout, so order is tested too.
    const lifts = ['latpull', 'facepull', 'adduction', 'hipthrustlight', 'bulgarian', 'squat'];
    for (let i = 0; i < n * 365; i++) {
      const d = addD('2024-01-01', i);
      if (i % 7 === 0 || i % 7 === 2 || i % 7 === 4) {
        const sets: Record<string, { w: number; r: number }[]> = {};
        lifts.forEach((id, k) => {
          sets[id] = [{ w: 20 + k * 5 + ((i * 7 + k * 3) % 23) * 2.5, r: 6 + ((i + k) % 5) }];
        });
        days[d] = { gym: { choice: 'lowerB', done: true, sets }, ...(i % 7 === 2 ? studied(45, 'Subject A') : {}) };
      }
    }
    return days;
  }
  it('finds exactly the new bests train.newBests finds, day by day, in the same order (r1b 3)', () => {
    useDocs(years(1), (c) => {
      c.settings.start = '2024-01-01';
    });
    const fast = bestsByDay();
    let some = 0,
      several = 0;
    for (const d of allDays()) {
      const want = newBests(d).map(({ id, name }) => ({ id, name }));
      expect(fast(d)).toEqual(want);
      if (want.length) some++;
      if (want.length > 1) several++;
    }
    expect(some).toBeGreaterThan(20);
    expect(several).toBeGreaterThan(2);
  });
  it('works out three years of the Logbook quickly (r1b 3)', () => {
    useDocs(years(3), (c) => {
      c.settings.start = '2024-01-01';
    });
    const t = Date.now(),
      today = '2026-12-27',
      src = appSource(today);
    const g = goodWeeks(src);
    const st = stamps(src, g.weeks);
    shelf(src);
    surprise(src, today);
    expect(st.some((x) => x.kind === 'best')).toBe(true);
    expect(Date.now() - t).toBeLessThan(400);
  });
});

// Eating times 3 to 6 (owner, 22 Dec 2026; food rework PRs 6–8). The day's meal rows follow how many times a day the
// person eats (Q2): 3 has no snack (Q8), 5 adds a morning snack (Q18), 6 an evening one too; the counts, the timeline,
// the totals and each row's aim follow. The setting is dated (Q7): a change applies from the day it is made, and a day
// gone by keeps its meal rows and count. A snack logged before switching down still shows and counts that day. The
// stored `foodPrefs.times` from #143 is ignored. Made-up data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aimsFoot, aimsOn } from '../../src/app/lib/aims.ts';
import { foodCsv } from '../../src/app/lib/csv.ts';
import { dayCounts, recordTimeline, timeline } from '../../src/app/lib/dated.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { daySlots, eatsNow, eatsOn, setEats, slotNameOn } from '../../src/app/lib/eats.ts';
import { timesNow } from '../../src/app/lib/foodprefs.ts';
import { mealsWords } from '../../src/app/lib/macroby.ts';
import { mealAnchor, DEFAULT_WINDOWS } from '../../src/app/lib/mealtimes.ts';
import { foodTotals } from '../../src/app/lib/plan.ts';
import { logMeals, startSlot } from '../../src/app/lib/recipes.ts';
import { addD, today } from '../../src/shared/model/dates.ts';
import { ALL_SLOTS, defaultCfg, kindOf, slotName, slotsFor } from '../../src/shared/model/defaults.ts';
import { carryForward, FMT, unknownTo, FMT_WORKOUT, FMT_STUDY2 } from '../../src/shared/model/carry.ts';
import { cleanFoodPrefs } from '../../src/shared/model/foodprefs.ts';
import { targetsOn, withHistory } from '../../src/shared/model/history.ts';
import type { Cfg, Day, MealLog } from '../../src/shared/model/types.ts';
import { cleanCfg, cleanDay } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

const meal = (n: string, kcal = 200, p = 10): MealLog => ({ id: 'own', n, kcal, p, done: true });

describe('the slots', () => {
  it('follow the eating times, in the day’s order', () => {
    expect(slotsFor(3)).toEqual(['breakfast', 'lunch', 'dinner']);
    expect(slotsFor(4)).toEqual(['breakfast', 'lunch', 'snack', 'dinner']);
    expect(slotsFor(5)).toEqual(['breakfast', 'amsnack', 'lunch', 'snack', 'dinner']);
    expect(slotsFor(6)).toEqual(['breakfast', 'amsnack', 'lunch', 'snack', 'dinner', 'evesnack']);
    expect(ALL_SLOTS).toEqual(slotsFor(6));
  });
  it('every snack is a snack', () => {
    expect(ALL_SLOTS.map(kindOf)).toEqual(['breakfast', 'snack', 'lunch', 'snack', 'dinner', 'snack']);
  });
  it('are named by the time of day, and plain Snack when it is the only one (Q17)', () => {
    expect(slotsFor(4).map((s) => slotName(s, slotsFor(4)))).toEqual(['Breakfast', 'Lunch', 'Snack', 'Dinner']);
    expect(slotsFor(6).map((s) => slotName(s, slotsFor(6)))).toEqual([
      'Breakfast',
      'Morning snack',
      'Lunch',
      'Afternoon snack',
      'Dinner',
      'Evening snack',
    ]);
  });
  it('the morning snack sits between breakfast and lunch, the evening one after dinner', () => {
    const w = DEFAULT_WINDOWS;
    expect(mealAnchor('amsnack', w) > w.breakfast.e && mealAnchor('amsnack', w) < w.lunch.s).toBe(true);
    expect(mealAnchor('evesnack', w) > w.dinner.e).toBe(true);
  });
});

describe('what is stored', () => {
  it('a day keeps the morning and evening snacks', () => {
    const d = cleanDay({
      meals: { amsnack: meal('Apple'), evesnack: meal('Yoghurt'), junk: meal('x') },
      pick: { amsnack: 'a1' },
    });
    expect(Object.keys(d.meals ?? {})).toEqual(['amsnack', 'evesnack']);
    expect(d.pick).toEqual({ amsnack: 'a1' });
  });
  it('eats is 3, 5 or 6, and nothing for 4 or junk', () => {
    for (const [v, want] of [
      [3, 3],
      [5, 5],
      [6, 6],
      [4, undefined],
      [7, undefined],
      ['5', undefined],
    ] as const) {
      const c = defaultCfg();
      (c.settings as unknown as Record<string, unknown>).eats = v;
      expect(cleanCfg(c).settings.eats, String(v)).toBe(want);
    }
  });
  it('the 3 stored by #143 is ignored (Q8, the beta rule)', () => {
    expect(cleanFoodPrefs({ times: 3, lessSalt: true })).toEqual({ lessSalt: true });
    useDocs({}, (c) => {
      (c.settings as unknown as Record<string, unknown>).foodPrefs = { times: 3 };
    });
    expect(timesNow()).toBe(4);
    expect(daySlots(today())).toEqual(['breakfast', 'lunch', 'snack', 'dinner']);
  });
});

describe('the day follows its eating times, dated (Q2, Q7)', () => {
  it.each([3, 4, 5, 6] as const)('rows and counts at %i a day', (t) => {
    useDocs({ [MON]: {} }, (c) => {
      c.settings.track.food = 'meals';
      if (t !== 4) c.settings.eats = t;
    });
    expect(daySlots(MON)).toEqual(slotsFor(t));
    expect(dayCounts(MON).meals).toEqual({ done: 0, total: t });
    expect(
      timeline(MON)
        .filter((x) => x.k === 'meal')
        .map((x) => (x.k === 'meal' ? x.slot : '')),
    ).toEqual(slotsFor(t));
  });
  it('3 a day has no Snack row (Q8)', () => {
    useDocs({ [MON]: {} }, (c) => {
      c.settings.track.food = 'meals';
      c.settings.eats = 3;
    });
    expect(mealsWords(dayCounts(MON).meals)).toBe('0 of 3 meals');
    expect(timeline(MON).some((x) => x.k === 'meal' && x.slot === 'snack')).toBe(false);
  });
  it('a change applies from today; yesterday keeps its rows and count', () => {
    const t = today(),
      y = addD(t, -1);
    useDocs({ [y]: { meals: { amsnack: meal('Apple') } }, [t]: {} }, (c) => {
      c.settings.track.food = 'meals';
    });
    setEats(5);
    expect(cfg().settings.eats).toBe(5);
    expect([eatsOn(y), eatsOn(t), eatsOn(addD(t, 2)), eatsNow()]).toEqual([4, 5, 5, 5]);
    expect(dayCounts(t).meals.total).toBe(5);
    // Yesterday had 4 rows; the morning snack logged there (by another phone, say) still shows and counts.
    expect(daySlots(y)).toEqual(['breakfast', 'amsnack', 'lunch', 'snack', 'dinner']);
    expect(dayCounts(y).meals).toEqual({ done: 1, total: 5 });
    setEats(4);
    expect(cfg().settings.eats).toBeUndefined();
    expect(eatsOn(t)).toBe(4);
  });
  it('switching 5 to 4 leaves yesterday at 5', () => {
    const t = today(),
      y = addD(t, -1);
    useDocs({ [y]: {}, [t]: {} }, (c) => {
      c.settings.track.food = 'meals';
    });
    setEats(5);
    // The change made today is dated today: yesterday read as 4 before. Moving the change back a day stands in for
    // having switched to 5 yesterday.
    const h = (cfg() as unknown as { history: { changes: { on: string }[] } }).history;
    for (const ch of h.changes) ch.on = y;
    setEats(4);
    expect(dayCounts(y).meals.total).toBe(5);
    expect(dayCounts(t).meals.total).toBe(4);
  });
  it('a snack logged before switching down still shows and counts that day', () => {
    useDocs({ [MON]: { meals: { evesnack: meal('Cocoa') } } }, (c) => {
      c.settings.track.food = 'meals';
    });
    expect(daySlots(MON)).toEqual(['breakfast', 'lunch', 'snack', 'dinner', 'evesnack']);
    expect(dayCounts(MON).meals).toEqual({ done: 1, total: 5 });
    expect(slotNameOn('snack', MON)).toBe('Afternoon snack');
  });
  it('a day off counts only what was had', () => {
    useDocs({ [MON]: { off: 'Sick day', meals: { amsnack: meal('Apple') } } }, (c) => {
      c.settings.track.food = 'meals';
      c.settings.eats = 6;
    });
    expect(dayCounts(MON).meals).toEqual({ done: 1, total: 1 });
  });
  it('totals, a frozen day’s rows and the spreadsheet read every slot', () => {
    useDocs({ [MON]: { meals: { amsnack: meal('Apple', 95, 1), lunch: meal('Soup', 400, 20) } } }, (c) => {
      c.settings.track.food = 'mfp';
    });
    expect(foodTotals(MON).kcal).toBe(495);
    expect(recordTimeline(MON).filter((x) => x.k === 'meal').length).toBe(2);
    expect(foodCsv()).toContain('Morning snack');
  });
  it('the spreadsheet names a snack as that day’s eating times do, whatever else was logged (review, 22 Dec)', () => {
    const only = (eats: 4 | 5 | 6): void =>
      useDocs({ [MON]: { meals: { snack: meal('Yoghurt') } } }, (c) => {
        c.settings.track.food = 'meals';
        if (eats !== 4) c.settings.eats = eats;
      });
    only(5);
    expect(foodCsv(), '5').toContain(`${MON},Afternoon snack,Yoghurt`);
    only(6);
    expect(foodCsv(), '6').toContain(`${MON},Afternoon snack,Yoghurt`);
    only(4);
    expect(foodCsv(), '4').toContain(`${MON},Snack,Yoghurt`);
  });
});

describe('aims follow the day’s eating times', () => {
  const plan = (eats?: 3 | 5 | 6) =>
    useDocs({ [MON]: {} }, (c) => {
      c.settings.track.food = 'mfp';
      c.settings.track.kcal = true;
      c.settings.kcal = 2000;
      c.settings.protein = 120;
      if (eats) c.settings.eats = eats;
    });
  it('5 a day: 400 / 500 / 600 and two snacks of 250', () => {
    plan(5);
    expect(slotsFor(5).map((s) => aimsOn(MON, s)?.kcal)).toEqual([400, 250, 500, 250, 600]);
    expect(aimsOn(MON, 'evesnack')).toBeNull();
    expect(aimsFoot(MON)).toBe('Aims: your day’s targets split 20 : 25 : 30 : 12.5 : 12.5.');
  });
  it('6 a day: three snacks of 167', () => {
    plan(6);
    expect(slotsFor(6).map((s) => aimsOn(MON, s)?.kcal)).toEqual([400, 167, 500, 167, 600, 167]);
    expect(aimsFoot(MON)).toBe('Aims: your day’s targets split 20 : 25 : 30 : 8.3 : 8.3 : 8.3.');
  });
  it('4 and 3 as before', () => {
    plan();
    expect(aimsFoot(MON)).toBe('Aims: your day’s targets split 25 : 30 : 35 : 10.');
    plan(3);
    expect(aimsOn(MON, 'snack')).toBeNull();
    expect(aimsFoot(MON)).toBe('Aims: your day’s targets split 25 : 30 : 35.');
  });
});

describe('Log it offers today’s meals', () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  const at = (hhmm: string): void => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${addD(MON, 2)}T${hhmm}:00`));
  };
  it('as many as the eating times, a snack recipe starting on the snack nearest the time of day', () => {
    at('20:30');
    useDocs({}, (c) => {
      c.settings.track.food = 'meals';
      c.settings.eats = 6;
    });
    const m = logMeals();
    expect(m).toEqual(slotsFor(6));
    // In the evening: the evening snack, not the morning one (review, 22 Dec).
    expect(startSlot(m, 'snack')).toBe('evesnack');
    expect(startSlot(slotsFor(5), 'snack')).toBe('snack');
    at('08:00');
    expect(startSlot(m, 'snack')).toBe('amsnack');
    at('15:00');
    expect(startSlot(m, 'snack')).toBe('snack');
    expect(startSlot(slotsFor(4), 'snack')).toBe('snack');
    expect(startSlot(m, 'dinner')).toBe('dinner');
    expect(startSlot(slotsFor(3), 'snack')).toBe('breakfast');
  });
});

describe('an older app keeps what it can’t know (format 31)', () => {
  const stored = (): Cfg => {
    const a = defaultCfg();
    a.settings.start = MON;
    const b = structuredClone(a);
    b.settings.eats = 6;
    return withHistory(a, b, addD(MON, 7));
  };
  it('the setting and its history come back on a save from format 30; a newer save’s change wins', () => {
    const s = stored(),
      older = structuredClone(s) as unknown as { settings: Record<string, unknown>; history: { changes: unknown[] } };
    delete older.settings.eats;
    older.history.changes = [];
    expect(FMT).toBe(FMT_STUDY2);
    const back = cleanCfg(carryForward('cfg', older, s, unknownTo('cfg', 30)));
    expect(back.settings.eats).toBe(6);
    expect([targetsOn(back, MON).eats, targetsOn(back, addD(MON, 8)).eats]).toEqual([null, 6]);
    // Set back to 4 on this version: it stays 4.
    const now = structuredClone(s) as unknown as { settings: Record<string, unknown> };
    delete now.settings.eats;
    expect(cleanCfg(carryForward('cfg', now, s, unknownTo('cfg', FMT))).settings.eats).toBeUndefined();
  });
  it('a day’s morning and evening snacks come back on a save from format 30; a newer save’s removal wins', () => {
    const d = '2026-12-20',
      was = {
        [d]: {
          meals: { lunch: meal('Soup'), amsnack: meal('Apple'), evesnack: meal('Cocoa') },
          pick: { amsnack: 'a1', snack: 's1' },
        },
      },
      older = { [d]: { meals: { lunch: meal('Soup') }, pick: { snack: 's1' }, brisk: 20 } };
    expect(carryForward('m-2026-12', older, was, unknownTo('m-2026-12', 30))).toEqual({
      [d]: {
        meals: { lunch: meal('Soup'), amsnack: meal('Apple'), evesnack: meal('Cocoa') },
        pick: { snack: 's1', amsnack: 'a1' },
        brisk: 20,
      },
    });
    // No meals at all in the older save: they still come back.
    expect(
      (carryForward('m-2026-12', { [d]: { brisk: 20 } }, was, unknownTo('m-2026-12', 30)) as Record<string, Day>)[d]
        ?.meals,
    ).toEqual({ amsnack: meal('Apple'), evesnack: meal('Cocoa') });
    expect(carryForward('m-2026-12', older, was, unknownTo('m-2026-12', FMT))).toEqual(older);
  });
});

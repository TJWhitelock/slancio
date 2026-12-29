// L6-logic review round 1 (notes/reviews/L6-logic-r1.md): the name reading, explicit "Has meat" ticks, past days'
// ideas, calories not known, an older app's save and the nits. Made-up plans and days only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import { commit } from '../../src/app/lib/changes/dated.ts';
import { foodTotals } from '../../src/app/lib/plan.ts';
import { mealWindows } from '../../src/app/lib/mealtimes.ts';
import { logAte, logPortion } from '../../src/app/lib/logfood.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import type { Diet } from '../../src/shared/model/diet.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { cleanCfg, cleanDay } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

const TODAY = addD(MON, 16);
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T13:10:00`));
});
afterEach(() => vi.useRealTimers());

/** A plan with own lunch options of these names, on a diet. */
function withOwn(diet: Diet, names: string[], more: Partial<Cfg['meals']['lunch'][number]> = {}): Cfg {
  const c = defaultCfg();
  c.settings.start = MON;
  c.settings.diet = diet;
  c.settings.mealPrefs.diet = diet;
  c.meals.lunch = names.map((n, i) => ({ id: `o${i}`, n, kcal: 400, p: 20, ...more }));
  return cleanCfg(c);
}

describe('#2 the person’s own "Has meat" ticks', () => {
  it('the person’s ticks are the answer for their own meal, even "none of these"; validated', () => {
    const c = withOwn('vegetarian', ['Mystery stew']);
    const ticked = cleanCfg({
      ...c,
      meals: {
        ...c.meals,
        lunch: [
          { ...c.meals.lunch[0], has: ['meat', 'bogus'] },
          { id: 'x', n: 'Fish pie', has: [] },
        ],
      },
    });
    expect(ticked.meals.lunch.map((o) => o.has)).toEqual([['meat'], []]);
  });
});

describe('#4 a protein snack whose calories aren’t known says so', () => {
  it('is logged with nokcal, and the day’s totals say calories are short', () => {
    useDocs({}, (x) => {
      x.settings.diet = 'any';
    });
    // A portion whose calories aren't known (made up).
    const r = logPortion(cfg(), readDay, TODAY, 'snack', { n: 'Tinned fish', kcal: 0, p: 19, noKcal: true });
    if (!r.ok) throw new Error(r.problem);
    expect(r.days[TODAY]?.meals?.snack).toMatchObject({ p: 19, kcal: 0, nokcal: true });
    commit(r);
    expect(foodTotals(TODAY)).toMatchObject({ p: 19, est: true, nokcal: true });
    expect(cleanDay(readDay(TODAY)).meals?.snack?.nokcal).toBe(true);
    // A meal with its calories doesn't say so.
    commit(logPortion(cfg(), readDay, TODAY, 'lunch', { n: 'Bean soup', kcal: 380, p: 18 }) as never);
    expect(readDay(TODAY).meals?.lunch?.nokcal).toBeUndefined();
    expect(foodTotals(addD(TODAY, -1)).nokcal).toBeUndefined();
  });
});

describe('nits', () => {
  it('#9 changing what a logged meal was keeps when it was had', () => {
    useDocs();
    commit(logAte(cfg(), readDay, TODAY, { n: 'Soup', p: 12, slot: 'lunch' }, { at: '12:40' }) as never);
    const r = logAte(cfg(), readDay, TODAY, { n: 'Soup and bread', p: 15, slot: 'lunch' }, { at: '13:10' });
    expect(r.ok && r.days[TODAY]?.meals?.lunch).toMatchObject({ n: 'Soup and bread', at: '12:40' });
  });
  it('#10 breakfast’s rough window starts at waking up', () => {
    const w = mealWindows([{ id: 'a', s: '06:00', e: '', label: 'Wake up', kind: 'note' }]);
    expect(w.breakfast).toEqual({ s: '06:00', e: '07:30' });
  });
});

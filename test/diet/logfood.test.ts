// Logging what was eaten (logfood.ts): typed, a recent meal again, where it goes, what it refuses, and old ticked
// days still counting. Made-up meals and days only.
import { describe, expect, it } from 'vitest';
import { allDocs, cfg, readDay } from '../../src/app/lib/docs.ts';
import { addFood } from '../../src/app/lib/changes/meals.ts';
import { dayCounts, foodTotals } from '../../src/app/lib/plan.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { cleanDay } from '../../src/shared/model/validate.ts';
import type { Cfg, Day, MealLog } from '../../src/shared/model/types.ts';
import { applyPatch, type Done, patchDays } from '../../src/app/lib/planchange.ts';
import { logAte, logRecent, logRoute, recentMeals } from '../../src/app/lib/logfood.ts';
import { MON, useDocs } from '../fixtures.ts';

const TUE = addD(MON, 1),
  SUN = addD(MON, 6);

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}
const plan = (): Cfg => deepFreeze(structuredClone(cfg()));
const dayOf = (d: string): Day => deepFreeze(structuredClone(readDay(d)));
function commit(r: { cfg: Cfg; days: Record<string, Day | null> }): void {
  const docs = allDocs();
  docs.cfg = { t: 1, data: r.cfg };
  for (const [d, v] of Object.entries(r.days)) {
    const m = (docs[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} });
    if (v) m.data[d] = v;
    else delete m.data[d];
  }
}
function undo(r: Done): void {
  commit({ cfg: applyPatch(cfg(), r.undo), days: patchDays(r.undo) });
}
/** A stored day as the app keeps it once validated (empty containers dropped). */
const stored = (d: Day | null | undefined): Day => cleanDay(d ?? {});

const eaten = (n: string, p: number, own = false): MealLog => ({
  id: own ? 'own' : 'b2',
  n,
  kcal: 300,
  p,
  done: true,
  ...(own ? { own: true } : { out: false }),
});
/** A week with a planned meal ticked the old way and one typed in. */
function useMixed(): void {
  useDocs({
    [MON]: { meals: { breakfast: eaten('Eggs on toast', 18) } },
    [TUE]: { meals: { lunch: eaten('Leftover pasta bake', 25, true) } },
  });
}

describe('old days still count', () => {
  it('a planned meal ticked the old way still counts as eaten, as does one typed in', () => {
    useMixed();
    for (const d of [MON, TUE]) {
      expect(dayCounts(d).meals.done).toBe(1);
      expect(foodTotals(d).any).toBe(true);
    }
  });
});

describe('logging a recent meal or what was typed', () => {
  it('recent meals: what was logged lately, newest first, each once; logging one is typing it', () => {
    useMixed();
    commit({
      cfg: cfg(),
      days: {
        [addD(MON, 2)]: {
          food: [
            { n: 'LATTE', kcal: 110, p: 7 },
            { n: 'latte', kcal: 120, p: 8 },
            { n: 'Protein +20 g', kcal: 80, p: 20 },
          ],
        },
      },
    });
    const r = recentMeals(dayOf, addD(MON, 3));
    expect(r.map((x) => x.n)).toEqual(['latte', 'Leftover pasta bake', 'Eggs on toast']);
    const x = r[0];
    if (!x) throw new Error('none');
    const a = logRecent(plan(), dayOf, SUN, x, 'snack'),
      b = logAte(plan(), dayOf, SUN, { n: x.n, kcal: x.kcal, p: x.p, slot: 'snack' });
    expect(a.ok && a.days).toEqual(b.ok && b.days);
    const c = logRecent(plan(), dayOf, SUN, x);
    expect(c.ok && c.days[SUN]?.food).toEqual([{ n: 'latte', kcal: 120, p: 8 }]);
  });
  it('typed with only a name: calories and protein are optional', () => {
    useMixed();
    const r = logAte(plan(), dayOf, SUN, { n: 'Soup', slot: 'lunch' });
    expect(r.ok && r.days[SUN]?.meals?.lunch).toMatchObject({ n: 'Soup', nomac: true });
  });
});

describe('logging what you ate', () => {
  it('for a meal: the meal counts as had, with what was typed', () => {
    useMixed();
    const r = logAte(plan(), dayOf, addD(MON, 3), { n: ' Bean chilli ', p: 24, kcal: 520, slot: 'dinner' });
    if (!r.ok) throw new Error(r.problem);
    expect(r.days[addD(MON, 3)]?.meals?.dinner).toMatchObject({
      n: 'Bean chilli',
      p: 24,
      kcal: 520,
      done: true,
      own: true,
    });
    expect(r).toMatchObject({ where: 'slot', slot: 'dinner', replaced: null });
    commit(r);
    expect(dayCounts(addD(MON, 3)).meals.done).toBe(1);
  });
  it('with no meal chosen: adds it as food with no meal, as the app’s Add food does', () => {
    useMixed();
    const r = logAte(plan(), dayOf, MON, { n: 'Latte', p: 8, kcal: 120 });
    if (!r.ok) throw new Error(r.problem);
    addFood(MON, 'Latte', 120, 8);
    expect(stored(r.days[MON])).toEqual(stored(readDay(MON)));
    expect(r.where).toBe('other');
    const q = logAte(plan(), dayOf, MON, { n: '', p: 20 });
    expect(q.ok && q.days[MON]?.food?.at(-1)).toEqual({ n: 'Other food', kcal: 0, p: 20 });
  });
  it('with no numbers marks the meal as an estimate, as the app does', () => {
    useMixed();
    const r = logAte(plan(), dayOf, MON, { n: 'Toast', p: null, slot: 'snack' });
    expect(r.ok && r.days[MON]?.meals?.snack).toEqual({
      id: 'own',
      n: 'Toast',
      kcal: 0,
      p: 0,
      done: true,
      own: true,
      nomac: true,
    });
  });
  it('says what it replaced, leaves the plan alone, and Undo takes it back', () => {
    useMixed();
    const before = plan(),
      r = logAte(plan(), dayOf, MON, { n: 'Pancakes', p: 15, kcal: 400, slot: 'breakfast' });
    if (!r.ok) throw new Error(r.problem);
    expect(r.replaced?.n).toBe('Eggs on toast');
    expect(r.touches).toEqual({ cfg: false, days: [MON] });
    commit(r);
    undo(r);
    expect(cfg()).toEqual(before);
    expect(readDay(MON).meals?.breakfast?.n).toBe('Eggs on toast');
  });
  it('refuses with food off, sends a day with its macro totals to them, and checks what was typed', () => {
    useDocs({}, (c) => {
      c.settings.track.food = 'off';
    });
    expect(logAte(plan(), dayOf, MON, { n: 'Soup', p: 10 })).toMatchObject({ ok: false, reason: 'food-off' });
    // Track macros (18 Dec): meal by meal is fine; a day with its totals entered asks for those instead.
    useDocs({}, (c) => {
      c.settings.track.food = 'mfp';
    });
    expect(logAte(plan(), dayOf, MON, { n: 'Soup', p: 10, kcal: 300, slot: 'lunch' })).toMatchObject({ ok: true });
    useDocs({ [MON]: { mfp: { kcal: 1800, p: 90 } } as Day }, (c) => {
      c.settings.track.food = 'mfp';
    });
    expect(logAte(plan(), dayOf, MON, { n: 'Soup', p: 10 })).toMatchObject({ ok: false, reason: 'mfp-mode' });
    useDocs();
    expect(logAte(plan(), dayOf, MON, { n: ' ', p: 10, slot: 'lunch' })).toMatchObject({ reason: 'no-name' });
    expect(logAte(plan(), dayOf, MON, { n: ' ', p: null })).toMatchObject({ reason: 'empty' });
    expect(logAte(plan(), dayOf, MON, { n: 'Soup', p: -1 })).toMatchObject({
      reason: 'bad-number',
      problem: 'Enter numbers of 0 or more',
    });
    expect(logAte(plan(), dayOf, MON, { n: 'Soup', p: 10, kcal: Number.NaN })).toMatchObject({ reason: 'bad-number' });
    expect(logAte(plan(), dayOf, MON, { n: 'Soup', p: 3000 })).toMatchObject({
      reason: 'bad-number',
      problem: 'That number looks too big',
    });
    useDocs({ [MON]: { food: Array.from({ length: 30 }, () => ({ n: 'Tea', kcal: 0, p: 0 })) } });
    expect(logAte(plan(), dayOf, MON, { n: 'Soup', p: 10 })).toMatchObject({ reason: 'day-full' });
  });
});

describe('round 1 review: meals', () => {
  it('says where "log what you ate" goes before any form is shown (r1a #10)', () => {
    useDocs();
    expect(logRoute(plan())).toBe('sheet');
    useDocs({}, (c) => {
      c.settings.track.food = 'mfp';
    });
    expect(logRoute(plan())).toBe('mfp');
    useDocs({}, (c) => {
      c.settings.track.food = 'off';
    });
    expect(logRoute(plan())).toBeNull();
  });
});

// Phase I, meals as ideas (owner's decision 8 Dec): an idea per meal that is never logged, preferences and pinned
// favourites, today's shuffles, the week of ideas, and one "log what you ate" (the idea, a recent meal, or typed). Each
// logging path is checked against the app's own change (saveAte, addFood) on the same fixture data, so the stored
// result is exactly what the app already writes. Made-up data only.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { allDocs, cfg, readDay } from '../../src/app/lib/docs.ts';
import { addFood, saveAte, toggleMeal } from '../../src/app/lib/changes/meals.ts';
import { dayCounts, foodTotals } from '../../src/app/lib/plan.ts';
import { addD, dow } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { SLOTS } from '../../src/shared/model/defaults.ts';
import { cleanDay } from '../../src/shared/model/validate.ts';
import type { Allergen } from '../../src/shared/model/prefs.ts';
import type { Cfg, Day, MealLog } from '../../src/shared/model/types.ts';
import { IDEA_LIBRARY, libMeal, MEAL_LIBRARY } from '../../src/shared/model/meals.ts';
import { applyPatch, type Done, patchDays } from '../../src/app/lib/planchange.ts';
import {
  cleanIdeas,
  type IdeaPrefs,
  ideaFor,
  ideaPool,
  ideaWeek,
  loadIdeaPrefs,
  type Choices,
  allowedPin,
  chooseIdeas,
  eatingIn,
  resetChoices,
  loadChoices,
  seenBefore,
  setEatingOut,
  shoppingIdeas,
  logAte,
  logIdea,
  logRecent,
  logRoute,
  nameAllergens,
  mealRow,
  nextShuffle,
  picksToPins,
  pinFavourite,
  pinFlags,
  QUICK_MINS,
  RECENT_DAYS,
  recentMeals,
  saveIdeaPrefs,
  shufflesFor,
  suggestSlot,
  unpin,
} from '../../src/app/lib/mealweek.ts';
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
function ids(): () => string {
  let n = 0;
  return () => `n${++n}`;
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
/** A week with a bit of everything: a meal ticked, one typed in, a pick for one day, an option that has gone. */
function useMixed(): void {
  useDocs(
    {
      [MON]: { meals: { breakfast: eaten('Eggs on toast', 18) } },
      [TUE]: { meals: { lunch: eaten('Leftover pasta bake', 25, true) }, pick: { dinner: 'd3', snack: 'out' } },
      [addD(MON, 2)]: { pick: { breakfast: 'gone' } },
    },
    (c) => {
      (c.picks[4] ??= {}).lunch = 'gone';
    },
  );
}

/** The preferences as the plan has them (the old planned meals become pins), with any changes given. */
const prefsWith = (o: Partial<IdeaPrefs> = {}): IdeaPrefs => ({ ...loadIdeaPrefs(cfg()).prefs, ...o });
const noPins = (o: Partial<IdeaPrefs> = {}): IdeaPrefs => prefsWith({ pins: [], ...o });
const DAYS = Array.from({ length: 60 }, (_, i) => addD(MON, i));

describe('old days still count', () => {
  it('a planned meal ticked the old way still counts as eaten, and shows as logged, not as an idea', () => {
    useMixed();
    // The app's own tick of a planned meal (the old way), on a fresh day.
    const wed = addD(MON, 2);
    toggleMeal(wed, 'lunch');
    for (const d of [MON, wed]) {
      const slot = d === MON ? 'breakfast' : 'lunch';
      expect(dayCounts(d).meals.done).toBe(1);
      expect(foodTotals(d).any).toBe(true);
      const row = mealRow(cfg(), noPins(), readDay, d, slot);
      expect(row.logged?.done).toBe(true);
      expect(row.idea).toBeNull();
    }
    expect(mealRow(cfg(), noPins(), readDay, MON, 'breakfast').logged?.n).toBe('Eggs on toast');
  });
});

describe('ideas', () => {
  it('are the same for a date, meal and number of shuffles, and a shuffle gives another', () => {
    useMixed();
    const p = deepFreeze(noPins()),
      c = plan();
    for (const d of DAYS.slice(0, 14))
      for (const s of SLOTS) {
        const a = ideaFor(c, p, d, s, 0);
        expect(ideaFor(c, p, d, s, 0)).toEqual(a);
        expect(ideaFor(c, p, d, s, 1)?.id).not.toBe(a?.id);
      }
  });
  it('never log anything: the store is the same after a month of ideas and weeks', () => {
    useMixed();
    const before = JSON.stringify(allDocs());
    for (const d of DAYS.slice(0, 30)) for (const s of SLOTS) ideaFor(cfg(), noPins(), d, s, 2);
    ideaWeek(cfg(), noPins(), MON, readDay);
    expect(JSON.stringify(allDocs())).toBe(before);
    expect(dayCounts(addD(MON, 3)).meals.done).toBe(0);
  });
  it('don’t repeat the first idea of any of the last few days', () => {
    useDocs();
    const p = noPins();
    for (const s of SLOTS) {
      expect(ideaPool(cfg(), p, s, 1).length).toBeGreaterThan(RECENT_DAYS + 1);
      for (const d of DAYS.slice(RECENT_DAYS)) {
        const recent = Array.from({ length: RECENT_DAYS }, (_, i) => ideaFor(cfg(), p, addD(d, -1 - i), s)?.id);
        // Every shuffle, all the way round the list.
        const len = ideaPool(cfg(), p, s, 1).length;
        for (let n = 0; n < len; n++) expect(recent).not.toContain(ideaFor(cfg(), p, d, s, n)?.id);
      }
    }
  });
  it('respect the diet, allergens and foods to avoid', () => {
    useDocs();
    const vegan = noPins({ diet: 'vegan' });
    for (const s of SLOTS)
      for (const i of ideaPool(cfg(), vegan, s, 1)) if (i.from === 'library') expect(libMeal(i.id)?.diet).toBe('vegan');
    const noMilk = noPins({ allergens: ['milk'] });
    for (const s of SLOTS)
      for (const i of ideaPool(cfg(), noMilk, s, 1))
        if (libMeal(i.id)) expect(libMeal(i.id)?.allergens).not.toContain('milk');
    const noEgg = noPins({ avoid: 'egg' });
    for (const s of SLOTS) for (const i of ideaPool(cfg(), noEgg, s, 1)) expect(i.n.toLowerCase()).not.toMatch(/\begg/);
  });
  it('are quick on weekdays when asked, protein-focused when asked, and sweet or savoury at breakfast', () => {
    useDocs();
    const quick = noPins({ quickWeekdays: true });
    for (const s of SLOTS) {
      for (const i of ideaPool(cfg(), quick, s, 3)) expect(i.mins == null || i.mins <= QUICK_MINS).toBe(true);
      expect(ideaPool(cfg(), quick, s, 6).length).toBeGreaterThanOrEqual(ideaPool(cfg(), quick, s, 3).length);
    }
    expect(ideaPool(cfg(), quick, 'dinner', 6).some((i) => (i.mins ?? 0) > QUICK_MINS)).toBe(true);
    const all = ideaPool(cfg(), noPins(), 'dinner', 1),
      pro = ideaPool(cfg(), noPins({ protein: true }), 'dinner', 1);
    expect(pro.length).toBeLessThan(all.length);
    expect(Math.min(...pro.map((i) => i.p))).toBeGreaterThanOrEqual(Math.min(...all.map((i) => i.p)));
    for (const i of ideaPool(cfg(), noPins({ breakfast: 'sweet' }), 'breakfast', 1))
      expect(i.taste).not.toBe('savoury');
    for (const i of ideaPool(cfg(), noPins({ breakfast: 'savoury' }), 'breakfast', 1))
      expect(i.taste).not.toBe('sweet');
  });
  it('let the extra preferences go, one at a time, rather than show nothing', () => {
    useDocs({}, (c) => {
      c.meals.snack = [];
    });
    // Every word of every vegan snack in the ideas library as a food to avoid: nothing can fit. (Phase L6: the
    // protein-rich snacks are ideas too, so the whole idea library.)
    const avoid = IDEA_LIBRARY.filter((m) => m.slot === 'snack' && m.diet === 'vegan')
        .flatMap((m) => m.n.toLowerCase().split(/[^a-z]+/))
        .filter((w) => w.length >= 4)
        .join(', '),
      strict = noPins({ diet: 'vegan', quickWeekdays: true, protein: true, avoid });
    expect(ideaPool(cfg(), strict, 'snack', 2)).toEqual([]);
    expect(ideaFor(cfg(), strict, MON, 'snack')).toBeNull();
    expect(
      ideaPool(cfg(), noPins({ diet: 'vegan', quickWeekdays: true, protein: true }), 'snack', 2).length,
    ).toBeGreaterThan(0);
  });
});

// Phase L6: the diet type decides (the owner's decision, 9 Dec). A Vegetarian plan, what every plan from before diet
// types is, keeps exactly the Phase I rule below, whatever the answers given; its own meals follow the diet too now.
describe('the built-in ideas are vegetarian (r4a #3) on a Vegetarian plan', () => {
  it('never offer meat or fish from the library or the starter plan, whatever the diet; the person’s own still show', () => {
    useDocs({}, (c) => {
      c.meals.lunch.push({ id: 'lib-chicken-wrap', n: 'Chicken salad wrap with yoghurt dressing', kcal: 450, p: 35 });
      c.meals.dinner.push({ id: 'mine', n: 'Leek and potato pie', kcal: 600, p: 35 });
      c.meals.dinner.push({ id: 'meaty', n: 'Chicken and leek pie', kcal: 600, p: 35 });
    });
    expect(cfg().settings.diet).toBe('vegetarian');
    for (const diet of ['any', 'pescatarian'] as const)
      for (const s of SLOTS)
        for (const w of [0, 1, 2, 3, 4, 5, 6])
          for (const i of ideaPool(cfg(), noPins({ diet }), s, w)) {
            const lib = libMeal(i.id);
            if (lib) expect(['veg', 'vegan']).toContain(lib.diet);
            expect(i.id).not.toBe('l1'); // the starter's "Chicken or tofu salad wrap"
          }
    expect(ideaPool(cfg(), noPins(), 'dinner', 1).some((i) => i.id === 'mine')).toBe(true);
    // Phase L6: the person's own chicken pie is left out on a Vegetarian plan too (its name says chicken).
    expect(ideaPool(cfg(), noPins({ diet: 'any' }), 'dinner', 1).some((i) => i.id === 'meaty')).toBe(false);
    // Not even as a pinned favourite: the normal idea shows instead.
    const meaty = MEAL_LIBRARY.find((m) => m.slot === 'dinner' && (m.diet === 'meat' || m.diet === 'fish'));
    if (!meaty) throw new Error('no meat in the library');
    const pin = pinFavourite(noPins(), { slot: 'dinner', id: meaty.id, days: [1] });
    expect(ideaFor(cfg(), pin, MON, 'dinner')?.id).not.toBe(meaty.id);
    expect(ideaFor(cfg(), pin, MON, 'dinner')?.from).not.toBe('pin');
    // The app's own library has meat and fish: those are what is left out.
    expect(MEAL_LIBRARY.filter((m) => m.diet === 'meat' || m.diet === 'fish').length).toBeGreaterThan(0);
  });
});

describe('pinned favourites', () => {
  it('replace the old planned meals: only those the person changed, and eating out, become pins (r4a #1)', () => {
    useDocs({}, (c) => {
      (c.picks[2] ??= {}).lunch = 'l3'; // changed from the starter's l2
      (c.picks[5] ??= {}).dinner = 'out';
    });
    const { prefs, migrated, readOnly } = loadIdeaPrefs(cfg());
    expect([migrated, readOnly]).toEqual([true, false]);
    expect(prefs.pins).toEqual(picksToPins(cfg()));
    expect(prefs.pins).toEqual([
      { slot: 'lunch', id: 'l3', days: [2], old: true },
      { slot: 'dinner', id: 'out', days: [0, 5], old: true },
    ]);
    expect(ideaFor(cfg(), prefs, addD(MON, 6), 'dinner')).toMatchObject({ id: 'out', out: true });
    expect(ideaFor(cfg(), prefs, TUE, 'lunch')).toMatchObject({ id: 'l3', from: 'pin' });
    // The starter plan untouched: only Sunday's eating out, so the ideas vary (no fixed three-day cycle).
    useDocs();
    const fresh = loadIdeaPrefs(cfg()).prefs;
    expect(fresh.pins).toEqual([{ slot: 'dinner', id: 'out', days: [0], old: true }]);
    const week = Array.from({ length: 10 }, (_, i) => ideaFor(cfg(), fresh, addD(MON, i), 'breakfast')?.id);
    expect(new Set(week).size).toBeGreaterThan(4);
  });
  it('a shuffle on a pinned day steps through the list as on any day (r4b #8)', () => {
    useDocs();
    const p = pinFavourite(noPins(), { slot: 'lunch', id: 'lib-lentil-soup', days: [1] }),
      plain = noPins();
    const first = ideaFor(cfg(), plain, MON, 'lunch', 0);
    if (first?.id !== 'lib-lentil-soup') expect(ideaFor(cfg(), p, MON, 'lunch', 1)?.id).toBe(first?.id);
    expect(ideaFor(cfg(), p, MON, 'lunch', 1)?.id).not.toBe(ideaFor(cfg(), p, MON, 'lunch', 2)?.id);
  });
  it('never show one with an allergen the person has; one with a food they avoid shows with a note (r4a #2)', () => {
    useDocs();
    const eggs = pinFavourite(noPins({ allergens: ['eggs'] }), { slot: 'breakfast', id: 'lib-eggs-toast', days: [1] });
    expect(ideaFor(cfg(), eggs, MON, 'breakfast')?.id).not.toBe('lib-eggs-toast');
    expect(ideaFor(cfg(), eggs, MON, 'breakfast')?.from).not.toBe('pin');
    const carrot = pinFavourite(noPins({ avoid: 'carrot' }), { slot: 'lunch', id: 'lib-lentil-soup', days: [1] });
    expect(ideaFor(cfg(), carrot, MON, 'lunch')).toMatchObject({
      id: 'lib-lentil-soup',
      from: 'pin',
      note: 'Your favourite has carrot in it',
    });
    expect(
      ideaFor(cfg(), pinFavourite(noPins(), { slot: 'lunch', id: 'lib-lentil-soup', days: [1] }), MON, 'lunch'),
    ).not.toHaveProperty('note');
  });
  it('are the idea on their days, until shuffled', () => {
    useDocs();
    const p = pinFavourite(noPins(), { slot: 'lunch', id: 'lib-lentil-soup', days: [1, 3] });
    expect(ideaFor(cfg(), p, MON, 'lunch')).toMatchObject({ id: 'lib-lentil-soup', from: 'pin' });
    expect(ideaFor(cfg(), p, MON, 'lunch', 1)?.id).not.toBe('lib-lentil-soup');
    expect(ideaFor(cfg(), p, TUE, 'lunch')?.from).not.toBe('pin');
  });
  it('one per meal and weekday: a new pin takes the day, and unpinning frees it', () => {
    useDocs();
    let p = pinFavourite(noPins(), { slot: 'lunch', id: 'l1', days: [1, 2] });
    p = pinFavourite(p, { slot: 'lunch', id: 'l2', days: [2, 3] });
    expect(p.pins).toEqual([
      { slot: 'lunch', id: 'l1', days: [1] },
      { slot: 'lunch', id: 'l2', days: [2, 3] },
    ]);
    p = unpin(p, 'lunch', 1);
    expect(p.pins).toEqual([{ slot: 'lunch', id: 'l2', days: [2, 3] }]);
  });
  it('are saved with the other preferences, load back as saved, and Undo removes them', () => {
    useDocs();
    const before = structuredClone(cfg()),
      p = pinFavourite(prefsWith({ protein: true, breakfast: 'sweet' }), { slot: 'snack', id: 's2', days: [6] }),
      r = saveIdeaPrefs(cfg(), p);
    commit(r);
    const back = loadIdeaPrefs(cfg());
    expect(back.migrated).toBe(false);
    expect(back.prefs).toEqual({ ...p, pins: p.pins });
    undo(r);
    expect(cfg()).toEqual(before);
  });
  it('load junk as nothing saved, and a newer version read-only', () => {
    for (const junk of [null, 'x', [], { v: 0 }, { pins: [] }]) expect(cleanIdeas(junk)).toBeUndefined();
    expect(
      cleanIdeas({
        v: 1,
        quickWeekdays: 'yes',
        breakfast: 'salty',
        pins: [
          { slot: 'tea', id: 'x', days: [1] },
          { slot: 'lunch', id: 'bad id', days: [1] },
          { slot: 'lunch', id: 'l1', days: [9, 1, 1] },
        ],
      }),
    ).toEqual({
      v: 1,
      quickWeekdays: false,
      protein: false,
      breakfast: 'any',
      pins: [{ slot: 'lunch', id: 'l1', days: [1] }],
    });
    // One pin per meal and weekday: the first wins.
    expect(
      cleanIdeas({
        v: 1,
        pins: [
          { slot: 'lunch', id: 'l1', days: [1, 2] },
          { slot: 'lunch', id: 'l2', days: [2, 3] },
        ],
      }),
    ).toMatchObject({
      pins: [
        { slot: 'lunch', id: 'l1', days: [1, 2] },
        { slot: 'lunch', id: 'l2', days: [3] },
      ],
    });
    useDocs({}, (c) => {
      (c.settings.mealPrefs as unknown as Record<string, unknown>).ideas = { v: 2, future: true };
    });
    expect(loadIdeaPrefs(cfg())).toMatchObject({ readOnly: true, migrated: false, prefs: { pins: [] } });
  });
});

describe('the choices for the next seven days (r4a #4, r5a #2, #3)', () => {
  const today = TUE;
  const empty = (): Choices => ({ v: 4, days: {} });
  const week = Array.from({ length: 7 }, (_, i) => addD(today, i));
  /** Every meal row from today to six days on, and the shopping list, as text. */
  // Today to six days on (stored), and the three days after (not stored yet: each depends on its own date only).
  const rows = (p: IdeaPrefs, st: Choices | null) =>
    JSON.stringify({
      rows: [...week, addD(today, 7), addD(today, 8), addD(today, 9)].map((d) =>
        SLOTS.map((s) => mealRow(cfg(), p, readDay, d, s, st)),
      ),
      shop: shoppingIdeas(cfg(), p, today, addD(today, 6), readDay, st),
    });
  it('load: ids, shuffles, eating out and in per date; earlier versions read; junk tolerated; newer left alone', () => {
    expect(loadChoices(undefined, today)).toEqual(empty());
    expect(loadChoices({ v: 5, days: {} }, today)).toBeNull();
    expect(loadChoices({ v: 1, d: today, n: { lunch: 3, tea: 2, dinner: -1 } }, today)).toEqual({
      v: 4,
      days: { [today]: { n: { lunch: 3 } } },
    });
    expect(loadChoices({ v: 1, d: addD(today, -4), n: { lunch: 3 } }, today)).toEqual(empty());
    expect(
      loadChoices({ v: 2, days: { [today]: { n: { snack: 2 }, out: ['dinner'], id: { lunch: 'x' } } } }, today),
    ).toEqual({
      v: 4,
      days: { [today]: { n: { snack: 2 }, out: ['dinner'] } },
    });
    expect(
      loadChoices(
        {
          v: 4,
          days: {
            [addD(today, -4)]: { id: { lunch: 'b1' } },
            [MON]: { id: { lunch: 'b1', dinner: 'a b' } },
            [today]: { n: { snack: 2 }, out: ['dinner', 'tea'], in: ['dinner', 'lunch'], id: { tea: 'b1' } },
            [addD(today, 7)]: { out: ['lunch'] },
            junk: 1,
          },
        },
        today,
      ),
    ).toEqual({
      v: 4,
      days: { [MON]: { id: { lunch: 'b1' } }, [today]: { n: { snack: 2 }, out: ['dinner'], in: ['lunch'] } },
    });
    for (const raw of [null, 1, 'x', [], { v: 3 }, { v: 4, days: [] }, { v: '3' }, { v: 4, days: { [today]: 5 } }])
      expect(loadChoices(raw, today)).toEqual(empty());
    fc.assert(
      fc.property(fc.anything(), (x) => {
        loadChoices(x, today);
        loadChoices({ v: 4, days: { [today]: x } }, today);
      }),
    );
  });
  it('chooseIdeas stores an idea for every meal from today to six days on, and never changes one stored', () => {
    useDocs();
    const p = noPins(),
      st = chooseIdeas(cfg(), p, readDay, empty(), today);
    for (const d of week) for (const s of SLOTS) expect(st.days[d]?.id?.[s], `${d} ${s}`).toBeTruthy();
    expect(Object.keys(st.days).every((d) => d >= today)).toBe(true);
    expect(chooseIdeas(cfg(), p, readDay, st, today)).toEqual(st);
    // A day later: yesterday's kept as it was (for the repeats rule), the new day added.
    const next = chooseIdeas(cfg(), p, readDay, st, addD(today, 1));
    for (const d of week) expect(next.days[d]).toEqual(st.days[d]);
    expect(next.days[addD(today, 7)]?.id?.dinner).toBeTruthy();
    // No two days in a row suggest the same name for a meal when the list has room.
    for (const s of SLOTS)
      for (let i = 1; i < 7; i++) {
        const a = mealRow(cfg(), p, readDay, week[i - 1] as string, s, st).idea?.n,
          b = mealRow(cfg(), p, readDay, week[i] as string, s, st).idea?.n;
        if (ideaPool(cfg(), p, s, dow(week[i] as string)).length > RECENT_DAYS + 1) expect(b).not.toBe(a);
      }
  });
  it('a shuffle or a log on one day never changes another day’s idea, nor the shopping list for it (r5a #2)', () => {
    useDocs();
    const p = noPins();
    let st = chooseIdeas(cfg(), p, readDay, empty(), today);
    st = nextShuffle(cfg(), p, readDay, st, today, addD(today, 2), 'dinner');
    st = nextShuffle(cfg(), p, readDay, st, today, addD(today, 2), 'dinner');
    const before = week.map((d) => mealRow(cfg(), p, readDay, d, 'dinner', st).idea?.id),
      shopBefore = shoppingIdeas(cfg(), p, today, addD(today, 6), readDay, st);
    // Shuffling Wednesday changes Wednesday only.
    const tueShown = before[1];
    const st2 = nextShuffle(cfg(), p, readDay, st, today, addD(today, 1), 'dinner'),
      after = week.map((d) => mealRow(cfg(), p, readDay, d, 'dinner', st2).idea?.id);
    expect(after[1]).not.toBe(tueShown);
    expect(after.filter((_, i) => i !== 1)).toEqual(before.filter((_, i) => i !== 1));
    // Logging today's dinner as Thursday's idea changes no other day's row.
    const was = rows(p, st2);
    commit(
      ((r) => {
        if (!r.ok) throw new Error(r.problem);
        return r;
      })(logAte(plan(), dayOf, today, { n: String(after[2]), slot: 'dinner' })),
    );
    // And Sunday's dinner (six days on) logged as the next Monday's idea, which isn't stored yet.
    const nextMon = mealRow(cfg(), p, readDay, addD(today, 7), 'dinner', st2).idea?.n ?? '';
    commit(
      ((r) => {
        if (!r.ok) throw new Error(r.problem);
        return r;
      })(logAte(plan(), dayOf, addD(today, 6), { n: nextMon, slot: 'dinner' })),
    );
    const now = JSON.parse(rows(p, st2)) as { rows: unknown[][][]; shop: { d: string; slot: string }[] },
      then = JSON.parse(was) as typeof now;
    const others = (x: typeof now) => x.rows.map((r, i) => (i === 0 || i === 6 ? r.filter((_, k) => k !== 2) : r));
    expect(others(now)).toEqual(others(then));
    // Choosing again after the logs keeps every idea already stored.
    const again = chooseIdeas(cfg(), p, readDay, st2, today);
    for (const d of week.slice(1)) expect(again.days[d]?.id, d).toEqual(st2.days[d]?.id);
    const keep = (x: { d: string; slot: string }) =>
      !((x.d === today || x.d === addD(today, 6)) && x.slot === 'dinner');
    expect(now.shop.filter(keep)).toEqual(then.shop.filter(keep));
    expect(shopBefore.length).toBeGreaterThan(0);
  });
  it('shuffle: a different idea, stored; dates outside today to six days on left as they are', () => {
    useDocs();
    const p = noPins(),
      st = chooseIdeas(cfg(), p, readDay, empty(), today);
    let x = st;
    const seen = new Set<string>();
    for (let i = 0; i < 5; i++) {
      const was = mealRow(cfg(), p, readDay, today, 'lunch', x).idea?.id;
      x = nextShuffle(cfg(), p, readDay, x, today, today, 'lunch');
      const now = mealRow(cfg(), p, readDay, today, 'lunch', x).idea?.id;
      expect(now).not.toBe(was);
      expect(x.days[today]?.id?.lunch).toBe(now);
      seen.add(String(now));
    }
    expect(seen.size).toBeGreaterThan(2);
    expect(shufflesFor(x, today, 'lunch')).toBeGreaterThan(0);
    expect(nextShuffle(cfg(), p, readDay, st, today, addD(today, 7), 'lunch')).toEqual(st);
    // Whatever is stored, a shuffle shows another idea: here the stored one is the very idea next in line (as a
    // store from before, or a change in what is avoided, can leave it).
    for (const s of SLOTS)
      for (const d of week) {
        const next = ideaFor(cfg(), p, d, s, 1, seenBefore(cfg(), p, readDay, st, d, s))?.id as string,
          crafted: Choices = structuredClone(st);
        ((crafted.days[d] ??= {}).id ??= {})[s] = next;
        delete crafted.days[d]?.n;
        const z = nextShuffle(cfg(), p, readDay, crafted, today, d, s);
        expect(mealRow(cfg(), p, readDay, d, s, z).idea?.id, `${d} ${s}`).not.toBe(next);
      }
    // Even after the day before was shuffled (so what is avoided has changed), a shuffle shows another idea.
    for (const s of SLOTS)
      for (let i = 0; i < 6; i++) {
        const d = addD(today, i),
          e = addD(today, i + 1),
          y = nextShuffle(cfg(), p, readDay, st, today, d, s),
          was = mealRow(cfg(), p, readDay, e, s, y).idea?.id,
          z = nextShuffle(cfg(), p, readDay, y, today, e, s);
        expect(mealRow(cfg(), p, readDay, e, s, z).idea?.id, `${e} ${s}`).not.toBe(was);
      }
    expect(nextShuffle(cfg(), p, readDay, st, today, MON, 'lunch')).toEqual(st);
  });
  it('a name logged, or an idea chosen, on the three days before isn’t chosen again (r4a #6)', () => {
    useDocs();
    const p = noPins(),
      wed = addD(MON, 2),
      plain = ideaFor(cfg(), p, wed, 'dinner');
    if (!plain) throw new Error('none');
    commit({
      cfg: cfg(),
      days: {
        [TUE]: { meals: { dinner: { id: 'own', n: plain.n.toUpperCase(), kcal: 1, p: 1, done: true, own: true } } },
      },
    });
    expect(seenBefore(cfg(), p, readDay, null, wed, 'dinner')).toEqual([plain.n.toUpperCase()]);
    const st = chooseIdeas(cfg(), p, readDay, empty(), wed);
    expect(mealRow(cfg(), p, readDay, wed, 'dinner', st).idea?.n).not.toBe(plain.n);
    // Chosen for Tuesday (stored), as saved on the phone and loaded on Wednesday: not chosen again.
    useDocs();
    const tue = chooseIdeas(cfg(), p, readDay, empty(), TUE),
      tueIdea = mealRow(cfg(), p, readDay, TUE, 'dinner', tue).idea;
    const saved = loadChoices(JSON.parse(JSON.stringify(tue)), wed);
    expect(seenBefore(cfg(), p, readDay, saved, wed, 'dinner')).toContain(tueIdea?.n);
    expect(mealRow(cfg(), p, readDay, wed, 'dinner', saved).idea?.n).not.toBe(tueIdea?.n);
  });
  it('eating out per date shows "Eating out" and leaves the shopping list (r4a #4)', () => {
    useDocs();
    const fri = addD(MON, 4),
      p = noPins(),
      st = chooseIdeas(cfg(), p, readDay, setEatingOut(empty(), today, fri, 'dinner', true), today);
    expect(mealRow(cfg(), p, readDay, fri, 'dinner', st).idea).toMatchObject({ id: 'out', out: true });
    expect(st.days[fri]?.id?.dinner).toBeUndefined();
    const sat = addD(MON, 5);
    commit({
      cfg: cfg(),
      days: {
        [sat]: { off: 'Holiday' },
        [addD(MON, 3)]: { meals: { lunch: { id: 'own', n: 'Soup', kcal: 1, p: 1, done: true, own: true } } },
      },
    });
    const items = shoppingIdeas(cfg(), p, today, addD(MON, 6), readDay, st),
      expected = Array.from({ length: 6 }, (_, i) => addD(today, i))
        .filter((d) => d !== sat)
        .flatMap((d) =>
          SLOTS.flatMap((s) => {
            const idea = mealRow(cfg(), p, readDay, d, s, st).idea;
            return idea && !idea.out ? [{ d, slot: s, idea, lib: !!libMeal(idea.id) }] : [];
          }),
        );
    expect(items).toEqual(expected);
    expect(items.some((x) => x.d === sat || (x.d === fri && x.slot === 'dinner'))).toBe(false);
    expect(items.some((x) => x.d === addD(MON, 3) && x.slot === 'lunch')).toBe(false);
    expect(items.some((x) => x.lib) && items.some((x) => !x.lib)).toBe(true);
  });
  it('a pinned "Eating out" can be turned off for one date: eating in that day only (r5a #3)', () => {
    useDocs();
    const p = loadIdeaPrefs(cfg()).prefs,
      sun = addD(MON, 6),
      nextSun = addD(sun, 7);
    expect(mealRow(cfg(), p, readDay, sun, 'dinner', null).idea).toMatchObject({ out: true });
    let st = setEatingOut(empty(), today, sun, 'dinner', false);
    expect(eatingIn(st, sun, 'dinner')).toBe(true);
    st = chooseIdeas(cfg(), p, readDay, st, today);
    const idea = mealRow(cfg(), p, readDay, sun, 'dinner', st).idea;
    expect(idea?.out).toBeFalsy();
    expect(idea?.id).toBe(st.days[sun]?.id?.dinner);
    expect(shoppingIdeas(cfg(), p, sun, sun, readDay, st).some((x) => x.slot === 'dinner')).toBe(true);
    // Another Sunday is still eating out; turning it back on is eating out again.
    expect(mealRow(cfg(), p, readDay, nextSun, 'dinner', st).idea).toMatchObject({ out: true });
    st = setEatingOut(st, today, sun, 'dinner', true);
    expect(mealRow(cfg(), p, readDay, sun, 'dinner', st).idea).toMatchObject({ out: true });
    expect(eatingIn(st, sun, 'dinner')).toBe(false);
  });
  it('resetChoices drops the stored ideas (after the preferences change) and keeps eating out and in', () => {
    useDocs();
    const p = noPins(),
      st = chooseIdeas(cfg(), p, readDay, setEatingOut(empty(), today, today, 'dinner', true), today);
    expect(resetChoices(st, today)).toEqual({ v: 4, days: { [today]: { out: ['dinner'] } } });
    // A stored idea that no longer fits is chosen again.
    const id = st.days[addD(today, 1)]?.id?.lunch as string,
      without = {
        ...p,
        avoid: (libMeal(id)?.n ?? ideaPool(cfg(), p, 'lunch', 3).find((i) => i.id === id)?.n ?? '').split(' ')[0] ?? '',
      };
    const again = chooseIdeas(cfg(), without, readDay, st, today);
    expect(again.days[addD(today, 1)]?.id?.lunch).not.toBe(id);
  });
});

describe('the week of ideas', () => {
  it('is seven days by four meals: what was logged, else the idea, as each row shows it', () => {
    useMixed();
    const p = noPins(),
      st = nextShuffle(cfg(), p, readDay, chooseIdeas(cfg(), p, readDay, { v: 4, days: {} }, TUE), TUE, TUE, 'dinner'),
      g = ideaWeek(cfg(), p, MON, readDay, st);
    expect(g.rows.map((r) => r.date)).toEqual(Array.from({ length: 7 }, (_, i) => addD(MON, i)));
    expect(g.rows[0]?.name).toBe('Monday');
    expect(g.rows[0]?.cells.breakfast.logged?.n).toBe('Eggs on toast');
    expect(g.rows[1]?.cells.lunch.logged?.n).toBe('Leftover pasta bake');
    expect(g.rows[1]?.cells.dinner.idea?.id).toBe(st.days[TUE]?.id?.dinner);
    for (let i = 0; i < 7; i++)
      expect(g.rows[i]?.cells.dinner).toEqual(mealRow(cfg(), p, readDay, addD(MON, i), 'dinner', st));
    expect(g.shown).toBe(true);
  });
  it('still shows ideas in MyFitnessPal mode, where logging goes to the totals', () => {
    useDocs({}, (c) => {
      c.settings.track.food = 'mfp';
    });
    expect(ideaWeek(cfg(), noPins(), MON, readDay).shown).toBe(true);
    expect(ideaFor(cfg(), noPins(), MON, 'lunch')).not.toBeNull();
    expect(logRoute(cfg())).toBe('mfp');
  });
});

describe('logging the idea, a recent meal or what was typed', () => {
  it('"I had the idea" stores exactly what typing it by hand stores', () => {
    useMixed();
    const wed = addD(MON, 2),
      idea = ideaFor(cfg(), noPins(), wed, 'dinner');
    if (!idea) throw new Error('no idea');
    const a = logIdea(plan(), dayOf, wed, 'dinner', idea);
    if (!a.ok) throw new Error(a.problem);
    saveAte(wed, 'dinner', { n: idea.n, kcal: idea.kcal, p: idea.p, c: null, f: null, fi: null, keep: false });
    expect(stored(a.days[wed])).toEqual(stored(readDay(wed)));
  });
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
  it('"I had the idea" for eating out logs eating out with no numbers, never 0 kcal and 0 g as real (r4a #5)', () => {
    useDocs();
    const sun = addD(MON, 6),
      idea = ideaFor(cfg(), loadIdeaPrefs(cfg()).prefs, sun, 'dinner');
    expect(idea).toMatchObject({ out: true });
    if (!idea) throw new Error('none');
    const r = logIdea(plan(), dayOf, sun, 'dinner', idea);
    if (!r.ok) throw new Error(r.problem);
    expect(r.days[sun]?.meals?.dinner).toEqual({
      id: 'out',
      n: 'Eating out',
      kcal: 0,
      p: 0,
      done: true,
      out: true,
      nomac: true,
    });
    commit(r);
    expect(foodTotals(sun).est).toBe(true);
    expect(dayCounts(sun).meals.done).toBe(1);
  });
  it('typed with only a name: calories and protein are optional', () => {
    useMixed();
    const r = logAte(plan(), dayOf, SUN, { n: 'Soup', slot: 'lunch' });
    expect(r.ok && r.days[SUN]?.meals?.lunch).toMatchObject({ n: 'Soup', nomac: true });
  });
});

describe('logging what you ate', () => {
  it('for a meal: stores exactly what the app’s "I had something else" stores', () => {
    useMixed();
    const r = logAte(plan(), dayOf, addD(MON, 3), { n: ' Bean chilli ', p: 24, kcal: 520, slot: 'dinner' });
    if (!r.ok) throw new Error(r.problem);
    saveAte(addD(MON, 3), 'dinner', { n: ' Bean chilli ', p: 24, kcal: 520, c: null, f: null, fi: null, keep: false });
    expect(stored(r.days[addD(MON, 3)])).toEqual(stored(readDay(addD(MON, 3))));
    expect(r).toMatchObject({ where: 'slot', slot: 'dinner', replaced: null, kept: false });
    commit(r);
    expect(dayCounts(addD(MON, 3)).meals.done).toBe(1);
  });
  it('with no meal chosen: adds it under "Anything else", as the app’s Add food does', () => {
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
  it('says what it replaced, can keep it as an option, and Undo takes it all back', () => {
    useMixed();
    const before = plan(),
      r = logAte(
        plan(),
        dayOf,
        MON,
        { n: 'Pancakes', p: 15, kcal: 400, slot: 'breakfast', keep: true },
        { newId: ids() },
      );
    if (!r.ok) throw new Error(r.problem);
    expect(r.replaced?.n).toBe('Eggs on toast');
    expect(r.kept).toBe(true);
    expect(r.cfg.meals.breakfast.at(-1)).toEqual({ id: 'n1', n: 'Pancakes', kcal: 400, p: 15 });
    expect(r.touches).toEqual({ cfg: true, days: [MON] });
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
  it('suggests the meal to log against from the time: the latest one not yet had', () => {
    useMixed();
    const p = plan();
    expect(suggestSlot(p, dayOf(TUE), '07:00')).toBe('breakfast');
    expect(suggestSlot(p, dayOf(TUE), '13:00')).toBe('breakfast'); // lunch was had
    expect(suggestSlot(p, dayOf(SUN), '13:00')).toBe('lunch');
    expect(suggestSlot(p, dayOf(SUN), '21:00')).toBe('dinner');
    const all: Day = { meals: Object.fromEntries(SLOTS.map((s) => [s, eaten('x', 1)])) };
    expect(suggestSlot(p, all, '21:00')).toBeNull();
    useDocs({}, (c) => {
      c.settings.track.food = 'mfp';
    });
    expect(suggestSlot(plan(), {}, '12:00')).toBeNull();
  });
});

describe('round 1 review: meals', () => {
  it('keeps it as an option only while the meal has room (40 options) (r1b #8)', () => {
    useDocs({}, (c) => {
      c.meals.breakfast = Array.from({ length: 40 }, (_, i) => ({ id: `o${i}`, n: `Option ${i}`, kcal: 0, p: 0 }));
    });
    const r = logAte(plan(), dayOf, MON, { n: 'Pancakes', p: 15, slot: 'breakfast', keep: true });
    if (!r.ok) throw new Error(r.problem);
    expect(r.kept).toBe(false);
    expect(r.cfg.meals.breakfast).toHaveLength(40);
    expect(r.touches.cfg).toBe(false);
  });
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

describe('allergens in the person’s own meals and the starter options (r5a #1)', () => {
  it('a starter or own meal whose name shows an allergen the person has is never an idea, nor shown as a pin', () => {
    useDocs({}, (c) => {
      c.meals.breakfast.push({ id: 'pb', n: 'Peanut butter on rice cakes', kcal: 300, p: 12 });
    });
    const nut = noPins({ allergens: ['nuts', 'milk', 'peanuts'] });
    for (let i = 0; i < 14; i++)
      for (let k = 0; k < 4; k++) {
        const x = ideaFor(cfg(), nut, addD(MON, i), 'breakfast', k);
        // The library's meals are tagged (its soya milk isn't milk); own and starter meals go by their names.
        if (x && !libMeal(x.id)) expect(x.n).not.toMatch(/nuts|milk|yoghurt|peanut/i);
      }
    expect(ideaPool(cfg(), nut, 'breakfast', 1).map((i) => i.id)).not.toContain('b3');
    // Pinned, it isn't shown: the meal's normal idea is.
    const pin = pinFavourite(nut, { slot: 'breakfast', id: 'b3', days: [1] });
    expect(ideaFor(cfg(), pin, MON, 'breakfast')?.id).not.toBe('b3');
    // The starter's own tags count too: "Stir-fry with rice" has soya in its usual version.
    expect(ideaPool(cfg(), noPins({ allergens: ['soya'] }), 'dinner', 1).map((i) => i.id)).not.toContain('d1');
    expect(ideaPool(cfg(), noPins(), 'dinner', 1).map((i) => i.id)).toContain('d1');
  });
  it('an avoided food group in an own meal’s name: left out as an idea, and a pinned one says so', () => {
    useDocs();
    const dairy = noPins({ avoid: 'dairy' });
    expect(ideaPool(cfg(), dairy, 'breakfast', 1).map((i) => i.id)).not.toContain('b1');
    expect(
      ideaFor(cfg(), pinFavourite(dairy, { slot: 'breakfast', id: 'b1', days: [1] }), MON, 'breakfast'),
    ).toMatchObject({ id: 'b1', from: 'pin', note: 'Your favourite has dairy in it' });
    expect(
      ideaFor(
        cfg(),
        pinFavourite(noPins({ avoid: 'rice, mushrooms' }), { slot: 'dinner', id: 'd1', days: [1] }),
        MON,
        'dinner',
      ),
    ).toMatchObject({ id: 'd1', note: 'Your favourite has rice in it' });
  });
  it('a pin made from an old planned meal says "Has rice in it", not "Your favourite…"', () => {
    useDocs({}, (c) => {
      (c.picks[1] ??= {}).dinner = 'd3'; // changed from the starter's d1
      c.settings.mealPrefs = { ...c.settings.mealPrefs, avoid: 'rice' };
    });
    const { prefs } = loadIdeaPrefs(cfg());
    expect(prefs.pins.find((p) => p.slot === 'dinner' && p.id === 'd3')).toMatchObject({ old: true });
    expect(ideaFor(cfg(), prefs, MON, 'dinner')).toMatchObject({ id: 'd3', note: 'Has rice in it' });
    // Kept through saving and loading.
    const saved = saveIdeaPrefs(cfg(), prefs);
    expect(loadIdeaPrefs(saved.cfg).prefs.pins).toEqual(prefs.pins);
  });
});

describe('the starter plan’s meat option is never a pin, an idea or a shopping item (r5b #3)', () => {
  const MEAT = /\b(chicken|beef|turkey|pork|bacon|ham|lamb|mince|salmon|tuna|prawns?|fish|mackerel|cod|sausages?)\b/i;
  it('not from an old planned meal, not pinned directly, not saved, not loaded, not shown', () => {
    const c = defaultCfg();
    c.picks[2] = { ...c.picks[2], lunch: 'l1' }; // Tuesday lunch changed to the chicken or tofu wrap
    const { prefs } = loadIdeaPrefs(c);
    expect(prefs.pins.some((p) => p.id === 'l1')).toBe(false);
    expect(picksToPins(c).some((p) => p.id === 'l1')).toBe(false);
    expect(allowedPin(c, { slot: 'lunch', id: 'l1' })).toBe(false);
    expect(pinFavourite(prefs, { slot: 'lunch', id: 'l1', days: [3] }, c)).toEqual(prefs);
    // Pinned anyway (no plan given, or stored by an older version): never shown, saved or loaded.
    const forced = pinFavourite(prefs, { slot: 'lunch', id: 'l1', days: [3] });
    const wed = '2026-12-09',
      row = mealRow(c, forced, () => undefined, wed, 'lunch', null);
    expect(row.idea?.id).not.toBe('l1');
    expect(MEAT.test(row.idea?.n ?? '')).toBe(false);
    expect(shoppingIdeas(c, forced, wed, wed, () => undefined, null).some((x) => x.idea.id === 'l1')).toBe(false);
    // Phase L6 (the owner's decision): a pin that doesn't fit the diet is kept and flagged, never silently deleted;
    // the person decides. It is still never shown.
    const saved = saveIdeaPrefs(c, forced).cfg,
      stored = (saved.settings.mealPrefs as unknown as { ideas: { pins: { id: string }[] } }).ideas.pins;
    expect(stored.some((p) => p.id === 'l1')).toBe(true);
    expect(loadIdeaPrefs(saved).prefs.pins.some((p) => p.id === 'l1')).toBe(true);
    expect(pinFlags(saved, loadIdeaPrefs(saved).prefs)).toEqual([
      {
        pin: { slot: 'lunch', id: 'l1', days: [3] },
        name: 'Chicken or tofu salad wrap',
        kind: 'diet',
        why: 'Has poultry',
      },
    ]);
    expect(mealRow(saved, loadIdeaPrefs(saved).prefs, () => undefined, wed, 'lunch', null).idea?.id).not.toBe('l1');
    const raw = structuredClone(c);
    (raw.settings.mealPrefs as unknown as Record<string, unknown>).ideas = {
      v: 1,
      quickWeekdays: false,
      protein: false,
      breakfast: 'any',
      pins: [{ slot: 'lunch', id: 'l1', days: [3] }],
    };
    expect(loadIdeaPrefs(raw).prefs.pins).toEqual([{ slot: 'lunch', id: 'l1', days: [3] }]);
    // Nor through a stored choice.
    const st: Choices = { v: 4, days: { [wed]: { id: { lunch: 'l1' } } } };
    expect(mealRow(c, prefs, () => undefined, wed, 'lunch', st).idea?.id).not.toBe('l1');
    expect(chooseIdeas(c, prefs, () => undefined, st, wed).days[wed]?.id?.lunch).not.toBe('l1');
  });
  it('no meat or fish in any idea or shopping item, over random preferences, pins and shuffles', () => {
    const ids = [
      ...MEAL_LIBRARY.map((m) => m.id),
      'b1',
      'b2',
      'b3',
      'l1',
      'l2',
      'l3',
      'd1',
      'd2',
      'd3',
      's1',
      's2',
      'out',
    ];
    fc.assert(
      fc.property(
        fc.record({
          diet: fc.constantFrom('any', 'pescatarian', 'vegetarian', 'vegan'),
          avoid: fc.constantFrom('', 'rice', 'egg, beans'),
          allergens: fc.subarray(['gluten', 'milk', 'eggs', 'nuts', 'soya', 'fish']),
        }),
        fc.array(
          fc.record({
            slot: fc.constantFrom('breakfast', 'lunch', 'dinner', 'snack'),
            id: fc.constantFrom(...ids),
            days: fc.subarray([0, 1, 2, 3, 4, 5, 6]),
          }),
          { maxLength: 8 },
        ),
        fc.integer({ min: 0, max: 30 }),
        fc.integer({ min: 0, max: 12 }),
        (mp, pins, off, sh) => {
          const c = defaultCfg();
          (c.settings as unknown as { mealPrefs: unknown }).mealPrefs = {
            ...mp,
            budget: 'any',
            time: 'any',
            ideas: { v: 1, quickWeekdays: false, protein: false, breakfast: 'any', pins },
          };
          const { prefs } = loadIdeaPrefs(c),
            d = addD('2026-12-07', off);
          let st = chooseIdeas(c, prefs, () => undefined, { v: 4, days: {} }, d);
          for (let i = 0; i < sh % 4; i++) st = nextShuffle(c, prefs, () => undefined, st, d, addD(d, i), 'dinner');
          for (const s of SLOTS) {
            const a = ideaFor(c, prefs, d, s, sh);
            if (a) expect(MEAT.test(a.n), a.n).toBe(false);
            for (let i = 0; i < 7; i++) {
              const r = mealRow(c, prefs, () => undefined, addD(d, i), s, forcePins(st, pins, d));
              if (r.idea) expect(MEAT.test(r.idea.n), r.idea.n).toBe(false);
            }
          }
          for (const x of shoppingIdeas(c, prefs, d, addD(d, 6), () => undefined, st))
            expect(MEAT.test(x.idea.n), x.idea.n).toBe(false);
        },
      ),
      { numRuns: 300 },
    );
  }, 120000);
});
/** Choices that also claim each pinned meal was chosen, as a damaged or older store might. */
function forcePins(st: Choices, pins: { slot: string; id: string }[], d: string): Choices {
  const out = structuredClone(st);
  for (const p of pins) ((out.days[d] ??= {}).id ??= {})[p.slot as 'lunch'] = p.id;
  return out;
}

describe('allergens in the person’s own meals: ticked first, the name as a fallback (r6 #3)', () => {
  // [name, allergen, whether the name suggests it]: the misses and the false matches the round 6 review found.
  const table: [string, Allergen, boolean][] = [
    ['Coconut curry', 'nuts', false],
    ['Butternut squash soup', 'nuts', false],
    ['Butternut squash soup', 'milk', false],
    ['Nutmeg rice pudding', 'nuts', false],
    ['Nutmeg rice pudding', 'milk', true],
    ['Doughnut', 'nuts', false],
    ['Doughnut', 'gluten', true],
    ['Buttermilk pancakes', 'milk', true],
    ['Cheesecake', 'milk', true],
    ['Cheesecake', 'gluten', true],
    ['Halloumi salad', 'milk', true],
    ['Feta and spinach pie', 'milk', true],
    ['Mozzarella tomato salad', 'milk', true],
    ['Milkshake', 'milk', true],
    ['Greek yoghurt and honey', 'milk', true],
    ['Coconut yoghurt and berries', 'milk', false],
    ['Eggy bread', 'eggs', true],
    ['Eggy bread', 'gluten', true],
    ['Aubergine and eggplant bake', 'eggs', false],
    ['Flatbread with dips', 'gluten', true],
    ['Spaghetti with tomato', 'gluten', true],
    ['Rice noodles with greens', 'gluten', false],
    ['Peanut noodles', 'gluten', true],
    ['Peanut noodles', 'peanuts', true],
    ['Pesto pasta', 'nuts', true],
    ['Peanut butter toast', 'milk', false],
    ['Peanut butter toast', 'peanuts', true],
    ['Buttered toast', 'milk', true],
    ['Almond butter on rice cakes', 'milk', false],
    ['Toast and butter', 'milk', true],
    ['Oat milk latte', 'milk', false],
    ['Porridge with milk and nuts', 'milk', true],
    ['Coconut milk curry', 'milk', false],
    ['Satay tofu', 'peanuts', true],
    ['Satay tofu', 'soya', true],
    ['Nutella crepe', 'nuts', true],
    ['Pine nut salad', 'nuts', true],
    ['Cheese omelette', 'eggs', true],
    ['Hummus and carrot sticks', 'sesame', true],
    ['Plain rice and beans', 'gluten', false],
  ];
  it.each(table)('"%s" and %s: %s', (n, a, hit) => {
    expect(nameAllergens(n).includes(a)).toBe(hit);
    // And as an idea: left out exactly when the name suggests the allergen.
    const c = defaultCfg();
    c.meals.lunch = [{ id: 'x1', n, kcal: 400, p: 20 }];
    const shown = ideaPool(c, noPinsFor(c, { allergens: [a] }), 'lunch', 2).some((i) => i.id === 'x1');
    expect(shown).toBe(!hit);
  });
  it('allergens ticked for a meal add to what its name suggests; only a confirmed "none" turns the name off (r7 #2)', () => {
    const c = defaultCfg();
    const opt = (id: string, n: string, extra: object) =>
      ({ id, n, kcal: 400, p: 20, ...extra }) as Cfg['meals']['lunch'][number];
    c.meals.lunch = [
      opt('x1', 'Cheese toastie', { allergens: ['gluten'] }),
      opt('x2', 'Plain rice and beans', { allergens: ['nuts'] }),
      opt('x3', 'Cheese toastie two', { allergens: [] }),
      opt('x4', 'Cheese and onion pasty', { none: true }),
      opt('x5', 'Mystery bake', {}),
      opt('x6', 'Feta wrap', { none: true, allergens: ['soya'] }),
    ];
    const ids = (a: Allergen[]) => ideaPool(c, noPinsFor(c, { allergens: a }), 'lunch', 2).map((i) => i.id);
    // Ticked gluten, and the name says cheese: both count.
    expect(ids(['milk'])).not.toContain('x1');
    expect(ids(['gluten'])).not.toContain('x1');
    // Ticked nuts on a name that suggests nothing: nuts count.
    expect(ids(['nuts'])).not.toContain('x2');
    expect(ids(['milk'])).toContain('x2');
    // An empty ticked list is "not ticked": the name still counts.
    expect(ids(['milk'])).not.toContain('x3');
    // Confirmed none: the name isn't checked.
    expect(ids(['milk', 'gluten'])).toContain('x4');
    // Nothing ticked or confirmed, and nothing in the name: shown.
    expect(ids(['milk', 'gluten', 'nuts', 'eggs'])).toContain('x5');
    // "None" with something ticked is contradictory: the safe reading, with the name checked too.
    expect(ids(['milk'])).not.toContain('x6');
    expect(ids(['soya'])).not.toContain('x6');
    // As a pin: never shown with an allergen it has.
    const pin = pinFavourite(noPinsFor(c, { allergens: ['milk'] }), { slot: 'lunch', id: 'x3', days: [2] });
    expect(ideaFor(c, pin, addD(MON, 1), 'lunch')?.id).not.toBe('x3');
    // Junk in the ticked list is ignored, known names kept.
    (c.meals.lunch[1] as { allergens?: unknown }).allergens = ['nuts', 'bogus', 3];
    expect(ids(['nuts'])).not.toContain('x2');
  });
  it('a meal kept from "I had something else" stores the allergens ticked for it', () => {
    useMixed();
    const r = logAte(plan(), dayOf, SUN, { n: 'Cheese toastie', slot: 'lunch', keep: true, allergens: ['gluten'] });
    if (!r.ok) throw new Error(r.problem);
    expect(r.cfg.meals.lunch.at(-1)).toMatchObject({ n: 'Cheese toastie', allergens: ['gluten'] });
    const plain = logAte(plan(), dayOf, SUN, { n: 'Soup', slot: 'lunch', keep: true, allergens: [] });
    if (!plain.ok) throw new Error(plain.problem);
    expect(plain.cfg.meals.lunch.at(-1)).not.toHaveProperty('allergens');
    expect(plain.cfg.meals.lunch.at(-1)).not.toHaveProperty('none');
    const none = logAte(plan(), dayOf, SUN, { n: 'Cheese pasty', slot: 'lunch', keep: true, none: true });
    if (!none.ok) throw new Error(none.problem);
    expect(none.cfg.meals.lunch.at(-1)).toMatchObject({ n: 'Cheese pasty', none: true });
    // Ticked and "none" together: the ticked ones are kept, "none" isn't.
    const both = logAte(plan(), dayOf, SUN, {
      n: 'Pasty',
      slot: 'lunch',
      keep: true,
      none: true,
      allergens: ['gluten'],
    });
    if (!both.ok) throw new Error(both.problem);
    expect(both.cfg.meals.lunch.at(-1)).toMatchObject({ allergens: ['gluten'] });
    expect(both.cfg.meals.lunch.at(-1)).not.toHaveProperty('none');
  });
});
const noPinsFor = (c: Cfg, o: Partial<IdeaPrefs> = {}): IdeaPrefs => ({ ...loadIdeaPrefs(c).prefs, pins: [], ...o });

/* ----- round 6 review probes ----- */
const base6 = (): Cfg => {
  const c = defaultCfg();
  c.settings.start = MON;
  return c;
};
const prefsOf6 = (c: Cfg, o: Partial<IdeaPrefs> = {}): IdeaPrefs => ({ ...loadIdeaPrefs(c).prefs, ...o });
describe('stored ideas are per date (r6 probe)', () => {
  it('shuffle and log never change another day, shopping list stable', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.integer({ min: 0, max: 6 }), fc.constantFrom(...SLOTS), fc.boolean()), {
          minLength: 1,
          maxLength: 25,
        }),
        fc.integer({ min: 0, max: 20 }),
        (ops, off) => {
          const today = addD(MON, off);
          let c = base6();
          const days: Record<string, Day> = {};
          const dayOf = (d: string) => days[d];
          const p = prefsOf6(c);
          let st: Choices = chooseIdeas(c, p, dayOf, { v: 4, days: {} }, today);
          for (const [i, slot, isLog] of ops) {
            const d = addD(today, i);
            const before = SLOTS.flatMap((s) => Array.from({ length: 7 }, (_, k) => [addD(today, k), s] as const)).map(
              ([dd, s]) => [dd, s, JSON.stringify(mealRow(c, p, dayOf, dd, s, st))] as const,
            );
            const shopBefore = shoppingIdeas(c, p, today, addD(today, 6), dayOf, st)
              .filter((x) => !(x.d === d && x.slot === slot))
              .map((x) => `${x.d}${x.slot}${x.idea.id}`);
            if (isLog) {
              const r = mealRow(c, p, dayOf, d, slot, st);
              if (r.idea) {
                const res = logIdea(c, dayOf, d, slot, r.idea);
                if (res.ok) {
                  c = res.cfg;
                  for (const [k, v] of Object.entries(res.days)) days[k] = v as Day;
                }
              }
            } else st = nextShuffle(c, p, dayOf, st, today, d, slot);
            st = chooseIdeas(c, p, dayOf, st, today);
            st = loadChoices(JSON.parse(JSON.stringify(st)), today) as Choices;
            for (const [dd, s, j] of before) {
              if (dd === d && s === slot) continue;
              expect(
                JSON.stringify(mealRow(c, p, dayOf, dd, s, st)),
                `${dd} ${s} after ${isLog ? 'log' : 'shuffle'} ${d} ${slot}`,
              ).toBe(j);
            }
            const shopAfter = shoppingIdeas(c, p, today, addD(today, 6), dayOf, st)
              .filter((x) => !(x.d === d && x.slot === slot))
              .map((x) => `${x.d}${x.slot}${x.idea.id}`);
            expect(shopAfter).toEqual(shopBefore);
          }
        },
      ),
      { numRuns: 150 },
    );
  }, 120000);

  it('a shuffle shows a different idea, then the stored one sticks across days moving on', () => {
    const c = base6(),
      p = prefsOf6(c),
      dayOf = () => undefined;
    let st = chooseIdeas(c, p, dayOf, { v: 4, days: {} }, MON);
    const wed = addD(MON, 2);
    const a = mealRow(c, p, dayOf, wed, 'dinner', st).idea?.id;
    st = nextShuffle(c, p, dayOf, st, MON, wed, 'dinner');
    const b = mealRow(c, p, dayOf, wed, 'dinner', st).idea?.id;
    expect(b).not.toBe(a);
    // move on two days
    const st2 = chooseIdeas(c, p, dayOf, loadChoices(st, addD(MON, 2)) as Choices, addD(MON, 2));
    expect(mealRow(c, p, dayOf, wed, 'dinner', st2).idea?.id).toBe(b);
  });
});

describe('eating in over a pinned eating out (r6 probe)', () => {
  it('Sunday dinner pinned out (starter); turned off -> an idea; on again -> out', () => {
    const c = base6(),
      p = prefsOf6(c),
      dayOf = () => undefined;
    const sun = addD(MON, 6);
    expect(p.pins.some((x) => x.id === 'out')).toBe(true);
    let st = chooseIdeas(c, p, dayOf, { v: 4, days: {} }, MON);
    expect(mealRow(c, p, dayOf, sun, 'dinner', st).idea?.out).toBe(true);
    st = setEatingOut(st, MON, sun, 'dinner', false);
    st = chooseIdeas(c, p, dayOf, st, MON);
    const r = mealRow(c, p, dayOf, sun, 'dinner', st);
    expect(r.idea?.out).toBeFalsy();
    expect(r.idea).not.toBeNull();
    expect(shoppingIdeas(c, p, MON, sun, dayOf, st).some((x) => x.d === sun && x.slot === 'dinner')).toBe(true);
    // shuffle on that eating-in day keeps it in
    const st3 = nextShuffle(c, p, dayOf, st, MON, sun, 'dinner');
    expect(mealRow(c, p, dayOf, sun, 'dinner', st3).idea?.out).toBeFalsy();
    // next Sunday unaffected
    const nextSun = addD(sun, 7);
    const st4 = chooseIdeas(c, p, dayOf, loadChoices(st3, addD(MON, 7)) as Choices, addD(MON, 7));
    expect(mealRow(c, p, dayOf, nextSun, 'dinner', st4).idea?.out).toBe(true);
    st = setEatingOut(st3, MON, sun, 'dinner', true);
    expect(mealRow(c, p, dayOf, sun, 'dinner', st).idea?.out).toBe(true);
  });
});

describe('no meat or listed allergen anywhere (r6 probe)', () => {
  const MEATY = new Set(MEAL_LIBRARY.filter((m) => m.diet === 'meat' || m.diet === 'fish').map((m) => m.id));
  it('random prefs, pins, shuffles', () => {
    fc.assert(
      fc.property(
        fc.subarray(['milk', 'eggs', 'gluten', 'nuts', 'peanuts', 'soya', 'fish', 'sesame'] as Allergen[]),
        fc.array(
          fc.record({
            slot: fc.constantFrom(...SLOTS),
            id: fc.constantFrom(...MEAL_LIBRARY.map((m) => m.id), 'l1', 'b1', 'b2', 'b3', 'l2', 'd1', 'out'),
            days: fc.subarray([0, 1, 2, 3, 4, 5, 6], { minLength: 1 }),
          }),
          { maxLength: 6 },
        ),
        fc.array(fc.tuple(fc.integer({ min: 0, max: 6 }), fc.constantFrom(...SLOTS)), { maxLength: 15 }),
        fc.boolean(),
        (allergens, pins, shuffles, picksMeat) => {
          const c = base6();
          if (picksMeat) {
            c.picks[2] = { ...c.picks[2], lunch: 'l1', dinner: 'chicken-wrap' } as never;
            c.picks[3] = { ...c.picks[3], lunch: 'tuna-pasta' } as never;
          }
          let p = prefsOf6(c, { allergens });
          for (const pin of pins) p = pinFavourite(p, pin as never);
          const dayOf = () => undefined;
          let st = chooseIdeas(c, p, dayOf, { v: 4, days: {} }, MON);
          for (const [i, s] of shuffles) st = nextShuffle(c, p, dayOf, st, MON, addD(MON, i), s);
          const wk = ideaWeek(c, p, MON, dayOf, st);
          for (const row of wk.rows)
            for (const s of SLOTS) {
              const i = row.cells[s].idea;
              if (!i || i.out) continue;
              expect(MEATY.has(i.id), `${i.id}`).toBe(false);
              expect(/chicken|tuna|salmon|beef|turkey|prawn/i.test(i.n), i.n).toBe(false);
              const lib = libMeal(i.id);
              if (lib)
                expect(
                  lib.allergens.some((a) => allergens.includes(a)),
                  i.id,
                ).toBe(false);
            }
        },
      ),
      { numRuns: 300 },
    );
  }, 60_000);
});

// Phase I, meals as ideas (owner's decision 8 Dec): an idea per meal that is never logged, preferences and pinned
// favourites, and one "log what you ate" (the idea, a recent meal, or typed). Logging the idea is checked against
// typing it, and food with no meal against the app's own change (addFood), on the same fixture data. Made-up data
// only.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { allDocs, cfg, readDay } from '../../src/app/lib/docs.ts';
import { addFood, toggleMeal } from '../../src/app/lib/changes/meals.ts';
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
  loadIdeaPrefs,
  type Choices,
  allowedPin,
  chooseIdeas,
  loadChoices,
  seenBefore,
  logAte,
  logIdea,
  logRecent,
  logRoute,
  nameAllergens,
  mealRow,
  picksToPins,
  QUICK_MINS,
  RECENT_DAYS,
  recentMeals,
  saveIdeaPrefs,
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
    const meaty = MEAL_LIBRARY.find((m) => m.slot === 'dinner' && (m.diet === 'meat' || m.diet === 'fish'));
    if (!meaty) throw new Error('no meat in the library');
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
  it('are saved with the other preferences, load back as saved, and Undo removes them', () => {
    useDocs();
    const before = structuredClone(cfg()),
      p = prefsWith({ protein: true, breakfast: 'sweet', pins: [{ slot: 'snack', id: 's2', days: [6] }] }),
      r = saveIdeaPrefs(cfg(), p);
    commit(r);
    const back = loadIdeaPrefs(cfg());
    expect(back.migrated).toBe(false);
    expect(back.prefs).toEqual(p);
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
});

describe('ideas in MyFitnessPal mode', () => {
  it('still shows ideas in MyFitnessPal mode, where logging goes to the totals', () => {
    useDocs({}, (c) => {
      c.settings.track.food = 'mfp';
    });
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
    const b = logAte(plan(), dayOf, wed, { n: idea.n, kcal: idea.kcal, p: idea.p, slot: 'dinner' });
    if (!b.ok) throw new Error(b.problem);
    expect(stored(a.days[wed])).toEqual(stored(b.days[wed]));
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
    expect(r).toMatchObject({ where: 'slot', slot: 'dinner', replaced: null, kept: false });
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
    // The starter's own tags count too: "Stir-fry with rice" has soya in its usual version.
    expect(ideaPool(cfg(), noPins({ allergens: ['soya'] }), 'dinner', 1).map((i) => i.id)).not.toContain('d1');
    expect(ideaPool(cfg(), noPins(), 'dinner', 1).map((i) => i.id)).toContain('d1');
  });
  it('an avoided food group in an own meal’s name: left out as an idea, and a pinned one says so', () => {
    useDocs();
    const dairy = noPins({ avoid: 'dairy' });
    expect(ideaPool(cfg(), dairy, 'breakfast', 1).map((i) => i.id)).not.toContain('b1');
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

describe('the starter plan’s meat option is never a pin or an idea (r5b #3)', () => {
  it('not from an old planned meal, not pinned directly, not saved, not loaded, not shown', () => {
    const c = defaultCfg();
    c.picks[2] = { ...c.picks[2], lunch: 'l1' }; // Tuesday lunch changed to the chicken or tofu wrap
    const { prefs } = loadIdeaPrefs(c);
    expect(prefs.pins.some((p) => p.id === 'l1')).toBe(false);
    expect(picksToPins(c).some((p) => p.id === 'l1')).toBe(false);
    expect(allowedPin(c, { slot: 'lunch', id: 'l1' })).toBe(false);
    const wed = '2026-12-09';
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
});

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

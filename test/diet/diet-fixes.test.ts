// L6-logic review round 1 (notes/reviews/L6-logic-r1.md): the name reading, explicit "Has meat" ticks, past days'
// ideas, calories not known, an older app's save and the nits. Made-up plans and days only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import { commit } from '../../src/app/lib/changes/dated.ts';
import { foodTotals } from '../../src/app/lib/plan.ts';
import { setDiet } from '../../src/app/lib/diet.ts';
import { mealClash, mealWindows } from '../../src/app/lib/mealtimes.ts';
import { ideaFor, ideaPool, loadIdeaPrefs, logAte, logIdea, mealRow } from '../../src/app/lib/mealweek.ts';
import { carryForward, FMT, FMT_I, MAX_CARRY_BYTES, OWNED, unknownTo } from '../../src/shared/model/carry.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg, SLOTS } from '../../src/shared/model/defaults.ts';
import { type Diet, fitsDiet, type FoodTag, nameTags, ownTags } from '../../src/shared/model/diet.ts';
import { versionOn, withHistory } from '../../src/shared/model/history.ts';
import { libMeal } from '../../src/shared/model/meals.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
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
const offered = (c: Cfg) =>
  ideaPool(c, { ...loadIdeaPrefs(c).prefs, pins: [] }, 'lunch', 2)
    .filter((i) => i.from === 'own')
    .map((i) => i.n);

describe('#1 only substitute words make a food the plant kind', () => {
  const reviewer = [
    'Honey soy chicken',
    'Black bean beef',
    'Vegetable beef soup',
    'Mushroom chicken',
    'Lentil chicken curry',
    'Halloumi chicken wrap',
    'Soy salmon',
    'Tofu, chicken and rice',
    'Tofu / chicken bowl',
    'Tofu & chicken noodles',
  ];
  it('the reviewer’s names are never offered to a Vegetarian; the beef ones never to a Pescatarian', () => {
    expect(offered(withOwn('vegetarian', reviewer))).toEqual([]);
    const pesc = offered(withOwn('pescatarian', reviewer));
    expect(pesc).not.toContain('Black bean beef');
    expect(pesc).not.toContain('Honey soy chicken');
    expect(pesc).toContain('Soy salmon');
  });
  it('true substitutes still make it the plant kind, and plant foods do for dishes only', () => {
    const plant = [
      'Tofu chicken',
      'Veggie sausages and mash',
      'Vegan sausage roll',
      'Quorn mince chilli',
      'Meat-free mince bolognese',
      'No meat chilli',
      'Seitan steak',
      'Jackfruit pulled pork',
      'Plant-based burger',
      'Bean burger',
      'Lentil bolognese',
      'Vegetable lasagne',
      'Mushroom risotto',
    ];
    const t = Object.fromEntries(plant.map((n) => [n, nameTags(n)]));
    for (const n of plant)
      expect(
        t[n]?.some((x) => x === 'meat' || x === 'poultry' || x === 'fish'),
        n,
      ).toBe(false);
    expect(offered(withOwn('vegetarian', plant)).sort()).toEqual([...plant].sort());
  });
});

describe('#2 wider word lists, accents, and the person’s own "Has meat" ticks', () => {
  const table: [string, FoodTag[]][] = [
    ['Shellfish platter', ['fish', 'shellfish']],
    ['Monkfish curry', ['fish']],
    ['Swordfish steak', ['fish']],
    ['Catfish tacos', ['fish']],
    ['Scampi and chips', ['shellfish']],
    ['Salmon sushi', ['fish']],
    ['Paella', ['poultry', 'shellfish']],
    ['Vegetable paella', []],
    ['Pad thai', ['fish', 'egg']],
    ['Caesar salad', ['fish', 'egg', 'dairy']],
    ['Hot dog', ['meat']],
    ['Doner kebab', ['meat']],
    ['Lamb kofta', ['meat']],
    ['Keema peas', ['meat']],
    ['BBQ ribs', ['meat']],
    ['Pâté on toast', ['meat']],
    ['Haribo', ['gelatine']],
    ['Crème fraîche pasta', ['dairy']],
    ['Margherita pizza', ['dairy']],
    ['Pesto pasta', ['dairy']],
    ['Garlic naan', ['dairy']],
    ['Vegetable korma', ['dairy']],
    ['Pancakes', ['egg', 'dairy']],
    ['Chocolate cake', ['egg', 'dairy']],
    ['Rice cakes', []],
    ['Butter beans on toast', []],
    ['Vegan pizza', []],
  ];
  it.each(table)('%s', (n, tags) => {
    expect(nameTags(n)).toEqual(tags);
  });
  it('the person’s ticks are the answer for their own meal, even "none of these"; validated and kept', () => {
    expect(ownTags({ n: 'Mystery stew', has: ['meat'] })).toEqual(['meat']);
    expect(ownTags({ n: 'Chicken pie', has: [] })).toEqual([]);
    expect(ownTags({ n: 'Leftovers', has: ['fish'], allergens: ['milk'] })).toEqual(['fish', 'dairy']);
    const c = withOwn('vegetarian', ['Mystery stew']);
    expect(offered(c)).toEqual(['Mystery stew']);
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
    expect(offered(ticked)).toEqual(['Fish pie']);
    // Logged and kept with ticks.
    useDocs({}, (x) => {
      x.settings.diet = 'vegetarian';
    });
    const r = logAte(cfg(), readDay, TODAY, { n: 'Nan’s stew', p: 20, slot: 'lunch', keep: true, has: ['meat'] });
    expect(r.ok && r.cfg.meals.lunch.at(-1)).toMatchObject({ n: 'Nan’s stew', has: ['meat'] });
  });
});

describe('#3 a past day’s ideas follow that day’s diet', () => {
  it('after Vegetarian → Anything today, yesterday never offers meat; today can', () => {
    useDocs();
    commit(setDiet(cfg(), 'any', TODAY) as never);
    const prefs = loadIdeaPrefs(cfg()).prefs,
      yest = addD(TODAY, -1);
    for (const s of SLOTS) {
      for (const i of ideaPool(cfg(), prefs, s, 2, yest)) {
        const lib = libMeal(i.id);
        if (lib) expect(['veg', 'vegan'], i.id).toContain(lib.diet);
      }
      for (let n = 0; n < 12; n++) {
        const i = ideaFor(cfg(), prefs, yest, s, n),
          lib = i ? libMeal(i.id) : undefined;
        if (lib) expect(['veg', 'vegan'], `${s} ${n} ${i?.id}`).toContain(lib.diet);
      }
      const row = mealRow(cfg(), prefs, readDay, yest, s).idea,
        lib = row ? libMeal(row.id) : undefined;
      if (lib) expect(['veg', 'vegan']).toContain(lib.diet);
    }
    expect(ideaPool(cfg(), prefs, 'snack', 2, TODAY).some((i) => i.id === 'lib-pf-chicken')).toBe(true);
    expect(ideaPool(cfg(), prefs, 'snack', 2, yest).some((i) => i.id === 'lib-pf-chicken')).toBe(false);
  });
});

describe('#4 a protein snack whose calories aren’t known says so', () => {
  it('is logged with nokcal, and the day’s totals say calories are short', () => {
    useDocs({}, (x) => {
      x.settings.diet = 'any';
    });
    // Tuna since the small fixes (11 Dec): the other protein snacks have real calories now.
    const idea = ideaPool(cfg(), loadIdeaPrefs(cfg()).prefs, 'snack', 1).find((i) => i.id === 'lib-pf-tuna');
    if (!idea) throw new Error('no idea');
    const r = logIdea(cfg(), readDay, TODAY, 'snack', idea);
    if (!r.ok) throw new Error(r.problem);
    expect(r.days[TODAY]?.meals?.snack).toMatchObject({ p: 19, kcal: 0, nokcal: true });
    commit(r);
    expect(foodTotals(TODAY)).toMatchObject({ p: 19, est: true, nokcal: true });
    expect(cleanDay(readDay(TODAY)).meals?.snack?.nokcal).toBe(true);
    // A meal with its calories doesn't say so.
    const other = ideaPool(cfg(), loadIdeaPrefs(cfg()).prefs, 'lunch', 1)[0];
    if (!other) throw new Error('no idea');
    commit(logIdea(cfg(), readDay, TODAY, 'lunch', other) as never);
    expect(readDay(TODAY).meals?.lunch?.nokcal).toBeUndefined();
    expect(foodTotals(addD(TODAY, -1)).nokcal).toBeUndefined();
  });
});

/** What an older version of the app (a6ea31b) keeps when it saves: no diet type, meal times, diet history entries,
 *  tick times or calorie notes (its validate.ts drops what it doesn't know). */
function olderSave(c: Cfg): Record<string, unknown> {
  const o = JSON.parse(JSON.stringify(c)) as Record<string, unknown> & { settings: Record<string, unknown> };
  delete o.settings.diet;
  delete o.settings.mealTimes;
  const h = o.history as { changes: { before: { settings?: Record<string, unknown> } }[] } | undefined;
  if (h) {
    for (const ch of h.changes) delete ch.before.settings?.diet;
    for (const ch of h.changes)
      if (ch.before.settings && !Object.keys(ch.before.settings).length) delete ch.before.settings;
    h.changes = h.changes.filter((ch) => Object.keys(ch.before).length);
  }
  return o;
}
const olderMonth = (m: Record<string, Day>): Record<string, Day> => {
  const o = JSON.parse(JSON.stringify(m)) as Record<string, Day>;
  for (const d of Object.values(o))
    for (const x of Object.values(d.meals ?? {})) {
      if (!x) continue;
      delete x.at;
      delete x.nokcal;
    }
  return o;
};

describe('#5 an older app’s save keeps what this version owns (carry.ts)', () => {
  const stored = (): Cfg => {
    let c = cleanCfg(defaultCfg());
    c = withHistory(c, { ...c, settings: { ...c.settings, diet: 'pescatarian' } }, '2026-11-20');
    c = withHistory(c, { ...c, settings: { ...c.settings, diet: 'any', lifts: 4 } }, '2026-11-25');
    c.settings.mealTimes = { v: 1, remind: { lunch: '12:30' }, rough: { dinner: '18:30' } };
    return c;
  };
  it('the plan: the diet, meal times and the diet’s history come back; everything else is the save’s', () => {
    const s = stored(),
      old = olderSave({ ...s, settings: { ...s.settings, goal: 'changed on the old phone' } });
    // Integration (one format number per save): this older app (a6ea31b) has the plan's history, so it is a format
    // from 1 up (int r1: the production app, with no history, is format 0); it can't know any of L4–L6's keys.
    expect(unknownTo('cfg', FMT_I)).toEqual([
      'exercise',
      'studyPlans',
      'pom',
      'diet',
      'mealTimes',
      'name',
      'setup',
      // Phase L3: the work hours.
      'work',
      'lastName',
      'tint',
      'sex',
      'festive',
      'units',
      'calc',
      'born',
      'hideNumbers',
      'pausedPlans',
      'studyMonth',
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'meal.has',
      'exercise.rest',
      'block.p',
      // Screens r1: set-up's food (L3).
      'setup.food',
      // The first run's follow-ups: the set-up's history entries.
      'setup.past',
      'setup.flow',
      'habit.when',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // Without carrying, the older save would read as Vegetarian and lose the reminders.
    expect(cleanCfg(old).settings.diet).toBe('vegetarian');
    const back = cleanCfg(carryForward('cfg', old, s, unknownTo('cfg', FMT_I)));
    expect(back.settings.diet).toBe('any');
    expect(back.settings.mealTimes).toEqual(s.settings.mealTimes);
    expect(back.settings.goal).toBe('changed on the old phone');
    for (const d of ['2026-11-19', '2026-11-22', '2026-11-26'])
      expect(versionOn(back, d).settings.diet, d).toBe(versionOn(s, d).settings.diet);
    expect(versionOn(back, '2026-11-22').settings.lifts).toBe(3);
  });
  it('never overwrites what a current save has, and carries only listed keys, size-bounded', () => {
    const s = stored(),
      now = cleanCfg({ ...s, settings: { ...s.settings, diet: 'vegan', mealTimes: { v: 1, remind: {}, rough: {} } } });
    // A save at this version's format can't be missing anything: nothing is carried, a removal included.
    expect(unknownTo('cfg', FMT)).toEqual([]);
    expect(carryForward('cfg', now, s, unknownTo('cfg', FMT))).toBe(now);
    expect(OWNED.map((o) => o.k)).toEqual([
      'goals',
      'coach',
      'trainer',
      'rewards',
      'ideas',
      'exercise',
      'studyPlans',
      'pom',
      'diet',
      'mealTimes',
      'name',
      'setup',
      'work',
      'lastName',
      'tint',
      'sex',
      'festive',
      'units',
      'calc',
      'born',
      'hideNumbers',
      'pausedPlans',
      'studyMonth',
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
    ]);
    const huge = { ...s, settings: { ...s.settings, mealTimes: { v: 2, x: 'y'.repeat(MAX_CARRY_BYTES) } } };
    expect(
      (carryForward('cfg', olderSave(s), huge) as { settings: Record<string, unknown> }).settings.mealTimes,
    ).toBeUndefined();
    // Junk in, junk out; a body log is left alone.
    expect(carryForward('cfg', 'nonsense', s)).toBe('nonsense');
    expect(carryForward('body', { meas: [] }, { meas: [1] })).toEqual({ meas: [] });
  });
  it('a month: the same meal saved again keeps its tick time and calorie note; a different one doesn’t', () => {
    const month: Record<string, Day> = {
      '2026-11-20': {
        meals: {
          lunch: { id: 'own', n: 'Soup', kcal: 300, p: 12, done: true, at: '12:40' },
          snack: { id: 'own', n: 'Cold chicken', kcal: 0, p: 37, done: true, at: '16:05', nokcal: true },
          dinner: { id: 'own', n: 'Curry', kcal: 600, p: 30, done: true, at: '19:15' },
        },
      },
    };
    const old = olderMonth(month);
    (old['2026-11-20']?.meals as Record<string, unknown>).dinner = {
      id: 'own',
      n: 'Pizza',
      kcal: 800,
      p: 30,
      done: true,
    };
    const back = carryForward('m-2026-11', old, month) as Record<string, Day>;
    expect(back['2026-11-20']?.meals?.lunch?.at).toBe('12:40');
    expect(back['2026-11-20']?.meals?.snack).toMatchObject({ at: '16:05', nokcal: true });
    expect(back['2026-11-20']?.meals?.dinner?.at).toBeUndefined();
    expect(old['2026-11-20']?.meals?.lunch?.at).toBeUndefined(); // the save given isn't changed
  });
});

describe('nits', () => {
  it('#7 "Contains none of these" never removes fish or meat found in the name', () => {
    expect(ownTags({ n: 'Tuna salad', none: true })).toEqual(['fish']);
    expect(ownTags({ n: 'Prawn and chicken stir-fry', none: true })).toEqual(['poultry', 'shellfish']);
    expect(ownTags({ n: 'Cheese omelette', none: true })).toEqual([]);
    expect(offered(withOwn('vegetarian', ['Tuna salad'], { none: true }))).toEqual([]);
  });
  it('#8 butter beans are not dairy', () => {
    expect(fitsDiet('vegan', nameTags('Butter bean stew'))).toBe(true);
    expect(nameTags('Buttered toast')).toEqual(['dairy']);
  });
  it('#9 changing what a logged meal was keeps when it was had', () => {
    useDocs();
    commit(logAte(cfg(), readDay, TODAY, { n: 'Soup', p: 12, slot: 'lunch' }, { at: '12:40' }) as never);
    const r = logAte(cfg(), readDay, TODAY, { n: 'Soup and bread', p: 15, slot: 'lunch' }, { at: '13:10' });
    expect(r.ok && r.days[TODAY]?.meals?.lunch).toMatchObject({ n: 'Soup and bread', at: '12:40' });
  });
  it('#10 an early session before breakfast doesn’t clash; one straight after it does', () => {
    const w = mealWindows([{ id: 'a', s: '06:00', e: '', label: 'Wake up', kind: 'note' }]);
    expect(w.breakfast).toEqual({ s: '06:00', e: '07:30' });
    expect(mealClash('06:15', '07:00', w, 60)).toBeNull();
    expect(mealClash('07:45', '08:30', w, 60)).toBe('breakfast');
    expect(mealClash('09:00', '10:00', w, 60)).toBeNull();
    expect(mealClash('12:30', '13:00', w)).toBe('lunch');
  });
});

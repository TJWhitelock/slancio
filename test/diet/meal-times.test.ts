// Phase L6 (logic): flexible meal times. Meals sit by part of day, ticking records the time, the Planner's rough
// windows avoid clashes, optional meal reminders, and meal blocks moved out of the week without touching past days.
// Made-up plans and days only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import { commit } from '../../src/app/lib/changes/dated.ts';
import { dayCounts, weekStats } from '../../src/app/lib/plan.ts';
import { blocksFor } from '../../src/app/lib/plan.ts';
import { timeline } from '../../src/app/lib/today.ts';
import { SLOT_TIME } from '../../src/app/lib/today.ts';
import { logAte, logIdea, logRecent, mealRow } from '../../src/app/lib/mealweek.ts';
import { loadIdeaPrefs } from '../../src/app/lib/mealweek.ts';
import {
  DEFAULT_WINDOWS,
  dueReminders,
  MEAL_PART,
  mealAnchor,
  mealBlocks,
  mealBlockSlot,
  mealClash,
  mealKey,
  mealReminders,
  mealWhen,
  mealWindows,
  migrateMealBlocks,
  partLabel,
  partOf,
  placeMeals,
  setMealReminder,
  setMealTime,
  tickTime,
  windowsFor,
} from '../../src/app/lib/mealtimes.ts';
import { applyPatch } from '../../src/app/lib/planchange.ts';
import { addD, dow } from '../../src/shared/model/dates.ts';
import { defaultCfg, SLOTS } from '../../src/shared/model/defaults.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import type { Block, Cfg, Day, MealLog, Slot } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

const TODAY = addD(MON, 16); // Wednesday of the plan's third week
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T13:10:00`));
});
afterEach(() => vi.useRealTimers());

const B = (id: string, s: string, e: string, label: string, kind: Block['kind'] = 'note'): Block => ({
  id,
  s,
  e,
  label,
  kind,
});

describe('meals sit by part of the day', () => {
  it('Breakfast · morning, Lunch · midday, Dinner · evening, snacks between', () => {
    expect(SLOTS.map(partLabel)).toEqual([
      'Breakfast · morning',
      'Lunch · midday',
      'Dinner · evening',
      'Snack · between meals',
    ]);
    // The old fixed times each fall in their meal's part of the day (the move from clock times to parts).
    for (const s of SLOTS) expect(partOf(SLOT_TIME[s]), s).toBe(MEAL_PART[s]);
    expect([partOf('06:00'), partOf('10:59'), partOf('11:00'), partOf('14:30'), partOf('17:30')]).toEqual([
      'morning',
      'morning',
      'midday',
      'between',
      'evening',
    ]);
  });
  it('a meal logged with a tick time shows it; one logged before tick times (or with none) shows its part', () => {
    const old: MealLog = { id: 'own', n: 'Soup', kcal: 300, p: 12, done: true },
      now: MealLog = { ...old, at: '13:05' };
    expect(mealWhen('lunch', old)).toEqual({ part: 'midday', label: 'Lunch · midday', at: null });
    expect(mealWhen('lunch', now)).toEqual({ part: 'midday', label: 'Lunch · 13:05', at: '13:05' });
    expect(mealWhen('dinner')).toEqual({ part: 'evening', label: 'Dinner · evening', at: null });
    expect(mealWhen('lunch', { ...now, done: false }).at).toBeNull();
  });
});

describe('the Planner’s rough windows (hidden) and clashes', () => {
  it('breakfast from waking, lunch and dinner by convention, or the rough times kept', () => {
    expect(mealWindows([])).toEqual(DEFAULT_WINDOWS);
    const day = [B('a', '06:30', '', 'Wake up'), B('w', '09:00', '17:00', 'Work')];
    expect(mealWindows(day).breakfast).toEqual({ s: '06:30', e: '08:00' });
    const c = cleanCfg({
      ...defaultCfg(),
      settings: {
        ...defaultCfg().settings,
        mealTimes: { v: 1, remind: {}, rough: { lunch: '13:00', dinner: '19:30' } },
      },
    });
    expect(windowsFor(c, day)).toEqual({
      breakfast: { s: '06:30', e: '08:00' },
      lunch: { s: '13:00', e: '14:00' },
      dinner: { s: '19:30', e: '20:30' },
    });
  });
  it('a span overlapping a window clashes, and with a gap, so does one straight after it', () => {
    const w = mealWindows([]);
    expect(mealClash('12:30', '13:30', w)).toBe('lunch');
    expect(mealClash('14:30', '15:30', w)).toBeNull();
    expect(mealClash('14:30', '15:30', w, 60)).toBe('lunch');
    expect(mealClash('15:00', '16:00', w, 60)).toBeNull();
    expect(mealClash('17:45', '', w)).toBe('dinner'); // no end counts as 30 minutes
    expect(mealClash('10:00', '11:00', w)).toBeNull();
    expect(mealClash('', '11:00', w)).toBeNull();
  });
});

describe('the timeline order', () => {
  const day = [
    B('bed', '22:30', '', 'Go to bed'),
    B('a', '07:00', '', 'Wake up'),
    B('w', '09:00', '17:00', 'Work'),
    B('g', '18:00', '19:00', 'Gym session', 'gym'),
    B('s', '19:30', '20:30', 'Study', 'study'),
  ];
  const order = (logs: Partial<Record<Slot, MealLog>>) => {
    const w = mealWindows(day),
      meals = (['breakfast', 'lunch', 'snack', 'dinner'] as Slot[]).map((slot) => ({
        slot,
        k: mealKey(slot, logs[slot], w),
      }));
    return placeMeals(
      day,
      (b) => b.s,
      meals,
      (m) => m.k,
    ).map((x) => ('slot' in x ? x.slot : x.label));
  };
  it('puts each meal by its part of the day, after anything at the same time', () => {
    expect(mealAnchor('snack', mealWindows(day))).toBe('16:00');
    expect(order({})).toEqual([
      'Wake up',
      'breakfast',
      'Work',
      'lunch',
      'snack',
      'Gym session',
      'dinner',
      'Study',
      'Go to bed',
    ]);
  });
  it('a ticked meal moves to the time it was had; one without a time stays at its part', () => {
    const log = (at?: string): MealLog => ({ id: 'own', n: 'Food', kcal: 0, p: 0, done: true, ...(at ? { at } : {}) });
    expect(order({ lunch: log('17:20'), breakfast: log() })).toEqual([
      'Wake up',
      'breakfast',
      'Work',
      'snack',
      'lunch',
      'Gym session',
      'dinner',
      'Study',
      'Go to bed',
    ]);
    expect(order({ dinner: log('21:00') }).slice(-3)).toEqual(['Study', 'dinner', 'Go to bed']);
  });
});

describe('ticking records the time; it can be changed', () => {
  it('today’s logs get the clock time, other days none; Undo-able edits; refusals', () => {
    useDocs();
    expect(tickTime(TODAY)).toBe('13:10');
    expect(tickTime(addD(TODAY, -1))).toBeUndefined();
    const r = logAte(cfg(), readDay, TODAY, { n: 'Soup', p: 12, slot: 'lunch' }, { at: tickTime(TODAY) });
    if (!r.ok) throw new Error(r.problem);
    expect(r.days[TODAY]?.meals?.lunch?.at).toBe('13:10');
    commit(r);
    const idea = mealRow(cfg(), loadIdeaPrefs(cfg()).prefs, readDay, TODAY, 'dinner').idea;
    if (!idea) throw new Error('no idea');
    const i = logIdea(cfg(), readDay, TODAY, 'dinner', idea, { at: '19:45' });
    expect(i.ok && i.days[TODAY]?.meals?.dinner?.at).toBe('19:45');
    const rc = logRecent(cfg(), readDay, TODAY, { n: 'Toast', kcal: 200, p: 8 }, 'breakfast', { at: 'nonsense' });
    expect(rc.ok && rc.days[TODAY]?.meals?.breakfast && 'at' in rc.days[TODAY].meals.breakfast).toBe(false);
    // Changed afterwards: "When did you have it?"
    const e = setMealTime(cfg(), readDay, TODAY, 'lunch', '12:40');
    if (!e.ok) throw new Error(e.problem);
    const undo = commit(e);
    expect(readDay(TODAY).meals?.lunch?.at).toBe('12:40');
    expect(undo()).toBeUndefined();
    expect(readDay(TODAY).meals?.lunch?.at).toBe('13:10');
    // A time is changed, never taken away (a save without it would look like an older app's).
    expect(setMealTime(cfg(), readDay, TODAY, 'lunch', '')).toMatchObject({ ok: false, reason: 'bad-time' });
    expect(setMealTime(cfg(), readDay, TODAY, 'dinner', '19:00')).toMatchObject({ ok: false, reason: 'not-logged' });
    expect(setMealTime(cfg(), readDay, TODAY, 'lunch', '7pm')).toMatchObject({ ok: false, reason: 'bad-time' });
    // The time never changes what the day counts.
    const before = JSON.stringify(dayCounts(TODAY));
    commit(setMealTime(cfg(), readDay, TODAY, 'lunch', '15:00') as never);
    expect(JSON.stringify(dayCounts(TODAY))).toBe(before);
  });
});

describe('meal reminders (optional, each with its own time)', () => {
  it('none by default; set, change and turn off with Undo; due only when not logged', () => {
    useDocs();
    expect(mealReminders(cfg())).toEqual({});
    const r = setMealReminder(cfg(), 'lunch', '12:30');
    if (!r.ok) throw new Error(r.problem);
    const undo = commit(r);
    commit(setMealReminder(cfg(), 'breakfast', '08:00') as never);
    expect(mealReminders(cfg())).toEqual({ lunch: '12:30', breakfast: '08:00' });
    // The first one's Undo would put back more than it changed.
    expect(undo()).toBe("It has changed since, so it wasn't put back");
    expect(dueReminders(cfg(), readDay(TODAY), '12:45')).toEqual(['breakfast', 'lunch']);
    expect(
      dueReminders(cfg(), { meals: { breakfast: { id: 'own', n: 'Toast', kcal: 0, p: 0, done: true } } }, '12:45'),
    ).toEqual(['lunch']);
    expect(dueReminders(cfg(), { off: 'Holiday' }, '12:45')).toEqual([]);
    expect(dueReminders(cfg(), undefined, '07:00')).toEqual([]);
    commit(setMealReminder(cfg(), 'breakfast', null) as never);
    expect(mealReminders(cfg())).toEqual({ lunch: '12:30' });
    expect(setMealReminder(cfg(), 'lunch', '25:00')).toMatchObject({ ok: false, reason: 'bad-time' });
    // Back as it was after the first: its Undo works again.
    expect(undo()).toBeUndefined();
    expect(mealReminders(cfg())).toEqual({});
    // Not while food isn't tracked as meals.
    cfg().settings.track.food = 'mfp';
    expect(dueReminders(cfg(), readDay(TODAY), '23:00')).toEqual([]);
  });
  it('never written over when a newer version saved them', () => {
    useDocs({}, (c) => {
      c.settings.mealTimes = { v: 2, remind: { lunch: '12:00' } };
    });
    expect(setMealReminder(cfg(), 'lunch', '13:00')).toMatchObject({ ok: false, reason: 'read-only' });
    expect(mealReminders(cfg())).toEqual({});
  });
  it('sync: this phone’s plan, kept whole, keeps its own (an older app’s save is handled by carry.ts)', () => {
    const base = cleanCfg(defaultCfg()),
      theirs = {
        ...base,
        settings: { ...base.settings, mealTimes: { v: 1, remind: { lunch: '12:30' }, rough: {} } },
      } as Cfg;
    expect(mergePlan(base, theirs, TODAY).settings.mealTimes).toEqual({ v: 1, remind: {}, rough: {} });
  });
});

describe('meal blocks in the week move to parts of the day, from today, past days unchanged', () => {
  const lunch = (id: string): Block => B(id, '12:30', '13:00', 'Lunch', 'routine');
  const setup = (days: Record<string, Day> = {}) =>
    useDocs(days, (c) => {
      for (const w of [1, 2, 3, 4, 5]) c.schedule[w] = [...(c.schedule[w] ?? []), lunch(`l${w}`)];
      c.schedule[6] = [...(c.schedule[6] ?? []), B('sat-l', '13:30', '14:00', 'Lunch break', 'optional')];
      c.schedule[0] = [...(c.schedule[0] ?? []), B('sun-d', '18:30', '19:30', 'Supper', 'free')];
      c.schedule[2] = [...(c.schedule[2] ?? []), B('x', '12:00', '13:00', 'Lunch with a friend', 'routine')];
    });
  const ticked: Record<string, Day> = {};
  for (let i = 0; i < 16; i++) {
    const d = addD(MON, i);
    if (dow(d) >= 1 && dow(d) <= 5) ticked[d] = { t: { [`l${dow(d)}`]: { m: 30, k: 'routine', l: 'Lunch' } } };
  }
  const pastFigures = () =>
    Array.from({ length: 16 }, (_, i) => addD(MON, i)).map((d) =>
      JSON.stringify([d, dayCounts(d), weekStats(d), timeline(d).length]),
    );
  it('finds only blocks that are a meal and nothing else', () => {
    expect(mealBlockSlot(B('a', '12:00', '', 'Lunch', 'routine'))).toBe('lunch');
    expect(mealBlockSlot(B('a', '12:00', '', 'lunch break'))).toBe('lunch');
    expect(mealBlockSlot(B('a', '19:00', '', 'Supper'))).toBe('dinner');
    expect(mealBlockSlot(B('a', '19:00', '', 'Dinner time'))).toBe('dinner');
    expect(mealBlockSlot(B('a', '12:00', '', 'Lunch with a friend', 'routine'))).toBeNull();
    expect(mealBlockSlot(B('a', '12:00', '', 'Lunch', 'gym'))).toBeNull();
    expect(mealBlockSlot(B('a', '12:00', '', 'Breakfast club', 'study'))).toBeNull();
  });
  it('moves them from today, keeps their usual times as rough windows, and past days count as before', () => {
    setup(ticked);
    expect(mealBlocks(cfg()).map((x) => x.b.id)).toEqual(['sun-d', 'l1', 'l2', 'l3', 'l4', 'l5', 'sat-l']);
    const before = pastFigures();
    const r = migrateMealBlocks(cfg(), TODAY);
    if (!r.ok) throw new Error(r.problem);
    expect(r.moved).toHaveLength(7);
    const undo = commit(r);
    // From today the week has no meal blocks; "Lunch with a friend" stays.
    expect(mealBlocks(cfg())).toEqual([]);
    expect(blocksFor(TODAY).base.some((b) => b.label === 'Lunch')).toBe(false);
    expect(cfg().schedule[2]?.some((b) => b.id === 'x')).toBe(true);
    expect(cfg().settings.mealTimes).toEqual({ v: 1, remind: {}, rough: { lunch: '12:30', dinner: '18:30' } });
    // Days before today keep the template they had, and every figure.
    expect(blocksFor(addD(TODAY, -1)).base.some((b) => b.label === 'Lunch')).toBe(true);
    expect(pastFigures().slice(0, 16)).toEqual(before.slice(0, 16));
    // Undo puts the blocks and the meal times back.
    expect(undo()).toBeUndefined();
    expect(mealBlocks(cfg())).toHaveLength(7);
    expect(cfg().settings.mealTimes).toEqual({ v: 1, remind: {}, rough: {} });
    expect(pastFigures()).toEqual(before);
  });
  it('the windows then avoid the old lunch time', () => {
    setup();
    const r = migrateMealBlocks(cfg(), TODAY);
    if (!r.ok) throw new Error(r.problem);
    const c = applyPatch(r.cfg, {});
    expect(mealClash('12:45', '13:15', windowsFor(c, c.schedule[1] ?? []))).toBe('lunch');
  });
  it('refuses when there are none, or the meal times are a newer version’s', () => {
    useDocs();
    expect(migrateMealBlocks(cfg(), TODAY)).toMatchObject({ ok: false, reason: 'none' });
    setup();
    cfg().settings.mealTimes = { v: 3 };
    expect(migrateMealBlocks(cfg(), TODAY)).toMatchObject({ ok: false, reason: 'read-only' });
  });
});

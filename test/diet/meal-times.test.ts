// Phase L6 (logic): flexible meal times. Meals sit by part of day, ticking records the time, the Planner's rough
// windows avoid clashes, and optional meal reminders.
// Made-up plans and days only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import { commit } from '../../src/app/lib/changes/dated.ts';
import { dayCounts } from '../../src/app/lib/plan.ts';
import { SLOT_TIME } from '../../src/app/lib/today.ts';
import { logAte, logIdea, logRecent, mealRow } from '../../src/app/lib/mealweek.ts';
import { loadIdeaPrefs } from '../../src/app/lib/mealweek.ts';
import {
  DEFAULT_WINDOWS,
  MEAL_PART,
  mealAnchor,
  mealClash,
  mealKey,
  mealWhen,
  mealWindows,
  partLabel,
  partOf,
  placeMeals,
  setMealTime,
  tickTime,
} from '../../src/app/lib/mealtimes.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { SLOTS } from '../../src/shared/model/defaults.ts';
import type { Block, MealLog, Slot } from '../../src/shared/model/types.ts';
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
  it('a meal logged with a tick time shows it; one logged before tick times (or with none) its name only (14 Dec)', () => {
    const old: MealLog = { id: 'own', n: 'Soup', kcal: 300, p: 12, done: true },
      now: MealLog = { ...old, at: '13:05' };
    expect(mealWhen('lunch', old)).toEqual({ part: 'midday', label: 'Lunch', at: null });
    expect(mealWhen('lunch', now)).toEqual({ part: 'midday', label: 'Lunch · 13:05', at: '13:05' });
    expect(mealWhen('dinner')).toEqual({ part: 'evening', label: 'Dinner', at: null });
    expect(mealWhen('lunch', { ...now, done: false }).at).toBeNull();
  });
});

describe('the Planner’s rough windows (hidden) and clashes', () => {
  it('breakfast from waking, lunch and dinner by convention', () => {
    expect(mealWindows([])).toEqual(DEFAULT_WINDOWS);
    const day = [B('a', '06:30', '', 'Wake up'), B('w', '09:00', '17:00', 'Work')];
    expect(mealWindows(day)).toEqual({
      breakfast: { s: '06:30', e: '08:00' },
      lunch: DEFAULT_WINDOWS.lunch,
      dinner: DEFAULT_WINDOWS.dinner,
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

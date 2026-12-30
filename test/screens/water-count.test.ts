// Water counted in your own containers (owner, 30 Dec; the approved mockup): an optional "Count what you drink" on the
// Water sheet, off by default; on, what you drink from and how many a day, nothing chosen. Stored as a count habit with
// its goal and the container's size; turning it off is a tick again, and past days keep what they were. Made-up people
// only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg, putDay, readDay } from '../../src/app/lib/docs.ts';
import { dayCounts, planOn } from '../../src/app/lib/dated.ts';
import { habitDone, habitRecent } from '../../src/app/lib/habits.ts';
import { DRINK_FROM, formOf, rowText, type SheetAnswers, waterGuide, waterOf } from '../../src/app/lib/habitstarts.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Habit } from '../../src/shared/model/types.ts';
import { cleanCfg, cleanHabits } from '../../src/shared/model/validate.ts';
import { MON, useDocs as docs } from '../fixtures.ts';

type Mod = Record<string, unknown>;
const M: Record<string, Mod> = {};
const load = async (file: string): Promise<Mod> =>
  (await import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url)))) as Mod;
const el = (file: string, name: string, p: Record<string, unknown>) =>
  createElement(M[file]?.[name] as FunctionComponent<Record<string, unknown>>, p);
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
beforeAll(async () => {
  for (const f of ['components/sheets/habit.tsx', 'views/today/Habits.tsx']) M[f] = await load(f);
});

const W = { k: 'wt', label: 'Water', start: 'water' } as const;

describe('stored', () => {
  it('Water keeps a count, its goal and the container’s size, all three together', () => {
    expect(cleanHabits([{ ...W, t: 'count', goal: 2, ml: 500 }])).toEqual([{ ...W, t: 'count', goal: 2, ml: 500 }]);
    expect(cleanHabits([{ ...W, t: 'count', goal: 20, ml: 50 }])[0]).toMatchObject({ goal: 20, ml: 50 });
    expect(cleanHabits([{ ...W, t: 'count', goal: 1, ml: 2000 }])[0]).toMatchObject({ goal: 1, ml: 2000 });
  });
  it('anything else is the tick: no count, goal or size kept', () => {
    for (const bad of [
      { t: 'count', goal: 2 },
      { t: 'count', ml: 500 },
      { t: 'count', goal: 2, ml: 49 },
      { t: 'count', goal: 2, ml: 2001 },
      { t: 'count', goal: 2, ml: 250.5 },
      { t: 'count', goal: 2, ml: '250' },
      { t: 'count', goal: 2, ml: Number.NaN },
      { t: 'count', goal: 0, ml: 250 },
      { t: 'count', goal: 21, ml: 250 },
      { t: 'count', goal: 2.5, ml: 250 },
      { t: 'count', goal: '2', ml: 250 },
      { t: 'mins', goal: 2, ml: 250 },
      { ml: 250 },
    ])
      expect(cleanHabits([{ ...W, ...bad }]), JSON.stringify(bad)).toEqual([W]);
  });
  it('a size is kept on Water only', () => {
    expect(cleanHabits([{ k: 'o', label: 'Glasses', t: 'count', goal: 8, ml: 250 }])).toEqual([
      { k: 'o', label: 'Glasses', t: 'count', goal: 8 },
    ]);
    expect(cleanHabits([{ k: 's', label: 'Steps', start: 'steps', t: 'count', goal: 6000, ml: 250 }])[0]?.ml).toBe(
      undefined,
    );
  });
  it('the plan and its history keep it through the cleaner', () => {
    docs({}, (c) => {
      c.habits = [{ ...W, t: 'count', goal: 3, ml: 1200 }];
    });
    expect(cleanCfg(cfg()).habits).toEqual([{ ...W, t: 'count', goal: 3, ml: 1200 }]);
  });
});

/** The sheet's answers for Water, counting switched on with `w`. */
const ans = (w: Partial<SheetAnswers['water']> = {}): SheetAnswers => ({
  start: 'water',
  label: '',
  t: 'tick',
  goal: '',
  size: null,
  kind: null,
  days: [],
  times: null,
  water: { on: true, from: null, own: '', count: '', ...w },
});

describe('the sheet’s answers', () => {
  it('off: the tick, whatever was chosen', () => {
    expect(formOf(ans({ on: false, from: 500, count: '2' }), undefined)).toEqual({
      label: 'Water',
      t: 'tick',
      goal: null,
      start: 'water',
    });
  });
  it('on: says what’s missing, as other sheets do', () => {
    expect(formOf(ans(), undefined)).toBe('Choose what you drink from and how many a day.');
    expect(formOf(ans({ from: 500 }), undefined)).toBe('Choose how many a day.');
    expect(formOf(ans({ count: '2' }), undefined)).toBe('Choose what you drink from.');
    expect(formOf(ans({ from: 'own', count: '2' }), undefined)).toBe('Choose your own size.');
  });
  it('on: refuses a size or a count out of range, or not whole', () => {
    for (const own of ['49', '2001', '330.5', 'abc'])
      expect(formOf(ans({ from: 'own', own, count: '2' }), undefined), own).toBe(
        'Enter your own size in ml, from 50 to 2,000.',
      );
    for (const count of ['0', '21', '2.5', 'x'])
      expect(formOf(ans({ from: 250, count }), undefined), count).toBe('Enter how many a day, from 1 to 20.');
  });
  it('on: a count with its goal and the size', () => {
    expect(formOf(ans({ from: 500, count: '2' }), undefined)).toEqual({
      label: 'Water',
      t: 'count',
      goal: 2,
      ml: 500,
      start: 'water',
    });
    expect(formOf(ans({ from: 'own', own: '330', count: ' 6 ' }), undefined)).toMatchObject({ goal: 6, ml: 330 });
  });
  it('a saved habit opens as it was saved; a tick opens with nothing chosen', () => {
    expect(waterOf({ ...W })).toEqual({ on: false, from: null, own: '', count: '' });
    expect(waterOf({ ...W, t: 'count', goal: 2, ml: 500 })).toEqual({ on: true, from: 500, own: '', count: '2' });
    expect(waterOf({ ...W, t: 'count', goal: 4, ml: 330 })).toEqual({ on: true, from: 'own', own: '330', count: '4' });
    expect(waterOf(undefined)).toEqual({ on: false, from: null, own: '', count: '' });
  });
});

describe('the words', () => {
  it('generic names, no brands', () => {
    expect(DRINK_FROM.map((c) => [c.l, c.ml])).toEqual([
      ['Glass 250 ml', 250],
      ['Bottle 500 ml', 500],
      ['Large bottle 1.2 L', 1200],
    ]);
  });
  it('the guide stays the NHS line; in a container only where it is whole, never past 8 glasses’ worth', () => {
    expect(waterGuide(null)).toBe('6 to 8 glasses of fluid a day (recommended)');
    expect(waterGuide(250)).toBe('6 to 8 glasses of fluid a day (recommended)');
    expect(waterGuide(500)).toBe('6 to 8 glasses of fluid a day (recommended), about 3 to 4 bottles');
    expect(waterGuide(1200)).toBe('6 to 8 glasses of fluid a day (recommended)');
    expect(waterGuide(330)).toBe('6 to 8 glasses of fluid a day (recommended)');
    // Never more than 8 glasses' worth (2 litres), for any size.
    for (let ml = 50; ml <= 2000; ml += 10) {
      const m = /about (\d+) to (\d+)/.exec(waterGuide(ml));
      if (m) expect(Number(m[2]) * ml, String(ml)).toBeLessThanOrEqual(2000);
    }
  });
  it('the row: the goal and the container; nothing while numbers are hidden', () => {
    expect(rowText({ ...W, t: 'count', goal: 2, ml: 500 })).toBe('2 a day · Bottle 500 ml');
    expect(rowText({ ...W, t: 'count', goal: 3, ml: 330 })).toBe('3 a day · 330 ml');
    expect(rowText({ ...W, t: 'count', goal: 3, ml: 330 }, true)).toBe('');
    expect(rowText({ ...W })).toBe('A tick each day');
  });
});

describe('saving, and turning it off', () => {
  const TUE = addD(MON, 1),
    WED = addD(MON, 2);
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${TUE}T10:00:00`));
    docs({}, (c) => {
      c.settings.start = MON;
      c.settings.track.habits = true;
      c.habits = [{ ...W }];
    });
  });
  afterEach(() => vi.useRealTimers());
  it('stores a count habit with the size', () => {
    expect(A.saveHabit('wt', { label: 'Water', t: 'count', goal: 2, ml: 500, start: 'water' })).toBe(true);
    expect(cfg().habits[0]).toEqual({ ...W, t: 'count', goal: 2, ml: 500 });
  });
  it('refuses a count the cleaner would drop', () => {
    expect(A.saveHabit('wt', { label: 'Water', t: 'count', goal: 2, ml: 20, start: 'water' })).toBe(false);
    expect(A.saveHabit('wt', { label: 'Water', t: 'count', goal: 30, ml: 500, start: 'water' })).toBe(false);
    expect(cfg().habits[0]).toEqual(W);
  });
  it('off again is a single tick from that day; the days before keep their count and goal', () => {
    // Ticked on Monday (a tick then), counted from Tuesday, a tick again from Wednesday.
    putDay(MON, { hab: { wt: true } });
    A.saveHabit('wt', { label: 'Water', t: 'count', goal: 2, ml: 500, start: 'water' });
    A.setHabitNum('wt', 2, TUE);
    vi.setSystemTime(new Date(`${WED}T10:00:00`));
    A.saveHabit('wt', { label: 'Water', t: 'tick', goal: null, start: 'water' });
    expect(cfg().habits[0]).toEqual(W);
    const on = (d: string): Habit | undefined => planOn(d).habits.find((h) => h.k === 'wt');
    expect(on(MON)).toEqual(W);
    expect(on(TUE)).toEqual({ ...W, t: 'count', goal: 2, ml: 500 });
    expect(on(WED)).toEqual(W);
    // Each day judged by its own version: Monday's tick and Tuesday's count both done; Wednesday not yet.
    expect(habitDone(on(MON) as Habit, readDay(MON))).toBe(true);
    expect(habitDone(on(TUE) as Habit, readDay(TUE))).toBe(true);
    expect(habitDone(on(WED) as Habit, readDay(WED))).toBe(false);
    expect(readDay(TUE).habn).toEqual({ wt: 2 });
    expect(habitRecent(W, WED, on).marks.slice(-3)).toEqual([true, true, false]);
  });
  it('off on a day whose goal was met: that day is ticked too, so it stays done; its count is kept', () => {
    A.saveHabit('wt', { label: 'Water', t: 'count', goal: 2, ml: 500, start: 'water' });
    A.setHabitNum('wt', 2, TUE);
    A.saveHabit('wt', { label: 'Water', t: 'tick', goal: null, start: 'water' });
    expect(readDay(TUE)).toMatchObject({ hab: { wt: true }, habn: { wt: 2 } });
    expect(habitDone(cfg().habits[0] as Habit, readDay(TUE))).toBe(true);
  });
  it('off on a day whose goal was not met: not ticked', () => {
    A.saveHabit('wt', { label: 'Water', t: 'count', goal: 2, ml: 500, start: 'water' });
    A.setHabitNum('wt', 1, TUE);
    A.saveHabit('wt', { label: 'Water', t: 'tick', goal: null, start: 'water' });
    expect(readDay(TUE).hab).toBeUndefined();
    expect(readDay(TUE).habn).toEqual({ wt: 1 });
  });
  it('on: a tick that day is left as it is', () => {
    putDay(TUE, { hab: { wt: true } });
    A.saveHabit('wt', { label: 'Water', t: 'count', goal: 2, ml: 500, start: 'water' });
    expect(readDay(TUE)).toEqual({ hab: { wt: true } });
  });
});

describe('+ reaching the goal', () => {
  const TUE = addD(MON, 1);
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${TUE}T10:00:00`));
    docs({}, (c) => {
      c.settings.track.habits = true;
      c.habits = [{ ...W, t: 'count', goal: 2, ml: 500 }];
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it('buzzes as a tick does, only on the tap that reaches the goal', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    A.countHabit('wt', 1, TUE);
    expect(vibrate).not.toHaveBeenCalled();
    A.countHabit('wt', 2, TUE);
    expect(vibrate).toHaveBeenCalledWith(A.TICK_BUZZ);
    expect(readDay(TUE).habn).toEqual({ wt: 2 });
    A.countHabit('wt', 3, TUE);
    A.countHabit('wt', 2, TUE);
    expect(vibrate).toHaveBeenCalledTimes(1);
  });
});

describe('across the week', () => {
  const TUE = addD(MON, 1);
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${addD(MON, 3)}T10:00:00`));
    docs({}, (c) => {
      c.settings.start = MON;
      c.settings.track.habits = true;
      c.habits = [{ ...W, t: 'count', goal: 3, ml: 250 }];
    });
  });
  afterEach(() => vi.useRealTimers());
  it('a counted Water is done on a day when its goal is met, and counts in the day and its recent days', () => {
    const h = cfg().habits[0] as Habit,
      before = dayCounts(MON).habits;
    putDay(MON, { habn: { wt: 2 } });
    putDay(TUE, { habn: { wt: 3 } });
    expect(dayCounts(MON).habits.done).toBe(before.done);
    expect(dayCounts(TUE).habits.done).toBe(before.done + 1);
    expect(habitRecent(h, TUE).marks.slice(-2)).toEqual([false, true]);
  });
});

const sheet = (k: string): string => renderToStaticMarkup(el('components/sheets/habit.tsx', 'HabitSheet', { k }));
const switchOf = (h: string): string => /<button[^>]*role="switch"[^>]*>/.exec(h)?.[0] ?? '';

describe('the Water sheet', () => {
  it('off by default: the tick and its guide, and the switch off; nothing else asked', () => {
    docs({}, (c) => void (c.habits = [{ ...W }]));
    const h = sheet('wt'),
      t = text(h);
    expect(switchOf(h)).toContain('aria-checked="false"');
    expect(t).toContain('Count what you drink');
    expect(t).toContain('A tick each day 6 to 8 glasses of fluid a day (recommended) Tea and coffee count too.');
    expect(t).not.toMatch(/Drink from|How many a day|Stanley/);
    expect(h).not.toMatch(/<input/);
  });
  it('a counted one: the switch on, its container chosen, its count filled in; Done can be tapped', () => {
    docs({}, (c) => void (c.habits = [{ ...W, t: 'count', goal: 2, ml: 500 }]));
    const h = sheet('wt'),
      t = text(h);
    expect(switchOf(h)).toContain('aria-checked="true"');
    expect(t).toContain('Drink from Glass 250 ml Bottle 500 ml Large bottle 1.2 L Your own size');
    expect(h).toMatch(/aria-pressed="true"[^>]*>Bottle 500 ml</);
    expect((h.match(/aria-pressed="true"/g) ?? []).length).toBe(1);
    expect(h).toMatch(/How many a day<input type="number"[^>]*value="2"/);
    expect(t).toContain('6 to 8 glasses of fluid a day (recommended), about 3 to 4 bottles');
    expect(t).not.toContain('A tick each day');
    expect(h).toMatch(/<button type="button" class="btn text sm hb save">Done<\/button>/);
  });
  it('a size of your own: Your own size chosen, with its ml', () => {
    docs({}, (c) => void (c.habits = [{ ...W, t: 'count', goal: 4, ml: 330 }]));
    const h = sheet('wt');
    expect(h).toMatch(/aria-pressed="true"[^>]*>Your own size</);
    expect(h).toMatch(/Your own size \(ml\)<input type="number"[^>]*value="330"/);
  });
});

describe('Today', () => {
  const TUE = addD(MON, 1);
  const row = (d: string): string =>
    renderToStaticMarkup(el('views/today/Habits.tsx', 'HabitRow', { k: 'wt', d, rec: readDay(d) }));
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${TUE}T13:10:00`));
  });
  afterEach(() => vi.useRealTimers());
  it('counted: the count box as “n of goal” with − and +, the container and the NHS line', () => {
    docs({}, (c) => {
      c.settings.start = addD(MON, -14);
      c.habits = [{ ...W, t: 'count', goal: 2, ml: 500 }];
    });
    putDay(TUE, { habn: { wt: 1 } });
    const h = row(TUE),
      t = text(h);
    expect(t).toContain('Water Bottle 500 ml. 6 to 8 glasses of fluid a day (recommended)');
    expect(t).toContain('1 of 2');
    expect(h).toContain('aria-label="One fewer, Water"');
    expect(h).toContain('aria-label="One more, Water"');
    expect(h).toContain('role="group" aria-label="Water, Bottle 500 ml"');
    expect(h).not.toMatch(/<input/);
    expect(h).not.toContain('class="row done"');
    putDay(TUE, { habn: { wt: 2 } });
    expect(row(TUE)).toContain('class="row done"');
    expect(text(row(TUE))).toContain('2 of 2');
  });
  it('nothing yet: 0 of the goal, and − off', () => {
    docs({}, (c) => {
      c.settings.start = addD(MON, -14);
      c.habits = [{ ...W, t: 'count', goal: 2, ml: 500 }];
    });
    const h = row(TUE);
    expect(text(h)).toContain('0 of 2');
    expect(h).toMatch(
      /<button[^>]*disabled=""[^>]*aria-label="One fewer, Water"|aria-label="One fewer, Water"[^>]*disabled=""/,
    );
  });
  it('Hide numbers: the count only, no goal or lines', () => {
    docs({}, (c) => {
      c.settings.start = addD(MON, -14);
      c.settings.hideNumbers = true;
      c.habits = [{ ...W, t: 'count', goal: 2, ml: 500 }];
    });
    putDay(TUE, { habn: { wt: 1 } });
    const h = row(TUE),
      t = text(h);
    expect(t).not.toMatch(/of 2|glasses|500 ml/);
    expect(h).toContain('role="group" aria-label="Water"');
    expect(t).toContain('1');
  });
  it('a tick still: the NHS line under its name, no counter', () => {
    docs({}, (c) => {
      c.settings.start = addD(MON, -14);
      c.habits = [{ ...W }];
    });
    const h = row(TUE);
    expect(text(h)).toContain('Water 6 to 8 glasses of fluid a day (recommended)');
    expect(h).not.toContain('One more');
  });
});

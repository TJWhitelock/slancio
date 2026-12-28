// Phase 21a: your own habits (ticked, counted or timed) and the spreadsheet (CSV) downloads.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _setDocsForTest, cfg, readDay } from '../../src/app/lib/docs.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanBody, cleanCfg, cleanDay } from '../../src/shared/model/validate.ts';
import { addHabit, editHabit, MAX_HABITS, removeHabit } from '../../src/app/lib/changes/plan.ts';
import { setHabitNum, toggleHabit } from '../../src/app/lib/changes/day.ts';
import { anyHabit, habitDone, goalText } from '../../src/app/lib/habits.ts';
import { dayCounts } from '../../src/app/lib/plan.ts';
import { BOM, cell, foodCsv, liftsCsv, studyCsv, weighCsv } from '../../src/app/lib/csv.ts';
import type { Day } from '../../src/shared/model/types.ts';

const MON = '2026-11-16';
function setup(days: Record<string, Day> = {}, set: (c: ReturnType<typeof defaultCfg>) => void = () => {}) {
  const c = defaultCfg();
  c.settings.start = MON;
  set(c);
  const months: Record<string, { t: number; data: Record<string, Day> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest({ cfg: { t: 1, data: cleanCfg(c) }, body: { t: 1, data: cleanBody({}) }, ...months });
}
const water = { label: 'Water', sub: 'Glasses', t: 'count' as const, goal: 8 };

describe('your own habits', () => {
  // A habit added applies from the day it is added (Phase I), so these run on the plan's Monday.
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${MON}T10:00:00`));
  });
  afterEach(() => vi.useRealTimers());
  it('adds ticked, counted and timed habits, each with its own key', () => {
    setup();
    expect(addHabit({ label: 'Vitamins', sub: '', t: 'tick', goal: null })).toEqual({ ok: true });
    expect(addHabit(water)).toEqual({ ok: true });
    expect(addHabit({ label: 'Reading', sub: '', t: 'mins', goal: 20 })).toEqual({ ok: true });
    const hs = cfg().habits.slice(-3);
    expect(hs.map((h) => [h.label, h.t, h.goal])).toEqual([
      ['Vitamins', undefined, undefined],
      ['Water', 'count', 8],
      ['Reading', 'mins', 20],
    ]);
    expect(new Set(cfg().habits.map((h) => h.k)).size).toBe(cfg().habits.length);
  });
  it('refuses a habit with no name, a bad goal, or one too many', () => {
    setup();
    expect(addHabit({ label: '  ', sub: '', t: 'tick', goal: null }).ok).toBe(false);
    expect(addHabit({ ...water, goal: 0 }).ok).toBe(false);
    expect(addHabit({ ...water, goal: null }).ok).toBe(false);
    expect(addHabit({ ...water, goal: 10_001 }).ok).toBe(false);
    while (cfg().habits.length < MAX_HABITS) addHabit({ label: 'x', sub: '', t: 'tick', goal: null });
    expect(addHabit(water)).toEqual({ ok: false, problem: `You can have up to ${MAX_HABITS} habits` });
  });
  it('changes a habit, and a removed one keeps what was logged', () => {
    setup();
    addHabit(water);
    const k = cfg().habits.at(-1)?.k ?? '';
    setHabitNum(MON, k, 5);
    expect(editHabit(k, { ...water, label: 'Glasses of water', goal: 6 })).toEqual({ ok: true });
    expect(cfg().habits.at(-1)).toMatchObject({ k, label: 'Glasses of water', goal: 6 });
    // Turning it into a tick drops the goal.
    editHabit(k, { ...water, t: 'tick', goal: 6 });
    expect(cfg().habits.at(-1)).toEqual({ k, label: 'Water', sub: 'Glasses', added: expect.any(String) });
    removeHabit(k);
    expect(cfg().habits.some((h) => h.k === k)).toBe(false);
    expect(readDay(MON).habn).toEqual({ [k]: 5 });
    expect(editHabit(k, water).ok).toBe(false);
  });
  it('a counted habit is done when it reaches its goal, and counts in the day like a tick', () => {
    setup();
    addHabit(water);
    const h = cfg().habits.at(-1);
    if (!h) throw new Error('no habit');
    const before = dayCounts(MON).habits;
    setHabitNum(MON, h.k, 7);
    expect(habitDone(h, readDay(MON))).toBe(false);
    expect(dayCounts(MON).habits.done).toBe(before.done);
    setHabitNum(MON, h.k, 8);
    expect(habitDone(h, readDay(MON))).toBe(true);
    expect(dayCounts(MON).habits).toEqual({ done: before.done + 1, total: before.total });
    // A tick on a counted habit's key doesn't count: only the number does.
    setHabitNum(MON, h.k, null);
    toggleHabit(MON, h.k);
    expect(habitDone(h, readDay(MON))).toBe(false);
    expect(readDay(MON).habn).toBeUndefined();
  });
  it('counts as activity only for the plan’s own habits, by how each is logged', () => {
    setup({}, (c) => {
      c.habits = [{ k: 'steps', label: 'Daily steps', sub: '' }];
    });
    addHabit(water);
    const k = cfg().habits.at(-1)?.k ?? '';
    expect(anyHabit({ habn: { [k]: 1 } }, MON)).toBe(true);
    expect(anyHabit({ hab: { [k]: true } }, MON)).toBe(false); // a leftover tick on a counted habit
    expect(anyHabit({ hab: { gone: true }, habn: { gone: 3 } }, MON)).toBe(false); // a removed habit
    expect(anyHabit({ hab: { steps: true } }, MON)).toBe(true);
  });
  it('rounds, caps and clears a day’s number', () => {
    setup();
    addHabit(water);
    const k = cfg().habits.at(-1)?.k ?? '';
    setHabitNum(MON, k, 3.6);
    expect(readDay(MON).habn).toEqual({ [k]: 4 });
    setHabitNum(MON, k, 1e9);
    expect(readDay(MON).habn).toEqual({ [k]: 100_000 });
    setHabitNum(MON, k, -5);
    expect(readDay(MON).habn).toBeUndefined();
    setHabitNum(MON, k, 2);
    setHabitNum(MON, k, 0);
    expect(readDay(MON).habn).toBeUndefined();
  });
  it('a new habit survives the server’s checks, and removing one forgets whether it was shown', () => {
    setup();
    addHabit(water);
    const h = cfg().habits.at(-1);
    expect(cleanCfg(cfg()).habits.at(-1)).toEqual(h);
    cfg().settings.show[h?.k ?? ''] = false;
    removeHabit(h?.k ?? '');
    expect(!!h?.k && h.k in cfg().settings.show).toBe(false);
  });
  it('says the goal in words', () => {
    expect(goalText({ k: 'a', label: 'W', sub: '', t: 'count', goal: 8 })).toBe('Goal 8 a day');
    expect(goalText({ k: 'a', label: 'R', sub: '', t: 'mins', goal: 20 })).toBe('Goal 20 minutes a day');
    expect(goalText({ k: 'a', label: 'V', sub: '' })).toBe('');
  });
  it('keeps only sensible habit settings and numbers from any file', () => {
    const c = cleanCfg({
      ...defaultCfg(),
      habits: [
        { k: 'a', label: 'Water', sub: '', t: 'count', goal: 8.4 },
        { k: 'b', label: 'Odd', sub: '', t: 'weird', goal: 5 },
        { k: 'c', label: 'Huge', sub: '', t: 'mins', goal: 1e9 },
        { k: 'd', label: 'None', sub: '', t: 'count' },
      ],
    });
    expect(c.habits).toEqual([
      { k: 'a', label: 'Water', sub: '', t: 'count', goal: 8 },
      { k: 'b', label: 'Odd', sub: '' },
      { k: 'c', label: 'Huge', sub: '', t: 'mins', goal: 10_000 },
      { k: 'd', label: 'None', sub: '', t: 'count', goal: 1 },
    ]);
    expect(cleanDay({ habn: { a: 3.6, b: -2, c: 'x', 'bad key!': 4, d: 1e9, e: 0.4 } }).habn).toEqual({
      a: 4,
      d: 100_000,
    });
    // Each key once, and none of the built-in items' keys.
    const dup = cleanCfg({
      ...defaultCfg(),
      habits: [
        { k: 'x', label: '', sub: '' },
        { k: 'x', label: 'One', sub: '' },
        { k: 'x', label: 'Two', sub: '' },
        { k: 'brisk', label: 'Sneaky', sub: '' },
      ],
    });
    expect(dup.habits.map((h) => h.label)).toEqual(['One']);
  });
});

describe('spreadsheet downloads', () => {
  it('defuses text a spreadsheet could run, and quotes what needs it', () => {
    expect(cell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    for (const t of ['+1', '-1', '@SUM(A1)', '\tx', '\rx'])
      expect(cell(t).replace(/^"/, '').startsWith("'")).toBe(true);
    expect(cell('Beans, toast')).toBe('"Beans, toast"');
    expect(cell('two\nlines')).toBe('"two\nlines"');
    expect(cell(62.5)).toBe('62.5');
    expect(cell(null)).toBe('');
  });
  it('lists sets, weigh-ins, study and food from the log', () => {
    setup(
      {
        [MON]: {
          w: 70.2,
          period: true,
          gym: {
            choice: 'A',
            done: true,
            sets: {
              squat: [
                { w: 60, r: 5 },
                { w: 60, r: 5 },
              ],
              plank: [{ r: 45 }],
              odd: [{ w: 10, r: 8 }],
            },
          },
          t: { 'mon-study': { m: 60, k: 'study', l: 'Study', sub: 'Subject A' } },
          extra: [{ id: 'x', label: 'Flashcards', kind: 'study', mins: 15, s: '', e: '', done: true }],
          meals: {
            breakfast: { id: 'oats', n: 'Oats, berries', kcal: 400, p: 25, done: true },
            lunch: { id: 'own', n: 'Café lunch', kcal: 0, p: 0, done: true, nomac: true },
          },
          food: [{ n: '=cmd', kcal: 100, p: 10 }],
        },
      },
      (c) => {
        c.workouts.A = {
          name: 'Lower A',
          items: [
            { id: 'squat', n: 'Back squat', sets: 2, reps: '5', w: 60 },
            { id: 'plank', n: 'Plank', sets: 1, reps: '45', w: 0, u: 'sec' },
            { id: 'odd', n: '=Rows, "heavy" day', sets: 1, reps: '8', w: 10 },
          ],
        } as never;
      },
    );
    // Each file starts with a byte-order mark so Excel reads it as UTF-8.
    expect(liftsCsv().startsWith(BOM)).toBe(true);
    expect(liftsCsv().slice(1).split('\r\n')).toEqual([
      'date,workout,exercise,set,weight_kg,reps,seconds',
      `${MON},Lower A,Back squat,1,60,5,`,
      `${MON},Lower A,Back squat,2,60,5,`,
      `${MON},Lower A,Plank,1,,,45`,
      `${MON},Lower A,"'=Rows, ""heavy"" day",1,10,8,`,
      '',
    ]);
    // Weigh-ins only: period days are left out of a plain file on purpose.
    expect(weighCsv()).toBe(`${BOM}date,weight_kg\r\n${MON},70.2\r\n`);
    expect(studyCsv()).toBe(
      `${BOM}date,planned_start,planned_end,what,minutes,subject\r\n${MON},19:30,20:30,Study,60,Subject A\r\n${MON},,,Flashcards,15,\r\n`,
    );
    expect(foodCsv().slice(1).split('\r\n')).toEqual([
      'date,meal,food,protein_g,carbs_g,fat_g,fibre_g,kcal',
      `${MON},Breakfast,"Oats, berries",25,,,,400`,
      `${MON},Lunch,Café lunch,,,,,`,
      `${MON},Quick add,'=cmd,10,,,,100`,
      '',
    ]);
  });
  it('leaves planned times blank for a study block renamed since', () => {
    setup({ [MON]: { t: { 'mon-study': { m: 45, k: 'study', l: 'Old name' } } } });
    expect(studyCsv()).toBe(`${BOM}date,planned_start,planned_end,what,minutes,subject\r\n${MON},,,Old name,45,\r\n`);
  });
  it('leaves calories out of the food file when they are switched off', () => {
    setup({ [MON]: { meals: { lunch: { id: 'l', n: 'Soup', kcal: 300, p: 20, done: true } } } }, (c) => {
      c.settings.track.kcal = false;
    });
    expect(foodCsv()).toBe(`${BOM}date,meal,food,protein_g,carbs_g,fat_g,fibre_g\r\n${MON},Lunch,Soup,20,,,\r\n`);
  });
  // Phase I leftover: a past day's calories follow the setting it had then, not today's.
  const TUE = '2026-11-17';
  const soup = { meals: { lunch: { id: 'l', n: 'Soup', kcal: 300, p: 20, done: true } } } as Day;
  it('gives each day its own calories setting: shown from the day they were switched on', () => {
    setup({ [MON]: soup, [TUE]: soup }, (c) => {
      // On from Tuesday; off on Monday.
      c.settings.track.kcal = true;
      (c as unknown as { history: unknown }).history = {
        v: 1,
        changes: [{ on: TUE, before: { settings: { track: { ...c.settings.track, kcal: false } } } }],
      };
    });
    expect(foodCsv().slice(1).split('\r\n')).toEqual([
      'date,meal,food,protein_g,carbs_g,fat_g,fibre_g,kcal',
      `${MON},Lunch,Soup,20,,,,`,
      `${TUE},Lunch,Soup,20,,,,300`,
      '',
    ]);
  });
  it('keeps a past day’s calories after they are switched off', () => {
    setup({ [MON]: soup, [TUE]: soup }, (c) => {
      // On on Monday; off from Tuesday.
      c.settings.track.kcal = false;
      (c as unknown as { history: unknown }).history = {
        v: 1,
        changes: [{ on: TUE, before: { settings: { track: { ...c.settings.track, kcal: true } } } }],
      };
    });
    expect(foodCsv().slice(1).split('\r\n')).toEqual([
      'date,meal,food,protein_g,carbs_g,fat_g,fibre_g,kcal',
      `${MON},Lunch,Soup,20,,,,300`,
      `${TUE},Lunch,Soup,20,,,,`,
      '',
    ]);
  });
});

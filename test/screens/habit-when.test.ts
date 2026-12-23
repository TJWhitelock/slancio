// Habits (owner's decisions, 15 Dec; Fable's habits review): a habit is every day (as before), on chosen days, or a
// number of times a week. Times-a-week habits show every day until done that many times, then hide for the week, and
// never count against a day; a chosen-days habit counts only on its days (done on another day, it only adds). Made-up
// people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { dayCounts, timeline } from '../../src/app/lib/dated.ts';
import { cfg, putDay, readDay } from '../../src/app/lib/docs.ts';
import { habitDue, habitLonger, habitRecent, habitWeek, longerText } from '../../src/app/lib/habits.ts';
import { carryForward, unknownTo } from '../../src/shared/model/carry.ts';
import { cleanCfg, cleanHabits } from '../../src/shared/model/validate.ts';
import type { Cfg, Habit } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';
import { addD } from '../../src/shared/model/dates.ts';

const READ: Habit = { k: 'read', label: 'Read', sub: '', when: { times: 3 } };
const STRETCH: Habit = { k: 'stretch', label: 'Stretch', sub: '', when: { days: [1, 3, 5] } };
const tick = (d: string, k: string): void =>
  putDay(d, { ...readDay(d), hab: { ...(readDay(d).hab ?? {}), [k]: true } });

describe('stored', () => {
  it('keeps every day (none), chosen days, or 1 to 7 times a week; drops anything else', () => {
    expect(cleanHabits([READ, STRETCH, { k: 'water', label: 'Water', sub: '' }]).map((h) => h.when)).toEqual([
      { times: 3 },
      { days: [1, 3, 5] },
      undefined,
    ]);
    const bad = cleanHabits([
      { k: 'a', label: 'A', sub: '', when: { times: 0 } },
      { k: 'b', label: 'B', sub: '', when: { days: [] } },
      { k: 'c', label: 'C', sub: '', when: { days: [9, 1, 1] } },
      { k: 'd', label: 'D', sub: '', when: 'often' },
    ]);
    expect(bad.map((h) => h.when)).toEqual([undefined, undefined, { days: [1] }, undefined]);
  });
  it('an older app’s save (format 14) keeps each habit’s when', () => {
    useDocs({}, (c) => {
      c.habits = [READ, STRETCH];
    });
    const stored = cfg(),
      old = JSON.parse(JSON.stringify(stored)) as Cfg;
    for (const h of old.habits) delete h.when;
    const back = cleanCfg(carryForward('cfg', old, stored, unknownTo('cfg', 14)) as Cfg);
    expect(back.habits.map((h) => h.when)).toEqual([{ times: 3 }, { days: [1, 3, 5] }]);
  });
});

describe('an older app’s save keeps each dated copy’s when (review)', () => {
  it('a change from chosen days to every day keeps the chosen days before it', () => {
    useDocs({}, (c) => {
      c.settings.start = addD(MON, -14);
      c.habits = [STRETCH];
    });
    A.saveHabit('stretch', { label: 'Stretch', sub: '', t: 'tick', goal: null });
    const stored = cfg() as Cfg & { history?: { changes: { on: string; before: { habits?: Habit[] } }[] } };
    expect(stored.history?.changes.at(-1)?.before.habits?.[0]?.when).toEqual({ days: [1, 3, 5] });
    const old = JSON.parse(JSON.stringify(stored)) as typeof stored;
    for (const ch of old.history?.changes ?? []) for (const h of ch.before.habits ?? []) delete h.when;
    const back = cleanCfg(carryForward('cfg', old, stored, unknownTo('cfg', 14)) as Cfg) as typeof stored;
    expect(back.history?.changes.at(-1)?.before.habits?.[0]?.when).toEqual({ days: [1, 3, 5] });
    expect(back.habits[0]?.when).toBeUndefined();
  });
});

describe('when a habit shows, and how it counts', () => {
  beforeEach(() =>
    useDocs({}, (c) => {
      c.settings.start = addD(MON, -14);
      c.habits = [READ, STRETCH];
    }),
  );
  const wed = addD(MON, 2),
    thu = addD(MON, 3);
  it('chosen days: due on its days only; done on another day it only adds', () => {
    expect([habitDue(STRETCH, MON), habitDue(STRETCH, addD(MON, 1))]).toEqual([true, false]);
    const tue = addD(MON, 1),
      before = dayCounts(tue).habits;
    tick(tue, 'stretch');
    const after = dayCounts(tue).habits;
    expect([after.done - before.done, after.total - before.total]).toEqual([1, 1]);
  });
  it('times a week: shows every day until done that many times, then hides; never counts against a day', () => {
    const before = dayCounts(MON).habits;
    expect(habitDue(READ, MON)).toBe(true);
    tick(MON, 'read');
    expect(dayCounts(MON).habits.total - before.total).toBe(1);
    tick(addD(MON, 1), 'read');
    expect(habitWeek(READ, wed)).toEqual({ done: 2, of: 3 });
    expect(habitDue(READ, wed)).toBe(true);
    tick(wed, 'read');
    // Met: hidden for the rest of the week (still shown on the day it was met, as done).
    expect(habitDue(READ, wed)).toBe(true);
    expect(habitDue(READ, thu)).toBe(false);
    // Not done on a day: nothing counted against it.
    const t = dayCounts(thu).habits;
    expect(t.total - t.done).toBe(dayCounts(thu).habits.total - dayCounts(thu).habits.done);
    expect(habitDue(READ, addD(MON, 7))).toBe(true);
  });
  it('an every-day habit counts as before', () => {
    A.saveHabit(null, { label: 'Water', sub: '', t: 'count', goal: 8 });
    const water = cfg().habits.find((h) => h.label === 'Water');
    expect(water?.when).toBeUndefined();
    expect(habitDue(water as Habit, thu)).toBe(true);
  });
  it('a times-a-week habit starts again on Monday: Sunday’s week is not the next one', () => {
    const sun = addD(MON, 6),
      next = addD(MON, 7);
    for (const i of [0, 1, 2]) tick(addD(MON, i), 'read');
    expect(habitDue(READ, sun)).toBe(false);
    expect(habitWeek(READ, next)).toEqual({ done: 0, of: 3 });
    expect(habitDue(READ, next)).toBe(true);
  });
  it('recent history uses each day’s own habit: days before it existed are left out', () => {
    const asOn = (x: string): Habit | undefined => (x >= addD(MON, 4) ? STRETCH : undefined);
    // Mon, Wed and Fri are its days, but it was only added on Friday: one day, Friday.
    expect(habitRecent(STRETCH, addD(MON, 6), asOn).of).toBe(1);
  });
  it('recent history: done of due days, never counting days not due', () => {
    tick(MON, 'stretch');
    tick(wed, 'stretch');
    expect(habitRecent(STRETCH, addD(MON, 6))).toEqual({ done: 2, of: 3, marks: [true, true, false] });
  });
});

// Loaded by path: the test type-check has no JSX, and these are only rendered.
type Screen = FunctionComponent<Record<string, unknown>>;
let HabitSheet: Screen,
  HabitRow: Screen,
  Look: Screen,
  HABIT_STARTS: { l: string; t: string; help?: string; goal?: number }[];
beforeAll(async () => {
  const load = async (file: string) =>
    (await import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url)))) as Record<
      string,
      unknown
    >;
  const sheet = await load('components/sheets/habit.tsx');
  HabitSheet = sheet.HabitSheet as Screen;
  HABIT_STARTS = sheet.HABIT_STARTS as typeof HABIT_STARTS;
  HabitRow = (await load('views/today/Habits.tsx')).HabitRow as Screen;
  Look = (await load('views/settings/look.tsx')).Look as Screen;
});

describe('on screen', () => {
  const page = (): string => renderToStaticMarkup(createElement(Look));
  beforeEach(() =>
    useDocs({}, (c) => {
      c.settings.start = addD(MON, -14);
      c.habits = [READ, STRETCH, { k: 'water', label: 'Water', sub: '', t: 'count', goal: 8 }];
    }),
  );
  it('Today lists a habit only when due, and says how a times-a-week one is going', () => {
    const keys = (d: string): string[] => timeline(d).flatMap((x) => (x.k === 'habit' ? [x.key] : []));
    const tue = addD(MON, 1);
    expect(keys(MON)).toEqual(expect.arrayContaining(['read', 'stretch', 'water']));
    expect(keys(tue)).not.toContain('stretch');
    expect(keys(tue)).toContain('read');
    tick(MON, 'read');
    const row = renderToStaticMarkup(createElement(HabitRow, { k: 'read', d: tue, rec: readDay(tue) }));
    expect(row).toContain('1 of 3 this week');
  });
  it('the Habits page: each habit says when it is due and how it has gone, in words', () => {
    tick(MON, 'stretch');
    const p = page();
    expect(p).toMatch(/<h1[^>]*>Habits<\/h1>/);
    for (const x of ['3 times a week', 'Mon, Wed, Fri', 'Every day']) expect(p, x).toContain(x);
    expect(p).toMatch(/class="hsq" aria-hidden="true"/);
    expect(p).not.toContain('Weigh-in');
    expect(p).not.toContain('Brisk minutes');
  });
  it('the Habits page keeps to the first figure (readiness P14): no 4-week or since-it-began counts', () => {
    useDocs({}, (c) => {
      c.settings.start = addD(MON, -40);
      c.habits = [{ k: 'walk', label: 'Walk', sub: '' }];
    });
    for (const i of [0, 1, 2, 10, 20, 30]) tick(addD(MON, -i), 'walk');
    const p = page();
    expect(p).toMatch(/\d of 7 days/);
    expect(p).not.toContain('in 4 weeks');
    expect(p).not.toContain('times since');
  });
  it('ready-made starts arrive with no number (ranked list 8, 17 Dec): Steps and Water counted, the rest ticks', () => {
    for (const x of HABIT_STARTS) expect(x.goal, x.l).toBeUndefined();
    expect(HABIT_STARTS.filter((x) => x.t === 'count').map((x) => x.l)).toEqual(['Steps', 'Water']);
    expect(HABIT_STARTS.filter((x) => x.t === 'mins')).toEqual([]);
    expect(HABIT_STARTS.find((x) => x.l === 'Steps')?.help).toBe('Your usual day plus 500 to 1,000 is a good start.');
    const add = renderToStaticMarkup(createElement(HabitSheet, { k: null }));
    expect(add).not.toMatch(/value="(8|20|8000)"/);
    // No time of day (owner, 18 Dec): a tick says how long, picked on the wheels; a habit to do, never one to stop.
    expect(add).not.toContain('When will you do it?');
    expect(add).toContain('How long (optional)');
    expect(HABIT_STARTS.map((x) => x.l)).toContain('Phone on charge');
    expect(HABIT_STARTS.map((x) => x.l)).not.toContain('No phone in bed');
    // Ranked list 17: two lines of information, when adding only.
    expect(add).toContain('about two months to feel automatic');
    expect(renderToStaticMarkup(createElement(HabitSheet, { k: 'stretch' }))).not.toContain('about two months');
  });
  it('the sheet: ready-made starts only when adding, and When with its choices', () => {
    const add = renderToStaticMarkup(createElement(HabitSheet, { k: null }));
    for (const x of [...HABIT_STARTS.map((s) => s.l), 'Your own', 'Every day', 'Chosen days', 'Times a week'])
      expect(add, x).toContain(`>${x}<`);
    const change = renderToStaticMarkup(createElement(HabitSheet, { k: 'stretch' }));
    expect(change).not.toContain('Start from');
    expect(change).toContain('aria-label="Monday"');
    expect(change).not.toContain('changes how past days count');
    // A Steps start is a habit of its own, never the special steps key (Fable's review).
    A.saveHabit(null, { label: 'Steps', sub: '', t: 'count', goal: 8000, when: { times: 4 } });
    const steps = cfg().habits.find((h) => h.label === 'Steps');
    expect(steps?.k).not.toBe('steps');
    expect(steps?.when).toEqual({ times: 4 });
    expect(A.saveHabit(null, { label: 'X', sub: '', t: 'tick', goal: null, when: { days: [] } })).toBe(false);
  });
  it('an every-day habit counts on every day, done or not, as before', () => {
    const days = [-6, -5, -4, -3, -2, -1].map((i) => addD(MON, i)),
      with1 = (habits: Habit[]) => {
        useDocs({}, (c) => {
          c.settings.start = addD(MON, -14);
          c.habits = habits;
        });
        tick(addD(MON, -3), 'water');
        return days.map((d) => dayCounts(d).habits);
      };
    const none = with1([]),
      water = with1([{ k: 'water', label: 'Water', sub: '', t: 'count', goal: 8 }]);
    expect(water.map((x, i) => x.total - (none[i]?.total ?? 0))).toEqual([1, 1, 1, 1, 1, 1]);
  });
});

describe('longer history (ranked list 16)', () => {
  const START = addD(MON, -35),
    EVERY: Habit = { k: 'walk', label: 'Walk', sub: '' };
  it('says nothing more while the habit is a week old', () => {
    const asOn = (x: string): Habit | undefined => (x >= addD(MON, 2) ? STRETCH : undefined);
    expect(habitLonger(STRETCH, addD(MON, 6), START, asOn)).toEqual({});
  });
  it('counts the last 4 whole weeks of due days, and every tick since it began after 4 weeks', () => {
    const d = addD(MON, 6);
    for (const i of [0, 1, 2, 10, 20, 30, 40]) tick(addD(d, -i), 'walk');
    // Begun 40 days back; d is a Sunday, so the 4 weeks are its 28 days, five of them done (30 and 40 are older).
    const r = habitLonger(EVERY, d, START, (x) => (x >= addD(d, -40) ? EVERY : undefined));
    expect(r.four).toEqual({ done: 5, of: 28 });
    expect(r.since).toEqual({ done: 7, first: addD(d, -40) });
    expect(longerText(r, d)).toMatch(/^ · 5 of 28 in 4 weeks · 7 times since \d+ \w{3}$/);
  });
  it('a times-a-week habit never shows more done than owed, on any weekday (review)', () => {
    const wed = addD(MON, 2);
    for (let i = 0; i < 40; i++) tick(addD(wed, -i), 'read');
    // Begun long ago: 3 full weeks and this one so far, 3 times each; every day ticked.
    const old = habitLonger(READ, wed, START, () => READ);
    expect(old.four).toEqual({ done: 12, of: 12 });
    // Begun 10 days back (the Sunday before last): only the weeks it existed are owed.
    const young = habitLonger(READ, wed, START, (x) => (x >= addD(wed, -10) ? READ : undefined));
    expect(young.four).toEqual({ done: 7, of: 9 });
    expect((young.four?.done ?? 0) <= (young.four?.of ?? 0)).toBe(true);
  });
  it('judges each day by the habit as that day had it (review)', () => {
    const d = addD(MON, 6),
      DAILY: Habit = { ...READ, when: undefined };
    for (let i = 0; i < 14; i++) tick(addD(d, -i), 'read');
    // Every day until this week, 3 times a week from this Monday.
    const r = habitLonger(READ, d, START, (x) => (x >= MON ? READ : DAILY));
    expect(r.four).toEqual({ done: 21 + 3, of: 21 + 3 });
  });
  it('gives the year once it is more than a year back, and never says a run, a record or a gap', () => {
    const d = '2027-12-20';
    expect(longerText({ since: { done: 1, first: '2026-11-02' } }, d)).toBe(' · 1 time since 2 Nov 2026');
    expect(longerText({ four: { done: 0, of: 28 }, since: { done: 0, first: MON } }, MON)).not.toMatch(
      /streak|row|best|record|missed|gap/i,
    );
  });
});

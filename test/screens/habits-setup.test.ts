// Habits as a set-up area (owner, 28 Dec: the corrected habits set-up). What is stored for a habit made from a
// ready-made start, how often left unchosen, and the rows' words. Made-up people only.
import { beforeEach, describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import * as F from '../../src/app/lib/flow.ts';
import { _setDocsForTest, cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun, firstRunProblem, type FirstRun } from '../../src/app/lib/firstrun.ts';
import { habitDue, habitOwed, habitRecent, whenText } from '../../src/app/lib/habits.ts';
import { addD, today } from '../../src/shared/model/dates.ts';
import type { Habit } from '../../src/shared/model/types.ts';
import { cleanHabits, cleanSetup } from '../../src/shared/model/validate.ts';
import {
  cueOf,
  cueText,
  GROUPS,
  groupsFor,
  newInMonth,
  rowText,
  START,
  STEPS_INFO,
} from '../../src/app/lib/habitstarts.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { MON, useDocs } from '../fixtures.ts';

describe('stored', () => {
  it('keeps the start, the size, the phone’s choice, the up-by time, whether it is new and the day it was added', () => {
    const [h] = cleanHabits([
      {
        k: 'h1',
        label: 'Read',
        sub: 'In bed',
        start: 'read',
        size: 10,
        where: 'across',
        at: '07:30',
        fresh: false,
        added: '2026-12-28',
        when: { open: true },
      },
    ]);
    expect(h).toEqual({
      k: 'h1',
      label: 'Read',
      sub: 'In bed',
      start: 'read',
      size: 10,
      where: 'across',
      at: '07:30',
      fresh: false,
      added: '2026-12-28',
      when: { open: true },
    });
  });
  it('drops anything else in them', () => {
    const [h] = cleanHabits([
      { k: 'h1', label: 'X', sub: '', start: 'juggle', size: 0, where: 'bed', at: '25:00', fresh: 'yes', added: 'x' },
    ]);
    expect(h).toEqual({ k: 'h1', label: 'X', sub: '' });
    expect(cleanHabits([{ k: 'h2', label: 'Y', sub: '', size: 400, when: { open: 'yes' } }])[0]).toEqual({
      k: 'h2',
      label: 'Y',
      sub: '',
    });
  });
  it('a count or minutes habit keeps no size (it has a goal)', () => {
    expect(cleanHabits([{ k: 'h1', label: 'W', sub: '', t: 'count', goal: 6, size: 5 }])[0]?.size).toBeUndefined();
  });
  it('set-up keeps "habits still to set up"', () => {
    expect(cleanSetup({ todo: [], habits: true }).habits).toBe(true);
    expect(cleanSetup({ todo: [], habits: 'yes' }).habits).toBeUndefined();
  });
});

describe('how often not chosen', () => {
  const OPEN: Habit = { k: 'h1', label: 'Shower', sub: '', when: { open: true } };
  beforeEach(() =>
    useDocs({}, (c) => {
      c.settings.start = addD(MON, -14);
      c.habits = [OPEN];
    }),
  );
  it('shows every day, never counts against a day, and says nothing about how often', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => habitDue(OPEN, addD(MON, i)))).toEqual(Array(7).fill(true));
    expect(habitOwed(OPEN, MON)).toBe(false);
    expect(whenText(OPEN)).toBe('');
    expect(habitRecent(OPEN, MON).of).toBe(0);
  });
});

describe('adding', () => {
  beforeEach(() => useDocs({}, (c) => void (c.habits = [])));
  it('stamps the day it was added, and keeps the start’s details', () => {
    A.saveHabit(null, {
      label: 'Read',
      sub: 'In bed',
      t: 'tick',
      goal: null,
      when: { open: true },
      start: 'read',
      size: 10,
      fresh: true,
    });
    const h = cfg().habits[0];
    expect(h).toMatchObject({ label: 'Read', start: 'read', size: 10, fresh: true, added: today(), sub: 'In bed' });
    expect(h?.when).toEqual({ open: true });
  });
  it('a change keeps the day it was added', () => {
    A.saveHabit(null, { label: 'Read', sub: '', t: 'tick', goal: null, start: 'read' });
    const k = cfg().habits[0]?.k ?? '';
    cfg().habits[0] = { ...(cfg().habits[0] as Habit), added: '2026-12-01' };
    A.saveHabit(k, { label: 'Read', sub: 'In bed', t: 'tick', goal: null, start: 'read', size: 5 });
    expect(cfg().habits[0]).toMatchObject({ added: '2026-12-01', size: 5, sub: 'In bed' });
  });
});

describe('the starts and their groups', () => {
  it('four plain groups with the agreed starts, none with a number', () => {
    expect(GROUPS.map((g) => [g.t, g.starts.map((s) => START[s].l)])).toEqual([
      ['Body', ['Steps', 'Water', 'Clean between teeth', 'Stretch', 'Up by…', 'Shower']],
      ['Mind', ['Meditate', 'Read', 'Phone on charge']],
      ['Hobbies', ['Paint or draw', 'Play an instrument', 'Learn a language']],
      ['People', ['Call a friend or family', 'Volunteer']],
    ]);
    expect(Object.values(START).some((x) => /\d/.test(x.l))).toBe(false);
  });
  it('size chips as agreed, and the two helper lines', () => {
    expect([START.read.sizes, START.meditate.sizes, START.stretch.sizes]).toEqual([
      [5, 10, 20],
      [2, 5, 10],
      [2, 5, 10],
    ]);
    expect(START.steps.help).toBe('Your usual day plus 500 to 1,000 is a good start.');
    expect(START.water.help).toBe('Your usual day plus 1 or 2 is a good start.');
    expect(STEPS_INFO).toBe(
      'There’s no official UK step target. In large studies the pattern levels off at about 7,000 to 8,000 a day. 10,000 began as a pedometer’s name.',
    );
  });
  it('Settings adds Yoga under Body; set-up does not', () => {
    expect(groupsFor(false)[0]?.starts).not.toContain('yoga');
    expect(groupsFor(true)[0]?.starts.at(-1)).toBe('yoga');
  });
});

describe('the moment, kept in the Note', () => {
  it('reads back what was saved', () => {
    expect(cueOf('')).toEqual({ kind: null, text: '', time: '' });
    expect(cueOf('At 07:30')).toEqual({ kind: 'time', text: '', time: '07:30' });
    expect(cueOf('After lunch')).toEqual({ kind: 'after', text: 'After lunch', time: '' });
  });
  it('writes "After …" once, "At HH:MM", or nothing', () => {
    expect(cueText('after', 'lunch', '')).toBe('After lunch');
    expect(cueText('after', 'after brushing teeth', '')).toBe('After brushing teeth');
    expect(cueText('after', '  ', '')).toBe('');
    expect(cueText('time', '', '07:30')).toBe('At 07:30');
    expect(cueText('time', '', '')).toBe('');
    expect(cueText('none', 'lunch', '07:30')).toBe('');
    expect(cueText(null, 'lunch', '')).toBe('');
  });
});

describe('a row’s words', () => {
  const base: Habit = { k: 'h', label: 'Steps', sub: '', start: 'steps', when: { open: true } };
  it('"Tap to set up" until something is set', () => {
    expect(rowText(base)).toBe('Tap to set up');
    expect(rowText({ ...base, fresh: true })).toBe('Tick');
  });
  it('goal, how often and the moment', () => {
    expect(rowText({ ...base, t: 'count', goal: 4500, when: undefined, sub: 'After lunch' })).toBe(
      '4,500 a day · Every day · After lunch',
    );
    expect(rowText({ ...base, label: 'Read', start: 'read', when: { times: 3 }, sub: 'In bed' })).toBe(
      'Tick · 3 times a week · In bed',
    );
    expect(rowText({ ...base, start: 'read', size: 10 })).toBe('10 min');
    expect(rowText({ ...base, start: 'phone', where: 'across', when: undefined })).toBe('Across the room · Every day');
  });
  it('no goal while numbers are hidden', () => {
    expect(rowText({ ...base, t: 'count', goal: 4500, when: undefined }, true)).toBe('Every day');
  });
});

describe('a fourth new habit in 28 days', () => {
  it('counts habits added in the last 28 days, except "Most days already"', () => {
    useDocs({}, (c) => {
      c.habits = [
        { k: 'a', label: 'A', sub: '', added: today() },
        { k: 'b', label: 'B', sub: '', added: addD(today(), -27) },
        { k: 'c', label: 'C', sub: '', added: addD(today(), -28) },
        { k: 'd', label: 'D', sub: '', added: today(), fresh: false },
        { k: 'e', label: 'E', sub: '' },
      ];
    });
    expect(newInMonth()).toBe(2);
  });
});

describe('What should Slancio plan?', () => {
  const run = (habits: boolean | undefined): FirstRun => ({
    first: 'Robin',
    last: '',
    handle: '',
    sex: 'female',
    born: '1996-03',
    areas: { exercise: false, diet: false, study: true, planner: false, ...(habits === undefined ? {} : { habits }) },
    planBy: 'days',
    pic: null,
  });
  it('ticked: habits are tracked and their pages are still to do', async () => {
    _setDocsForTest({});
    expect(await finishFirstRun(run(true), false)).toBe(true);
    expect(cfg().settings.track.habits).toBe(true);
    expect(cfg().settings.setup?.habits).toBe(true);
    expect(cfg().habits).toEqual([]);
  });
  it('not ticked: habits are off (nothing assumed), and nothing is still to do', async () => {
    _setDocsForTest({});
    expect(await finishFirstRun(run(false), false)).toBe(true);
    expect(cfg().settings.track.habits).toBe(false);
    expect(cfg().settings.setup?.habits).toBeUndefined();
  });
  it('Habits alone is enough to go on', () => {
    expect(
      firstRunProblem(
        { ...run(true), areas: { exercise: false, diet: false, study: false, planner: false, habits: true } },
        false,
      ),
    ).toBeNull();
  });
});

describe('the set-up flow’s habits pages', () => {
  const first = async (areas: FirstRun['areas']): Promise<void> => {
    _setDocsForTest({});
    F._resetFlowForTest();
    expect(
      await finishFirstRun(
        { first: 'Robin', last: '', handle: '', sex: 'female', born: '1996-03', areas, planBy: 'days', pic: null },
        false,
      ),
    ).toBe(true);
  };
  const NONE = { exercise: false, diet: false, study: false, planner: false };
  it('Habits alone: its pages straight away, starting at "Which habits?"', async () => {
    await first({ ...NONE, habits: true });
    expect(F.flowView()).toBe('habits');
    expect(F.habitsPage()).toBe('pick');
  });
  it('not ticked: no habits pages', async () => {
    await first({ ...NONE, study: true });
    expect(F.flowView()).toBe('study');
    expect(F.habitsDue()).toBe(false);
  });
  it('after the areas, before the last look; Back goes to the last area', async () => {
    await first({ ...NONE, study: true, habits: true });
    expect(F.flowView()).toBe('study');
    // Study set up (its own save path), then habits.
    const subj: F.SubjectDraft = {
      ...F.subjectDraft(),
      name: 'Spanish',
      target: 'daily',
      mins: 90,
      preset: 'weekdays',
      days: [1, 2, 3, 4, 5],
    };
    expect(F.saveArea('study', { subjects: [subj], gone: [] })).toBeNull();
    expect(F.flowView()).toBe('habits');
    expect(F.habitsBackTo()).toBe('study');
    expect(F.savePicks(new Set(['read']), new Set())).toBeNull();
    expect(F.finishHabits()).toBeNull();
    expect(F.flowView()).toBe('last');
  });
  it('Next saves each pick as a plain habit with nothing filled in, and goes to "Your habits"', async () => {
    await first({ ...NONE, habits: true });
    expect(F.savePicks(new Set(['steps', 'water', 'read', 'meditate', 'stretch', 'phone']), new Set())).toBeNull();
    expect(cfg().habits.map((h) => [h.label, h.start, h.t ?? null, h.goal ?? null, h.size ?? null, h.sub])).toEqual([
      ['Steps', 'steps', null, null, null, ''],
      ['Water', 'water', null, null, null, ''],
      ['Stretch', 'stretch', null, null, null, ''],
      ['Meditate', 'meditate', null, null, null, ''],
      ['Read', 'read', null, null, null, ''],
      ['Phone on charge', 'phone', null, null, null, ''],
    ]);
    // How often not chosen for them; the routines menus as before.
    expect(cfg().habits.every((h) => h.when && 'open' in h.when)).toBe(true);
    expect(cfg().habits.map((h) => h.routine ?? null)).toEqual([null, null, 'stretch', 'meditate', null, null]);
    expect(F.habitsPage()).toBe('list');
  });
  it('Back and a pick taken off removes it; what was set up on one kept is kept', async () => {
    await first({ ...NONE, habits: true });
    F.savePicks(new Set(['steps', 'read']), new Set());
    const read = cfg().habits.find((h) => h.start === 'read') as Habit;
    A.saveHabit(read.k, { label: 'Read', sub: 'In bed', t: 'tick', goal: null, start: 'read', size: 10 });
    F.habitsBack();
    expect(F.habitsPage()).toBe('pick');
    expect(F.savePicks(new Set(['read']), new Set())).toBeNull();
    expect(cfg().habits.map((h) => [h.label, h.size ?? null, h.sub])).toEqual([['Read', 10, 'In bed']]);
  });
  it('nothing picked: says so', async () => {
    await first({ ...NONE, habits: true });
    expect(F.savePicks(new Set(), new Set())).toBe('Pick one, or add your own');
  });
  it('an own habit taken off is removed', async () => {
    await first({ ...NONE, habits: true });
    A.saveHabit(null, { label: 'Journal', sub: '', t: 'tick', goal: null });
    const k = cfg().habits[0]?.k ?? '';
    expect(F.savePicks(new Set(['read']), new Set([k]))).toBeNull();
    expect(cfg().habits.map((h) => h.label)).toEqual(['Journal', 'Read']);
    F.habitsBack();
    expect(F.savePicks(new Set(['read']), new Set())).toBeNull();
    expect(cfg().habits.map((h) => h.label)).toEqual(['Read']);
  });
  it('more than the plan can hold is refused before anything is saved', async () => {
    await first({ ...NONE, habits: true });
    const all = new Set(GROUPS.flatMap((g) => g.starts));
    expect(F.savePicks(all, new Set())).toBe('You can have up to 12 habits');
    expect(cfg().habits).toEqual([]);
  });
  it('finishing: no habits pages again, even after a reload', async () => {
    await first({ ...NONE, habits: true });
    F.savePicks(new Set(['read']), new Set());
    expect(F.finishHabits()).toBeNull();
    expect(cfg().settings.setup?.habits).toBeUndefined();
    F._resetFlowForTest();
    expect(F.flowView()).toBeNull();
  });
  it('the old set-up habits step is gone, and nothing suggests a number', () => {
    for (const k of ['stepSuggestion', 'waterSuggestion', 'MINS_SUGGESTED', 'habitPick', 'saveHabits', 'USUAL_STEPS'])
      expect(k in F, k).toBe(false);
  });
});

describe('a fourth new pick', () => {
  beforeEach(() => useDocs({}, (c) => void (c.habits = [])));
  it('the note comes when a pick makes four new ones; "Most days already" does not count', () => {
    // The starts as they would be after the pick.
    expect(F.fourthAt(new Set(['steps', 'water', 'read', 'teeth']), new Set())).toBe(true);
    expect(F.fourthAt(new Set(['steps', 'water', 'read']), new Set())).toBe(false);
    expect(F.fourthAt(new Set(['steps', 'water', 'read', 'teeth', 'shower']), new Set())).toBe(false);
    A.saveHabit(null, { label: 'Read', sub: '', t: 'tick', goal: null, start: 'read', fresh: false });
    expect(F.fourthAt(new Set(['steps', 'water', 'read', 'teeth']), new Set())).toBe(false);
    expect(F.fourthAt(new Set(['steps', 'water', 'read', 'teeth', 'shower']), new Set())).toBe(true);
  });
  it('an own habit kept counts too', () => {
    A.saveHabit(null, { label: 'Journal', sub: '', t: 'tick', goal: null });
    const k = cfg().habits[0]?.k ?? '';
    expect(F.fourthAt(new Set(['steps', 'water', 'read']), new Set([k]))).toBe(true);
    expect(F.fourthAt(new Set(['steps', 'water', 'read']), new Set())).toBe(false);
  });
});

describe('nothing pre-filled in the starter plan', () => {
  it('no step goal, no steps habit, the steps row off', () => {
    const c = defaultCfg();
    expect([c.settings.steps, c.habits, c.settings.show.steps]).toEqual([0, [], false]);
  });
});

describe('a size in words', () => {
  it('an own tick’s longer size reads in hours and minutes', () => {
    expect(rowText({ k: 'h', label: 'Walk', sub: '', size: 90 })).toBe('1 h 30 min · Every day');
  });
});

// Habits as a set-up area (owner, 28 Dec: the corrected habits set-up). What is stored for a habit made from a
// ready-made start, how often left unchosen, and the rows' words. Made-up people only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import * as F from '../../src/app/lib/flow.ts';
import { _setDocsForTest, cfg, readDay } from '../../src/app/lib/docs.ts';
import { setTrack } from '../../src/app/lib/changes/plan.ts';
import { needsSetup } from '../../src/app/lib/areas.ts';
import { finishFirstRun, firstRunProblem, type FirstRun } from '../../src/app/lib/firstrun.ts';
import { habitDue, habitOwed, habitRecent, whenText } from '../../src/app/lib/habits.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { DAILY_STARTS, type Habit, NUM_SETTINGS } from '../../src/shared/model/types.ts';
import { cleanCfg, cleanHabits, cleanSetup } from '../../src/shared/model/validate.ts';
import { buildPlan, defaultAnswers } from '../../src/app/lib/setup.ts';
import {
  formOf,
  rowText,
  stepsKey,
  START,
  STARTS,
  STEPS_INFO,
  startsFor,
  WATER_LINE,
  WATER_MORE,
} from '../../src/app/lib/habitstarts.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { MON, useDocs } from '../fixtures.ts';

describe('stored', () => {
  it('a daily start keeps no How often; Water, Stretch, Meditate and Read keep no count (review of batch B, S1)', () => {
    const got = cleanHabits([
      { k: 's', label: 'Steps', start: 'steps', t: 'count', goal: 6000, when: { times: 3 } },
      { k: 'w', label: 'Water', start: 'water', t: 'count', goal: 8, when: { open: true } },
      { k: 'r', label: 'Read', start: 'read', size: 5, when: { open: true } },
      { k: 'm', label: 'Meditate', start: 'meditate', t: 'mins', goal: 10, routine: 'meditate', when: { days: [1] } },
      { k: 't', label: 'Stretch', start: 'stretch', size: 2, routine: 'stretch' },
      // Yoga and one of your own keep theirs.
      { k: 'y', label: 'Yoga', start: 'yoga', routine: 'yoga', when: { times: 2 } },
      { k: 'o', label: 'Glasses', t: 'count', goal: 8, when: { open: true } },
    ]);
    expect(got).toEqual([
      { k: 's', label: 'Steps', start: 'steps', t: 'count', goal: 6000 },
      { k: 'w', label: 'Water', start: 'water' },
      { k: 'r', label: 'Read', start: 'read', size: 5 },
      { k: 'm', label: 'Meditate', start: 'meditate', routine: 'meditate' },
      { k: 't', label: 'Stretch', start: 'stretch', size: 2, routine: 'stretch' },
      { k: 'y', label: 'Yoga', start: 'yoga', routine: 'yoga', when: { times: 2 } },
      { k: 'o', label: 'Glasses', t: 'count', goal: 8, when: { open: true } },
    ]);
    // So each counts as daily, and Water reads as a tick.
    expect(rowText(got[0] as Habit)).toBe('6,000 a day');
    expect(rowText(got[1] as Habit)).toBe('A tick each day');
    expect(habitOwed(got[2] as Habit, MON)).toBe(true);
  });
  it('the daily starts named in the plan’s cleaner are the five on "Which habits?"', () => {
    expect([...DAILY_STARTS]).toEqual(STARTS.filter((s) => START[s].daily));
  });
  it('keeps the start and the size; no Note (nothing writes one any more)', () => {
    const [h] = cleanHabits([
      {
        k: 'h1',
        label: 'Read',
        sub: 'In bed',
        start: 'read',
        size: 10,
        when: { days: [1, 3] },
      },
    ]);
    // Read is daily, so its old How often goes too.
    expect(h).toEqual({ k: 'h1', label: 'Read', start: 'read', size: 10 });
  });
  it('"Is this new for you?", the day added, "No set moment" and a Note are not kept (Tom’s review, 28 Dec)', () => {
    expect(
      cleanHabits([
        { k: 'h1', label: 'Read', sub: 'In bed', start: 'read', fresh: true, added: '2026-12-28', noCue: true },
      ])[0],
    ).toEqual({ k: 'h1', label: 'Read', start: 'read' });
  });
  it('drops anything else in them', () => {
    const [h] = cleanHabits([{ k: 'h1', label: 'X', start: 'juggle', size: 0, fresh: 'yes', added: 'x' }]);
    expect(h).toEqual({ k: 'h1', label: 'X' });
    expect(cleanHabits([{ k: 'h2', label: 'Y', size: 400, when: { open: 'yes' } }])[0]).toEqual({
      k: 'h2',
      label: 'Y',
    });
  });
  it('the starts taken out (Tom’s review, 28 Dec) and their details are not kept', () => {
    for (const start of ['phone', 'upby', 'teeth', 'shower', 'paint', 'instrument', 'language', 'call', 'volunteer'])
      expect(cleanHabits([{ k: 'h1', label: 'X', start, where: 'across', at: '07:30' }])[0], start).toEqual({
        k: 'h1',
        label: 'X',
      });
  });
  it('a count or minutes habit keeps no size (it has a goal)', () => {
    expect(cleanHabits([{ k: 'h1', label: 'W', t: 'count', goal: 6, size: 5 }])[0]?.size).toBeUndefined();
  });
  it('set-up keeps "habits still to set up"', () => {
    expect(cleanSetup({ todo: [], habits: true }).habits).toBe(true);
    expect(cleanSetup({ todo: [], habits: 'yes' }).habits).toBeUndefined();
  });
});

describe('how often not chosen', () => {
  const OPEN: Habit = { k: 'h1', label: 'Shower', when: { open: true } };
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
  it('keeps the start’s details, and no day it was added', () => {
    A.saveHabit(null, { label: 'Read', t: 'tick', goal: null, start: 'read', size: 10 });
    const h = cfg().habits[0];
    expect(h).toEqual({ k: h?.k, label: 'Read', start: 'read', size: 10 });
    expect(h && 'added' in h).toBe(false);
    expect(h?.when).toBeUndefined();
  });
  it('a change keeps the start and takes the new size, with no Note', () => {
    useDocs({}, (c) => void (c.habits = [{ k: 'r', label: 'Read', start: 'read' }]));
    A.saveHabit('r', { label: 'Read', t: 'tick', goal: null, start: 'read', size: 5 });
    expect(cfg().habits[0]).toEqual({ k: 'r', label: 'Read', start: 'read', size: 5 });
  });
});

describe('the starts', () => {
  it('researched ones only, in one list, each with what it asks for, none with a number in its name', () => {
    expect(STARTS.map((s) => [START[s].l, START[s].note])).toEqual([
      ['Steps', 'A goal a day'],
      ['Water', '6 to 8 glasses of fluid a day'],
      ['Stretch', '2, 5 or 10 minutes'],
      ['Meditate', '2, 5 or 10 minutes'],
      ['Read', '5, 10 or 20 minutes'],
    ]);
    expect(Object.keys(START)).toEqual(['steps', 'water', 'stretch', 'meditate', 'read', 'yoga']);
    expect(Object.values(START).some((x) => /\d/.test(x.l))).toBe(false);
  });
  it('size chips as agreed, Steps’ one helper line, and Water’s guide', () => {
    expect([START.read.sizes, START.meditate.sizes, START.stretch.sizes]).toEqual([
      [5, 10, 20],
      [2, 5, 10],
      [2, 5, 10],
    ]);
    expect(START.steps.help).toBe('Your usual day plus 500 to 1,000 is a good start.');
    expect(START.water).toMatchObject({ kind: 'water', daily: true });
    expect(START.water.help).toBeUndefined();
    expect(WATER_LINE).toBe('6 to 8 glasses of fluid a day (recommended)');
    expect(WATER_MORE).toBe('Tea and coffee count too.');
    // Daily, so no "How often": the five on "Which habits?"; Yoga keeps it.
    expect(STARTS.every((x) => START[x].daily)).toBe(true);
    expect(START.yoga.daily).toBe(false);
    expect(STEPS_INFO).toBe(
      'There’s no official UK step target. In large studies most of the benefit came by about 7,000 a day, with smaller gains above that. 10,000 appears to have begun as a pedometer’s name.',
    );
  });
  it('Settings adds Yoga at the end; set-up does not', () => {
    expect(startsFor(false)).not.toContain('yoga');
    expect(startsFor(true).at(-1)).toBe('yoga');
    expect(START.yoga).toMatchObject({ l: 'Yoga', note: 'Routines to follow', routine: 'yoga' });
  });
});

describe('a row’s words', () => {
  const base: Habit = { k: 'h', label: 'Steps', start: 'steps' };
  it('"Tap to set up" until its amount is set; Water has nothing to set', () => {
    expect(rowText(base)).toBe('Tap to set up');
    expect(rowText({ ...base, label: 'Read', start: 'read' })).toBe('Tap to set up');
    expect(rowText({ ...base, label: 'Water', start: 'water' })).toBe('A tick each day');
    expect(rowText({ k: 'o', label: 'Floss', when: { open: true } })).toBe('Tap to set up');
  });
  it('a daily start says its amount only (every day is not said); others how often', () => {
    expect(rowText({ ...base, t: 'count', goal: 4500 })).toBe('4,500 a day');
    expect(rowText({ ...base, label: 'Read', start: 'read', size: 10 })).toBe('10 min');
    expect(rowText({ k: 'o', label: 'Floss', when: { times: 3 } })).toBe('Tick · 3 times a week');
    expect(rowText({ k: 'y', label: 'Yoga', start: 'yoga', routine: 'yoga' })).toBe('Tick · Every day');
  });
  it('no goal while numbers are hidden', () => {
    expect(rowText({ ...base, t: 'count', goal: 4500 }, true)).toBe('');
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
        { first: 'Robin', last: '', handle: '', sex: 'female', born: '1996-03', areas, pic: null },
        false,
      ),
    ).toBe(true);
    // Your day is asked first for Study or Habits (set-up audit C2).
    if (F.flowView() === 'planner')
      expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '07:00', bed: '22:30', works: false })).toBeNull();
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
  it('set-up is shown exactly while flowView shows something (Tom, 30 Dec: no Routines from set-up)', async () => {
    await first({ ...NONE, study: true, habits: true });
    const same = (): void => expect(F.setupShown()).toBe(F.flowView() !== null);
    expect(F.setupShown()).toBe(true);
    same();
    const subj: F.SubjectDraft = {
      ...F.subjectDraft(),
      name: 'Spanish',
      target: 'daily',
      mins: 90,
      preset: 'weekdays',
      days: [1, 2, 3, 4, 5],
    };
    expect(F.saveArea('study', { subjects: [subj], gone: [] })).toBeNull();
    expect(F.setupShown()).toBe(true);
    same();
    F.savePicks(new Set(['stretch']), new Set());
    expect(F.setupShown()).toBe(true);
    F.finishHabits();
    // Your first week, then its Habits row opening Your habits again: still set-up.
    expect(F.flowView()).toBe('last');
    expect(F.setupShown()).toBe(true);
    F.openHabitsAgain();
    expect(F.setupShown()).toBe(true);
    same();
    F.finishHabits();
    F.finishFlow();
    expect(F.flowView()).toBeNull();
    expect(F.setupShown()).toBe(false);
  });
  it('Next saves each pick as a plain habit with nothing filled in, and goes to "Your habits"', async () => {
    await first({ ...NONE, habits: true });
    expect(F.savePicks(new Set(['read', 'meditate', 'stretch', 'water', 'steps']), new Set())).toBeNull();
    // In the order picked (set-up audit M14).
    expect(cfg().habits.map((h) => [h.label, h.start, h.t ?? null, h.goal ?? null, h.size ?? null])).toEqual([
      ['Read', 'read', null, null, null],
      ['Meditate', 'meditate', null, null, null],
      ['Stretch', 'stretch', null, null, null],
      ['Water', 'water', null, null, null],
      ['Steps', 'steps', null, null, null],
    ]);
    // Every day (they are daily, Tom's review, 28 Dec); the routines menus as before.
    expect(cfg().habits.every((h) => h.when === undefined)).toBe(true);
    expect(cfg().habits.map((h) => h.routine ?? null)).toEqual([null, 'meditate', 'stretch', null, null]);
    expect(F.habitsPage()).toBe('list');
  });
  it('Back and a pick taken off removes it; what was set up on one kept is kept', async () => {
    await first({ ...NONE, habits: true });
    F.savePicks(new Set(['steps', 'read']), new Set());
    const read = cfg().habits.find((h) => h.start === 'read') as Habit;
    A.saveHabit(read.k, { label: 'Read', t: 'tick', goal: null, start: 'read', size: 10 });
    F.habitsBack();
    expect(F.habitsPage()).toBe('pick');
    expect(F.savePicks(new Set(['read']), new Set())).toBeNull();
    expect(cfg().habits.map((h) => [h.label, h.size ?? null])).toEqual([['Read', 10]]);
  });
  it('an own habit taken off is removed', async () => {
    await first({ ...NONE, habits: true });
    A.saveHabit(null, { label: 'Journal', t: 'tick', goal: null });
    const k = cfg().habits[0]?.k ?? '';
    expect(F.savePicks(new Set(['read']), new Set([k]))).toBeNull();
    expect(cfg().habits.map((h) => h.label)).toEqual(['Journal', 'Read']);
    F.habitsBack();
    expect(F.savePicks(new Set(['read']), new Set())).toBeNull();
    expect(cfg().habits.map((h) => h.label)).toEqual(['Read']);
  });
  it('at the ceiling (re-review, 28 Dec): picks that make more than 50 are refused, and nothing is saved', async () => {
    await first({ ...NONE, habits: true });
    const all = new Set(STARTS);
    for (let i = 0; i < 51 - all.size; i++) A.saveHabit(null, { label: `Own ${i + 1}`, t: 'tick', goal: null });
    const own = new Set(cfg().habits.map((h) => h.k)),
      before = JSON.stringify(cfg().habits);
    expect(all.size + own.size).toBe(51);
    expect(F.savePicks(all, own)).toBe('50 habits is the most there’s room for.');
    expect(JSON.stringify(cfg().habits)).toBe(before);
    // One fewer own habit: all saved, and all kept by the plan's cleaner (as on a reload or a sync).
    const fewer = new Set([...own].slice(1));
    expect(F.savePicks(all, fewer)).toBeNull();
    expect(cfg().habits).toHaveLength(50);
    expect(cleanCfg(cfg()).habits).toHaveLength(50);
  });
  it('no limit (owner, 28 Dec): every start picked, with own habits too, is saved', async () => {
    await first({ ...NONE, habits: true });
    for (let i = 0; i < 6; i++) A.saveHabit(null, { label: `Own ${i + 1}`, t: 'tick', goal: null });
    const all = new Set(STARTS),
      own = new Set(cfg().habits.map((h) => h.k));
    expect(all.size + own.size).toBeGreaterThan(10);
    expect(F.savePicks(all, own)).toBeNull();
    expect(cfg().habits).toHaveLength(all.size + own.size);
  });
  it('Your first week’s Habits row: Change opens Your habits again, and Next or Back goes back (Tom’s review)', async () => {
    await first({ ...NONE, habits: true });
    F.savePicks(new Set(['steps', 'water']), new Set());
    expect(F.finishHabits()).toBeNull();
    const was = F.flowView();
    F.openHabitsAgain();
    expect([F.flowView(), F.habitsPage()]).toEqual(['habits', 'list']);
    expect(F.finishHabits()).toBeNull();
    expect(F.flowView()).toBe(was);
    expect(cfg().settings.track.habits).toBe(true);
    expect(cfg().habits.map((h) => h.label)).toEqual(['Steps', 'Water']);
    F.openHabitsAgain();
    F.habitsBack();
    expect(F.habitsPage()).toBe('pick');
    F.habitsBack();
    expect(F.flowView()).toBe(was);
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

describe('no note at a fourth new habit (Tom’s review, 28 Dec)', () => {
  it('its count and its note are gone', async () => {
    expect('fourthAt' in F).toBe(false);
    const hs = await import('../../src/app/lib/habitstarts.ts');
    for (const k of ['FOURTH_NOTE', 'newInMonth', 'addAsksFirst', 'TWO_MONTHS', 'CUES', 'cueOf', 'cueText'])
      expect(k in hs, k).toBe(false);
  });
});

describe('nothing pre-filled in the starter plan', () => {
  it('no step goal, no steps habit, the steps row off', () => {
    const c = defaultCfg();
    expect([c.habits, 'steps' in c.settings.show]).toEqual([[], false]);
  });
});

describe('a size in words', () => {
  it('an own tick’s longer size reads in hours and minutes', () => {
    expect(rowText({ k: 'h', label: 'Walk', size: 90 })).toBe('1 h 30 min · Every day');
  });
});

/* ---------- the sheet's answers ---------- */
describe('saving a sheet', () => {
  const ANS = {
    start: 'steps' as const,
    label: '',
    t: 'tick' as const,
    goal: '',
    size: null,
    kind: null,
    days: [],
    times: null,
  };
  it('one of your own with no way to log it chosen is asked for one (nothing assumed, 28 Dec)', () => {
    expect(formOf({ ...ANS, start: '', label: 'Journal', t: null }, undefined)).toBe('Choose how you log it');
    expect(formOf({ ...ANS, start: '', label: 'Journal', t: 'tick' }, undefined)).toMatchObject({ t: 'tick' });
  });
  it('no Note is saved, for a new habit or a changed one', () => {
    const old: Habit = { k: 'h', label: 'Steps', start: 'steps' };
    for (const h of [old, undefined]) expect('sub' in (formOf(ANS, h) as object)).toBe(false);
  });
  it('a daily start is every day, whatever was chosen before (Tom’s review, 28 Dec)', () => {
    for (const start of ['steps', 'water', 'stretch', 'meditate', 'read'] as const)
      for (const kind of [null, 'times', 'days'] as const)
        expect((formOf({ ...ANS, start, kind }, undefined) as { when?: unknown }).when, `${start} ${kind}`).toBe(
          undefined,
        );
  });
  it('Steps with a goal is counted; Water is a tick', () => {
    expect(formOf({ ...ANS, goal: '6000' }, undefined)).toMatchObject({ t: 'count', goal: 6000, start: 'steps' });
    expect(formOf({ ...ANS, start: 'water', goal: '8' }, undefined)).toMatchObject({ t: 'tick', goal: null });
  });
  it('one of your own or Yoga: no "How often" saves as not chosen, never as every day', () => {
    const own = { ...ANS, start: '' as const, label: 'Journal' };
    expect(formOf({ ...own, kind: null }, undefined)).toMatchObject({ when: { open: true } });
    expect((formOf({ ...own, kind: 'day' }, undefined) as { when?: unknown }).when).toBeUndefined();
    expect(formOf({ ...own, kind: 'times', times: null }, undefined)).toBe('Choose how many times a week');
    expect(formOf({ ...ANS, start: 'yoga', kind: null }, undefined)).toMatchObject({ when: { open: true } });
  });
});

describe('one Steps', () => {
  it('only the Steps habit is Steps: the old steps row is gone', () => {
    expect(NUM_SETTINGS as readonly string[]).not.toContain('steps');
    expect('steps' in defaultCfg().settings).toBe(false);
    expect('steps' in cleanCfg({ settings: { steps: 9000 } }).settings).toBe(false);
    expect('steps' in defaultAnswers()).toBe(false);
    expect(buildPlan(defaultAnswers()).habits).toEqual([]);
  });
});

/** Your day, asked first for Study or Habits (set-up audit C2): answered. */
function answerDay(): void {
  if (F.flowView() === 'planner')
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '07:00', bed: '22:30', works: false })).toBeNull();
}
describe('Habits ticked, then nothing picked', () => {
  it('Next switches Habits off and carries on', async () => {
    _setDocsForTest({});
    F._resetFlowForTest();
    await finishFirstRun(
      {
        first: 'Robin',
        last: '',
        handle: '',
        sex: 'female',
        born: '1996-03',
        areas: { exercise: false, diet: false, study: false, planner: false, habits: true },
        pic: null,
      },
      false,
    );
    answerDay();
    expect(F.savePicks(new Set(), new Set())).toBeNull();
    expect(cfg().settings.track.habits).toBe(false);
    expect(cfg().settings.setup?.habits).toBeUndefined();
    // Your day was set up first (set-up audit C2): Your first week, then Today.
    expect(F.flowView()).toBe('last');
    F.finishFlow();
    expect(F.flowView()).toBeNull();
  });
  it('habits switched off part-way: the pages don’t come back when switched on again', () => {
    useDocs({}, (c) => {
      c.settings.track.habits = true;
      c.settings.setup = { todo: [], planner: false, nudge: true, habits: true };
    });
    setTrack({ habits: false });
    expect(cfg().settings.setup?.habits).toBeUndefined();
  });
});

describe('a habit made while habits are off', () => {
  it('switches habits on, so it shows', () => {
    useDocs({}, (c) => {
      c.habits = [];
      c.settings.track.habits = false;
    });
    expect(A.saveHabit(null, { label: 'Single-leg stand', t: 'tick', goal: null })).toBe(true);
    expect(cfg().settings.track.habits).toBe(true);
  });
});

describe('a tick is for the day it is tapped on (Phone on charge went, Tom’s review, 28 Dec)', () => {
  const READ: Habit = { k: 'rd', label: 'Read', start: 'read', when: { times: 2 } };
  beforeEach(() => {
    vi.useFakeTimers();
    useDocs({}, (c) => {
      c.settings.start = addD(MON, -14);
      c.habits = [READ];
    });
  });
  afterEach(() => vi.useRealTimers());
  const TUE = addD(MON, 1);
  it('before midday too: that day, never last night', () => {
    vi.setSystemTime(new Date(`${TUE}T08:00:00`));
    A.tapHabit('rd', TUE);
    expect(readDay(TUE).hab?.rd).toBe(true);
    expect(readDay(MON).hab?.rd).toBeUndefined();
    A.tapHabit('rd', TUE);
    expect(readDay(TUE).hab?.rd).toBeFalsy();
  });
});

describe('Habits alone with nothing picked ends the first run', () => {
  // This phone's storage, for the slim first run's marker.
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  it('an area switched on later gets its set-up card, not the full-screen first run', async () => {
    _setDocsForTest({});
    F._resetFlowForTest();
    F.startQuick();
    await finishFirstRun(
      {
        first: 'Robin',
        last: '',
        handle: '',
        sex: 'female',
        born: '1996-03',
        areas: { exercise: false, diet: false, study: false, planner: false, habits: true },
        pic: null,
      },
      false,
    );
    answerDay();
    expect(F.savePicks(new Set(), new Set())).toBeNull();
    expect(cfg().settings.setup?.flow).toBeUndefined();
    expect(localStorage.getItem('plantracker:setupquick')).toBeNull();
    setTrack({ train: true });
    expect(F.inFlow()).toBe(false);
    F.finishFlow();
    expect(F.flowView()).toBeNull();
    expect(needsSetup('exercise')).toBe(true);
  });
  it('picks finished: the quick marker goes too', async () => {
    _setDocsForTest({});
    F._resetFlowForTest();
    F.startQuick();
    await finishFirstRun(
      {
        first: 'Robin',
        last: '',
        handle: '',
        sex: 'female',
        born: '1996-03',
        areas: { exercise: false, diet: false, study: false, planner: false, habits: true },
        pic: null,
      },
      false,
    );
    answerDay();
    F.savePicks(new Set(['read']), new Set());
    F.finishHabits();
    expect(localStorage.getItem('plantracker:setupquick')).toBeNull();
    expect(cfg().settings.setup?.flow).toBeUndefined();
  });
});

describe('never two Steps', () => {
  it('the Steps habit there already is the one a Steps start opens', () => {
    useDocs({}, (c) => {
      c.habits = [{ k: 'hs', label: 'Steps', start: 'steps' }];
    });
    expect(stepsKey()).toBe('hs');
    useDocs({}, (c) => void (c.habits = []));
    expect(stepsKey()).toBeUndefined();
  });
});

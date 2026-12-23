// Fewer, quieter messages (toast plan, 22 Dec; the owner answered "Recommended" to all three questions). A tap whose
// change is there on screen (a sheet's save, a new row) shows no message: a screen reader still hears the same words,
// read out from a hidden live region (say). A small change that a second tap on the same control reverses (the diet,
// Home or Gym version today, eating out, gym days, period started) gets no Undo bar either. Removals, coach cards and
// changes whose effect is somewhere else keep their message with Undo, and refusals and next-week notes keep theirs.
// Made-up plan and days only.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { dietNow } from '../../src/app/lib/diet.ts';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import * as ui from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { chooseSplit } from '../../src/shared/model/exerciseplan.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
// Named as what it does here: it is no React hook, only the fixtures' made-up plan put in place.
import { MON, useDocs as seedDocs } from '../fixtures.ts';

/** A Wednesday in the plan's second week: today, and the day on screen (a raise mid-week counts from next week). */
const TODAY = addD(MON, 9);
/** Next week's Monday, whose weekly gym block moves, and its Tuesday. */
const GYM = addD(MON, 14);
const TUE = addD(MON, 15);
const FORM = { label: 'Fixturehabit Walk', sub: '', t: 'tick' as const, goal: null };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  ui.closeToast();
});
afterEach(() => {
  ui.closeToast();
  vi.useRealTimers();
});
/** The plan with days `days`, today on screen, and nothing said or shown yet. */
function start(days: Record<string, Day> = {}, tweak?: (c: Cfg) => void): void {
  seedDocs(days, tweak);
  ui.setUi({ date: TODAY, sheet: null });
  ui.closeToast();
  ui.say('-');
}
/** No message on screen, and `words` read out. */
function saidOnly(words: string | RegExp): void {
  expect(ui.toastMsg).toBe('');
  expect(ui.toastUndo).toBeNull();
  if (typeof words === 'string') expect(ui.saidMsg).toBe(words);
  else expect(ui.saidMsg).toMatch(words);
}

describe('group b: what is there on screen is the confirmation', () => {
  it('a habit added from its sheet', () => {
    start();
    expect(A.saveHabit(null, FORM)).toBe(true);
    saidOnly('Habit added');
    expect(cfg().habits.some((h) => h.label === FORM.label)).toBe(true);
  });
  it('something added to the day, and to every week', () => {
    start();
    expect(A.addItem({ label: 'Fixture call', s: '13:00', e: '13:30', kind: 'note', mins: null, weekly: false })).toBe(
      true,
    );
    saidOnly('Added');
    start();
    expect(A.addItem({ label: 'Fixture call', s: '13:00', e: '13:30', kind: 'note', mins: null, weekly: true })).toBe(
      true,
    );
    saidOnly('Added');
  });
  it('a weekly block saved', () => {
    start();
    expect(A.saveBlock(1, 'a', { label: 'Wake up', s: '07:15', e: '', kind: 'routine' })).toBe(true);
    saidOnly('Saved');
  });
  it('a weekly target with nothing to wait for, a quick food, photos, and study time', () => {
    start();
    expect(A.setWeeklyTarget('lifts', cfg().settings.lifts - 1)).toBe(true);
    saidOnly('Saved');
    start();
    A.quickFood('Protein +20 g', 80, 20);
    saidOnly('Added 20 g protein');
    start();
    A.logPhotos();
    saidOnly('Photos logged');
  });
  it('a workout moved to another day: its row says so, with its own Undo', () => {
    start();
    const r = A.moveWorkout({ from: GYM, id: 'g', to: TUE, mode: 'week', today: TODAY });
    expect(r.ok).toBe(true);
    saidOnly('Moved to Tuesday');
  });
});

describe('the Q3 list: a second tap on the same control puts it back, so no Undo bar', () => {
  /** Push, pull, legs on Monday, Wednesday and Friday, so there are gym days to change. */
  const split = (c: Cfg): void => {
    const r = chooseSplit(c, { id: 'ppl3', weekdays: [1, 3, 5], level: 'some' }, MON);
    if (!r.ok) throw new Error(r.problem);
    Object.assign(c, r.cfg);
  };
  const Q3: [string, () => void][] = [
    ['the diet', () => A.setDietType('vegetarian')],
    ['Home version today', () => void A.homeToday(true, [])],
    ['eating out', () => A.eatingOut(TODAY, 'lunch', true)],
    ['gym days', () => void A.setGymDays([2, 4, 6])],
    ['period started', () => void A.periodStarted(TODAY)],
  ];
  for (const [what, tap] of Q3)
    it(what, () => {
      start({ [TODAY]: { gym: { choice: 'lowerA' } } }, split);
      tap();
      expect(ui.toastMsg).toBe('');
      expect(ui.toastUndo).toBeNull();
    });
  it('each still makes its change', () => {
    start({ [TODAY]: { gym: { choice: 'lowerA' } } });
    A.setDietType('vegetarian');
    A.eatingOut(TODAY, 'lunch', true);
    A.periodStarted(TODAY);
    expect(readDay(TODAY).period).toBe(true);
    expect(dietNow(cfg())).toBe('vegetarian');
    // The words are still read out for the one that has no switch or radio of its own.
    expect(ui.saidMsg).toMatch(/^Period started on /);
  });
});

describe('group a: hard to make again by hand, so the message keeps its Undo', () => {
  it('a habit removed', () => {
    start();
    A.saveHabit(null, FORM);
    const k = cfg().habits.find((h) => h.label === FORM.label)?.k ?? '';
    A.removeHabit(k);
    expect(ui.toastMsg).toBe(`Removed ${FORM.label}`);
    expect(ui.toastUndo).not.toBeNull();
    ui.runUndo();
    expect(cfg().habits.some((h) => h.k === k)).toBe(true);
    // The thing is back: no message, the words read out.
    saidOnly('Put back');
  });
  it('a weekly block deleted, and a weigh-in cleared', () => {
    start({ [TODAY]: { w: 70 } });
    A.deleteBlock(1, 'a');
    expect(ui.toastMsg).toBe('Deleted');
    expect(ui.toastUndo).not.toBeNull();
    A.clearWeighIn(TODAY);
    expect(ui.toastMsg).toBe('Weigh-in cleared');
    expect(ui.toastUndo).not.toBeNull();
  });
  it('a workout changed after sets were logged', () => {
    start({ [TODAY]: { gym: { choice: 'lowerA', sets: { 0: [{ w: 40, r: 8 }] } } } });
    A.train('none');
    expect(ui.toastMsg).toBe('Not training today');
    expect(ui.toastUndo).not.toBeNull();
  });
  it('the five long lines, shortened in their own words', () => {
    start();
    A.saveHabit(null, FORM);
    const k = cfg().habits.find((h) => h.label === FORM.label)?.k ?? '';
    A.pauseHabit(k);
    expect(ui.toastMsg).toBe(`${FORM.label} paused`);
    expect(ui.toastUndo).not.toBeNull();
    A.hideSetupNudge();
    expect(ui.toastMsg).toBe('Hidden');
    expect(ui.toastUndo).not.toBeNull();
  });
});

describe('review, 22 Dec: changes a second tap or the row cannot put back keep their Undo', () => {
  it('a workout moved every week: the weekly plan changes, so the message keeps Undo', () => {
    start();
    const r = A.moveWorkout({ from: GYM, id: 'g', to: TUE, mode: 'every', today: TODAY });
    expect(r.ok).toBe(true);
    expect(ui.toastMsg).toBe('Moved to every Tuesday');
    expect(ui.toastUndo).not.toBeNull();
    ui.runUndo();
    expect(cfg().schedule[1]?.some((b) => b.id === 'g')).toBe(true);
  });
  it('a study block moved every week keeps Undo too; once only, it is read out', () => {
    start();
    expect(A.moveStudyBlock({ from: GYM, id: 's', to: TUE }, 'every')).toBe(true);
    expect(ui.toastMsg).toBe('Moved to every Tuesday');
    expect(ui.toastUndo).not.toBeNull();
    start();
    expect(A.moveStudyBlock({ from: GYM, id: 's', to: TUE }, 'week')).toBe(true);
    saidOnly('Moved to Tuesday');
  });
  it('Home version today on a day with swaps: they go with it, so Undo brings them back', () => {
    start({ [TODAY]: { gym: { choice: 'lowerA', swap: { squat: 'legpress' } } } });
    A.homeToday(true, []);
    expect(ui.toastMsg).toBe('Home version today');
    expect(ui.toastUndo).not.toBeNull();
    ui.runUndo();
    expect(readDay(TODAY).gym?.swap).toEqual({ squat: 'legpress' });
    expect(readDay(TODAY).gym?.home).toBeUndefined();
  });
  it('a workout day added with a raise that counts from next week keeps Undo for both', () => {
    // Four workouts and the class on five days: no day spare, so a fifth workout is offered.
    start({}, (c) => {
      c.settings.lifts = 4;
    });
    expect(A.addWorkoutDay({ weekday: 2, s: '18:00' }, 5)).toBe(true);
    expect(ui.toastMsg).toBe('From next week: five workouts a week.');
    expect(ui.toastUndo).not.toBeNull();
    expect(ui.saidMsg).toBe('Workout day added');
    ui.runUndo();
    expect(cfg().settings.lifts).toBe(4);
    expect(cfg().schedule[2]?.some((b) => b.kind === 'gym')).toBe(false);
  });
  it('a change read out closes an older message with Undo, whose Undo might now refuse', () => {
    start();
    A.deleteBlock(1, 'a');
    expect(ui.toastUndo).not.toBeNull();
    A.saveHabit(null, FORM);
    expect(ui.toastMsg).toBe('');
    expect(ui.toastUndo).toBeNull();
  });
});

describe('group c: what the screen does not show stays a message', () => {
  it('a weekly target raised mid-week counts from next week', () => {
    start();
    A.setNumSetting('lifts', String(cfg().settings.lifts + 1));
    expect(ui.toastMsg).toMatch(/^From next week: /);
  });
  it('a weekly target raised in the week editor says its next-week part, with Undo (a planned change)', () => {
    start();
    const was = cfg().settings.lifts;
    expect(A.setWeeklyTarget('lifts', was + 1)).toBe(true);
    expect(ui.toastMsg).toBe('From next week: four workouts a week.');
    expect(ui.toastUndo).not.toBeNull();
    ui.runUndo();
    expect(cfg().settings.lifts).toBe(was);
  });
  it('a workout moved onto a rest day says that day trains now, and the move itself is read out', () => {
    start({ [TUE]: { gym: { choice: 'none' } } });
    const r = A.moveWorkout({ from: GYM, id: 'g', to: TUE, mode: 'week', today: TODAY });
    expect(r.ok && r.kind !== 'every' && r.restCleared).toBe(true);
    expect(ui.toastMsg).toBe('Tuesday is a workout day now');
    expect(ui.toastUndo).toBeNull();
    expect(ui.saidMsg).toBe('Moved to Tuesday');
  });
  it('an Undo refused says why', () => {
    start();
    A.saveHabit(null, FORM);
    const k = cfg().habits.find((h) => h.label === FORM.label)?.k ?? '';
    A.removeHabit(k);
    // A change that says nothing (a target typed in), so the message stays up.
    A.setNumSetting('kcal', String(cfg().settings.kcal + 100));
    ui.runUndo();
    expect(ui.toastMsg).toBe("It has changed since, so it wasn't put back");
  });
});

describe('confirmations of what is on screen cannot creep back as messages', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
    });
  const src = files('src/app').map((p) => [p, readFileSync(p, 'utf8')] as const);
  it("no toast('Saved'), toast('Added') or a sheet's finish(…, 'Saved') shows a message", () => {
    for (const [p, s] of src) {
      expect(s, p).not.toMatch(/\btoast\(\s*'(Saved|Added|Habit added|Habit saved|Totals saved|Photos logged)'/);
      expect(s, p).not.toMatch(/\btoast\(\s*`Period started/);
      expect(s, p).not.toMatch(/\btoast\(\s*`Diet: /);
    }
  });
});

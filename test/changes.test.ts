// The data changes behind every tap, tested without a screen: each takes the day it changes.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as body from '../src/app/lib/changes/body.ts';
import * as day from '../src/app/lib/changes/day.ts';
import * as files from '../src/app/lib/changes/files.ts';
import * as gym from '../src/app/lib/changes/gym.ts';
import * as meals from '../src/app/lib/changes/meals.ts';
import * as plan from '../src/app/lib/changes/plan.ts';
import { allDocs, body as bodyLog, cfg, readDay } from '../src/app/lib/docs.ts';
import { pendingNames } from '../src/app/lib/journal.ts';
import { MON, useDocs } from './fixtures.ts';

const TUE = '2026-11-17';
beforeEach(() => useDocs());

describe('a day', () => {
  it('ticks a schedule block with its minutes and kind, and unticks it', () => {
    expect(day.tick(MON, 's')).toBe(true);
    expect(readDay(MON).t?.s).toEqual({ m: 90, k: 'study', l: 'Study' });
    expect(day.tick(MON, 's')).toBe(false);
    expect(readDay(MON).t?.s).toBeUndefined();
    expect(day.tick(MON, 'nope')).toBeNull();
  });
  it('queues the changed month to be saved', () => {
    day.tick(MON, 'a');
    expect(pendingNames()).toContain('m-2026-11');
  });
  it('moves study to another day, and moving it back removes the copy', () => {
    expect(day.moveStudy(MON, 's', TUE)).toMatch(/^Moved to /);
    expect(readDay(MON).skip?.s).toEqual({ to: TUE });
    expect(readDay(TUE).extra?.[0]).toMatchObject({ label: 'Study', mins: 90, kind: 'study', from: MON, src: 's' });
    day.unskip(MON, 's');
    expect(readDay(MON).skip?.s).toBeUndefined();
    expect(readDay(TUE).extra).toEqual([]);
  });
  it('refuses an unnamed item, and study with no time', () => {
    expect(day.addItem(MON, { label: ' ', s: '', e: '', kind: 'routine', mins: null, weekly: false })).toEqual({
      ok: false,
      problem: 'Give it a name',
    });
    expect(day.addItem(MON, { label: 'Read', s: '', e: '', kind: 'study', mins: null, weekly: false }).ok).toBe(false);
  });
  it('adds to this day only, or to the weekly schedule', () => {
    day.addItem(MON, { label: 'Call', s: '12:00', e: '12:30', kind: 'routine', mins: null, weekly: false });
    expect(readDay(MON).extra?.[0]).toMatchObject({ label: 'Call', mins: 30 });
    day.addItem(MON, { label: 'Swim', s: '', e: '', kind: 'routine', mins: 45, weekly: true });
    expect(cfg().schedule[1]?.at(-1)).toMatchObject({ label: 'Swim', m: 45 });
  });
  it('treats a weight outside 20 to 300 kg as a typing mistake', () => {
    day.setWeight(MON, 58.44);
    expect(readDay(MON).w).toBe(58.4);
    day.setWeight(MON, 584);
    expect(readDay(MON).w).toBeUndefined();
  });
});

describe('meals', () => {
  it('ticks the planned meal with its numbers', () => {
    expect(meals.toggleMeal(MON, 'breakfast')).toBe(true);
    expect(readDay(MON).meals?.breakfast).toMatchObject({ id: 'b1', kcal: 300, p: 20, done: true });
    expect(meals.toggleMeal(MON, 'breakfast')).toBe(false);
  });
  it('keeps a meal ticked when a different option is picked', () => {
    meals.toggleMeal(MON, 'breakfast');
    meals.pickMeal(MON, 'breakfast', 'b2');
    expect(readDay(MON).meals?.breakfast).toMatchObject({ id: 'b2', done: true });
  });
  it('logs something else eaten, and can keep it as a new option', () => {
    const before = cfg().meals.lunch.length;
    expect(
      meals.saveAte(MON, 'lunch', { n: 'Ramen', kcal: 600, p: 25, c: null, f: null, fi: null, keep: true }).ok,
    ).toBe(true);
    expect(readDay(MON).meals?.lunch).toMatchObject({ n: 'Ramen', own: true });
    expect(cfg().meals.lunch).toHaveLength(before + 1);
    expect(meals.saveAte(MON, 'lunch', { n: '', kcal: 1, p: 1, c: null, f: null, fi: null, keep: false }).ok).toBe(
      false,
    );
  });
  it('needs calories or protein for MyFitnessPal totals', () => {
    expect(meals.saveMfp(MON, { kcal: null, p: null, c: 100, f: null, fi: null }).ok).toBe(false);
    expect(meals.saveMfp(MON, { kcal: 1800, p: null, c: null, f: null, fi: null }).ok).toBe(true);
  });
});

describe('gym', () => {
  it('keeps the sets already logged when the same workout is chosen again', () => {
    gym.train(MON, 'lowerA');
    gym.typeSet(MON, 'hipthrust', 0, 'w', 40);
    gym.train(MON, 'lowerA');
    expect(readDay(MON).gym?.sets?.hipthrust?.[0]?.w).toBe(40);
    gym.train(MON, 'upper');
    expect(readDay(MON).gym?.sets).toEqual({});
  });
  it('fills a new weight into the later sets that are not done yet', () => {
    gym.train(MON, 'lowerA');
    gym.toggleSet(MON, 'hipthrust', 2, 8, 40);
    gym.typeSet(MON, 'hipthrust', 0, 'w', 42.5);
    // The done third set keeps the weight it was done at.
    expect(readDay(MON).gym?.sets?.hipthrust?.map((s) => s.w)).toEqual([42.5, 42.5, 40]);
    // Cleared, the sets that followed it clear too; a set given its own weight keeps it.
    gym.typeSet(MON, 'hipthrust', 0, 'w', null);
    expect(readDay(MON).gym?.sets?.hipthrust?.map((s) => s.w)).toEqual([null, null, 40]);
    gym.toggleSet(MON, 'hipthrust', 2, 8, 40); // set 3 undone: still to do, with its own 40 kg
    gym.typeSet(MON, 'hipthrust', 1, 'w', 45);
    gym.typeSet(MON, 'hipthrust', 0, 'w', 50);
    expect(readDay(MON).gym?.sets?.hipthrust?.map((s) => s.w)).toEqual([50, 45, 40]);
  });
  it('carries a finished set forward: its weight and reps go into the next set not yet filled in', () => {
    gym.train(MON, 'lowerA');
    gym.toggleSet(MON, 'hipthrust', 0, 10, 42.5);
    expect(readDay(MON).gym?.sets?.hipthrust?.[1]).toEqual({ w: 42.5, pr: 10 });
    // A set with its own numbers keeps them.
    gym.typeSet(MON, 'hipthrust', 2, 'r', 6);
    gym.typeSet(MON, 'hipthrust', 2, 'w', 45);
    gym.toggleSet(MON, 'hipthrust', 1, 9, 42.5);
    expect(readDay(MON).gym?.sets?.hipthrust?.[2]).toEqual({ w: 45, pr: 6, t: 1 });
    // Never past the last set, and never into a set already done.
    gym.toggleSet(MON, 'hipthrust', 2, 6, 45);
    expect(readDay(MON).gym?.sets?.hipthrust).toHaveLength(3);
    gym.toggleSet(MON, 'hipthrust', 0, 10, 42.5); // undone
    gym.toggleSet(MON, 'hipthrust', 0, 12, 50); // done again: set 2 is done, so it is left alone
    expect(readDay(MON).gym?.sets?.hipthrust?.[1]).toEqual({ w: 42.5, r: 9 });
  });
  it("puts last time's set into a set with one tap, but never changes a set already done", () => {
    gym.train(MON, 'lowerA');
    gym.fillSet(MON, 'hipthrust', 1, 40, 9);
    expect(readDay(MON).gym?.sets?.hipthrust?.[1]).toEqual({ w: 40, pr: 9, t: 1 });
    gym.toggleSet(MON, 'hipthrust', 1, 9, 40);
    gym.fillSet(MON, 'hipthrust', 1, 30, 12);
    expect(readDay(MON).gym?.sets?.hipthrust?.[1]).toEqual({ w: 40, r: 9, t: 1 });
    // Nothing to fill on a day with no workout chosen.
    gym.train(MON, '');
    gym.fillSet(MON, 'hipthrust', 0, 40, 9);
    expect(readDay(MON).gym).toBeUndefined();
  });
  it('needs reps before a set is done, then says how long to rest', () => {
    gym.train(MON, 'lowerA');
    expect(gym.toggleSet(MON, 'hipthrust', 0, null, 40)).toEqual({ ok: false, problem: 'Enter the reps first' });
    expect(gym.toggleSet(MON, 'hipthrust', 0, 10, 40)).toEqual({ ok: true, done: true, rest: 150 });
    expect(gym.toggleSet(MON, 'hipthrust', 0, 10, 40)).toEqual({ ok: true, done: false, rest: null });
  });
  it('gives no rest timer after the last set of the last exercise', () => {
    gym.train(MON, 'lowerA');
    const last = cfg().workouts.lowerA?.items.at(-1);
    if (!last) throw new Error('no exercises');
    for (let i = 0; i < last.sets - 1; i++) gym.toggleSet(MON, last.id, i, 12, 10);
    expect(gym.toggleSet(MON, last.id, last.sets - 1, 12, 10)).toMatchObject({ done: true, rest: null });
  });
  it('marks the session done and back', () => {
    expect(gym.toggleGymDone(MON)).toBeNull();
    gym.train(MON, 'upper');
    expect(gym.toggleGymDone(MON)).toBe(true);
    expect(gym.toggleGymDone(MON)).toBe(false);
  });
});

describe('body log', () => {
  it('keeps one set of measurements per day, in date order', () => {
    body.addMeasure(TUE, 70, 95);
    body.addMeasure(MON, 71, null);
    body.addMeasure(TUE, 69, 94);
    expect(bodyLog().meas).toEqual([
      { d: MON, waist: 71, hips: null },
      { d: TUE, waist: 69, hips: 94 },
    ]);
    expect(body.addMeasure(MON, null, null).ok).toBe(false);
  });
  it('needs at least one blood result', () => {
    expect(body.addBlood(MON, { f: null, h: null, b: null, v: null, n: ' ' }).ok).toBe(false);
    expect(body.addBlood(MON, { f: 40, h: null, b: null, v: null, n: '' }).ok).toBe(true);
  });
});

describe('the plan', () => {
  it('ignores a target that is not a number of 0 or more', () => {
    plan.setNumSetting('kcal', '-5');
    plan.setNumSetting('protein', 'abc');
    expect(cfg().settings).toMatchObject({ kcal: 2000, protein: 100 });
    plan.setNumSetting('kcal', '1850');
    expect(cfg().settings.kcal).toBe(1850);
  });
  it('saves the exam and the plan dates once, and not at all when nothing changed (F review r1a #7)', () => {
    // With the clock at 0, each save moves the plan's stamp on by exactly one, so the stamp counts the saves.
    vi.useFakeTimers({ now: 0 });
    try {
      const t0 = allDocs().cfg?.t ?? 0,
        saves = (): number => (allDocs().cfg?.t ?? 0) - t0,
        s = cfg().settings;
      plan.saveExam(s.examName, s.exam);
      plan.savePlan(s.start, s.weeks);
      expect(saves()).toBe(0);
      plan.saveExam('Finals', '2027-01-20');
      expect(saves()).toBe(1);
      expect(cfg().settings).toMatchObject({ examName: 'Finals', exam: '2027-01-20' });
      plan.savePlan(s.start, 12);
      expect(saves()).toBe(2);
      expect(cfg().settings.weeks).toBe(12);
    } finally {
      vi.useRealTimers();
    }
  });
  it('ignores a target above the most the validator keeps (F review r1b #3)', () => {
    plan.setNumSetting('protein', '5000');
    plan.setNumSetting('lifts', '15');
    expect(cfg().settings).toMatchObject({ protein: 100, lifts: 3 });
    plan.setNumSetting('protein', '1000');
    expect(cfg().settings.protein).toBe(1000);
  });
  it('lets the exam date be cleared but not the start date', () => {
    plan.setDateSetting('exam', '2027-01-20');
    plan.setDateSetting('exam', '');
    plan.setDateSetting('start', 'not a date');
    expect(cfg().settings).toMatchObject({ exam: '', start: MON });
  });
  it('keeps an exercise sensible when edited', () => {
    plan.saveExercise('upper', 0, { n: '', sets: 50, lo: 12, hi: 8, w: 30, step: 2.5, blk: '2', cue: 'x'.repeat(500) });
    const e = cfg().workouts.upper?.items[0];
    expect(e).toMatchObject({ n: 'Lat pulldown', sets: 20, lo: 12, hi: 12, w: 30, blk: [2] });
    expect(e?.cue).toHaveLength(240);
  });
  it('copies a weekday with new ids', () => {
    plan.copySchedule(1, 2);
    const mon = cfg().schedule[1] ?? [],
      tue = cfg().schedule[2] ?? [];
    expect(tue.map((b) => b.label)).toEqual(mon.map((b) => b.label));
    expect(tue.some((b) => mon.some((m) => m.id === b.id))).toBe(false);
  });
});

describe('files', () => {
  it('refuses anything that is not a Slancio file, or is too large', () => {
    for (const t of [
      '',
      'nope',
      '{"app":"other","docs":{}}',
      '{"app":"plan-tracker","docs":{}}',
      ' '.repeat(files.MAX_FILE + 1),
    ])
      expect(files.restoreFrom(t).ok).toBe(false);
  });
  it('exports a profile with the plan only, and loading it keeps the logged days', () => {
    day.tick(MON, 'a');
    const prof = JSON.parse(files.profileText('2026-11-21')) as { kind: string; docs: Record<string, unknown> };
    expect(prof.kind).toBe('setup');
    expect(Object.keys(prof.docs)).toEqual(['cfg']);
    expect(files.restoreFrom(JSON.stringify(prof))).toEqual({ ok: true, kind: 'setup' });
    expect(readDay(MON).t?.a).toBeTruthy();
  });
  it('restores a full backup, replacing everything', () => {
    day.tick(MON, 'a');
    const backup = files.backupText('2026-11-21');
    day.tick(MON, 'a');
    day.tick(TUE, 'nope');
    expect(files.restoreFrom(backup)).toEqual({ ok: true, kind: 'backup' });
    expect(readDay(MON).t?.a).toBeTruthy();
    expect(Object.keys(allDocs())).toEqual(expect.arrayContaining(['cfg', 'body', 'm-2026-11']));
  });
});

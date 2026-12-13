// Phase I integration: what the app keeps (validate.ts), the store's whole-day and whole-plan writers, the app's own
// plan changes writing dated versions, and a moved workout counting as the day's workout (the integration gate).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { allDocs, cfg, putDay, putPlan, readDay } from '../../src/app/lib/docs.ts';
import { addHabit, setNumSetting, setTrack, toggleShow } from '../../src/app/lib/changes/plan.ts';
import { tick } from '../../src/app/lib/changes/day.ts';
import * as A from '../../src/app/lib/actions.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { commit } from '../../src/app/lib/changes/dated.ts';
import { dayCounts, nowItem, weekStats } from '../../src/app/lib/plan.ts';
import { stillOpen, timeline } from '../../src/app/lib/today.ts';
import { historyOf } from '../../src/app/lib/history.ts';
import { moveWorkout } from '../../src/app/lib/weekplan.ts';
import { proteinWeek } from '../../src/app/lib/eat.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { cleanCfg, cleanDay, cleanDoc } from '../../src/shared/model/validate.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const TODAY = addD(MON, 9); // Wednesday of the plan's second week
const LAST_MON = MON,
  THIS_MON = addD(MON, 7);
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
});
afterEach(() => vi.useRealTimers());

describe('what the app keeps when a plan or a day loads (validate.ts, shared with the Worker)', () => {
  it('keeps the dated history, the meal preferences for ideas, a meal’s allergens and a confirmed "none"', () => {
    const c = defaultCfg() as Cfg & { history?: unknown };
    c.history = { v: 1, changes: [{ on: MON, before: { settings: { lifts: 2 } } }] };
    (c.settings.mealPrefs as { ideas?: unknown }).ideas = {
      v: 1,
      quickWeekdays: true,
      protein: false,
      breakfast: 'sweet',
      pins: [{ slot: 'lunch', id: 'l2', days: [1, 9] }],
    };
    c.meals.lunch[0] = { ...c.meals.lunch[0], allergens: ['milk', 'bogus'], none: true } as never;
    c.meals.lunch[1] = { ...c.meals.lunch[1], none: 'yes' } as never;
    const out = cleanCfg(JSON.parse(JSON.stringify(c))) as Cfg & { history?: unknown };
    expect(out.history).toEqual({ v: 1, changes: [{ on: MON, before: { settings: { lifts: 2 } } }] });
    expect((out.settings.mealPrefs as { ideas?: unknown }).ideas).toEqual({
      v: 1,
      quickWeekdays: true,
      protein: false,
      breakfast: 'sweet',
      pins: [{ slot: 'lunch', id: 'l2', days: [1] }],
    });
    expect(out.meals.lunch[0]).toMatchObject({ allergens: ['milk'], none: true });
    expect(out.meals.lunch[1]?.none).toBeUndefined();
  });
  it('drops junk history and keeps old plans exactly as they were', () => {
    const junk = cleanCfg({ ...defaultCfg(), history: { v: 1, changes: 'x' } }) as Cfg & { history?: unknown };
    expect('history' in junk).toBe(false);
    const plain = cleanCfg(defaultCfg());
    expect(plain).toEqual(cleanCfg(JSON.parse(JSON.stringify(plain))));
    expect('history' in plain).toBe(false);
    expect('ideas' in plain.settings.mealPrefs).toBe(false);
  });
  it('keeps a skip the plan made (one of two words only)', () => {
    expect(
      cleanDay({ skip: { g: { to: '', plan: 'next' }, h: { to: '', plan: 'aside' }, k: { to: '', plan: 'x' } } }).skip,
    ).toEqual({
      g: { to: '', plan: 'next' },
      h: { to: '', plan: 'aside' },
      k: { to: '' },
    });
  });
  it('keeps the history through a saved document too (the Worker’s check)', () => {
    const c = { ...defaultCfg(), history: { v: 1, changes: [{ on: MON, before: { habits: [] } }] } };
    expect((cleanDoc('cfg', { t: 5, data: c }).data as Cfg & { history?: unknown }).history).toEqual(c.history);
  });
});

describe('the store’s whole-day and whole-plan writers', () => {
  it('puts a day in place or removes its record, and puts a plan in place with its timestamp moving on', () => {
    useDocs({ [MON]: { brisk: 10 } });
    const t0 = allDocs().cfg?.t ?? 0;
    putDay(MON, null);
    expect(readDay(MON)).toEqual({});
    putDay(addD(MON, 1), { brisk: 5 });
    expect(readDay(addD(MON, 1))).toEqual({ brisk: 5 });
    const c = structuredClone(cfg());
    c.settings.lifts = 5;
    putPlan(c);
    expect(cfg().settings.lifts).toBe(5);
    expect(allDocs().cfg?.t ?? 0).toBeGreaterThan(t0);
  });
});

describe('the app’s own plan changes apply from today', () => {
  const snap = (): string =>
    JSON.stringify(Array.from({ length: 9 }, (_, i) => addD(MON, i)).map((d) => [dayCounts(d), timeline(d).length]));
  it('deleting a block from every Monday leaves last Monday as it was', () => {
    useDocs({ [LAST_MON]: { t: { s: { m: 90, k: 'study', l: 'Study' } } } });
    const was = snap();
    // Through the action, as the app does it (weekplan.ts setWeekday).
    A.deleteBlock(1, 's');
    expect(snap()).toBe(was);
    expect(timeline(addD(THIS_MON, 7)).some((x) => x.k === 'block' && x.b.id === 's')).toBe(false);
    expect(historyOf(cfg())?.changes.at(-1)?.on).toBe(TODAY);
  });
  it('a target, a switch, a row shown, a habit or a block added every week: past days and weeks keep theirs', () => {
    useDocs({ [LAST_MON]: { gym: { choice: 'upper', done: true }, hab: { steps: true } } });
    const was = snap(),
      lifts = weekStats(LAST_MON).liftTarget,
      protein = proteinWeek(LAST_MON, TODAY).target;
    setNumSetting('lifts', '6');
    setNumSetting('protein', '160');
    setTrack({ habits: false });
    toggleShow('brisk');
    addHabit({ label: 'Read', sub: '', t: 'tick', goal: null });
    setUi({ date: TODAY });
    A.addItem({ label: 'Yoga', s: '07:30', e: '08:00', kind: 'routine', mins: null, weekly: true });
    expect(snap()).toBe(was);
    expect(weekStats(LAST_MON).liftTarget).toBe(lifts);
    expect(proteinWeek(LAST_MON, TODAY).target).toBe(protein);
    // One dated version for the day, with each part as it was before.
    expect(historyOf(cfg())?.changes).toHaveLength(1);
    expect(timeline(TODAY).some((x) => x.k === 'block' && x.b.label === 'Yoga')).toBe(true);
    expect(timeline(addD(TODAY, -2)).some((x) => x.k === 'block' && x.b.label === 'Yoga')).toBe(false);
  });
  it('a past day’s own blocks can still be ticked after the plan has changed', () => {
    useDocs();
    A.deleteBlock(1, 's');
    expect(tick(LAST_MON, 's')).toBe(true);
    expect(readDay(LAST_MON).t?.s?.l).toBe('Study');
  });
});

describe('a moved workout is the day’s workout (the integration gate)', () => {
  const FRI = addD(TODAY, 2);
  const move = (days: Record<string, Day> = {}) => {
    useDocs(days, (c) => {
      c.schedule[3] = [{ id: 'wg', s: '18:00', e: '19:00', label: 'Gym session', kind: 'gym' }];
      c.schedule[5] = (c.schedule[5] ?? []).filter((b) => b.kind !== 'gym');
    });
    const r = moveWorkout(cfg(), readDay, { from: TODAY, id: 'wg', to: FRI, mode: 'week', today: TODAY });
    if (!r.ok) throw new Error(r.problem);
    commit(r);
  };
  it('counts on its new day, not as a tick of its own, and is done when the day’s workout is finished', () => {
    move();
    expect(dayCounts(FRI).train).toEqual({ done: 0, total: 1 });
    expect(dayCounts(TODAY).train).toEqual({ done: 0, total: 0 });
    const row = () => timeline(FRI).find((x) => x.k === 'extra' && x.x.kind === 'gym');
    expect(row()).toMatchObject({ done: false });
    putDay(FRI, { ...readDay(FRI), gym: { choice: 'upper', done: true } });
    expect(row()).toMatchObject({ done: true });
    expect(dayCounts(FRI).train).toEqual({ done: 1, total: 1 });
  });
  it('is what is on now, and still open until it is settled', () => {
    move();
    expect(nowItem(FRI, '18:15')).toMatchObject({ kind: 'extra', blockKind: 'gym', current: true });
    expect(stillOpen(FRI, '20:00').map((x) => x.blockKind)).toContain('gym');
    putDay(FRI, { ...readDay(FRI), gym: { choice: 'none' } });
    expect(nowItem(FRI, '18:15')?.blockKind).not.toBe('gym');
    expect(stillOpen(FRI, '20:00').map((x) => x.blockKind)).not.toContain('gym');
  });
});

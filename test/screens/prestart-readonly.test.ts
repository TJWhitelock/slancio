// Days before the plan's start date are read-only (Tom, 30 Dec). Today shows the day's plan to read, with one line
// saying when the plan starts: no ticks, no starting anything, no logging, no Move, Skip or Add a time, no add button
// and no swipes. The actions refuse such a day too, as they refuse a day saved as it was, and so do the tabs that act on
// it (Exercise, Nutrition, Study, This day). From the start date on nothing changes, and moving the start earlier makes
// the days it takes in normal again. Made-up data only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { beforeStart, dayLocked, lastNightOf, startsLine } from '../../src/app/lib/dated.ts';
import { cfg, putPlan, readDay } from '../../src/app/lib/docs.ts';
import { running } from '../../src/app/lib/study.ts';
import { setUi, toastMsg } from '../../src/app/lib/ui.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const PREMON = addD(MON, 28); // Mon 14 Dec: before the start, gone by
const TODAY = addD(MON, 30); // Wed 16 Dec: before the start
const START = addD(MON, 35); // Mon 21 Dec
const NINE = { s: '09:00', e: '17:30' };
const REFUSED = "Your plan starts Mon 21 Dec: days before it can't be changed";

type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
beforeAll(async () => {
  const load = async (file: string, name: string): Promise<void> => {
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
    )) as Record<string, Screen>;
    S[name] = m[name] as Screen;
  };
  await load('views/Today.tsx', 'Today');
  await load('views/Food.tsx', 'Food');
  await load('views/Study.tsx', 'Study');
  await load('views/train/Home.tsx', 'Train');
  await load('views/PlanWeek.tsx', 'PlanWeekPage');
  await load('components/sheets/day.tsx', 'DaySheet');
});
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(S[name] as Screen, props));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
});
afterEach(() => vi.useRealTimers());

/** The fixture's plan, starting on START, with a ticked habit and a counted one every day. */
function usePlan(tweak: (c: Cfg) => void = () => {}): void {
  useDocs({}, (c) => {
    c.settings.start = START;
    c.habits = [
      { k: 'hread', label: 'Read' },
      { k: 'hwater', label: 'Glasses of water', t: 'count', goal: 6 },
    ];
    tweak(c);
  });
  setUi({ date: PREMON, tab: 'today', sheet: null });
}

describe('which days', () => {
  it('a day before the start date; never the start date or a day after it', () => {
    usePlan();
    expect(beforeStart(addD(START, -1))).toBe(true);
    expect(beforeStart(PREMON)).toBe(true);
    expect(beforeStart(START)).toBe(false);
    expect(beforeStart(addD(START, 1))).toBe(false);
    expect(dayLocked(PREMON)).toBe(true);
    expect(dayLocked(START)).toBe(false);
    expect(startsLine()).toBe('Your plan starts Mon 21 Dec');
  });
  it('with the start today or earlier, nothing is', () => {
    usePlan((c) => {
      c.settings.start = TODAY;
    });
    expect(beforeStart(TODAY)).toBe(false);
    expect(beforeStart(addD(TODAY, -1))).toBe(true);
    usePlan((c) => {
      c.settings.start = MON;
    });
    expect(beforeStart(PREMON)).toBe(false);
    expect(beforeStart(TODAY)).toBe(false);
  });
  it('last night is not offered for a day before the start', () => {
    usePlan((c) => {
      c.settings.start = TODAY;
    });
    expect(lastNightOf('hread', new Date(`${TODAY}T08:00:00`))).toBeNull();
  });
});

describe('the actions refuse a day before the start, and say so', () => {
  it('ticks, habits, boxes and the weigh-in', () => {
    usePlan();
    A.tick('o');
    expect(readDay(PREMON).t).toBeUndefined();
    expect(toastMsg).toBe(REFUSED);
    A.tapHabit('hread', PREMON);
    A.setHabitNum('hwater', 4, PREMON);
    A.setBrisk(20, PREMON);
    A.saveWeighIn(PREMON, 70);
    A.logWeight('70', PREMON);
    A.clearWeighIn(PREMON);
    A.setOff('Holiday');
    expect(readDay(PREMON)).toEqual({});
  });
  it('Skip, Move, Add a time and things added to the day', () => {
    usePlan();
    A.skipToday('s');
    expect(readDay(PREMON).skip).toBeUndefined();
    expect(A.addItem({ label: 'Dentist', s: '13:00', e: '13:30', kind: 'routine', mins: null, weekly: false })).toBe(
      false,
    );
    expect(readDay(PREMON).extra).toBeUndefined();
    expect(A.planAt(PREMON, 'bs', { s: '10:00', e: '11:00' })).toBe(false);
    expect(readDay(PREMON).at).toBeUndefined();
    expect(A.moveStudyBlock({ from: PREMON, id: 's', to: TODAY }, 'week')).toBe(false);
    expect(A.moveWorkout({ from: PREMON, id: 'g', to: TODAY, mode: 'week', today: TODAY })).toMatchObject({
      ok: false,
      problem: REFUSED,
    });
    expect(readDay(TODAY)).toEqual({});
    expect(toastMsg).toBe(REFUSED);
  });
  it('workouts, cardio, study and food', () => {
    usePlan();
    A.train('none');
    expect(readDay(PREMON).gym).toBeUndefined();
    A.toggleCardio(PREMON, { id: 'c1', act: 'run' });
    expect(A.logCardio(PREMON, { id: 'c1', act: 'run' }, { mins: 30, km: null })).toBe(false);
    expect(A.logStudy(30, '10:00')).toBe(false);
    expect(A.addFood('Apple', 50, 0)).toBe(false);
    expect(A.logAte('breakfast', { n: 'Porridge' })).toBe(false);
    expect(readDay(PREMON)).toEqual({});
    expect(toastMsg).toBe(REFUSED);
  });
  it('today, before the start: no timer, workout, routine tick or physio go', () => {
    usePlan();
    setUi({ date: TODAY });
    A.startStudy();
    expect(running(TODAY)).toBeNull();
    A.train('upperA');
    expect(readDay(TODAY).gym).toBeUndefined();
    A.toggleHabitToday('hread');
    expect(A.tickHabitToday('hread')).toBe(false);
    expect(readDay(TODAY)).toEqual({});
    expect(toastMsg).toBe(REFUSED);
  });
  it('from the start date on, nothing changes', () => {
    usePlan((c) => {
      c.settings.start = TODAY;
    });
    setUi({ date: TODAY });
    A.tapHabit('hread', TODAY);
    expect(readDay(TODAY).hab?.hread).toBe(true);
    expect(A.tickHabitToday('hread')).toBe(true);
  });
  it('moving the start earlier makes the days it takes in normal', () => {
    usePlan();
    A.savePlan(PREMON, cfg().settings.weeks);
    A.tick('o');
    expect(readDay(PREMON).t?.o).toBeDefined();
    A.tapHabit('hread', PREMON);
    expect(readDay(PREMON).hab?.hread).toBe(true);
  });
});

describe('Today on a day before the start', () => {
  it('the day’s plan to read, with the line; nothing to tick, start, log, swipe or add', () => {
    usePlan();
    const h = html('Today');
    expect(h).toContain('Your plan starts Mon 21 Dec');
    // The rows are there to read.
    expect(h).toContain('Gym session');
    expect(h).toContain('Study');
    expect(h).toContain('Read');
    expect(h).toContain('Glasses of water');
    // Nothing to tick, open, swipe or type in; no add button.
    expect(h).not.toContain('aria-pressed');
    expect(h).not.toContain('rowbtn');
    expect(h).not.toContain('swipe');
    expect(h).not.toContain('<input');
    expect(h).not.toContain('class="fab"');
    expect(h).not.toContain('Options for');
    expect(h).not.toContain('Mark as done');
  });
  it('today, before the start: no hero button, figures or measurement reminder', () => {
    usePlan((c) => {
      c.settings.track.body = true;
    });
    vi.setSystemTime(new Date(`${TODAY}T18:10:00`));
    setUi({ date: TODAY });
    const h = html('Today');
    expect(h).toContain('Your plan starts Mon 21 Dec');
    expect(h).not.toContain('Start workout');
    expect(h).not.toContain('Start timer');
    expect(h).not.toContain('Measurements');
    expect(h).not.toContain('class="fab"');
    expect(h).not.toContain('aria-pressed');
  });
  it('the start date itself is as before: no line, rows to tick, the add button', () => {
    usePlan((c) => {
      c.settings.start = PREMON;
    });
    const h = html('Today');
    expect(h).not.toContain('Your plan starts');
    expect(h).toContain('aria-pressed');
    expect(h).toContain('class="fab"');
  });
});

describe('the tabs and sheets for a day before the start', () => {
  it('This day: no day off, and the line', () => {
    usePlan();
    const h = html('DaySheet');
    expect(h).toContain('Your plan starts Mon 21 Dec');
    expect(h).not.toContain('Day off');
  });
  it('Exercise today: no Start workout, and the line', () => {
    usePlan();
    setUi({ date: TODAY, tab: 'gym' });
    const h = html('Train');
    expect(h).toContain('Your plan starts Mon 21 Dec');
    expect(h).not.toContain('Start workout');
  });
  it('Nutrition today: no Add food, and meals not to be opened', () => {
    usePlan();
    setUi({ date: TODAY, tab: 'food' });
    const h = html('Food');
    expect(h).toContain('Your plan starts Mon 21 Dec');
    expect(h).not.toContain('Add food');
    expect(h).not.toContain('rowbtn" aria-haspopup');
  });
  it('Study today: no timer to start, no study to tick, and the line', () => {
    usePlan((c) => {
      c.schedule[3] = [{ id: 'sw', s: '19:00', e: '20:00', label: 'Study', kind: 'study' }];
    });
    setUi({ date: TODAY, tab: 'study' });
    const h = html('Study');
    expect(h).toContain('Your plan starts Mon 21 Dec');
    expect(h).not.toContain('Start timer');
    expect(h).not.toContain('aria-pressed');
  });
  it('Plan week: no Add a time on a day before the start; from the start, as before', () => {
    const runs = (start: string): void => {
      usePlan((c) => {
        c.settings.start = start;
        c.settings.work = { v: 1, mode: 'same', week: [null, NINE, NINE, NINE, NINE, NINE, null] };
      });
      const r = saveCardio(cfg(), { ...defaultCardio(MON), acts: ['run'], perWeek: 7 }, MON);
      if (!r.ok) throw new Error(r.problem);
      putPlan(r.cfg);
      setUi({ date: TODAY, week: TODAY });
    };
    runs(START);
    const h = html('PlanWeekPage');
    expect(h).not.toContain('Add a time');
    expect(h).not.toContain(`pw-${addD(TODAY, 1)}-`);
    runs(PREMON);
    expect(html('PlanWeekPage')).toContain('Add a time');
  });
});

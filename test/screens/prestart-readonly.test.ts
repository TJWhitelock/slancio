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
import { body, cfg, putPlan, readDay } from '../../src/app/lib/docs.ts';
import { planSchedule } from '../../src/app/lib/remind.ts';
import { running } from '../../src/app/lib/study.ts';
import { setUi, toast, toastMsg } from '../../src/app/lib/ui.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import type { DatedCfg } from '../../src/shared/model/history.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { MON, measOf, useDocs } from '../fixtures.ts';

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
  await load('components/sheets/settings.tsx', 'PlanSheet');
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
    A.setOff('Holiday');
    expect(readDay(PREMON)).toEqual({});
  });
  it('weigh-ins and measurements are the exception: a starting weight before day 1 is logged from Body', () => {
    usePlan();
    A.saveWeighIn(PREMON, 70);
    expect(readDay(PREMON).w).toBe(70);
    A.logWeight('71', PREMON);
    expect(readDay(PREMON).w).toBe(71);
    A.clearWeighIn(PREMON);
    expect(readDay(PREMON).w).toBeUndefined();
    expect(
      A.addMeasure(PREMON, { ...measOf(PREMON), waist: 80 } as unknown as Parameters<typeof A.addMeasure>[1]),
    ).toBe(true);
    expect(body().meas.some((m) => m.d === PREMON)).toBe(true);
    A.deleteMeasure(PREMON);
    expect(body().meas.some((m) => m.d === PREMON)).toBe(false);
  });
  it('a day saved as it was keeps exactly its own rules: no new refusals, no before-the-start message', () => {
    usePlan((c) => {
      (c as DatedCfg).history = {
        v: 1,
        changes: [],
        ledger: {
          from: MON,
          until: addD(MON, 7),
          days: { [MON]: [0, 1, 0, 0, 0, 0, 0, 0, 0, 0] },
          targets: { [MON]: [100, 1800, 0, 0, 0, 255] },
          weeks: { [MON]: [3, 1, 5, 150, 100, 255, 0] },
        },
      };
    });
    expect(beforeStart(MON)).toBe(false);
    expect(dayLocked(MON)).toBe(true);
    setUi({ date: MON });
    // Its own refusal, as before.
    A.tick('o');
    expect(toastMsg).toBe(A.FROZEN_DAY);
    // Those that had no frozen guard say nothing of their own still (the store keeps the day as it was).
    toast('Nothing said');
    A.skipToday('s');
    A.setBrisk(5, MON);
    A.saveWeighIn(MON, 70);
    expect(toastMsg).toBe('Nothing said');
    expect(readDay(MON)).toEqual({});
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
    // The rows are there to read: the workout by its name, until when.
    expect(h).toContain('Until 19:00');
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

describe('every guarded action leaves a day before the start as it was', () => {
  const ATE = { id: 'own', n: 'Leftover curry', kcal: 640, p: 31, done: true, own: true };
  const SEEDED = {
    extra: [
      { id: 'x1', s: '13:00', e: '13:30', label: 'Dentist', kind: 'routine' },
      { id: 'xg', s: '', e: '', label: 'Gym session', kind: 'gym' },
    ],
    skip: { o: { to: '' } },
    t: { s: { m: 60, k: 'study', l: 'Study' }, o: { m: 0, k: 'optional', l: 'Stretch' } },
    meals: { lunch: { ...ATE } },
    mfp: { kcal: 1000, p: 50 },
    food: [{ n: 'Snack', kcal: 100, p: 10 }],
    gym: { choice: 'upperA', sets: {}, swap: {} },
  } as unknown as Day;
  const seeded = (): void => {
    useDocs({ [PREMON]: structuredClone(SEEDED), [TODAY]: structuredClone(SEEDED) }, (c) => {
      c.settings.start = START;
      c.habits = [{ k: 'hread', label: 'Read' }];
      (c as unknown as { physio: unknown }).physio = {
        v: 1,
        items: [{ id: 'p1', n: 'Single-leg stand', sets: 3, u: 'sec', hold: 30, side: true, often: { day: 2 } }],
      };
    });
    setUi({ date: PREMON, tab: 'today', sheet: null });
  };
  const ex = 'hip-thrust';
  // On the day shown (PREMON).
  const onDay: [string, () => unknown][] = [
    ['removeExtra', () => A.removeExtra('x1')],
    ['removeGymExtra', () => A.removeGymExtra('xg')],
    ['unskip', () => A.unskip('o')],
    ['saveExtra', () => A.saveExtra('x1', { label: 'Dentist again', s: '14:00', e: '14:30' })],
    ['setStudyMinutes', () => A.setStudyMinutes('s', 30)],
    ['unlogMeal', () => A.unlogMeal('lunch')],
    ['clearMfp', () => A.clearMfp()],
    ['deleteFood', () => A.deleteFood(0)],
    ['saveMfp', () => A.saveMfp({ kcal: 1500, p: 90 } as Parameters<typeof A.saveMfp>[0])],
    ['swapToday', () => A.swapToday(ex, 'glute-bridge')],
    ['swapFromNow', () => A.swapFromNow(ex, 'glute-bridge')],
    ['homeToday', () => A.homeToday(true, ['bands'] as never)],
    ['setFeel', () => A.setFeel('good' as never)],
    ['fillSet', () => A.fillSet(ex, 0, 40, 8)],
    ['typeSet', () => A.typeSet(ex, 0, 'w', 40, PREMON)],
    ['toggleSet', () => A.toggleSet(ex, 0, 8, 40)],
    ['toggleGymDone', () => A.toggleGymDone()],
    ['setWhen', () => A.setWhen({ k: 'tick', id: 'o', mins: 30 }, '09:00')],
    ['setMealTime', () => A.setMealTime('lunch', '12:30')],
    ['unmoveWorkout', () => A.unmoveWorkout(PREMON, 'g')],
    ['skipToday', () => A.skipToday('s')],
    ['tickExtra', () => A.tickExtra('x1')],
    ['setOff', () => A.setOff('Holiday')],
  ];
  for (const [name, run] of onDay)
    it(name, () => {
      seeded();
      run();
      expect(readDay(PREMON)).toEqual(SEEDED);
    });
  // Always today (TODAY, before the start), whose record is seeded the same.
  const onToday: [string, () => unknown][] = [
    ['liteToday', () => A.liteToday(true)],
    ['physioTick', () => A.physioTick('p1', true)],
    ['physioGo', () => A.physioGo('p1')],
    ['logRecipe', () => A.logRecipe('breakfast', { n: 'Porridge', kcal: 300, p: 12 })],
    ['startStudy', () => A.startStudy()],
    ['toggleHabitToday', () => A.toggleHabitToday('hread')],
  ];
  for (const [name, run] of onToday)
    it(`${name} (today)`, () => {
      seeded();
      setUi({ date: TODAY });
      run();
      expect(readDay(TODAY)).toEqual(SEEDED);
    });
});

describe('reminders', () => {
  it('none for a day before the start: it is a day off to them (no morning or meal reminders)', () => {
    usePlan();
    const sched = planSchedule(PREMON);
    const on = (d: string) => sched.filter(([at]) => at.startsWith(d) && !at.includes('T00:00'));
    const kinds = (d: string) =>
      on(d)
        .map(([, k]) => k)
        .filter((k) => k !== 'q' && k !== 'u');
    for (let d = PREMON; d < START; d = addD(d, 1)) expect(kinds(d)).toEqual(['o']);
    expect(on(START).some(([, k]) => k !== 'o' && k !== 'q' && k !== 'u')).toBe(true);
  });
});

describe('the rest of the review', () => {
  it('Exercise today: the planned workout, without Start', () => {
    usePlan();
    setUi({ date: TODAY, tab: 'gym' });
    const h = html('Train');
    expect(h).toContain('Planned');
    expect(h).not.toContain('No workout logged');
    expect(h).not.toContain('Start workout');
  });
  it('Study This week: no pace line for a week all before the start; from a mid-week start, only its days count', () => {
    usePlan((c) => {
      c.settings.studyMin = 7;
    });
    setUi({ date: TODAY, tab: 'study' });
    let h = html('Study');
    expect(h).not.toContain('a day to get there');
    expect(h).not.toContain('No days left');
    // Starting on Saturday: two days left (Sat and Sun), not five.
    usePlan((c) => {
      c.settings.studyMin = 7;
      c.settings.start = addD(TODAY, 3);
    });
    setUi({ date: TODAY, tab: 'study' });
    h = html('Study');
    expect(h).toContain('Need 3 h 30 a day to get there');
  });
  it('Plan week Away writes no Holiday on a day before the start', () => {
    usePlan();
    A.planWeek(addD(PREMON, 0), 'away');
    expect(readDay(TODAY).off).toBeUndefined();
    expect(readDay(addD(TODAY, 1)).off).toBeUndefined();
    usePlan((c) => {
      c.settings.start = addD(TODAY, 2);
    });
    A.planWeek(PREMON, 'away');
    expect(readDay(addD(TODAY, 1)).off).toBeUndefined();
    expect(readDay(addD(TODAY, 2)).off).toBe('Holiday');
  });
  it('Today’s rows keep the plan’s detail: the workout, end times and lengths', () => {
    usePlan();
    const h = html('Today');
    expect(h).toContain('Until 21:00');
    expect(h).toContain('1\u00a0h\u00a030\u00a0min');
    expect(h).toContain('Finish work');
    expect(h).toContain('exercises');
    expect(h).not.toContain('aria-pressed');
  });
  it('the plan date sheet says days before it can’t be changed', () => {
    usePlan();
    expect(html('PlanSheet')).toContain(
      'Days before it don&#x27;t count towards your targets and can&#x27;t be changed.',
    );
  });
});

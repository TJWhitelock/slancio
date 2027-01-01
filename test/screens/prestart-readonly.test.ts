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
import { beforeStart, dayLocked, firstDay, lastNightOf, startsLine, weekScore } from '../../src/app/lib/dated.ts';
import { checkWeek } from '../../src/app/lib/weekcheck.ts';
import { logItOn } from '../../src/app/lib/recipes.ts';
import { body, cfg, putPlan, readDay } from '../../src/app/lib/docs.ts';
import { planSchedule } from '../../src/app/lib/remind.ts';
import { running } from '../../src/app/lib/study.ts';
import { planProgress, plansOn, planWeekTargets } from '../../src/app/lib/studyplans.ts';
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
  await load('views/today/Habits.tsx', 'Habits');
  await load('views/Food.tsx', 'Food');
  await load('views/Study.tsx', 'Study');
  await load('views/You.tsx', 'YouTab');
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
    // The rows are there to read (study until when), but no session: none shows before the start (first-week fix,
    // 31 Dec).
    expect(h).toContain('Until 21:00');
    expect(h).not.toContain('Until 19:00');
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
    gym: { choice: 'lowerA', sets: {}, swap: {} },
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
  const ex = 'hipthrust';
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
    ['swapToday', () => A.swapToday(ex, 'squat')],
    ['swapFromNow', () => A.swapFromNow(ex, 'squat')],
    ['homeToday', () => A.homeToday(true, ['bands'] as never)],
    ['setFeel', () => A.setFeel('good' as never)],
    ['fillSet', () => A.fillSet(ex, 0, 40, 8)],
    ['typeSet', () => A.typeSet(ex, 0, 'w', 40, PREMON)],
    ['toggleSet', () => A.toggleSet(ex, 0, 8, 40)],
    ['toggleGymDone', () => A.toggleGymDone()],
    ['setWhen', () => A.setWhen({ k: 'tick', id: 'o', mins: 30 }, '09:00')],
    ['setMealTime', () => A.setMealTime('lunch', '12:30')],
    ['skipToday', () => A.skipToday('s')],
    ['tickExtra', () => A.tickExtra('x1')],
    ['setOff', () => A.setOff('Holiday')],
  ];
  for (const [name, run] of onDay)
    it(name, () => {
      seeded();
      const plan = JSON.stringify(cfg());
      run();
      expect(readDay(PREMON)).toEqual(SEEDED);
      // Nor the plan (Swap from now changes the workouts from today).
      expect(JSON.stringify(cfg())).toBe(plan);
    });
  it('unmoveWorkout: a workout moved off the day stays moved', () => {
    vi.setSystemTime(new Date(`${PREMON}T08:00:00`));
    useDocs({}, (c) => {
      c.settings.start = PREMON;
    });
    setUi({ date: PREMON, tab: 'today', sheet: null });
    const r = A.moveWorkout({ from: PREMON, id: 'g', to: addD(PREMON, 1), mode: 'week', today: PREMON });
    expect(r.ok).toBe(true);
    cfg().settings.start = START;
    const was = [structuredClone(readDay(PREMON)), structuredClone(readDay(addD(PREMON, 1)))],
      plan = JSON.stringify(cfg());
    expect(was[0]).not.toEqual({});
    A.unmoveWorkout(PREMON, 'g');
    expect([readDay(PREMON), readDay(addD(PREMON, 1))]).toEqual(was);
    expect(JSON.stringify(cfg())).toBe(plan);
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
      const plan = JSON.stringify(cfg());
      run();
      expect(readDay(TODAY)).toEqual(SEEDED);
      expect(JSON.stringify(cfg())).toBe(plan);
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
    // Starting on Saturday: the first week's share of the target (2 of 7 days: 2 h, as the week's score counts it)
    // over the two days left, Saturday and Sunday.
    usePlan((c) => {
      c.settings.studyMin = 7;
      c.settings.start = addD(TODAY, 3);
    });
    setUi({ date: TODAY, tab: 'study' });
    h = html('Study');
    expect(h).toContain('Need 1 h a day to get there');
  });
  it('Study This week, the first week from a mid-week start: the header’s target is its share, as “Done” counts it', () => {
    // G1 (30 Dec): starting on Saturday with 7 h a week, the first week's share is 2 h (2 of 7 days); 2 h studied on
    // the Saturday is done for the week, and the header says 2 h of 2 h, never 2 h of 7 h.
    const SAT = addD(TODAY, 3);
    useDocs(
      { [SAT]: { extra: [{ id: 'x1', label: 'Study', kind: 'study', mins: 120, s: '', e: '', done: true }] } as Day },
      (c) => {
        c.settings.start = SAT;
        c.settings.studyMin = 7;
      },
    );
    vi.setSystemTime(new Date(`${addD(SAT, 1)}T10:00:00`));
    setUi({ date: addD(SAT, 1), tab: 'study' });
    const h = html('Study'),
      head = h
        .match(/<h2 id="sw-h">This week<\/h2><span class="cnt num">([^<]*)<\/span>/)?.[1]
        ?.replace(/\u00a0/g, ' ');
    expect(h).toContain('Done for the week');
    expect(head).toBe('2 h of 2 h');
  });
  it('Study Plans card, the first week from a mid-week start: its share of the target, nothing left to plan, no Plan it', () => {
    // G1 (30 Dec): as the header, the card counts the first week's share (2 h of a 7 h week from a Saturday start), so
    // 2 h studied leaves nothing "not planned" and no Plan it; never 2 h of 7 h · 5 h not planned.
    const SAT = addD(TODAY, 3);
    useDocs(
      { [SAT]: { extra: [{ id: 'x1', label: 'Study', kind: 'study', mins: 120, s: '', e: '', done: true }] } as Day },
      (c) => {
        c.settings.start = SAT;
        c.settings.studyMin = 7;
      },
    );
    vi.setSystemTime(new Date(`${addD(SAT, 1)}T10:00:00`));
    setUi({ date: addD(SAT, 1), tab: 'study' });
    const h = html('Study').replace(/\u00a0/g, ' '),
      card = h.match(/<ul class="plans"[\s\S]*?<\/ul>/)?.[0] ?? '';
    expect(card).toContain('2 h of 2 h this week');
    expect(card).not.toContain('of 7 h');
    expect(card).not.toContain('not planned');
    expect(card).not.toContain('Plan it');
  });
  it('You, This week, the first week from a mid-week start: the Study tile is out of its share, as Study says it', () => {
    // G1 review: starting on Saturday with 7 h a week and 2 h studied, You reads 2 h of 2 h, as Study's This week.
    const SAT = addD(TODAY, 3);
    useDocs(
      { [SAT]: { extra: [{ id: 'x1', label: 'Study', kind: 'study', mins: 120, s: '', e: '', done: true }] } as Day },
      (c) => {
        c.settings.start = SAT;
        c.settings.studyMin = 7;
      },
    );
    vi.setSystemTime(new Date(`${addD(SAT, 1)}T10:00:00`));
    setUi({ date: addD(SAT, 1), tab: 'you', you: 'progress' });
    const h = html('YouTab').replace(/\u00a0/g, ' '),
      tile = h.match(/<div class="s-study[^"]*">[\s\S]*?<\/dd>/)?.[0] ?? '';
    expect(tile).toContain('<b>2 h</b> <small>of 2 h</small>');
  });
  it('Study Plans card, the first week from a mid-week start: a weekly target of 0 stays 0 (never the 5 min floor)', () => {
    const SAT = addD(TODAY, 3);
    useDocs({}, (c) => {
      c.settings.start = SAT;
      c.settings.studyMin = 0;
    });
    vi.setSystemTime(new Date(`${addD(SAT, 1)}T10:00:00`));
    const sun = addD(SAT, 1),
      plan = plansOn(sun)[0];
    expect(plan?.target).toBe('weekly');
    expect(planWeekTargets(sun)[plan?.id ?? '']).toBe(0);
    const pp = planProgress(plan?.id ?? '', sun, '', sun);
    expect(pp?.target).toBe(0);
    expect(pp?.notPlanned).toBe(0);
  });
  it('Study Plans card, the first week from a mid-week start, part done: what is left of the share is not planned', () => {
    // Starting on Friday: 3 of 7 days of 7 h is 3 h; 1 h studied leaves 2 h, with nothing planned for it.
    const FRI = addD(TODAY, 2);
    useDocs(
      { [FRI]: { extra: [{ id: 'x1', label: 'Study', kind: 'study', mins: 60, s: '', e: '', done: true }] } as Day },
      (c) => {
        c.settings.start = FRI;
        c.settings.studyMin = 7;
        for (const k of Object.keys(c.schedule))
          c.schedule[Number(k)] = (c.schedule[Number(k)] ?? []).filter((b) => b.kind !== 'study');
      },
    );
    vi.setSystemTime(new Date(`${addD(FRI, 2)}T10:00:00`));
    setUi({ date: addD(FRI, 2), tab: 'study' });
    const card =
      html('Study')
        .replace(/\u00a0/g, ' ')
        .match(/<ul class="plans"[\s\S]*?<\/ul>/)?.[0] ?? '';
    expect(card).toContain('1 h of 3 h this week');
    expect(card).toContain('2 h not planned');
    expect(card).toContain('Plan it');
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
  it('Today’s rows keep the plan’s detail: end times and lengths, and no workout before the start', () => {
    usePlan();
    const h = html('Today');
    expect(h).toContain('Until 21:00');
    expect(h).toContain('1\u00a0h\u00a030\u00a0min');
    expect(h).toContain('Finish work');
    expect(h).not.toContain('exercises');
    expect(h).not.toContain('aria-pressed');
  });
  it('the plan date sheet says days before it can’t be changed', () => {
    usePlan();
    expect(html('PlanSheet')).toContain(
      'Days before it don&#x27;t count towards your targets and can&#x27;t be changed.',
    );
  });
});

describe('a weigh-in or period mark before the start doesn’t move the plan’s first day (re-check must-fix)', () => {
  const withDays = (days: Record<string, Day>, start = START): void => {
    useDocs(days, (c) => {
      c.settings.start = start;
    });
  };
  it('start Mon 21 Dec, a weigh-in Tue 15 Dec: the week of 14–20 Dec has no score', () => {
    withDays({ [addD(PREMON, 1)]: { w: 70 }, [addD(PREMON, 2)]: { period: true } });
    expect(firstDay()).toBe(START);
    expect(weekScore(PREMON, addD(START, 2))).toBeNull();
  });
  it('a Thursday start with a Monday weigh-in: the first week’s targets stay pro-rated', () => {
    const thu = addD(PREMON, 3),
      now = addD(PREMON, 6);
    withDays({}, thu);
    const plain = weekScore(PREMON, now)?.parts.map((x) => [x.k, x.of]);
    withDays({ [PREMON]: { w: 70 } }, thu);
    expect(firstDay()).toBe(thu);
    expect(weekScore(PREMON, now)?.parts.map((x) => [x.k, x.of])).toEqual(plain);
  });
  it('“How was this week?” isn’t asked about the week before the plan', () => {
    withDays({ [addD(PREMON, 1)]: { w: 70 } });
    expect(checkWeek(START)).toBeNull();
    // A day with something done that isn't Body still counts, as before.
    withDays({ [addD(PREMON, 1)]: { brisk: 20 } });
    expect(checkWeek(START)).toBe(PREMON);
  });
});

describe('Today’s read-only weigh-in row', () => {
  it('shows a weight logged (from Body) under its name, and still can’t be tapped', () => {
    useDocs({ [PREMON]: { w: 70.5 } }, (c) => {
      c.settings.start = START;
    });
    setUi({ date: PREMON, tab: 'today', sheet: null });
    const h = html('Today');
    expect(h).toContain('Morning weigh-in');
    expect(h).toContain('70.5 kg');
    expect(h).not.toContain('rowbtn');
    // In the habits section too (a weigh-in with no time of its own).
    const hb = html('Habits', {
      d: PREMON,
      rec: readDay(PREMON),
      items: [{ k: 'habit', key: 'weigh', t: '', done: true }],
      readOnly: true,
    });
    expect(hb).toContain('70.5 kg');
    expect(hb).not.toContain('<button type="button" class="rowbtn');
  });
});

describe('the week strip', () => {
  it('says nothing more for a day before the start than its date', () => {
    usePlan();
    const h = html('Today'),
      strip = h.slice(h.indexOf('class="daynav"'), h.indexOf('</nav>'));
    expect(strip).toContain('Monday 14 December<');
    expect(strip).toContain('Wednesday 16 December, today<');
    expect(strip).not.toMatch(/ done<| planned</);
    // From the start, as before.
    usePlan((c) => {
      c.settings.start = PREMON;
    });
    const h2 = html('Today');
    expect(h2.slice(h2.indexOf('class="daynav"'), h2.indexOf('</nav>'))).toMatch(
      /Monday 14 December, \d+ of \d+ done</,
    );
  });
});

describe('the dots on read-only rows take the day plan’s colours', () => {
  it('Today’s rows and Study’s are day-plan rows (a coloured dot by area), with nothing to tap', () => {
    usePlan();
    const h = html('Today');
    expect(h).toMatch(/<li class="row plan"><span class="at num">19:30<\/span><span class="dot s-study"/);
    // No workout before the start (first-week fix, 31 Dec).
    expect(h).not.toContain('<span class="at num">18:00</span>');
    expect(h).not.toContain('rowbtn');
    usePlan((c) => {
      c.schedule[3] = [{ id: 'sw', s: '19:00', e: '20:00', label: 'Study', kind: 'study' }];
    });
    setUi({ date: TODAY, tab: 'study' });
    expect(html('Study')).toMatch(/<li class="row plan"><span class="at num">19:00<\/span><span class="dot s-sh\d"/);
  });
});

describe('nits', () => {
  it('Study, a week all before the start: no "of 7 h" in the plan card or This week', () => {
    usePlan((c) => {
      c.settings.studyMin = 7;
    });
    setUi({ date: TODAY, tab: 'study' });
    const h = html('Study');
    expect(h).toContain('7 h a week');
    expect(h).not.toMatch(/of 7(&nbsp;|\u00a0| )h/);
    expect(h).not.toContain('Plan it');
    usePlan((c) => {
      c.settings.studyMin = 7;
      c.settings.start = PREMON;
    });
    expect(html('Study')).toMatch(/of 7(&nbsp;|\u00a0| )h/);
  });
  it('the recipe page has no Log it on a today before the start', () => {
    usePlan();
    expect(logItOn()).toBe(false);
    usePlan((c) => {
      c.settings.start = TODAY;
    });
    expect(logItOn()).toBe(true);
  });
});

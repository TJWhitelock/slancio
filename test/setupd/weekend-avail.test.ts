// "Different time at weekends" follows the days the person COULD train (31 Dec, Tom from his phone: all 7 "Days you
// could lift", 3 sessions, Start time 21:00, and the switch never appeared, as the 3 workouts landed on weekdays). The
// gym's switch shows when a lift day is a Saturday or Sunday, cardio's when a cardio day is (a goal plan keeps its own
// rule); a weekend gym time set with no weekend workout this week is kept (set-up's gymAtWeekend), and a workout that
// later lands on a weekend takes it. Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { setupOf } from '../../src/app/lib/areas.ts';
import * as A from '../../src/app/lib/actions.ts';
import { setGymDays } from '../../src/app/lib/changes/exercise.ts';
import { savePlans } from '../../src/app/lib/changes/study.ts';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { studyPlans } from '../../src/app/lib/studyplans.ts';
import { type CardioPlan, defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { exerciseOf, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { gymSchedule } from '../../src/shared/model/gymdays.ts';
import type { Block } from '../../src/shared/model/types.ts';
import { cleanDoc } from '../../src/shared/model/validate.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { both, firstRun, freshEach } from './helpers.ts';

freshEach();

const MON = '2026-12-28';
const ALL = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS = [1, 2, 3, 4, 5];
const weekend = (d: number): boolean => d === 0 || d === 6;
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
/** A slim first run with Exercise, Your day switched on and answered, so Exercise's save writes the gym blocks. */
async function withDay(): Promise<void> {
  loadDocs();
  F._resetFlowForTest();
  F.startQuick();
  expect(
    await finishFirstRun(
      {
        first: 'Ada',
        last: 'Byrne',
        handle: '',
        sex: 'female',
        born: '1994-05',
        areas: { exercise: true, study: false, diet: false, planner: false },
        pic: null,
      },
      false,
      deps,
    ),
  ).toBe(true);
  A.setPlanner(true);
  expect(F.saveArea('planner', { ...F.weekDraft(), wake: '07:00', bed: '22:30', works: false })).toBeNull();
}
/** Tom's case: weights at a gym, all 7 days he could lift, 3 sessions of 45 minutes at 21:00; no cardio. */
const tom = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  cardioSet: 'no',
  gym: true,
  place: 'gym',
  level: 'some',
  aim: 'muscle',
  liftAvail: ALL,
  cardioAvail: ALL,
  lifts: 3,
  liftMins: 45,
  gymTime: '21:00',
  ...o,
});
/** Runs only: 3 a week of 30 minutes, any of the days given, no longer one. */
const runner = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
  both({
    gym: false,
    lifts: null,
    gymTime: '',
    cardioActs: ['run'],
    cardioPerAct: {},
    cardioPer: 3,
    cardioAvail: ALL,
    cardioLong: 'none',
    ...o,
  });
const gymOn = (d: number): Block | undefined => (cfg().schedule[d] ?? []).find((b) => b.kind === 'gym');
const gymDays = (): number[] => exerciseOf(cfg()).plan?.split?.weekdays ?? [];
/** Your training week (or the Cardio page) as drawn for a draft. */
async function drawn(page: string, d: F.ExDraft): Promise<string> {
  F.flowView();
  F.keepDraft('exercise', d);
  F.goPage('exercise', page);
  const { SetupFlow } = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
  )) as { SetupFlow: FunctionComponent<{ view: string }> };
  return renderToStaticMarkup(createElement(SetupFlow, { view: 'exercise' }));
}

describe('Gym: the switch follows the days you could lift', () => {
  it('Tom’s case: all 7 lift days, 3 sessions placed on weekdays, and the switch is there', async () => {
    await withDay();
    // The workouts really land on weekdays only: the old rule (placed days) hid the switch.
    expect((F.fillExercise(tom()).gymDays ?? []).some(weekend)).toBe(false);
    expect(F.weekendGym(tom())).toBe(true);
    expect(await drawn('ex-lift-week', tom())).toMatch(
      /data-q="gym-weekend".*role="switch" aria-checked="false"[^>]*>.*Different time at weekends/,
    );
  });
  it('weekdays only: no switch', async () => {
    await withDay();
    expect(F.weekendGym(tom({ liftAvail: WEEKDAYS }))).toBe(false);
    expect(await drawn('ex-lift-week', tom({ liftAvail: WEEKDAYS }))).not.toContain('Different time at weekends');
  });
  it('a Sunday alone among the lift days is enough', () => {
    expect(F.weekendGym(tom({ liftAvail: [0, 1, 3, 5] }))).toBe(true);
  });
});

describe('Cardio: the switch follows the days you could do cardio', () => {
  it('all 7 cardio days, wherever the runs land: the switch is there', async () => {
    firstRun();
    // (Runs now spread evenly round the week, persona round 2 item 3, so one may land at the weekend.)
    expect(F.weekendCardio(runner())).toBe(true);
    await withDay();
    expect(await drawn('ex-cardio-week', runner())).toMatch(/data-q="cardio-weekend".*role="switch"/);
  });
  it('weekdays only: no switch', async () => {
    firstRun();
    expect(F.weekendCardio(runner({ cardioAvail: WEEKDAYS }))).toBe(false);
    await withDay();
    expect(await drawn('ex-cardio', runner({ cardioAvail: WEEKDAYS }))).not.toContain('Different time at weekends');
  });
  it('a goal plan in place keeps its own rule: its weekday runs and no fourth session, no switch, whatever the days', () => {
    firstRun();
    const goal = (days: number[], longDay: number): CardioPlan => ({
      ...defaultCardio(MON),
      acts: ['run'],
      perWeek: 3,
      own: true,
      fixed: [],
      goal: { dist: '10k', days, longDay, from: 50, start: MON },
    });
    const r = saveCardio(cfg(), goal([1, 3, 5], 5), MON);
    if (!r.ok) throw new Error(r.problem);
    putPlan(r.cfg);
    expect(F.weekendCardio(runner())).toBe(false);
    const s = saveCardio(cfg(), goal([2, 4, 6], 6), MON);
    if (!s.ok) throw new Error(s.problem);
    putPlan(s.cfg);
    expect(F.weekendCardio(runner({ cardioAvail: WEEKDAYS }))).toBe(true);
  });
  it('saved: the weekend start time is kept with the runs on weekdays while a cardio day is at the weekend', () => {
    firstRun();
    expect(F.saveArea('exercise', runner({ cardioTime: '07:00', cardioTimeWeekend: '09:00' }))).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio).toMatchObject({ at: '07:00', atWeekend: '09:00' });
    F._resetFlowForTest();
    expect(F.draftOf('exercise')).toMatchObject({ cardioTime: '07:00', cardioTimeWeekend: '09:00' });
  });
  it('saveCardio’s rule matches the switch: a suggested week keeps it while the cardio days have a weekend', () => {
    firstRun((c) => {
      c.settings.cardioAvail = ALL;
    });
    const p: CardioPlan = { ...defaultCardio(MON), acts: ['run'], perWeek: 3, days: [1, 3, 5], at: '07:00' };
    const kept = (c: typeof p): string | undefined => {
      const r = saveCardio(cfg(), c, MON);
      if (!r.ok) throw new Error(r.problem);
      return exerciseOf(r.cfg).plan?.cardio?.atWeekend;
    };
    expect(kept({ ...p, atWeekend: '09:00' })).toBe('09:00');
    cfg().settings.cardioAvail = WEEKDAYS;
    expect(kept({ ...p, atWeekend: '09:00' })).toBeUndefined();
  });
  it('no cardio day at the weekend any more: the weekend start time goes', () => {
    firstRun();
    expect(F.saveArea('exercise', runner({ cardioTime: '07:00', cardioTimeWeekend: '09:00' }))).toBeNull();
    F._resetFlowForTest();
    expect(F.saveArea('exercise', { ...F.draftOf('exercise'), cardioAvail: WEEKDAYS })).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio?.atWeekend).toBeUndefined();
  });
});

describe('Gym: a weekend time with no weekend workout this week is kept', () => {
  it('survives the save and a reload: the switch comes back on with 10:00, the weekdays stay at 21:00', async () => {
    await withDay();
    expect(F.saveArea('exercise', tom({ gymTimeWeekend: '10:00' }))).toBeNull();
    expect(gymDays().some(weekend)).toBe(false);
    for (const d of gymDays()) expect(gymOn(d)?.s).toBe('21:00');
    expect(setupOf().gymAtWeekend).toBe('10:00');
    F._resetFlowForTest();
    expect(F.draftOf('exercise')).toMatchObject({ gymTime: '21:00', gymTimeWeekend: '10:00' });
    // Any time at weekends is kept too.
    expect(F.saveArea('exercise', { ...F.draftOf('exercise'), gymTimeWeekend: '' })).toBeNull();
    F._resetFlowForTest();
    expect(F.draftOf('exercise')).toMatchObject({ gymTime: '21:00', gymTimeWeekend: '' });
  });
  it('kept in set-up, cleaned as the Worker cleans it', () => {
    const keep = (o: Record<string, unknown>) => cleanDoc('cfg', { t: 1, data: { settings: { setup: o } } }).data;
    expect(setupOf(keep({ gymAtWeekend: '10:00' })).gymAtWeekend).toBe('10:00');
    expect(setupOf(keep({ gymAtWeekend: '' })).gymAtWeekend).toBe('');
    for (const bad of ['9:00', '24:00', 'later', 10, null])
      expect(setupOf(keep({ gymAtWeekend: bad })).gymAtWeekend, String(bad)).toBeUndefined();
  });
  it('the switch off, or no lift day at the weekend any more: the weekend time goes', async () => {
    await withDay();
    expect(F.saveArea('exercise', tom({ gymTimeWeekend: '10:00' }))).toBeNull();
    F._resetFlowForTest();
    expect(F.saveArea('exercise', { ...F.draftOf('exercise'), gymTimeWeekend: null })).toBeNull();
    expect(setupOf().gymAtWeekend).toBeUndefined();
    expect(F.saveArea('exercise', tom({ gymTimeWeekend: '10:00' }))).toBeNull();
    expect(setupOf().gymAtWeekend).toBe('10:00');
    F._resetFlowForTest();
    expect(F.saveArea('exercise', { ...F.draftOf('exercise'), liftAvail: WEEKDAYS })).toBeNull();
    expect(setupOf().gymAtWeekend).toBeUndefined();
    F._resetFlowForTest();
    expect(F.draftOf('exercise').gymTimeWeekend).toBeNull();
  });
  it('weight training turned off: the weekend gym time goes with it', async () => {
    await withDay();
    expect(F.saveArea('exercise', tom({ gymTimeWeekend: '10:00' }))).toBeNull();
    expect(setupOf().gymAtWeekend).toBe('10:00');
    expect(F.saveArea('exercise', runner())).toBeNull();
    expect(setupOf().gymAtWeekend).toBeUndefined();
  });
});

describe('Gym: a workout that later lands on a weekend takes the weekend time', () => {
  it('gym days changed (Settings, a goal plan’s rotation): the one moved onto Saturday takes 10:00', async () => {
    await withDay();
    expect(F.saveArea('exercise', tom({ gymTimeWeekend: '10:00' }))).toBeNull();
    const [a, b, c] = gymDays();
    expect(setGymDays([a ?? 1, b ?? 3, 6]).ok).toBe(true);
    expect(gymOn(6)).toMatchObject({ s: '10:00', e: '10:45' });
    expect([gymOn(a ?? 1)?.s, gymOn(b ?? 3)?.s]).toEqual(['21:00', '21:00']);
    expect(gymOn(c ?? 5)).toBeUndefined();
    expect(F.timesNow()).toBe('Gym 21:00, weekends 10:00');
    // And back onto a weekday: the weekday time again.
    expect(setGymDays([a ?? 1, b ?? 3, c ?? 5]).ok).toBe(true);
    expect(gymOn(c ?? 5)).toMatchObject({ s: '21:00', e: '21:45' });
  });
  it('any time at weekends: the one moved onto Sunday goes in at no time, its minutes kept', async () => {
    await withDay();
    expect(F.saveArea('exercise', tom({ gymTimeWeekend: '' }))).toBeNull();
    const [a, b] = gymDays();
    expect(setGymDays([a ?? 1, b ?? 3, 0]).ok).toBe(true);
    expect(gymOn(0)).toMatchObject({ s: '', e: '', m: 45 });
  });
  it('no weekend time kept: a moved workout keeps its own time, as before', () => {
    const sch: Record<number, Block[]> = {
      1: [{ id: 'g1', s: '21:00', e: '21:45', label: 'Gym session', kind: 'gym' }],
      3: [{ id: 'g3', s: '21:00', e: '21:45', label: 'Gym session', kind: 'gym' }],
    };
    expect(gymSchedule(sch, [1, 6], [1, 3])[6]?.[0]).toMatchObject({ id: 'g3', s: '21:00', e: '21:45' });
    expect(gymSchedule(sch, [1, 6], [1, 3], undefined, { we: '10:00' })[6]?.[0]).toMatchObject({
      id: 'g3',
      s: '10:00',
      e: '10:45',
    });
  });
  it('Plan week, Move… every week to Saturday: it takes the weekend time', async () => {
    await withDay();
    expect(F.saveArea('exercise', tom({ gymTimeWeekend: '10:00' }))).toBeNull();
    const last = gymDays().at(-1) ?? 5,
      from = addD(MON, (last + 6) % 7),
      id = gymOn(last)?.id ?? '';
    const r = A.moveWorkout({ from, id, to: addD(MON, 5), mode: 'every', today: MON });
    expect(r.ok).toBe(true);
    expect(gymOn(6)).toMatchObject({ s: '10:00', e: '10:45' });
    expect(F.timesNow()).toBe('Gym 21:00, weekends 10:00');
  });
  it('Plan week, a swap across the weekend: each workout takes its new day’s time', async () => {
    await withDay();
    expect(F.saveArea('exercise', tom({ gymTimeWeekend: '10:00' }))).toBeNull();
    const [a, b] = gymDays();
    expect(setGymDays([a ?? 1, b ?? 3, 6]).ok).toBe(true);
    const sat = gymOn(6),
      mid = gymOn(b ?? 3);
    expect([sat?.s, mid?.s]).toEqual(['10:00', '21:00']);
    const r = A.moveWorkout({
      from: addD(MON, 5),
      id: sat?.id ?? '',
      to: addD(MON, ((b ?? 3) + 6) % 7),
      mode: 'every',
      today: MON,
      swap: true,
    });
    expect(r.ok).toBe(true);
    expect(gymOn(6)).toMatchObject({ id: mid?.id, s: '10:00', e: '10:45' });
    expect(gymOn(b ?? 3)).toMatchObject({ id: sat?.id, s: '21:00', e: '21:45' });
  });
  it('Your week’s Swap onto Saturday: it takes the weekend time on Next', async () => {
    await withDay();
    expect(F.saveArea('exercise', tom({ gymTimeWeekend: '10:00' }))).toBeNull();
    F._resetFlowForTest();
    const d = F.draftOf('exercise'),
      last = gymDays().at(-1) ?? 5,
      swapped = F.swapDays(F.fillExercise(d), last, 6);
    expect(F.saveArea('exercise', swapped)).toBeNull();
    expect(gymDays()).toContain(6);
    expect(gymOn(6)).toMatchObject({ s: '10:00', e: '10:45' });
    expect(F.timesNow()).toBe('Gym 21:00, weekends 10:00');
  });
});

/** Spanish, 60 minutes a day on the days given. */
const studying = (...days: number[][]): F.StudyDraft => ({
  subjects: days.map((ds, i) => ({
    ...F.subjectDraft(),
    name: `Subject ${'AB'[i] ?? 'C'}`,
    target: 'daily',
    mins: 60,
    preset: 'custom',
    days: ds,
  })),
  gone: [],
});
/** A slim first run with Study, Your day switched on and answered, so study is placed on the week. */
async function withStudy(): Promise<void> {
  loadDocs();
  F._resetFlowForTest();
  F.startQuick();
  expect(
    await finishFirstRun(
      {
        first: 'Ada',
        last: 'Byrne',
        handle: '',
        sex: 'female',
        born: '1994-05',
        areas: { exercise: false, study: true, diet: false, planner: false },
        pic: null,
      },
      false,
      deps,
    ),
  ).toBe(true);
  A.setPlanner(true);
  expect(F.saveArea('planner', { ...F.weekDraft(), wake: '07:00', bed: '22:30', works: false })).toBeNull();
}
const studyOn = (d: number): Block | undefined => (cfg().schedule[d] ?? []).find((b) => b.kind === 'study');

describe('Weekend days only: the Start time is the weekend time, so no second one (31 Dec follow-up)', () => {
  it('gym: Saturday and Sunday alone, no switch; a weekday with them, the switch', async () => {
    await withDay();
    const wkend = tom({ liftAvail: [0, 6], lifts: 2 });
    expect(F.weekendGym(wkend)).toBe(false);
    expect(await drawn('ex-lift-week', wkend)).not.toContain('Different time at weekends');
    expect(F.weekendGym(tom({ liftAvail: [0, 3, 6], lifts: 2 }))).toBe(true);
  });
  it('gym: saved with weekend days only, the workouts take the Start time and no weekend time is kept', async () => {
    await withDay();
    expect(F.saveArea('exercise', tom({ gymTimeWeekend: '10:00' }))).toBeNull();
    expect(setupOf().gymAtWeekend).toBe('10:00');
    F._resetFlowForTest();
    expect(F.saveArea('exercise', { ...F.draftOf('exercise'), liftAvail: [0, 6], lifts: 2 })).toBeNull();
    expect(setupOf().gymAtWeekend).toBeUndefined();
    expect([gymOn(6)?.s, gymOn(0)?.s]).toEqual(['21:00', '21:00']);
    expect(F.timesNow()).toBe('Gym 21:00');
    F._resetFlowForTest();
    expect(F.draftOf('exercise')).toMatchObject({ gymTime: '21:00', gymTimeWeekend: null });
  });
  it('cardio: Saturday and Sunday alone, no switch; a weekday with them, the switch', async () => {
    firstRun();
    const wkend = runner({ cardioAvail: [0, 6], cardioPer: 2 });
    expect(F.weekendCardio(wkend)).toBe(false);
    expect(F.weekendCardio(runner({ cardioAvail: [0, 2, 6], cardioPer: 2 }))).toBe(true);
    await withDay();
    expect(await drawn('ex-cardio', wkend)).not.toContain('Different time at weekends');
  });
  it('cardio: saved with weekend days only, no weekend start time is kept, and saveCardio’s rule agrees', () => {
    firstRun();
    expect(F.saveArea('exercise', runner({ cardioTime: '07:00', cardioTimeWeekend: '09:00' }))).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio?.atWeekend).toBe('09:00');
    F._resetFlowForTest();
    expect(
      F.saveArea('exercise', { ...F.draftOf('exercise'), cardioAvail: [0, 6], cardioPer: 2, cardioPerAct: {} }),
    ).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio).toMatchObject({ at: '07:00' });
    expect(exerciseOf(cfg()).plan?.cardio?.atWeekend).toBeUndefined();
    // The plan saved straight (as the Cardio plan sheet does): the cardio days decide, as the switch does.
    cfg().settings.cardioAvail = [0, 6];
    const p: CardioPlan = {
      ...defaultCardio(MON),
      acts: ['run'],
      perWeek: 2,
      days: [0, 6],
      at: '07:00',
      atWeekend: '09:00',
    };
    const r = saveCardio(cfg(), p, MON);
    if (!r.ok) throw new Error(r.problem);
    expect(exerciseOf(r.cfg).plan?.cardio?.atWeekend).toBeUndefined();
  });
  it('cardio: a goal plan in place keeps its own rule', () => {
    firstRun();
    const r = saveCardio(
      cfg(),
      {
        ...defaultCardio(MON),
        acts: ['run'],
        perWeek: 3,
        own: true,
        fixed: [],
        goal: { dist: '10k', days: [2, 4, 6], longDay: 6, from: 50, start: MON },
      },
      MON,
    );
    if (!r.ok) throw new Error(r.problem);
    putPlan(r.cfg);
    expect(F.weekendCardio(runner({ cardioAvail: [0, 6], cardioPer: 2 }))).toBe(true);
  });
  it('study: weekend study days only, no switch; a weekday with them (any subject), the switch', () => {
    expect(F.weekendStudy(studying([0, 6]))).toBe(false);
    expect(F.weekendStudy(studying([0, 6], [2]))).toBe(true);
    expect(F.weekendStudy(studying([1, 6]))).toBe(true);
  });
  it('study: drawn only with both', async () => {
    await withStudy();
    F.flowView();
    const page = async (d: F.StudyDraft): Promise<string> => {
      F.keepDraft('study', d);
      F.goPage('study', 'study');
      const { SetupFlow } = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
      )) as { SetupFlow: FunctionComponent<{ view: string }> };
      return renderToStaticMarkup(createElement(SetupFlow, { view: 'study' }));
    };
    expect(await page({ ...studying([0, 6]), time: '19:30' })).not.toContain('Different time at weekends');
    expect(await page({ ...studying([1, 6]), time: '19:30' })).toContain('Different time at weekends');
  });
  it('study: saved with weekend days only, the study takes the study time and no weekend time is kept', async () => {
    await withStudy();
    expect(F.saveArea('study', { ...studying([0, 6]), time: '19:30', timeWeekend: '10:00' })).toBeNull();
    expect(setupOf().studyAtWeekend).toBeUndefined();
    expect([studyOn(6)?.s, studyOn(0)?.s]).toEqual(['19:30', '19:30']);
  });
  it('study: Settings’ plans moved to weekends only drop the weekend time', async () => {
    await withStudy();
    expect(F.saveArea('study', { ...studying([1, 6]), time: '19:30', timeWeekend: '10:00' })).toBeNull();
    expect(setupOf().studyAtWeekend).toBe('10:00');
    const [p] = studyPlans();
    if (!p) throw new Error('no plan');
    expect(savePlans([{ ...p, days: [60, 0, 0, 0, 0, 0, 60] }], MON).ok).toBe(true);
    expect(setupOf().studyAtWeekend).toBeUndefined();
    expect(setupOf().studyAt).toBe('19:30');
  });
});

describe('Review of 31 Dec: real weekend workouts, a stored weekday time, and moves following the week', () => {
  it('M1: a workout placed on Saturday outside the lift days keeps the switch, and its 10:00 after an Exercise save', async () => {
    await withDay();
    expect(F.saveArea('exercise', tom({ liftAvail: WEEKDAYS }))).toBeNull();
    // A goal plan's days, a cardio card or Plan week can put a workout on Saturday though only weekdays were given.
    expect(setGymDays([1, 3, 6]).ok).toBe(true);
    const sat = gymOn(6);
    if (!sat) throw new Error('no Saturday workout');
    Object.assign(sat, { s: '10:00', e: '10:45' });
    F._resetFlowForTest();
    const d = F.draftOf('exercise');
    expect(F.weekendGym(d)).toBe(true);
    expect(d).toMatchObject({ gymTime: '21:00', gymTimeWeekend: '10:00' });
    expect(F.saveArea('exercise', { ...d, liftMins: 60 })).toBeNull();
    expect(gymOn(6)?.s).toBe('10:00');
    expect(gymOn(1)?.s).toBe('21:00');
  });
  it('M2: 2 workouts moved onto the weekend keep the weekday time for later (Setup.gymAt)', async () => {
    await withDay();
    expect(F.saveArea('exercise', tom({ lifts: 2, gymTimeWeekend: '10:00' }))).toBeNull();
    expect(setupOf()).toMatchObject({ gymAt: '21:00', gymAtWeekend: '10:00' });
    expect(setGymDays([6, 0]).ok).toBe(true);
    expect([gymOn(6)?.s, gymOn(0)?.s]).toEqual(['10:00', '10:00']);
    F._resetFlowForTest();
    expect(F.draftOf('exercise')).toMatchObject({ gymTime: '21:00', gymTimeWeekend: '10:00' });
    expect(F.weekendGym(F.draftOf('exercise'))).toBe(true);
    // One back onto Monday: the weekday time.
    expect(setGymDays([1, 6]).ok).toBe(true);
    expect(gymOn(1)).toMatchObject({ s: '21:00', e: '21:45' });
  });
  it('M2: gymAt is cleaned as the Worker cleans it, and goes with the weekend time', async () => {
    const keep = (o: Record<string, unknown>) => cleanDoc('cfg', { t: 1, data: { settings: { setup: o } } }).data;
    expect(setupOf(keep({ gymAt: '21:00', gymAtWeekend: '10:00' })).gymAt).toBe('21:00');
    expect(setupOf(keep({ gymAt: '', gymAtWeekend: '10:00' })).gymAt).toBe('');
    expect(setupOf(keep({ gymAt: '9pm', gymAtWeekend: '10:00' })).gymAt).toBeUndefined();
    // Never without the weekend time it is kept beside (review nit).
    expect(setupOf(keep({ gymAt: '21:00' })).gymAt).toBeUndefined();
    await withDay();
    expect(F.saveArea('exercise', tom({ gymTimeWeekend: '10:00' }))).toBeNull();
    expect(setupOf().gymAt).toBe('21:00');
    F._resetFlowForTest();
    expect(F.saveArea('exercise', { ...F.draftOf('exercise'), gymTimeWeekend: null })).toBeNull();
    expect(setupOf().gymAt).toBeUndefined();
    expect(setupOf().gymAtWeekend).toBeUndefined();
  });
  it('S1: a move onto the weekend takes the real weekend workout’s time over the stored one', async () => {
    await withDay();
    expect(F.saveArea('exercise', tom({ gymTimeWeekend: '10:00' }))).toBeNull();
    expect(gymDays()).toEqual([1, 3, 5]);
    const move = (from: number, to: number, at?: { s: string; e: string }) =>
      A.moveWorkout({
        from: addD(MON, (from + 6) % 7),
        id: gymOn(from)?.id ?? '',
        to: addD(MON, (to + 6) % 7),
        mode: 'every',
        today: MON,
        ...(at ? { at } : {}),
      });
    expect(move(5, 6, { s: '11:00', e: '11:45' }).ok).toBe(true);
    expect(gymOn(6)?.s).toBe('11:00');
    expect(move(3, 0).ok).toBe(true);
    expect(gymOn(0)).toMatchObject({ s: '11:00', e: '11:45' });
  });
  it('S1: gym days changed onto the weekend take the real weekend workout’s time over the stored one', () => {
    const sch: Record<number, Block[]> = {
      1: [{ id: 'g1', s: '21:00', e: '21:45', label: 'Gym session', kind: 'gym' }],
      3: [{ id: 'g3', s: '21:00', e: '21:45', label: 'Gym session', kind: 'gym' }],
      6: [{ id: 'g6', s: '11:00', e: '11:45', label: 'Gym session', kind: 'gym' }],
    };
    expect(gymSchedule(sch, [1, 6, 0], [1, 3, 6], undefined, { we: '10:00' })[0]?.[0]).toMatchObject({
      id: 'g3',
      s: '11:00',
    });
  });
  it('S2: a move off the weekend takes the weekday time with no weekend time kept: Plan week Fri→Sat, then Exercise', async () => {
    await withDay();
    expect(F.saveArea('exercise', tom({ liftAvail: WEEKDAYS }))).toBeNull();
    expect(setupOf().gymAtWeekend).toBeUndefined();
    expect(gymDays()).toEqual([1, 3, 5]);
    const r = A.moveWorkout({
      from: addD(MON, 4),
      id: gymOn(5)?.id ?? '',
      to: addD(MON, 5),
      mode: 'every',
      today: MON,
      at: { s: '10:00', e: '10:45' },
    });
    expect(r.ok).toBe(true);
    expect(gymOn(6)?.s).toBe('10:00');
    F._resetFlowForTest();
    expect(F.saveArea('exercise', { ...F.draftOf('exercise'), liftMins: 60 })).toBeNull();
    const fri = gymOn(5);
    expect(fri?.s).toBe('21:00');
    expect(gymOn(6)).toBeUndefined();
  });
  it('S2: gymTimeFor: off the weekend, the weekday workout’s time whether or not a weekend time is kept', () => {
    const sch: Record<number, Block[]> = {
      1: [{ id: 'g1', s: '21:00', e: '21:45', label: 'Gym session', kind: 'gym' }],
      6: [{ id: 'g6', s: '10:00', e: '10:45', label: 'Gym session', kind: 'gym' }],
    };
    expect(gymSchedule(sch, [1, 3], [1, 6])[3]?.[0]).toMatchObject({ id: 'g6', s: '21:00', e: '21:45' });
  });
  it('S1: a new day with no workout on its side takes the time kept for it; with one there, that workout’s', () => {
    const g = (id: string, at: string): Block =>
      at
        ? { id, s: at, e: '21:45', label: 'Gym session', kind: 'gym' }
        : { id, s: '', e: '', m: 45, label: 'Gym session', kind: 'gym' };
    const kept = { wk: '21:00', we: '10:00' };
    // A Saturday at 11:00 already: a new Sunday takes 11:00, not the 10:00 kept.
    expect(
      gymSchedule(
        { 1: [g('g1', '21:00')], 6: [{ ...g('g6', '11:00'), e: '11:45' }] },
        [1, 6, 0],
        [1, 6],
        () => 'n',
        kept,
      )[0]?.[0]?.s,
    ).toBe('11:00');
    // No weekend workout: a new Sunday takes the 10:00 kept.
    expect(gymSchedule({ 1: [g('g1', '21:00')] }, [1, 0], [1], () => 'n', kept)[0]?.[0]).toMatchObject({
      s: '10:00',
      e: '10:45',
    });
    // No weekday workout: a new Monday takes the 21:00 kept.
    expect(
      gymSchedule({ 6: [{ ...g('g6', '10:00'), e: '10:45' }] }, [1, 6], [6], () => 'n', kept)[1]?.[0],
    ).toMatchObject({ s: '21:00' });
  });
  it('nit: off the weekend, a weekday workout with a time is preferred to one at no time', () => {
    const sch: Record<number, Block[]> = {
      1: [{ id: 'g1', s: '', e: '', m: 45, label: 'Gym session', kind: 'gym' }],
      3: [{ id: 'g3', s: '21:00', e: '21:45', label: 'Gym session', kind: 'gym' }],
      6: [{ id: 'g6', s: '10:00', e: '10:45', label: 'Gym session', kind: 'gym' }],
    };
    expect(gymSchedule(sch, [1, 3, 5], [1, 3, 6])[5]?.[0]).toMatchObject({ id: 'g6', s: '21:00' });
  });
});

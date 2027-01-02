// G3a (31 Dec, fine-comb H1): a new plan starts on the day set-up is finished, not the Monday of that week. The days
// before it that week are read-only and don't count, and the first week counts its share. A Monday sign-up is as it
// was. Made-up data only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import * as F from '../../src/app/lib/flow.ts';
import { cfg, putDay } from '../../src/app/lib/docs.ts';
import {
  beforeStart,
  dayLocked,
  firstDay,
  firstWeekStats,
  firstWeekTargets,
  weekDays,
  weekOnPlan,
  weekScore,
  weekStats,
} from '../../src/app/lib/dated.ts';
import { review } from '../../src/app/lib/week.ts';
import { checkWeek } from '../../src/app/lib/weekcheck.ts';
import { setUi, toastMsg } from '../../src/app/lib/ui.ts';
import { defaultAnswers } from '../../src/app/lib/setup.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { endFlow } from '../../src/app/lib/changes/plan.ts';
import { setStudyExam, setTrainingWeeks } from '../../src/app/lib/changes/goals.ts';
import { loadGoals, studyPhases, weeksOf } from '../../src/shared/model/goals.ts';
import { useDocs } from '../fixtures.ts';

const docs = useDocs;

const MON = '2026-12-28',
  WED = '2026-12-30',
  FRI = '2027-01-01',
  SAT = '2027-01-02',
  SUN = '2027-01-03',
  NEXT = '2027-01-04';
const at = (d: string): void => {
  vi.setSystemTime(new Date(`${d}T12:00:00`));
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => vi.useRealTimers());

/** A first run on the day the clock says, with Exercise only (weights three days a week), not yet set up; or with the
 *  areas given. */
async function made(
  areas: { exercise: boolean; study: boolean; diet: boolean; planner: boolean; habits?: boolean } = {
    exercise: true,
    study: false,
    diet: false,
    planner: false,
  },
): Promise<void> {
  docs();
  const { finishFirstRun } = await import('../../src/app/lib/firstrun.ts');
  F._resetFlowForTest();
  expect(
    await finishFirstRun(
      {
        first: 'Ben',
        last: '',
        handle: '',
        sex: 'male',
        born: '1996-03',
        areas,
        pic: null,
      },
      false,
      { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null },
    ),
  ).toBe(true);
  // Your day, asked first for Exercise, Study or Habits (set-up audit C2): answered the day the plan is made.
  if (F.flowView() === 'planner')
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '07:00', bed: '22:30', works: false })).toBeNull();
}
/** Exercise set up: the last area, so set-up is finished. */
function setUp(): void {
  expect(
    F.saveArea('exercise', {
      ...F.exDraft(),
      cardio: 'no',
      cardioSet: 'no',
      gym: true,
      lifts: 3,
      place: 'gym',
      equip: 'mix',
      level: 'new',
      aim: 'general',
      split: 'fb3',
      liftAvail: [1, 3, 5],
      cardioAvail: [1, 3, 5],
      liftMins: 45,
    } as F.ExDraft),
  ).toBeNull();
  expect(cfg().settings.setup?.flow).toBeUndefined();
}
async function signUp(d: string): Promise<void> {
  at(d);
  await made();
  setUp();
}

/** A screen's words, its tags taken out. */
async function words(file: string, name: string): Promise<string> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, FunctionComponent>;
  return renderToStaticMarkup(createElement(m[name] as FunctionComponent))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
}

describe('a Saturday join with Mon/Wed/Fri weights: no workout target that week, anywhere', () => {
  it('Exercise, You and Week review show no "0 of 0" and no score; Monday has no review card', async () => {
    await signUp(SAT);
    setUi({ date: SAT, tab: 'gym', week: SAT });
    const ex = await words('views/train/Home.tsx', 'Train');
    expect(ex).not.toMatch(/Lifts \d+ of/);
    expect(ex).not.toContain('0 of 0');
    setUi({ tab: 'you' });
    const you = await words('views/You.tsx', 'YouTab');
    expect(you).not.toMatch(/Workouts \d+ of/);
    const wk = await words('views/Week.tsx', 'Week');
    expect(wk).not.toContain('Targets');
    expect(wk).not.toMatch(/\d+% of your plan/);
    at(NEXT);
    setUi({ date: NEXT, tab: 'today' });
    expect(review(NEXT, 9)).toBeNull();
    expect(await words('views/Today.tsx', 'Today')).not.toMatch(/of your plan/);
  });
});

describe('a workout done anyway in a first week with no workout target: the count alone, never "x of 0"', () => {
  it('Done, You and Exercise say "1 lift" / "Workouts 1" / "Lifts 1"', async () => {
    await signUp(SAT);
    putDay(SAT, { gym: { choice: cfg().order[0] ?? '', done: true } });
    setUi({ date: SAT, tab: 'gym', week: SAT });
    const done = await words('views/train/Home.tsx', 'Train');
    expect(done).toContain('1 lift this week');
    expect(done).not.toMatch(/ of 0/);
    setUi({ tab: 'you' });
    const you = await words('views/You.tsx', 'YouTab');
    expect(you).toMatch(/Workouts 1 this week/);
    expect(you).not.toMatch(/ of 0/);
    at(SUN);
    setUi({ date: SUN, tab: 'gym' });
    const ex = await words('views/train/Home.tsx', 'Train');
    expect(ex).toMatch(/Lifts 1 /);
    expect(ex).not.toMatch(/ of 0/);
  });
});

describe('set-up that ends on the habits pages starts the plan that day too', () => {
  const habitsOnly = { exercise: false, study: false, diet: false, planner: false, habits: true };
  it('only Habits picked: made on Friday, its habits saved on Saturday, the plan starts on Saturday', async () => {
    at(FRI);
    await made(habitsOnly);
    expect(cfg().settings.setup?.flow).toBe(true);
    at(SAT);
    expect(F.savePicks(new Set(['steps']), new Set())).toBeNull();
    expect(F.finishHabits()).toBeNull();
    expect(cfg().settings.setup?.flow).toBeUndefined();
    expect(cfg().settings.start).toBe(SAT);
    expect(beforeStart(FRI)).toBe(true);
  });
  it('only Habits picked, then no habit chosen: set-up ends there, and the plan starts that day', async () => {
    at(FRI);
    await made(habitsOnly);
    at(SAT);
    expect(F.savePicks(new Set(), new Set())).toBeNull();
    expect(cfg().settings.setup?.flow).toBeUndefined();
    expect(cfg().settings.track.habits).toBe(false);
    expect(cfg().settings.start).toBe(SAT);
  });
});

describe('set-up run from Sunday into Monday', () => {
  it('a training length chosen on Sunday runs from the Monday the plan starts, not the week before', async () => {
    at(SUN);
    await made();
    expect(setTrainingWeeks(8, SUN).ok).toBe(true);
    // Set on Sunday: from that week's Monday until set-up finishes.
    expect(loadGoals(cfg().goals).goals.training).toMatchObject({ kind: 'dated', start: MON });
    at(NEXT);
    endFlow();
    expect(cfg().settings.start).toBe(NEXT);
    expect(loadGoals(cfg().goals).goals.training).toMatchObject({
      kind: 'dated',
      start: NEXT,
      end: addD(NEXT, 8 * 7 - 1),
    });
  });
  it('an exam date given on Sunday: the study goal runs from the plan’s start, not the week before', async () => {
    at(SUN);
    await made({ exercise: true, study: true, diet: false, planner: false });
    const exam = addD(NEXT, 9 * 7 + 2);
    expect(setStudyExam(exam, SUN).ok).toBe(true);
    expect(loadGoals(cfg().goals).goals.study).toMatchObject({ kind: 'dated', start: SUN, end: exam });
    at(NEXT);
    endFlow();
    const g = loadGoals(cfg().goals).goals.study;
    expect(g).toMatchObject({ kind: 'dated', start: NEXT, end: exam });
    // Its phases are worked out for the weeks from the plan's start (ten, not eleven).
    expect(g.kind === 'dated' && weeksOf(g)).toBe(10);
    expect(g.kind === 'dated' && g.phases).toEqual(studyPhases(10));
  });
  it('finished the same week: the training length is as it was set', async () => {
    at(FRI);
    await made();
    expect(setTrainingWeeks(8, FRI).ok).toBe(true);
    at(SAT);
    endFlow();
    expect(cfg().settings.start).toBe(SAT);
    expect(loadGoals(cfg().goals).goals.training).toMatchObject({ kind: 'dated', start: MON, end: addD(MON, 55) });
  });
});

describe('a new plan starts on the day set-up is finished', () => {
  it('a new plan and set-up’s answers are dated today, not the Monday of the week', () => {
    at(SAT);
    expect(defaultCfg().settings.start).toBe(SAT);
    expect(defaultAnswers().start).toBe(SAT);
  });
  it('Saturday: the plan starts on Saturday, and Monday to Friday are read-only', async () => {
    await signUp(SAT);
    expect(cfg().settings.start).toBe(SAT);
    for (let x = MON; x < SAT; x = addD(x, 1)) {
      expect(beforeStart(x)).toBe(true);
      expect(dayLocked(x)).toBe(true);
    }
    expect(beforeStart(SAT)).toBe(false);
    expect(beforeStart(SUN)).toBe(false);
    // Nothing on Monday 28 Dec can be ticked off.
    setUi({ date: MON });
    A.tick('anything');
    expect(toastMsg).toBe("Your plan starts Sat 2 Jan: days before it can't be changed");
  });
  it('Saturday: the week strip and Week review read Monday to Friday as before the plan, not missed', async () => {
    await signUp(SAT);
    const w = weekOnPlan(SAT);
    expect(w.days.slice(0, 5).map((x) => x.state)).toEqual(['before', 'before', 'before', 'before', 'before']);
    expect(w.of).toBe(0);
    expect(
      weekDays(SAT)
        .days.slice(0, 5)
        .every((x) => x.before),
    ).toBe(true);
  });
  it('Saturday: nothing planned from Saturday, so the first week isn’t scored and has no review; no week before it is asked about', async () => {
    await signUp(SAT);
    at(NEXT);
    expect(firstDay()).toBe(SAT);
    const w = weekOnPlan(SUN, NEXT);
    expect(w.days.slice(0, 5).every((x) => x.state === 'before')).toBe(true);
    // Workouts: the gym days planned from Saturday (none: weights are Mon/Wed/Fri), so nothing to score and no review
    // (never "0% of your plan" for a weekend with nothing planned).
    expect(firstWeekStats(weekStats(SUN)).liftTarget).toBe(0);
    expect(firstWeekTargets(SUN)).toEqual([]);
    expect(weekScore(SUN, NEXT)).toBeNull();
    expect(review(NEXT, 9)).toBeNull();
    expect(weekScore(addD(MON, -7), NEXT)).toBeNull();
    expect(checkWeek(NEXT)).toBe(MON);
    expect(checkWeek(addD(MON, 1))).toBeNull();
  });
  it('Wednesday: the plan starts on Wednesday; Monday and Tuesday are read-only', async () => {
    await signUp(WED);
    expect(cfg().settings.start).toBe(WED);
    expect(beforeStart(MON)).toBe(true);
    expect(beforeStart(addD(MON, 1))).toBe(true);
    expect(beforeStart(WED)).toBe(false);
    expect(
      weekOnPlan(WED)
        .days.map((x) => x.state)
        .slice(0, 2),
    ).toEqual(['before', 'before']);
  });
  it('first-week workouts are the gym days planned from the start: Wednesday 2, Thursday 1 (Mon/Wed/Fri)', async () => {
    await signUp(WED);
    expect(firstWeekStats(weekStats(WED)).liftTarget).toBe(2);
    expect(weekScore(WED, WED)?.parts.find((x) => x.k === 'lifts')?.of).toBe(2);
    await signUp(addD(WED, 1));
    expect(firstWeekStats(weekStats(addD(WED, 1))).liftTarget).toBe(1);
    expect(weekScore(addD(WED, 1), addD(WED, 1))?.parts.find((x) => x.k === 'lifts')?.of).toBe(1);
  });
  it('Monday: unchanged, the plan starts that Monday and no day is read-only', async () => {
    await signUp(MON);
    expect(cfg().settings.start).toBe(MON);
    expect(weekOnPlan(MON).days.some((x) => x.state === 'before')).toBe(false);
    expect(weekScore(MON, MON)?.parts.find((x) => x.k === 'lifts')?.of).toBe(3);
  });
  it('set-up finished on a later day than the plan was made: the plan starts the day it was finished', async () => {
    at(FRI);
    await made();
    at(SAT);
    setUp();
    expect(cfg().settings.start).toBe(SAT);
    expect(beforeStart(FRI)).toBe(true);
  });
  it('a plan already in use never has its start moved when a leftover first-run flag ends', async () => {
    at(FRI);
    await made();
    // Something counted is logged on Friday (a second phone, say), then set-up is finished on Saturday.
    putDay(FRI, { t: { x: { k: 'study', m: 30 } } } as never);
    expect(cfg().settings.start).toBe(FRI);
    at(SAT);
    setUp();
    expect(cfg().settings.start).toBe(FRI);
  });
});

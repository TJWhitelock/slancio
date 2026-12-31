// G3a (31 Dec, fine-comb H1): a new plan starts on the day set-up is finished, not the Monday of that week. The days
// before it that week are read-only and don't count, and the first week counts its share. A Monday sign-up is as it
// was. Made-up data only; the clock is pinned.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import * as F from '../../src/app/lib/flow.ts';
import { cfg, putDay } from '../../src/app/lib/docs.ts';
import { beforeStart, dayLocked, firstDay, weekDays, weekOnPlan, weekScore } from '../../src/app/lib/dated.ts';
import { review } from '../../src/app/lib/week.ts';
import { checkWeek } from '../../src/app/lib/weekcheck.ts';
import { setUi, toastMsg } from '../../src/app/lib/ui.ts';
import { defaultAnswers } from '../../src/app/lib/setup.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { addD } from '../../src/shared/model/dates.ts';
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

/** A first run on the day the clock says, with Exercise only (weights three days a week), not yet set up. */
async function made(): Promise<void> {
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
        areas: { exercise: true, study: false, diet: false, planner: false },
        planBy: 'days',
        pic: null,
      },
      false,
      { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null },
    ),
  ).toBe(true);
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
      avail: [1, 3, 5],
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
  it('Saturday: the first review scores the days from Saturday only, and no week before it is scored or asked about', async () => {
    await signUp(SAT);
    at(NEXT);
    expect(firstDay()).toBe(SAT);
    const w = weekOnPlan(SUN, NEXT);
    expect(w.days.slice(0, 5).every((x) => x.state === 'before')).toBe(true);
    // Workouts: the share for Saturday and Sunday (two days of seven), not the week's three.
    const sc = weekScore(SUN, NEXT);
    expect(sc?.parts.find((x) => x.k === 'lifts')?.of).toBe(1);
    expect(review(NEXT, 9)?.ws).toBe(MON);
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

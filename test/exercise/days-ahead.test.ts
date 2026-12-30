// F4, M5 (fine-comb audit, 30 Dec): the workout each day ahead gets is the rotation walked forward day by day in
// calendar order, everywhere a day ahead is labelled: Your week's preview, Your first week, Today's coming days and
// Exercise (suggestion). Train Tuesday, Wednesday and Thursday, three a week: Full body A, B, A, never A, A, B.
// Made-up people only; the clock is pinned to Monday 28 December.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg, putDay, readDay } from '../../src/app/lib/docs.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { lookMonday, weekRows } from '../../src/app/lib/lastlook.ts';
import { suggestion } from '../../src/app/lib/plan.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { sessionsAhead } from '../../src/shared/model/gymdays.ts';
import { useDocs as loadDocs } from '../fixtures.ts';

const MON = '2026-12-28',
  TUE = '2026-12-29',
  WED = '2026-12-30',
  THU = '2026-12-31';
const run = (o: Partial<FirstRun> = {}): FirstRun => ({
  first: 'Dev',
  last: 'Okafor',
  handle: '',
  sex: 'male',
  born: '1990-05',
  areas: { exercise: true, study: false, diet: false, planner: false },
  planBy: 'days',
  pic: null,
  ...o,
});
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
/** Weight training at a gym, some lifting, general fitness, Tuesday to Thursday, three a week (Full body 3). */
const tueToThu = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  gym: true,
  place: 'gym',
  level: 'some',
  aim: 'general',
  liftMins: 45,
  avail: [2, 3, 4],
  lifts: 3,
  ...o,
});
async function setUp(planBy: FirstRun['planBy'] = 'days', o: Partial<F.ExDraft> = {}): Promise<void> {
  loadDocs();
  F._resetFlowForTest();
  F.startQuick();
  expect(await finishFirstRun(run({ planBy }), false, deps)).toBe(true);
  expect(F.saveArea('exercise', tueToThu(o))).toBeNull();
}
const nameOf = (k: string): string => cfg().workouts[k]?.name ?? k;

beforeEach(() => {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  });
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${MON}T12:00:00Z`));
});
afterEach(() => {
  F._resetFlowForTest();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('sessionsAhead: the rotation walked forward day by day', () => {
  it('Full body 3 on days in session order Wed, Thu, Tue, from a Monday: Tue A, Wed B, Thu A, then B', () => {
    const w = sessionsAhead([3, 4, 2], 2, MON, '2027-01-06');
    expect([...w.entries()]).toEqual([
      [TUE, 0],
      [WED, 1],
      [THU, 0],
      ['2027-01-05', 1],
      ['2027-01-06', 0],
    ]);
  });
  it('as many sessions as days: each day keeps its own session, whichever day it starts on', () => {
    // Push, pull, legs on Wed, Fri, Mon: from a Tuesday, Wednesday is Push, Friday Pull, Monday Legs.
    expect([...sessionsAhead([3, 5, 1], 3, TUE, '2027-01-04').values()]).toEqual([0, 1, 2]);
    expect([...sessionsAhead([3, 5, 1], 3, '2027-01-02', '2027-01-08').values()]).toEqual([2, 0, 1]);
  });
  it('no days or no sessions: nothing', () => {
    expect(sessionsAhead([], 2, MON, THU).size).toBe(0);
    expect(sessionsAhead([2], 0, MON, THU).size).toBe(0);
  });
});

describe('M5: Tue, Wed and Thu, three a week, get A, B, A wherever the days ahead are shown', () => {
  it('Your week (the preview): Tue Full body A, Wed Full body B, Thu Full body A', async () => {
    loadDocs();
    F._resetFlowForTest();
    const days = F.previewWeek(tueToThu(), MON).days,
      line = (day: number): string => days.find((x) => x.day === day)?.items[0]?.line ?? '';
    expect([line(2), line(3), line(4)]).toEqual([
      'Full body A · 45 min',
      'Full body B · 45 min',
      'Full body A · 45 min',
    ]);
  });
  it('the preview set up on a Thursday shows the coming Monday’s week as Your first week does: Tue A, Wed B, Thu A', async () => {
    // Thursday is today's workout (B, its weekday's session in the first week), so next week starts on A.
    loadDocs();
    F._resetFlowForTest();
    const days = F.previewWeek(tueToThu(), THU).days,
      line = (day: number): string => days.find((x) => x.day === day)?.items[0]?.line ?? '';
    expect([line(2), line(3), line(4)]).toEqual([
      'Full body A · 45 min',
      'Full body B · 45 min',
      'Full body A · 45 min',
    ]);
  });
  it('Today and Exercise (suggestion) for the coming days, and Your first week: A, B, A', async () => {
    await setUp();
    expect(exerciseOf(cfg()).plan?.split?.id).toBe('fb3');
    expect([TUE, WED, THU].map((d) => nameOf(suggestion(d).choice))).toEqual([
      'Full body A',
      'Full body B',
      'Full body A',
    ]);
    expect(lookMonday()).toBe(MON);
    expect([TUE, WED, THU].map((d) => weekRows(d)[0]?.label)).toEqual([
      'Full body A · about 45 min',
      'Full body B · about 45 min',
      'Full body A · about 45 min',
    ]);
  });
  it('with Days and times too (the gym at a time): A, B, A', async () => {
    await setUp('times', { gymTime: '18:00' });
    expect([TUE, WED, THU].map((d) => nameOf(suggestion(d).choice))).toEqual([
      'Full body A',
      'Full body B',
      'Full body A',
    ]);
    expect([TUE, WED, THU].map((d) => weekRows(d)[0]?.label)).toEqual([
      'Full body A · about 45 min',
      'Full body B · about 45 min',
      'Full body A · about 45 min',
    ]);
  });
  it('after Tuesday’s A is done, Wednesday is B and Thursday A (never B twice)', async () => {
    await setUp();
    vi.setSystemTime(new Date(`${TUE}T20:00:00Z`));
    const a = suggestion(TUE).choice;
    putDay(TUE, { ...readDay(TUE), gym: { choice: a, done: true } });
    expect(nameOf(a)).toBe('Full body A');
    expect([WED, THU].map((d) => nameOf(suggestion(d).choice))).toEqual(['Full body B', 'Full body A']);
  });
  it('a workout started today (not finished yet) counts for the days after it', async () => {
    await setUp();
    vi.setSystemTime(new Date(`${TUE}T18:30:00Z`));
    putDay(TUE, { ...readDay(TUE), gym: { choice: suggestion(TUE).choice, done: false } });
    expect([WED, THU].map((d) => nameOf(suggestion(d).choice))).toEqual(['Full body B', 'Full body A']);
  });
  it('"Not training today" on Tuesday: Wednesday takes A, Thursday B', async () => {
    await setUp();
    vi.setSystemTime(new Date(`${TUE}T20:00:00Z`));
    putDay(TUE, { ...readDay(TUE), gym: { choice: 'none', done: true } });
    expect([WED, THU].map((d) => nameOf(suggestion(d).choice))).toEqual(['Full body A', 'Full body B']);
  });
  it('today itself is unchanged: the next workout after the last one done', async () => {
    await setUp();
    vi.setSystemTime(new Date(`${WED}T09:00:00Z`));
    putDay(TUE, { gym: { choice: 'fbb', done: true } });
    expect(suggestion(WED).choice).toBe('fba');
  });
});

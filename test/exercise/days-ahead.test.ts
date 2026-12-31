// F4, M5 (fine-comb audit, 30 Dec): the workout each day ahead gets is the rotation walked forward day by day in
// calendar order, everywhere a day ahead is labelled: Your week's preview, Your first week, Today's coming days and
// Exercise (suggestion). Train Tuesday, Wednesday and Thursday, three a week: Full body A, B, A, never A, A, B.
// Made-up people only; the clock is pinned to Monday 28 December.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg, putDay, readDay, save } from '../../src/app/lib/docs.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { lookMonday, weekRows } from '../../src/app/lib/lastlook.ts';
import { beforeStart, spareGym, weekStats } from '../../src/app/lib/dated.ts';
import {
  _walkStepsForTest,
  blocksFor,
  gymDayAhead,
  gymPlannedOn,
  nextUpAt,
  suggestion,
} from '../../src/app/lib/plan.ts';
import * as A from '../../src/app/lib/actions.ts';
import { CLASS_ID } from '../../src/shared/model/defaults.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { sessionsAhead } from '../../src/shared/model/gymdays.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
/** Your week's lines end with the day's time (item 5, 31 Dec): left out here, where only the workouts matter. */
const AT = / · \d\d:\d\d$/;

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
  liftAvail: [2, 3, 4],
  cardioAvail: [2, 3, 4],
  lifts: 3,
  cardioSet: 'no',
  ...o,
});
async function setUp(o: Partial<F.ExDraft> = {}): Promise<void> {
  loadDocs();
  F._resetFlowForTest();
  F.startQuick();
  expect(await finishFirstRun(run(), false, deps)).toBe(true);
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
      line = (day: number): string => days.find((x) => x.day === day)?.items[0]?.line.replace(AT, '') ?? '';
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
      line = (day: number): string => days.find((x) => x.day === day)?.items[0]?.line.replace(AT, '') ?? '';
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
  it('with a gym time too: A, B, A', async () => {
    await setUp({ gymTime: '18:00' });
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

describe('review of F4: Your week again, a log on the way, and the walk kept once per change', () => {
  const NEXT = ['2027-01-05', '2027-01-06', '2027-01-07'];
  it('Your week opened again after A on Tuesday and B on Wednesday: from Thursday, A, then Tue B, Wed A, Thu B, as Today', async () => {
    await setUp();
    vi.setSystemTime(new Date(`${THU}T09:00:00Z`));
    putDay(TUE, { gym: { choice: 'fba', done: true } });
    putDay(WED, { gym: { choice: 'fbb', done: true } });
    expect(nameOf(suggestion(THU).choice)).toBe('Full body A');
    expect(NEXT.map((d) => nameOf(suggestion(d).choice))).toEqual(['Full body B', 'Full body A', 'Full body B']);
    const days = F.previewWeek(tueToThu(), THU).days,
      line = (day: number): string => days.find((x) => x.day === day)?.items[0]?.line.replace(AT, '') ?? '';
    expect([line(2), line(3), line(4)]).toEqual([
      'Full body B · 45 min',
      'Full body A · 45 min',
      'Full body B · 45 min',
    ]);
  });
  it('Your week again with today’s workout already logged: today’s, then the next on the days after', async () => {
    await setUp();
    vi.setSystemTime(new Date(`${THU}T20:00:00Z`));
    putDay(TUE, { gym: { choice: 'fba', done: true } });
    putDay(WED, { gym: { choice: 'fbb', done: true } });
    // Thursday: B chosen in place of A, and finished.
    putDay(THU, { gym: { choice: 'fbb', done: true } });
    expect(NEXT.map((d) => nameOf(suggestion(d).choice))).toEqual(['Full body A', 'Full body B', 'Full body A']);
    const days = F.previewWeek(tueToThu(), THU).days,
      line = (day: number): string => days.find((x) => x.day === day)?.items[0]?.line.replace(AT, '') ?? '';
    expect([line(2), line(3), line(4)]).toEqual([
      'Full body A · 45 min',
      'Full body B · 45 min',
      'Full body A · 45 min',
    ]);
  });
  it('a workout started from workouts since replaced, with nothing logged, doesn’t count (activeGym)', async () => {
    await setUp();
    vi.setSystemTime(new Date(`${TUE}T18:30:00Z`));
    putDay(TUE, { gym: { choice: 'oldupper', done: false } });
    expect([WED, THU].map((d) => nameOf(suggestion(d).choice))).toEqual(['Full body B', 'Full body A']);
  });
  it('the walk is kept between calls (each day walked once), and a log changes it at once', async () => {
    await setUp();
    vi.setSystemTime(new Date(`${TUE}T07:00:00Z`));
    const s0 = _walkStepsForTest();
    expect([THU, WED].map((d) => nameOf(suggestion(d).choice))).toEqual(['Full body A', 'Full body B']);
    // Tuesday and Wednesday walked to reach Thursday; Wednesday's answer then needs no step at all.
    expect(_walkStepsForTest() - s0).toBe(2);
    const s1 = _walkStepsForTest();
    // Tue A, Wed B, Thu A, so next week B, A, B.
    expect(NEXT.map((d) => nameOf(suggestion(d).choice))).toEqual(['Full body B', 'Full body A', 'Full body B']);
    // On from Thursday to next Thursday: 7 more days, each once, however many days are asked for.
    expect(_walkStepsForTest() - s1).toBe(7);
    const s2 = _walkStepsForTest();
    for (const d of [WED, THU, ...NEXT]) suggestion(d);
    expect(_walkStepsForTest()).toBe(s2);
    // "Not training today" on Tuesday: Wednesday takes A, Thursday B, walked afresh.
    putDay(TUE, { ...readDay(TUE), gym: { choice: 'none', done: true } });
    expect([WED, THU].map((d) => nameOf(suggestion(d).choice))).toEqual(['Full body A', 'Full body B']);
    expect(_walkStepsForTest() - s2).toBe(2);
    // And the next day, with nothing logged since: the walk starts again from the new today.
    vi.setSystemTime(new Date(`${WED}T07:00:00Z`));
    expect(nameOf(suggestion(THU).choice)).toBe('Full body B');
  });
});

describe('review of F4 (2): the preview walks the usual week from where the rotation is at its Monday', () => {
  const NEXT_MON = '2027-01-04',
    NEXT = ['2027-01-05', '2027-01-06', '2027-01-07'],
    FRI = '2027-01-01';
  /** The preview's workouts on its gym days, Monday first, and the summary. */
  const previewOf = (draft: F.ExDraft, t: string): { seq: string[]; rest: number[]; summary: string } => {
    const p = F.previewWeek(draft, t),
      gym = F.fillExercise(draft).gymDays ?? [];
    return {
      seq: p.days
        .filter((x) => gym.includes(x.day))
        .map((x) =>
          x.items[0]?.cls === 'r' ? 'Rest' : (x.items[0]?.line ?? '').replace(' · 45 min', '').replace(AT, ''),
        ),
      rest: p.days.filter((x) => x.items[0]?.cls === 'r').map((x) => x.day),
      summary: p.summary,
    };
  };
  /** What Today will show on those days: the workout logged, else the one planned (days with no gym left out). */
  const todayOf = (dates: string[]): string[] =>
    dates
      .filter((d) => readDay(d).gym?.done || gymDayAhead(d))
      .map((d) => nameOf(readDay(d).gym?.done ? (readDay(d).gym?.choice ?? '') : suggestion(d).choice));
  const noRepeat = (seq: string[]): void => {
    for (let i = 1; i < seq.length; i++) expect(seq[i], `${seq.join(', ')}: twice in a row`).not.toBe(seq[i - 1]);
  };
  /** Skips the day's gym block for that day only (as the row's Skip does). */
  const skipGym = (d: string): void => {
    const b = blocksFor(d).base.find((x) => x.kind === 'gym');
    expect(b, `a gym block on ${d}`).toBeTruthy();
    putDay(d, { ...readDay(d), skip: { [b?.id ?? '']: { to: '' } } });
  };
  const gymId = (d: string): string => blocksFor(d).base.find((x) => x.kind === 'gym')?.id ?? '';
  const timed = { gymTime: '18:00' };
  it('today marked Not training: next week A, B, A, as Today', async () => {
    await setUp();
    vi.setSystemTime(new Date(`${TUE}T09:00:00Z`));
    putDay(TUE, { gym: { choice: 'none', done: true } });
    const p = previewOf(tueToThu(), TUE);
    expect(p.seq).toEqual(['Full body A', 'Full body B', 'Full body A']);
    expect(p.seq).toEqual(todayOf(NEXT));
    noRepeat(p.seq);
  });
  it('today’s gym block skipped (the gym at a time): as Today', async () => {
    await setUp(timed);
    vi.setSystemTime(new Date(`${TUE}T09:00:00Z`));
    skipGym(TUE);
    const p = previewOf(tueToThu(timed), TUE);
    expect(p.seq).toEqual(['Full body A', 'Full body B', 'Full body A']);
    expect(p.seq).toEqual(todayOf(NEXT));
    noRepeat(p.seq);
  });
  it('Wednesday skipped ahead of time, today Tuesday: as Today', async () => {
    await setUp(timed);
    vi.setSystemTime(new Date(`${TUE}T09:00:00Z`));
    skipGym(WED);
    const p = previewOf(tueToThu(timed), TUE);
    expect(p.seq).toEqual(todayOf(NEXT));
    noRepeat(p.seq);
  });
  it('Tuesday moved to Monday every week: the workouts follow Today’s order, never twice in a row', async () => {
    await setUp(timed);
    vi.setSystemTime(new Date(`${MON}T07:00:00Z`));
    expect(A.moveWorkout({ from: TUE, id: gymId(TUE), to: MON, mode: 'every', today: MON, now: '07:00' }).ok).toBe(
      true,
    );
    expect(gymPlannedOn(NEXT_MON) && !gymPlannedOn(NEXT[0] ?? '')).toBe(true);
    // Today: Mon A, Wed B, Thu A; next week Mon B, Wed A, Thu B.
    const today = todayOf([NEXT_MON, ...NEXT]);
    expect(today).toEqual(['Full body B', 'Full body A', 'Full body B']);
    const p = previewOf(tueToThu(timed), MON);
    noRepeat(p.seq);
    // This week's preview starts on Monday's A, as Today.
    expect(p.seq[0]).toBe(todayOf([MON])[0]);
    expect(previewOf(tueToThu(timed), TUE).seq).toEqual(today);
  });
  it('a day skipped inside the week shown (Wednesday, today Monday): the usual week, never twice in a row', async () => {
    // Deliberate (O5): the preview is the usual week, so a skip later in the week shown isn't in it, and that day can
    // differ from Today; only today's own day shows what happened.
    await setUp(timed);
    skipGym(WED);
    const p = previewOf(tueToThu(timed), MON);
    expect(p.seq).toEqual(['Full body A', 'Full body B', 'Full body A']);
    noRepeat(p.seq);
    // Today: Tuesday A, Wednesday skipped, Thursday B: the preview's first two.
    expect(todayOf([TUE, WED, THU])).toEqual(p.seq.slice(0, 2));
  });
  it('a workout moved just this week inside the week shown (Wednesday to Friday): the usual week, as Today’s order', async () => {
    await setUp(timed);
    vi.setSystemTime(new Date(`${MON}T07:00:00Z`));
    expect(A.moveWorkout({ from: WED, id: gymId(WED), to: FRI, mode: 'week', today: MON, now: '07:00' }).ok).toBe(true);
    const today = todayOf([TUE, WED, THU, FRI]);
    expect(today).toEqual(['Full body A', 'Full body B', 'Full body A']);
    const p = previewOf(tueToThu(timed), MON);
    expect(p.seq).toEqual(today);
    noRepeat(p.seq);
  });
  it('a Monday with B logged (days Mon, Wed, Fri): Mon B, Wed A, Fri B, as Today', async () => {
    await setUp({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] });
    vi.setSystemTime(new Date(`${MON}T20:00:00Z`));
    putDay(MON, { gym: { choice: 'fbb', done: true } });
    const p = previewOf(tueToThu({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }), MON);
    expect(p.seq).toEqual(['Full body B', 'Full body A', 'Full body B']);
    expect(p.seq).toEqual(todayOf([MON, WED, FRI]));
    noRepeat(p.seq);
  });
  it('a class day (the lift target met by Monday’s B): the walked workout, never Rest, and seven days in the summary', async () => {
    await setUp({ ...timed, liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] });
    vi.setSystemTime(new Date(`${MON}T20:00:00Z`));
    putDay(MON, { gym: { choice: 'fbb', done: true } });
    const c = cfg();
    c.settings.pilates = 1;
    c.settings.lifts = 1;
    save('cfg');
    // Today offers a class on Wednesday.
    expect(suggestion(WED).choice).toBe(CLASS_ID);
    const p = previewOf(tueToThu({ ...timed, liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }), MON);
    expect(p.seq).toEqual(['Full body B', 'Full body A', 'Full body B']);
    expect(p.rest).toEqual([2, 4, 6, 0]);
    expect(p.summary).toBe('3 weights · 4 rest days');
  });
  /** The second week on Mon, Wed and Fri: B on Wednesday and A on Friday logged, today Monday 4 January. */
  async function secondWeek(o: Partial<F.ExDraft>): Promise<void> {
    await setUp({ ...o, liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] });
    putDay(WED, { gym: { choice: 'fbb', done: true } });
    putDay(FRI, { gym: { choice: 'fba', done: true } });
    vi.setSystemTime(new Date(`${NEXT_MON}T09:00:00Z`));
  }
  const NEXT_WED = '2027-01-06',
    NEXT_FRI = '2027-01-08';
  it('the second week, today Monday marked Not training: no workout today, then Wed B, Fri A, as Today', async () => {
    await secondWeek({});
    putDay(NEXT_MON, { gym: { choice: 'none', done: true } });
    expect(todayOf([NEXT_WED, NEXT_FRI])).toEqual(['Full body B', 'Full body A']);
    const p = previewOf(tueToThu({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }), NEXT_MON);
    expect(p.seq).toEqual(['Rest', 'Full body B', 'Full body A']);
    expect(p.summary).toBe('2 weights · 5 rest days');
  });
  it('the second week, today Monday’s gym block skipped: no workout today, then Wed B, Fri A, as Today', async () => {
    await secondWeek(timed);
    skipGym(NEXT_MON);
    expect(todayOf([NEXT_MON, NEXT_WED, NEXT_FRI])).toEqual(['Full body B', 'Full body A']);
    const p = previewOf(tueToThu({ ...timed, liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }), NEXT_MON);
    expect(p.seq).toEqual(['Rest', 'Full body B', 'Full body A']);
    expect(p.summary).toBe('2 weights · 5 rest days');
  });
  it('the second week, a class picked today Monday: no workout today (a class shows Rest), then Wed B, Fri A, as Today', async () => {
    await secondWeek({});
    putDay(NEXT_MON, { gym: { choice: CLASS_ID, done: false } });
    expect(todayOf([NEXT_WED, NEXT_FRI])).toEqual(['Full body B', 'Full body A']);
    const p = previewOf(tueToThu({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }), NEXT_MON);
    expect(p.seq).toEqual(['Rest', 'Full body B', 'Full body A']);
    expect(p.seq.slice(1)).toEqual(todayOf([NEXT_WED, NEXT_FRI]));
    noRepeat(p.seq.filter((x) => x !== 'Rest'));
  });
  it('the second week, Monday’s workout moved to Tuesday just this week: not a skip, so B, A, B in Today’s order', async () => {
    await secondWeek(timed);
    const NEXT_TUE = NEXT[0] ?? '';
    expect(
      A.moveWorkout({ from: NEXT_MON, id: gymId(NEXT_MON), to: NEXT_TUE, mode: 'week', today: NEXT_MON, now: '07:00' })
        .ok,
    ).toBe(true);
    const today = todayOf([NEXT_MON, NEXT_TUE, NEXT_WED, NEXT_FRI]);
    expect(today).toEqual(['Full body B', 'Full body A', 'Full body B']);
    const p = previewOf(tueToThu({ ...timed, liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }), NEXT_MON);
    expect(p.seq).toEqual(today);
    noRepeat(p.seq);
  });
  it('the same day and Not training, the same days or other days: both walk from A, as Today', async () => {
    await setUp();
    vi.setSystemTime(new Date(`${TUE}T09:00:00Z`));
    putDay(TUE, { gym: { choice: 'none', done: true } });
    const same = previewOf(tueToThu(), TUE),
      other = previewOf(tueToThu({ liftAvail: [2, 4, 6], cardioAvail: [2, 4, 6] }), TUE);
    expect(
      [...(F.fillExercise(tueToThu({ liftAvail: [2, 4, 6], cardioAvail: [2, 4, 6] })).gymDays ?? [])].sort(
        (a, b) => a - b,
      ),
    ).toEqual([2, 4, 6]);
    expect(same.seq).toEqual(todayOf(NEXT));
    expect(other.seq).toEqual(same.seq);
    noRepeat(other.seq);
  });
  it('a draft on other days, today Monday with nothing logged: Mon A, Wed B, Fri A', async () => {
    await setUp();
    const draft = tueToThu({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] });
    expect([...(F.fillExercise(draft).gymDays ?? [])].sort((a, b) => a - b)).toEqual([1, 3, 5]);
    expect(previewOf(draft, MON).seq).toEqual(['Full body A', 'Full body B', 'Full body A']);
  });
  it('a draft on other days with Thursday’s A logged (B was up next by its weekday): Mon B, Wed A, Thu B', async () => {
    await setUp();
    vi.setSystemTime(new Date(`${THU}T20:00:00Z`));
    expect(nameOf(suggestion(THU).choice)).toBe('Full body B');
    putDay(THU, { gym: { choice: 'fba', done: true } });
    const draft = tueToThu({ liftAvail: [1, 3, 4], cardioAvail: [1, 3, 4] });
    expect([...(F.fillExercise(draft).gymDays ?? [])].sort((a, b) => a - b)).toEqual([1, 3, 4]);
    expect(previewOf(draft, THU).seq).toEqual(['Full body B', 'Full body A', 'Full body B']);
  });
});

describe('Combined (F1 × F4): a busy week’s optional leftover, not done, is not taken as done by the walk', () => {
  const NEXT = ['2027-01-05', '2027-01-06', '2027-01-07'],
    FRI = '2027-01-01';
  /** Tue to Thu, three a week, the week of 28 December planned Busy (two workouts), Tuesday’s A and Wednesday’s B done. */
  async function busyTwoDone(): Promise<void> {
    await setUp();
    const c = cfg();
    c.busy = [MON];
    save('cfg');
    putDay(TUE, { gym: { choice: 'fba', done: true } });
    putDay(WED, { gym: { choice: 'fbb', done: true } });
  }
  const previewSeq = (t: string): string[] => {
    const days = F.previewWeek(tueToThu(), t).days;
    return [2, 3, 4].map((day) => days.find((x) => x.day === day)?.items[0]?.line.replace(AT, '') ?? '');
  };
  it('the target met by Wednesday: Thursday’s A is optional (spareGym), so next Tuesday gets that A, then B, A', async () => {
    await busyTwoDone();
    vi.setSystemTime(new Date(`${WED}T20:00:00Z`));
    expect(weekStats(THU).liftTarget).toBe(2);
    expect(spareGym(THU)).toBe(true);
    // Thursday itself still offers the leftover A (Nice to do on Today).
    expect(nameOf(suggestion(THU).choice)).toBe('Full body A');
    expect(NEXT.map((d) => nameOf(suggestion(d).choice))).toEqual(['Full body A', 'Full body B', 'Full body A']);
    // What the walk says is up next after Thursday, and at next week's Monday: A both times.
    expect(nextUpAt(FRI)).toBe('fba');
    expect(nextUpAt('2027-01-04')).toBe('fba');
    // Your week opened on Wednesday shows the coming Monday’s week walked from there: A, B, A.
    expect(lookMonday(WED)).toBe('2027-01-04');
    expect(previewSeq(WED)).toEqual(['Full body A · 45 min', 'Full body B · 45 min', 'Full body A · 45 min']);
  });
  it('on the leftover day itself, not done yet: next week still starts on that A', async () => {
    await busyTwoDone();
    vi.setSystemTime(new Date(`${THU}T09:00:00Z`));
    expect(spareGym(THU)).toBe(true);
    expect(nameOf(suggestion(THU).choice)).toBe('Full body A');
    expect(NEXT.map((d) => nameOf(suggestion(d).choice))).toEqual(['Full body A', 'Full body B', 'Full body A']);
    expect(nextUpAt('2027-01-04')).toBe('fba');
    expect(previewSeq(THU)).toEqual(['Full body A · 45 min', 'Full body B · 45 min', 'Full body A · 45 min']);
  });
  it('done anyway, it counts: next week B, A, B', async () => {
    await busyTwoDone();
    vi.setSystemTime(new Date(`${THU}T20:00:00Z`));
    putDay(THU, { gym: { choice: 'fba', done: true } });
    expect(NEXT.map((d) => nameOf(suggestion(d).choice))).toEqual(['Full body B', 'Full body A', 'Full body B']);
    expect(nextUpAt('2027-01-04')).toBe('fbb');
  });
  it('a normal week (not optional): Thursday’s A is taken as done as before, next week B, A, B', async () => {
    await setUp();
    vi.setSystemTime(new Date(`${WED}T20:00:00Z`));
    putDay(TUE, { gym: { choice: 'fba', done: true } });
    putDay(WED, { gym: { choice: 'fbb', done: true } });
    expect(spareGym(THU)).toBe(false);
    expect(NEXT.map((d) => nameOf(suggestion(d).choice))).toEqual(['Full body B', 'Full body A', 'Full body B']);
    expect(nextUpAt(FRI)).toBe('fbb');
    expect(previewSeq(WED)).toEqual(['Full body B · 45 min', 'Full body A · 45 min', 'Full body B · 45 min']);
  });
  it('the target not met yet (only Tuesday done): Thursday is not optional and counts on the walk', async () => {
    await setUp();
    const c = cfg();
    c.busy = [MON];
    save('cfg');
    vi.setSystemTime(new Date(`${WED}T09:00:00Z`));
    putDay(TUE, { gym: { choice: 'fba', done: true } });
    expect(spareGym(THU)).toBe(false);
    // Wed B, Thu A planned and taken as done, so next week B, A, B.
    expect([WED, THU].map((d) => nameOf(suggestion(d).choice))).toEqual(['Full body B', 'Full body A']);
    expect(NEXT.map((d) => nameOf(suggestion(d).choice))).toEqual(['Full body B', 'Full body A', 'Full body B']);
  });
});

describe('Combined (O7 × F4): a plan that starts in the future', () => {
  const NEXT_MON = '2027-01-04',
    NEXT = ['2027-01-05', '2027-01-06', '2027-01-07'];
  async function startsOn(d: string): Promise<void> {
    await setUp();
    const c = cfg();
    c.settings.start = d;
    save('cfg');
  }
  const previewSeq = (t: string): string[] => {
    const days = F.previewWeek(tueToThu(), t).days;
    return [2, 3, 4].map(
      (day) =>
        days
          .find((x) => x.day === day)
          ?.items[0]?.line?.replace(' · 45 min', '')
          .replace(AT, '') ?? '',
    );
  };
  const names = (ds: string[]): string[] => ds.map((d) => nameOf(suggestion(d).choice));
  /** No workout twice in a row over the gym days given, in date order. */
  const noRepeat = (seq: string[]): boolean => seq.every((x, i) => i === 0 || x !== seq[i - 1]);
  it('starting next Monday: the days before it use up no workout, and walk back from the first week (A, B, A)', async () => {
    await startsOn(NEXT_MON);
    expect(beforeStart(TUE) && beforeStart(THU) && !beforeStart(NEXT_MON)).toBe(true);
    expect(names(NEXT)).toEqual(['Full body A', 'Full body B', 'Full body A']);
    expect(nextUpAt(NEXT_MON)).toBe('fba');
    // G1 (30 Dec): the days before it, shown read-only, walk backwards from the start: Thursday, just before the
    // first week's A, shows B, then A, then B.
    expect(names([TUE, WED, THU])).toEqual(['Full body B', 'Full body A', 'Full body B']);
    expect(noRepeat(names([TUE, WED, THU, ...NEXT]))).toBe(true);
    // Your week opened today: the week shown is all before the start, and walks back from it as Today does.
    expect(previewSeq(MON)).toEqual(names([TUE, WED, THU]));
  });
  it('Your week opened on a Tuesday before the start: the first week, A, B, A, as Today', async () => {
    await startsOn(NEXT_MON);
    vi.setSystemTime(new Date(`${TUE}T09:00:00Z`));
    expect(previewSeq(TUE)).toEqual(['Full body A', 'Full body B', 'Full body A']);
    expect(names(NEXT)).toEqual(['Full body A', 'Full body B', 'Full body A']);
  });
  it('starting on a Wednesday: Tuesday before it uses up nothing and shows the workout before Wednesday’s (B, A, B), in Today, Exercise, Your first week and Your week', async () => {
    // C5: a first week starts on the session for its first day's weekday (Wednesday is A in this split's order).
    await startsOn(WED);
    expect(exerciseOf(cfg()).plan?.split?.weekdays).toEqual([3, 4, 2]);
    const today = names([TUE, WED, THU]);
    expect(today).toEqual(['Full body B', 'Full body A', 'Full body B']);
    expect(names(NEXT)).toEqual(['Full body A', 'Full body B', 'Full body A']);
    expect(nextUpAt(WED)).toBe('fba');
    // Your first week (the week from this Monday) and Your week opened today: as Today.
    expect(lookMonday()).toBe(MON);
    expect([TUE, WED, THU].map((d) => weekRows(d)[0]?.label)).toEqual([
      'Full body B · about 45 min',
      'Full body A · about 45 min',
      'Full body B · about 45 min',
    ]);
    expect(previewSeq(MON)).toEqual(today);
    // On the day it starts, Tuesday (a day gone by, before the start) still shows B.
    vi.setSystemTime(new Date(`${WED}T09:00:00Z`));
    expect(names([TUE, WED, THU])).toEqual(today);
  });
  it('starting on a Thursday, with two gym days before it that week: they walk back from Thursday’s workout', async () => {
    await startsOn(THU);
    expect(beforeStart(TUE) && beforeStart(WED) && !beforeStart(THU)).toBe(true);
    // Thursday, the first day, starts the rotation (C5: B, Thursday's session in the split's order).
    expect(nextUpAt(THU)).toBe('fbb');
    const today = names([TUE, WED, THU]);
    expect(today).toEqual(['Full body B', 'Full body A', 'Full body B']);
    expect(names(NEXT)).toEqual(['Full body A', 'Full body B', 'Full body A']);
    expect(previewSeq(MON)).toEqual(today);
    expect(noRepeat([...today, ...names(NEXT)])).toBe(true);
  });
  it('starting on a Wednesday with B logged that day: Tuesday walks back from the workout done (A), never B twice', async () => {
    await startsOn(WED);
    vi.setSystemTime(new Date(`${WED}T20:00:00Z`));
    putDay(WED, { ...readDay(WED), gym: { choice: 'fbb', done: true, s: '18:00', e: '18:45' } });
    // Today shows the workout logged on Wednesday (B); the days either side of it are A.
    expect(names([TUE, THU])).toEqual(['Full body A', 'Full body A']);
  });
  it('starting on a Wednesday whose gym block names B: Tuesday walks back from it (A), never B twice', async () => {
    await startsOn(WED);
    const c = cfg(),
      day = c.schedule[3] ?? [];
    const g = day.find((b) => b.kind === 'gym');
    expect(g).toBeTruthy();
    if (g) g.label = 'Full body B';
    save('cfg');
    expect(names([TUE, WED, THU])).toEqual(['Full body A', 'Full body B', 'Full body A']);
  });
  it('starting on a Wednesday with its gym block skipped: Tuesday walks back from Thursday’s workout, never twice in a row', async () => {
    await startsOn(WED);
    const b = blocksFor(WED).base.find((x) => x.kind === 'gym');
    expect(b).toBeTruthy();
    putDay(WED, { ...readDay(WED), skip: { [b?.id ?? '']: { to: '' } } });
    const seq = names([TUE, THU, ...NEXT]);
    expect(noRepeat(seq), seq.join(', ')).toBe(true);
  });
  it('starting on a Wednesday with a class logged: the workouts either side of it never repeat', async () => {
    await startsOn(WED);
    vi.setSystemTime(new Date(`${WED}T20:00:00Z`));
    putDay(WED, { ...readDay(WED), gym: { choice: CLASS_ID, done: true } });
    const seq = names([TUE, THU, ...NEXT]);
    expect(noRepeat(seq), seq.join(', ')).toBe(true);
  });
  it('no workout twice in a row across the start, whichever day of the week it is', async () => {
    for (const s of [TUE, WED, THU, '2027-01-01', NEXT_MON, NEXT[0] as string, NEXT[1] as string]) {
      await startsOn(s);
      const seq = names([TUE, WED, THU, ...NEXT]);
      expect(noRepeat(seq), `${s}: ${seq.join(', ')}`).toBe(true);
      expect(noRepeat(previewSeq(MON)), s).toBe(true);
    }
  });
  it('a first set-up of a plan starting on a Wednesday: the preview walks Tuesday back from Wednesday too', () => {
    loadDocs();
    F._resetFlowForTest();
    const c = cfg();
    c.settings.start = WED;
    save('cfg');
    expect(previewSeq(MON)).toEqual(['Full body B', 'Full body A', 'Full body B']);
  });
});

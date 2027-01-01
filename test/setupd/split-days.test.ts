// G5 (Tom, 31 Dec): weights and cardio get their own days. Your training week asks "Days you could lift", the Cardio
// page "Days you could do cardio" (just above "Cardio sessions a week", once a run, ride, swim or row is ticked); both
// start blank, and Your week's preview merges them. Cardio goes only on its own days (Q1), and a day in both lists
// takes both only when the count needs it; the gym days leave cardio its own days where the legs rules allow. Set
// sessions' days no longer hold a chip on (Q3). Made-up people only; the clock is pinned.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { fourthDays } from '../../src/shared/model/goalplan.ts';
import { both, firstRun, freshEach } from './helpers.ts';
import { runExp } from '../runexp.ts';

freshEach();

const T = '2026-12-28';
const MON_FRI = [1, 2, 3, 4, 5];
/** Weights 3 times (full body, legs each time) and runs (30 minutes or more, 3 to 12 months), 3 a week of 30 min, the
 *  longer one on Sunday, on the days given. */
const lifter = (lift: number[], cardio: number[], o: Partial<F.ExDraft> = {}): F.ExDraft =>
  both({
    liftAvail: lift,
    cardioAvail: cardio,
    liftMins: 45,
    cardioActs: ['run'],
    cardioPerAct: {},
    cardioPer: 3,
    cardioLong: 0,
    ...o,
  });
const sorted = (xs: readonly number[] | null | undefined): number[] => [...(xs ?? [])].sort((a, b) => a - b);
const pills = (d: F.ExDraft, day: number): string[] =>
  F.previewWeek(d, T)
    .days.find((x) => x.day === day)
    ?.items.map((i) => i.pill) ?? [];

describe('cardio only on the days you could do cardio (Q1)', () => {
  it('weights Monday to Friday, cardio Saturday and Sunday: the runs on the weekend, none on a weights day', () => {
    const d = lifter(MON_FRI, [6, 0], { cardioPer: 2 }),
      f = F.fillExercise(d);
    expect(sorted(f.cardioDays)).toEqual([0, 6]);
    for (const x of f.gymDays ?? []) expect(f.cardioDays).not.toContain(x);
    expect(F.previewWeek(d, T).notes.join(' ')).not.toMatch(/Cardio and weights on/);
  });
  it('a weights day not ticked for cardio never takes it: the room is the cardio days less set sessions', () => {
    const d = lifter(MON_FRI, [6, 0], { cardioPer: 3 });
    expect(F.cardioMax(d)).toBe(2);
    expect(F.cardioPerOf(d)).toBe(2);
    expect(sorted(F.fillExercise(d).cardioDays)).toEqual([0, 6]);
    expect(F.cardioCapLine(d)).toBe('Up to 2: one a day on the days you could do cardio.');
    // Several activities: the plus stops at the same room, and "Room for 2".
    const two = lifter(MON_FRI, [6, 0], { cardioActs: ['run', 'cycle'], cardioPerAct: { run: 1 } });
    expect(F.perMost(two, 'run')).toBe(1);
    expect(F.perTotalLine(two)?.room).toBe('Room for 2');
    // A set session's day is no cardio day (one a day, R14).
    const set = lifter(MON_FRI, [6, 0], {
      cardioSet: 'yes',
      cardioList: [{ id: 'c1', day: 6, act: 'class', type: 'easy', cls: 'yoga' }],
    });
    expect(F.cardioMax(set)).toBe(1);
  });
  it('no cardio days yet: no room, and the counts wait for the days', () => {
    const d = lifter(MON_FRI, []);
    expect(F.cardioMax(d)).toBe(0);
    expect(F.exGaps('ex-cardio-week', d).map((g) => g.problem)).toEqual(['Choose the days you could do cardio']);
  });
});

describe('the gym days leave cardio its own days (step 2, the room)', () => {
  it('mockup frame 3: lift Monday to Friday, cardio Tuesday, Thursday and the weekend: weights Mon, Wed, Fri', () => {
    // No longer one. With one on Sunday, Monday (the day after it) may take legs since Tom's 1 Jan change to his
    // 19 Dec rule: only a soft note, and the weights still keep off cardio's own days.
    const d = lifter(MON_FRI, [2, 4, 6, 0], { cardioLong: 'none' }),
      f = F.fillExercise(d);
    expect(sorted(f.gymDays)).toEqual([1, 3, 5]);
    expect(sorted(f.cardioDays)).toEqual([0, 2, 4]);
    expect(pills(d, 0)).toEqual(['Cardio']);
    expect(pills(d, 6)).toEqual(['Rest']);
    expect(F.previewWeek(d, T).summary).toBe('3 weights · 3 cardio · 1 rest day');
    // The longer one on Sunday: the same weights days, and cardio still only on its own days, none shared.
    const long = F.fillExercise(lifter(MON_FRI, [2, 4, 6, 0]));
    expect(sorted(long.gymDays)).toEqual([1, 3, 5]);
    for (const x of long.cardioDays ?? []) expect([2, 4, 6, 0]).toContain(x);
    for (const x of long.cardioDays ?? []) expect(long.gymDays).not.toContain(x);
  });
  it('weights move off the days cardio needs, where the legs rules allow', () => {
    // Twice a week, lift Monday to Friday; cardio Monday, Tuesday and Saturday, 3 a week, no longer one: Monday and
    // Tuesday are both needed for cardio, so the weights take two of Wednesday to Friday.
    const d = lifter(MON_FRI, [1, 2, 6], { lifts: 2, cardioLong: 'none' }),
      f = F.fillExercise(d);
    expect(sorted(f.cardioDays)).toEqual([1, 2, 6]);
    for (const x of f.gymDays ?? []) expect([3, 4, 5]).toContain(x);
    expect(F.previewWeek(d, T).notes.join(' ')).not.toMatch(/Cardio and weights on/);
  });
  it('mockup frame 4: the legs rules beat the room; cardio shares Wednesday, an easy session (Q5), and says so', () => {
    const d = lifter([1, 3, 5], [3, 6, 0]),
      f = F.fillExercise(d),
      w = F.previewWeek(d, T);
    expect(sorted(f.gymDays)).toEqual([1, 3, 5]);
    expect(sorted(f.cardioDays)).toEqual([0, 3, 6]);
    expect(pills(d, 3)).toEqual(['Weights', 'Cardio']);
    expect(w.days.find((x) => x.day === 3)?.items[1]?.line).toMatch(/^Easy run/);
    expect(w.notes).toContain('Cardio and weights on Wednesday.');
    // The hard one made easy is said (follow-up to G5).
    expect(w.notes).toContain('Easy run, not intervals: legs on Wednesday.');
    expect(pills(d, 2)).toEqual(['Rest']);
    expect(pills(d, 4)).toEqual(['Rest']);
    // Only a weights day ticked for cardio takes it: Friday, never Monday or Wednesday.
    // (Tuesday, Friday and Saturday: Friday, Saturday and Sunday would be three run days in a row, which set-up audit
    // W14's count now stops at 2.)
    expect(sorted(F.fillExercise(lifter([1, 3, 5], [2, 5, 6])).cardioDays)).toEqual([2, 5, 6]);
  });
});

describe('the page answers (M3, gaps)', () => {
  it('"A longer one on": None, then the cardio days less set sessions, Monday first', () => {
    const d = lifter(MON_FRI, [2, 4, 6, 0], {
      cardioSet: 'yes',
      cardioList: [{ id: 'c1', day: 4, act: 'class', type: 'easy', cls: 'yoga' }],
    });
    expect(F.longOptions(d).map((o) => o.l)).toEqual(['None', 'Tue', 'Sat', 'Sun']);
  });
  it('Your training week asks the days you could lift; the Cardio page the days you could do cardio', () => {
    const d = lifter([], [], { lifts: 3 });
    expect(F.exGaps('ex-lift-week', d)).toEqual([
      { q: 'avail', label: 'Days you could lift', problem: 'Choose the days you could lift' },
    ]);
    expect(F.exGaps('ex-cardio-week', d)).toEqual([
      { q: 'cardio-avail', label: 'Days you could do cardio', problem: 'Choose the days you could do cardio' },
    ]);
  });
  it('weights only: no cardio days asked; cardio only: no lifting days; classes only: no days at all', () => {
    const gymOnly = lifter([1, 3, 5], [], { cardio: null, cardioActs: [] });
    expect(F.exGaps('ex-lift-week', gymOnly)).toEqual([]);
    const cardioOnly = lifter([], [2, 4, 6], { gym: false, lifts: null });
    expect(F.exGaps('ex-cardio', cardioOnly)).toEqual([]);
    const classes = lifter([], [], {
      gym: false,
      lifts: null,
      cardioActs: [],
      cardioMore: ['class'],
      cardioSet: 'yes',
      cardioList: [{ id: 'c1', day: 2, act: 'class', type: 'easy', cls: 'yoga' }],
    });
    expect(F.exGaps('ex-cardio', classes)).toEqual([]);
  });
  it('a set session’s day no longer stays on (Q3): each list is just its chips', () => {
    const d = lifter([1, 3, 5], [2], {
      cardioSet: 'yes',
      cardioList: [{ id: 'c1', day: 6, act: 'other', type: 'easy', name: 'Match' }],
    });
    expect(F.toggleDay(d.liftAvail, 6)).toEqual([1, 3, 5, 6]);
    expect(F.toggleDay([1, 3, 5, 6], 6)).toEqual([1, 3, 5]);
    expect(F.toggleDay(null, 0)).toEqual([0]);
  });
  it('the lines under the chips', () => {
    expect(F.LIFT_DAYS_LINE).toBe('Workouts only go on these days.');
    expect(F.cardioDaysLine(lifter([1], [2]))).toBe(
      'Cardio only goes on these days, on a weights day only when the others are taken.',
    );
    expect(F.cardioDaysLine(lifter([], [2], { gym: false }))).toBe('Cardio only goes on these days.');
  });
});

describe('swaps only where both days can take what they get (D5)', () => {
  it('frame 3: no Swap on the weights days; a cardio day swaps with Saturday’s rest', () => {
    const d = lifter(MON_FRI, [2, 4, 6, 0], { cardioLong: 'none' }),
      w = F.previewWeek(d, T),
      swap = (day: number) => w.days.find((x) => x.day === day)?.swap;
    for (const x of [1, 3, 5]) expect(swap(x)).toBe(false);
    for (const x of [2, 4, 6, 0]) expect(swap(x)).toBe(true);
    expect(F.swapOptions(d, 2).map((o) => [o.kind, o.with])).toEqual([
      ['cardio', null],
      ['rest', 6],
    ]);
    expect(F.swapOptions(d, 1)).toEqual([]);
  });
  it('a rest day in both lists swaps with weights and with cardio', () => {
    const d = lifter([1, 2, 3, 4, 5, 6], [2, 4, 6, 0], { cardioLong: 'none' }),
      f = F.fillExercise(d),
      rest = [1, 2, 3, 4, 5, 6, 0].find((x) => !f.gymDays?.includes(x) && !f.cardioDays?.includes(x));
    expect(rest).toBe(6);
    expect(F.swapOptions(d, 6).map((o) => o.kind)).toEqual(['gym', 'cardio', 'rest']);
  });
  it('the long day moved off a day not ticked for cardio says so', () => {
    const d = lifter(MON_FRI, [2, 4, 6], { cardioLong: 0 });
    expect(F.longOptions(d).map((o) => o.l)).toEqual(['None', 'Tue', 'Thu', 'Sat', 'Sun']);
    expect(F.previewWeek(d, T).notes.join(' ')).toMatch(/Sunday isn’t a day you could do cardio/);
  });
});

describe('saved and read back (Q4)', () => {
  it('both lists are kept, and come back as given', () => {
    firstRun();
    expect(F.saveArea('exercise', lifter(MON_FRI, [2, 4, 6, 0]))).toBeNull();
    expect(cfg().settings.liftAvail).toEqual(MON_FRI);
    expect(cfg().settings.cardioAvail).toEqual([0, 2, 4, 6]);
    F._resetFlowForTest();
    const d = F.draftOf('exercise');
    expect(d.liftAvail).toEqual(MON_FRI);
    expect(d.cardioAvail).toEqual([0, 2, 4, 6]);
  });
  it('a plan saved with neither: both blank, never the days it uses', () => {
    firstRun();
    expect(F.saveArea('exercise', lifter(MON_FRI, [2, 4, 6, 0]))).toBeNull();
    delete cfg().settings.liftAvail;
    delete cfg().settings.cardioAvail;
    F._resetFlowForTest();
    const d = F.draftOf('exercise');
    expect(d.liftAvail ?? null).toBeNull();
    expect(d.cardioAvail ?? null).toBeNull();
  });
});

describe('other readers take the right list', () => {
  it('Change programme places a split in the days you could lift', () => {
    firstRun();
    expect(F.saveArea('exercise', lifter([0, 2, 3, 5, 6], [1, 4], { lifts: 3 }))).toBeNull();
    const days = F.daysForSplit('ul4', 4) ?? [];
    expect(days).toHaveLength(4);
    for (const x of days) expect([0, 2, 3, 5, 6]).toContain(x);
  });
  it('the Cardio plan’s count adds days from the cardio days only', () => {
    firstRun();
    expect(F.saveArea('exercise', lifter(MON_FRI, [2, 4, 6, 0], { cardioPer: 2, cardioLong: 'none' }))).toBeNull();
    const p = exerciseOf(cfg()).plan?.cardio;
    if (!p) throw new Error('no plan');
    expect(F.cardioCountMost(p)).toBe(4);
    for (const x of F.cardioCount(p, 4).days ?? []) expect([0, 2, 4, 6]).toContain(x);
    expect(F.cardioCountLine(p)).toBe('Up to 4: one a day on the days you could do cardio.');
    // Without cardio days stored, no day is added: the most is the plan's own days.
    delete cfg().settings.cardioAvail;
    expect(F.cardioCountMost(p)).toBe(2);
    // And the line says how to have more, never "on the days you could do cardio" (follow-up to G5).
    expect(F.cardioCountLine(p)).toBe('Up to 2. Add the days you could do cardio in Settings › Exercise to have more.');
  });
  it('a goal plan’s fourth session and the goal sheet’s days start from the cardio days', () => {
    expect(fourthDays({ days: [2, 4, 6] }, [2, 4, 5, 6, 0], [1, 3, 5])).toEqual([0]);
    const src = (f: string): string => readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');
    expect(src('app/components/sheets/goal.tsx')).toContain('settings.cardioAvail');
    expect(src('shared/model/exerciseplan.ts')).toContain('settings.cardioAvail');
    expect(src('app/components/sheets/goal.tsx')).not.toContain('trainDays');
  });
});

describe('the long-run note names the workout the day shows (follow-up to G5)', () => {
  it('set up on a Thursday: Monday shows Full body B, and the note says Full body B on Monday', () => {
    const THU = '2026-12-31';
    vi.setSystemTime(new Date(`${THU}T12:00:00Z`));
    // The plan starts the day set-up finishes.
    firstRun((c) => void (c.settings.start = THU));
    const w = F.previewWeek(lifter([1, 3, 5], [3, 6, 0]), THU),
      mon = w.days.find((x) => x.day === 1)?.items.find((i) => i.pill === 'Weights')?.line ?? '';
    expect(mon).toMatch(/^Full body B · /);
    expect(w.notes).toContain('Long run on Sunday: the day before legs (Full body B on Monday).');
    expect(w.notes.join(' ')).not.toContain('Full body A on Monday');
  });
});

describe('a saved plan with a blank list never previews a made-up week (follow-up to G5)', () => {
  const saved = (o: Partial<F.ExDraft> = {}): void => {
    firstRun();
    expect(F.saveArea('exercise', lifter(MON_FRI, [2, 4, 6, 0], o))).toBeNull();
    F._resetFlowForTest();
  };
  it('Settings › Exercise › Your week with neither list: Your training week, its gap said and focused', () => {
    saved();
    delete cfg().settings.liftAvail;
    delete cfg().settings.cardioAvail;
    F.editExercise('ex-preview');
    expect(F.pageOf('exercise', F.draftOf('exercise'))).toBe('ex-lift-week');
    expect(F.takeOpenGap('exercise')).toEqual({
      page: 'ex-lift-week',
      gap: { q: 'avail', label: 'Days you could lift', problem: 'Choose the days you could lift' },
    });
    // Said once: the next opening starts afresh.
    expect(F.takeOpenGap('exercise')).toBeNull();
    // Back from there goes back to Settings.
    expect(F.backOf('exercise', F.draftOf('exercise'))).toEqual({ k: 'close' });
  });
  it('with only the cardio days blank: the Cardio page, at its days', () => {
    saved();
    delete cfg().settings.cardioAvail;
    F.editExercise('ex-preview');
    expect(F.pageOf('exercise', F.draftOf('exercise'))).toBe('ex-cardio-week');
    expect(F.takeOpenGap('exercise')?.gap.q).toBe('cardio-avail');
  });
  it('Next from Set sessions with a list blank opens that list’s page, never the preview', () => {
    saved();
    delete cfg().settings.cardioAvail;
    F.editExercise('ex-sets');
    const d = F.draftOf('exercise');
    expect(F.pageOf('exercise', d)).toBe('ex-sets');
    expect(F.nextFrom('exercise', d)?.q).toBe('cardio-avail');
    expect(F.pageOf('exercise', d)).toBe('ex-cardio-week');
  });
  it('both lists given: Your week opens as before, nothing said', () => {
    saved();
    F.editExercise('ex-preview');
    expect(F.pageOf('exercise', F.draftOf('exercise'))).toBe('ex-preview');
    expect(F.takeOpenGap('exercise')).toBeNull();
  });
});

describe('the long run’s note gives the most specific reason (follow-up to G5)', () => {
  /** A new runner (30 minutes or more, under 3 months), 2 a week, the longer one on Sunday, a set easy run on Saturday;
   *  cardio on Tuesday, Thursday and the weekend. */
  const newRunner = (lift: number[]): F.ExDraft =>
    lifter(lift, [2, 4, 6, 0], {
      gym: lift.length > 0,
      lifts: lift.length || null,
      cardioExp: { run: runExp('30', 'lt3') },
      cardioPer: 2,
      cardioSet: 'yes',
      cardioList: [{ id: 'c1', day: 6, act: 'run', type: 'easy', mins: 30 }],
    });
  const longNote = (d: F.ExDraft): string | undefined => F.previewWeek(d, T).notes.find((n) => /long run/i.test(n));
  it('a set run on Saturday keeps Sunday’s long run off: runs on days in a row, not Monday’s legs', () => {
    expect(longNote(newRunner([1, 3, 5]))).toBe('No long run: runs on days in a row.');
  });
  it('without weights: moved, for the same reason, not “no cardio on Sunday”', () => {
    expect(longNote(newRunner([]))).toBe('Long run moved to Thursday: runs on days in a row.');
  });
});

// Exercise › Your week (Option A, owner's decisions of 27 Dec): "What do you want to plan?" (Weight training, Cardio,
// or both), then Your training, Your training week, Cardio, Set sessions and a week you can swap. One function fills in
// the answers (fillExercise); the preview, the save and Your first week all come from it. Made-up people only; the
// clock is pinned.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { weekPlan } from '../../src/shared/model/cardio.ts';
import { splitLegs } from '../../src/shared/model/gymdays.ts';
import { useDocs as loadDocs } from '../fixtures.ts';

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
  vi.setSystemTime(new Date('2026-12-28T12:00:00Z'));
  loadDocs();
  F._resetFlowForTest();
});
afterEach(() => {
  F._resetFlowForTest();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ALL = [0, 1, 2, 3, 4, 5, 6];
/** Weight training at a gym, some lifting, general fitness. */
const lifter = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  gym: true,
  place: 'gym',
  level: 'some',
  aim: 'general',
  liftMins: 45,
  ...o,
});
const cyclist = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  cardio: 'yes',
  cardioActs: ['cycle'],
  cardioMins: 30,
  cardioLong: 'none',
  ...o,
});

describe('Weight training sessions a week: exactly as many as asked (bug 3)', () => {
  it('three sessions on three days give Full body 3 on all three', () => {
    const f = F.fillExercise(lifter({ avail: [1, 3, 5], lifts: 3 }));
    expect([f.lifts, f.split]).toEqual([3, 'fb3']);
    expect([...(f.gymDays ?? [])].sort()).toEqual([1, 3, 5]);
  });
  it('fewer days than sessions never picks a smaller split behind your back', () => {
    const f = F.fillExercise(lifter({ avail: [1, 3], lifts: 3 }));
    expect([f.lifts, f.split]).toEqual([3, 'fb3']);
  });
  it('more days than sessions: only the sessions asked for', () => {
    const f = F.fillExercise(lifter({ avail: ALL, lifts: 2 }));
    expect([f.lifts, f.split, f.gymDays?.length]).toEqual([2, 'fb2', 2]);
  });
  it('Weight training not picked: no lifting at all', () => {
    const f = F.fillExercise(cyclist({ avail: [1, 3, 5] }));
    expect([f.gym, f.lifts, f.split, f.gymDays ?? null]).toEqual([false, null, null, null]);
  });
});

describe('cardio goes on the days left, as many as asked (bugs 4 and 5)', () => {
  it('3 weights and 3 cardio on all seven days: Saturday is a cardio day, and exactly one rest day', () => {
    const f = F.fillExercise(
      lifter({ avail: ALL, lifts: 3, cardio: 'yes', cardioActs: ['cycle'], cardioPer: 3, cardioMins: 30 }),
    );
    const gym = f.gymDays ?? [],
      cardio = f.cardioDays ?? [];
    expect(gym).toHaveLength(3);
    expect(cardio).toHaveLength(3);
    expect(cardio.some((d) => gym.includes(d))).toBe(false);
    expect(ALL.filter((d) => !gym.includes(d) && !cardio.includes(d))).toHaveLength(1);
    expect(cardio).toContain(6);
  });
  it('more cardio than free days: the rest share gym days, never a silent cut', () => {
    const f = F.fillExercise(
      lifter({ avail: [1, 2, 3, 4], lifts: 3, cardio: 'yes', cardioActs: ['cycle'], cardioPer: 2, cardioMins: 30 }),
    );
    expect(f.cardioDays).toHaveLength(2);
  });
  it('cardio only: the cardio days come from the days you could train', () => {
    const f = F.fillExercise(cyclist({ avail: [2, 4, 6], cardioPer: 2 }));
    expect(f.cardioDays).toHaveLength(2);
    for (const d of f.cardioDays ?? []) expect([2, 4, 6]).toContain(d);
  });
  it('the count shown is the count planned: a new runner with four free days and 3 gets exactly 3 runs', () => {
    const d: F.ExDraft = {
        ...F.exDraft(),
        cardio: 'yes',
        cardioActs: ['run'],
        cardioRun: '10',
        cardioPer: 3,
        avail: [1, 2, 4, 6],
      },
      f = F.fillExercise(d),
      w = weekPlan({ plan: F.fillCardio(f, '2026-12-28'), date: '2026-12-28' });
    expect(w.sessions).toHaveLength(3);
  });
});

describe('the longer session (D10)', () => {
  it('goes on the day picked, and the legs workout never lands the day after it', () => {
    const f = F.fillExercise(
      lifter({
        avail: ALL,
        lifts: 3,
        cardio: 'yes',
        cardioActs: ['cycle'],
        cardioPer: 2,
        cardioMins: 30,
        cardioLong: 0,
      }),
    );
    expect(f.cardioDays).toContain(0);
    const legs = splitLegs('fb3', { level: 'some', aim: 'general', length: 45 }, 3);
    const legDays = (f.gymDays ?? []).filter((_, i) => legs[i]);
    expect(legDays).not.toContain(1);
    const p = F.fillCardio(f, '2026-12-28');
    expect([p.longDay, p.noLong, p.easyMins, p.longMins]).toEqual([0, undefined, 30, 45]);
  });
  it('is 1.5 times the usual length to 5 minutes, never under 45', () => {
    const long = (m: 20 | 30 | 45 | 60): number =>
      F.fillCardio(F.fillExercise(cyclist({ avail: ALL, cardioPer: 3, cardioMins: m, cardioLong: 6 })), '2026-12-28')
        .longMins;
    expect([long(20), long(30), long(45), long(60)]).toEqual([45, 45, 65, 90]);
  });
  it('None: no long session', () => {
    const p = F.fillCardio(F.fillExercise(cyclist({ avail: ALL, cardioPer: 3 })), '2026-12-28');
    expect([p.noLong, p.longDay]).toEqual([true, undefined]);
  });
});

describe('new runners (D11): up to 3 cardio sessions when Run is all they do', () => {
  it('run only and new: at most 3', () => {
    expect(F.cardioMax({ ...F.exDraft(), cardio: 'yes', cardioActs: ['run'], cardioRun: '5' })).toBe(3);
    expect(
      F.cardioMax({ ...F.exDraft(), cardio: 'yes', cardioActs: ['run'], cardioRun: '30', cardioRunFor: 'lt3' }),
    ).toBe(3);
  });
  it('a runner with some running, or run with another cardio: up to 7', () => {
    expect(
      F.cardioMax({ ...F.exDraft(), cardio: 'yes', cardioActs: ['run'], cardioRun: '30', cardioRunFor: '1y' }),
    ).toBe(7);
    expect(F.cardioMax({ ...F.exDraft(), cardio: 'yes', cardioActs: ['run', 'cycle'], cardioRun: '5' })).toBe(7);
  });
  it('a count above it comes down to it', () => {
    const f = F.fillExercise({
      ...F.exDraft(),
      cardio: 'yes',
      cardioActs: ['run'],
      cardioRun: '5',
      cardioPer: 5,
      avail: ALL,
    });
    expect(f.cardioPer).toBe(3);
  });
});

describe('Help with a sport and set sessions (bugs 1 and 2)', () => {
  it('Running as the sport ticks Run under Cardio, so the Cardio page shows', () => {
    const d = F.pickSport(lifter({ aim: 'run' }), 'run');
    expect([d.sport, d.cardio, d.cardioActs]).toEqual(['run', 'yes', ['run']]);
  });
  it('another sport changes nothing under Cardio', () => {
    const d = F.pickSport(lifter({ aim: 'run' }), 'team');
    expect([d.sport, d.cardio ?? null, d.cardioActs]).toEqual(['team', null, []]);
  });
  it('a match added under Which sport? answers Yes to set sessions, so it is kept', () => {
    const was = lifter({ aim: 'run', sport: 'team' }),
      d = F.sessionAdded(was, { ...was, cardioExtra: [{ id: 'e1', act: 'other', name: 'Football', days: [6] }] });
    expect(d.cardioSet).toBe('yes');
    expect(F.fillExercise({ ...d, avail: [1, 3, 5], lifts: 3 }).cardioExtra).toHaveLength(1);
  });
});

describe('Run unticked takes its answers with it (bug 10)', () => {
  it('the toggle clears the run answers', () => {
    const d = F.toggleAct(cyclist({ cardioActs: ['run', 'cycle'], cardioRun: '30', cardioRunFor: '1y' }), 'run');
    expect([d.cardioActs, d.cardioRun ?? null, d.cardioRunFor ?? null]).toEqual([['cycle'], null, null]);
  });
  it('the fill drops run answers when Run isn’t ticked', () => {
    const f = F.fillExercise(cyclist({ avail: [1, 3], cardioPer: 2, cardioRun: '30', cardioRunFor: '1y' }));
    expect([f.cardioRun ?? null, f.cardioRunFor ?? null]).toEqual([null, null]);
  });
});

describe('the days set in the preview stay until something that places them changes', () => {
  const d0 = lifter({
    avail: ALL,
    lifts: 3,
    cardio: 'yes',
    cardioActs: ['cycle'],
    cardioPer: 2,
    cardioMins: 30,
    cardioLong: 'none',
  });
  it('a swap exchanges two days, so every count stays', () => {
    const f = F.fillExercise(d0),
      gymDay = (f.gymDays ?? [])[0] as number,
      rest = ALL.find((x) => !f.gymDays?.includes(x) && !f.cardioDays?.includes(x)) as number,
      s = F.fillExercise(F.swapDays(d0, gymDay, rest));
    expect(s.gymDays).toContain(rest);
    expect(s.gymDays).not.toContain(gymDay);
    expect([s.gymDays?.length, s.cardioDays?.length]).toEqual([3, 2]);
  });
  it('the workout moves with the day: the others keep their days', () => {
    const f = F.fillExercise(d0),
      [a, b, c] = f.gymDays ?? [],
      rest = ALL.find((x) => !f.gymDays?.includes(x) && !f.cardioDays?.includes(x)) as number;
    expect(F.fillExercise(F.swapDays(d0, b as number, rest)).gymDays).toEqual([a, rest, c]);
  });
  it('a new day, count or long day lays the week out again', () => {
    const f = F.fillExercise(d0),
      rest = ALL.find((x) => !f.gymDays?.includes(x) && !f.cardioDays?.includes(x)) as number,
      swapped = F.swapDays(d0, (f.gymDays ?? [])[0] as number, rest);
    expect(F.fillExercise({ ...swapped, cardioPer: 3 }).gymDays).toEqual(f.gymDays);
    expect(F.fillExercise({ ...swapped, avail: [1, 2, 3, 4, 5, 6] }).gymDays).not.toEqual(
      F.fillExercise(swapped).gymDays,
    );
  });
});

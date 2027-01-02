// Exercise › Your week (Option A, owner's decisions of 27 Dec): "What do you want to plan?" (Weight training, Cardio,
// or both), then Your training, Your training week, Cardio, Set sessions and a week you can swap. One function fills in
// the answers (fillExercise); the preview, the save and Your first week all come from it. Made-up people only; the
// clock is pinned.
import { readFileSync } from 'node:fs';
import type { FunctionComponent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { dayFull } from '../../src/shared/model/dates.ts';
import { weekPlan } from '../../src/shared/model/cardio.ts';
import { isCyclic, splitLegs } from '../../src/shared/model/gymdays.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { leftLine, pageGaps, pagesOf, qOf, registryOf } from '../../src/app/lib/pages.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { ABLE, withAble } from '../setupd/helpers.ts';
import { runExp } from '../runexp.ts';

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
  ...ABLE,
  cardioSet: 'no',
  gym: true,
  place: 'gym',
  level: 'some',
  aim: 'general',
  liftMins: 45,
  // The made-up plan has a workout time.
  gymTime: '18:00',
  ...o,
});
const cyclist = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  ...ABLE,
  cardioSet: 'no',
  cardio: 'yes',
  cardioActs: ['cycle'],
  cardioMins: 30,
  cardioLong: 'none',
  ...o,
});

describe('Weight training sessions a week: exactly as many as asked (bug 3)', () => {
  it('three sessions on three days give Full body 3 on all three', () => {
    const f = F.fillExercise(lifter({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5], lifts: 3 }));
    expect([f.lifts, f.split]).toEqual([3, 'fb3']);
    expect([...(f.gymDays ?? [])].sort()).toEqual([1, 3, 5]);
  });
  it('fewer days than sessions never picks a smaller split behind your back', () => {
    const f = F.fillExercise(lifter({ liftAvail: [1, 3], cardioAvail: [1, 3], lifts: 3 }));
    expect([f.lifts, f.split]).toEqual([3, 'fb3']);
  });
  it('more days than sessions: only the sessions asked for', () => {
    const f = F.fillExercise(lifter({ liftAvail: ALL, cardioAvail: ALL, lifts: 2 }));
    expect([f.lifts, f.split, f.gymDays?.length]).toEqual([2, 'fb2', 2]);
  });
  it('Weight training not picked: no lifting at all', () => {
    const f = F.fillExercise(cyclist({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }));
    expect([f.gym, f.lifts, f.split, f.gymDays ?? null]).toEqual([false, null, null, null]);
  });
});

describe('cardio goes on the days left, as many as asked (bugs 4 and 5)', () => {
  it('3 weights and 3 cardio on all seven days, the longer one on Saturday: Saturday is a cardio day, and one rest day', () => {
    const f = F.fillExercise(
      lifter({
        liftAvail: ALL,
        cardioAvail: ALL,
        lifts: 3,
        cardio: 'yes',
        cardioActs: ['cycle'],
        cardioPer: 3,
        cardioMins: 30,
        cardioLong: 6,
      }),
    );
    const gym = f.gymDays ?? [],
      cardio = f.cardioDays ?? [];
    expect(gym).toHaveLength(3);
    expect(cardio).toHaveLength(3);
    expect(cardio.some((d) => gym.includes(d))).toBe(false);
    expect(ALL.filter((d) => !gym.includes(d) && !cardio.includes(d))).toHaveLength(1);
    expect(cardio).toContain(6);
  });
  it('more cardio than free days: the rest share weights days, and Your week says so (build plan; re-review)', () => {
    const d = lifter({
        liftAvail: [1, 2, 3, 4],
        cardioAvail: [1, 2, 3, 4],
        lifts: 3,
        cardio: 'yes',
        cardioActs: ['cycle'],
        cardioPer: 2,
        cardioMins: 30,
      }),
      f = F.fillExercise(d);
    expect([F.cardioMax(d), f.cardioPer]).toEqual([4, 2]);
    expect(f.cardioDays).toHaveLength(2);
    const shared = (f.cardioDays ?? []).filter((x) => f.gymDays?.includes(x));
    expect(shared).toHaveLength(1);
    expect(F.previewWeek(d, '2026-12-28').notes).toContain(`Cardio and weights on ${dayFull(shared[0] as number)}.`);
  });
  it('cardio only: the cardio days come from the days you could train', () => {
    const f = F.fillExercise(cyclist({ liftAvail: [2, 4, 6], cardioAvail: [2, 4, 6], cardioPer: 2 }));
    expect(f.cardioDays).toHaveLength(2);
    for (const d of f.cardioDays ?? []) expect([2, 4, 6]).toContain(d);
  });
  it('the count shown is the count planned: a new runner with four free days and 3 gets exactly 3 runs', () => {
    const d: F.ExDraft = {
        ...F.exDraft(),
        ...ABLE,
        cardioSet: 'no',
        cardio: 'yes',
        cardioActs: ['run'],
        cardioExp: withAble({ run: runExp('10') }),
        cardioPer: 3,
        liftAvail: [1, 2, 4, 6],
        cardioAvail: [1, 2, 4, 6],
      },
      f = F.fillExercise(d),
      w = weekPlan({ plan: F.fillCardio(f, '2026-12-28'), date: '2026-12-28' });
    expect(w.sessions).toHaveLength(3);
  });
});

describe('the longer session (D10)', () => {
  it('goes on the day picked, and the legs workout never lands the day before it', () => {
    const f = F.fillExercise(
      lifter({
        liftAvail: ALL,
        cardioAvail: ALL,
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
    // The day after it is only a soft note since Tom's 1 Jan change to his 19 Dec rule (Monday may take legs).
    expect(legDays).not.toContain(6);
    const p = F.fillCardio(f, '2026-12-28');
    expect([p.longDay, p.noLong, p.easyMins, p.longMins]).toEqual([0, undefined, 30, 45]);
  });
  it('is 1.5 times the usual length to 5 minutes, never under 45', () => {
    const long = (m: 20 | 30 | 45 | 60): number =>
      F.fillCardio(
        F.fillExercise(cyclist({ liftAvail: ALL, cardioAvail: ALL, cardioPer: 3, cardioMins: m, cardioLong: 6 })),
        '2026-12-28',
      ).longMins;
    expect([long(20), long(30), long(45), long(60)]).toEqual([45, 45, 65, 90]);
  });
  it('None: no long session', () => {
    const p = F.fillCardio(F.fillExercise(cyclist({ liftAvail: ALL, cardioAvail: ALL, cardioPer: 3 })), '2026-12-28');
    expect([p.noLong, p.longDay]).toEqual([true, undefined]);
  });
});

describe('new runners (D11): up to 3 cardio sessions when Run is all they do', () => {
  it('run only and new: at most 3', () => {
    expect(
      F.cardioMax({
        ...F.exDraft(),
        ...ABLE,
        cardioSet: 'no',
        liftAvail: ALL,
        cardioAvail: ALL,
        cardio: 'yes',
        cardioActs: ['run'],
        cardioExp: withAble({ run: runExp('5') }),
      }),
    ).toBe(3);
    expect(
      F.cardioMax({
        ...F.exDraft(),
        ...ABLE,
        cardioSet: 'no',
        liftAvail: ALL,
        cardioAvail: ALL,
        cardio: 'yes',
        cardioActs: ['run'],
        cardioExp: withAble({ run: runExp('30', 'lt3') }),
      }),
    ).toBe(3);
  });
  it('a runner with some running, or run with another cardio: up to 7', () => {
    expect(
      F.cardioMax({
        ...F.exDraft(),
        ...ABLE,
        cardioSet: 'no',
        liftAvail: ALL,
        cardioAvail: ALL,
        cardio: 'yes',
        cardioActs: ['run'],
        cardioExp: withAble({ run: runExp('30', '1y') }),
      }),
    ).toBe(7);
    expect(
      F.cardioMax({
        ...F.exDraft(),
        ...ABLE,
        cardioSet: 'no',
        liftAvail: ALL,
        cardioAvail: ALL,
        cardio: 'yes',
        cardioActs: ['run', 'cycle'],
        cardioExp: withAble({ run: runExp('5') }),
      }),
    ).toBe(7);
  });
  it('a count above it comes down to it', () => {
    const f = F.fillExercise({
      ...F.exDraft(),
      ...ABLE,
      cardioSet: 'no',
      cardio: 'yes',
      cardioActs: ['run'],
      cardioExp: withAble({ run: runExp('5') }),
      cardioPer: 5,
      liftAvail: ALL,
      cardioAvail: ALL,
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
      d = F.sessionAdded(was, {
        ...was,
        cardioExtra: [{ id: 'e1', act: 'other', name: 'Football', days: [6], type: 'tempo' }],
      });
    expect(d.cardioSet).toBe('yes');
    expect(F.fillExercise({ ...d, liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5], lifts: 3 }).cardioExtra).toHaveLength(
      1,
    );
  });
});

describe('Run unticked takes its answers with it (bug 10)', () => {
  it('the toggle clears the run answers', () => {
    const d = F.toggleAct(
      cyclist({ cardioActs: ['run', 'cycle'], cardioExp: withAble({ run: runExp('30', '1y') }) }),
      'run',
    );
    expect([d.cardioActs, d.cardioExp?.run ?? null]).toEqual([['cycle'], null]);
  });
  it('the fill drops run answers when Run isn’t ticked', () => {
    const f = F.fillExercise(
      cyclist({
        liftAvail: [1, 3],
        cardioAvail: [1, 3],
        cardioPer: 2,
        cardioExp: withAble({ run: runExp('30', '1y') }),
      }),
    );
    expect(f.cardioExp?.run ?? null).toBeNull();
  });
});

describe('the days set in the preview stay until something that places them changes', () => {
  const d0 = lifter({
    liftAvail: ALL,
    cardioAvail: ALL,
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
  it('the other gym days stay, and the workouts still come round in week order', () => {
    const f = F.fillExercise(d0),
      [a, b, c] = f.gymDays ?? [],
      rest = ALL.find((x) => !f.gymDays?.includes(x) && !f.cardioDays?.includes(x)) as number,
      got = F.fillExercise(F.swapDays(d0, b as number, rest)).gymDays ?? [];
    expect([...got].sort()).toEqual([a, rest, c].sort());
    expect(isCyclic(got)).toBe(true);
  });
  it('a new day, count or long day lays the week out again', () => {
    const f = F.fillExercise(d0),
      rest = ALL.find((x) => !f.gymDays?.includes(x) && !f.cardioDays?.includes(x)) as number,
      swapped = F.swapDays(d0, (f.gymDays ?? [])[0] as number, rest);
    expect(F.fillExercise({ ...swapped, cardioPer: 3 }).gymDays).toEqual(f.gymDays);
    expect(
      F.fillExercise({ ...swapped, liftAvail: [1, 2, 3, 4, 5, 6], cardioAvail: [1, 2, 3, 4, 5, 6] }).gymDays,
    ).not.toEqual(F.fillExercise(swapped).gymDays);
  });
});

describe('the pages (Option A): what shows for each pick', () => {
  const keys = (d: F.ExDraft): string[] => pagesOf('exercise', d).map((p) => p.key);
  it('Weight training only', () => {
    expect(keys({ ...F.exDraft(), ...ABLE, cardioSet: 'no' as const, gym: true })).toEqual([
      'ex-plan',
      'ex-training',
      'ex-lift-week',
      'ex-preview',
    ]);
  });
  it('Cardio only', () => {
    // Set-up audit F9 (1 Jan): set sessions are on Your cardio week, asked with any cardio (classes alone too).
    expect(keys({ ...F.exDraft(), ...ABLE, cardioSet: 'no' as const, cardio: 'yes' })).toEqual([
      'ex-plan',
      'ex-cardio',
      'ex-cardio-week',
      'ex-preview',
    ]);
  });
  it('both', () => {
    expect(keys({ ...F.exDraft(), ...ABLE, cardioSet: 'no' as const, gym: true, cardio: 'yes' })).toEqual([
      'ex-plan',
      'ex-training',
      'ex-lift-week',
      'ex-cardio',
      'ex-cardio-week',
      'ex-preview',
    ]);
    // With a run, ride, swim or row picked: the goal on its own page, then the cardio week (Tom, 1 Jan, decision 4).
    expect(
      keys({ ...F.exDraft(), ...ABLE, cardioSet: 'no' as const, gym: true, cardio: 'yes', cardioActs: ['run'] }),
    ).toEqual(['ex-plan', 'ex-training', 'ex-lift-week', 'ex-cardio', 'ex-goal', 'ex-cardio-week', 'ex-preview']);
  });
  it('the same pages in the first run and afterwards: the old pages are gone', () => {
    expect(registryOf('exercise').map((p) => p.key)).toEqual([
      'ex-plan',
      'ex-training',
      'ex-lift-week',
      'ex-cardio',
      // Tom, 1 Jan (decision 4): the goal on its own page, then the cardio week's days and times.
      'ex-goal',
      'ex-cardio-week',
      'ex-preview',
    ]);
  });
  it('each page’s question, and the preview’s Next', () => {
    const d = { ...F.exDraft(), ...ABLE, cardioSet: 'no' as const, gym: true, cardio: 'yes' as const },
      ps = pagesOf('exercise', d);
    expect(ps.map((p) => qOf(p, d))).toEqual([
      'What do you want to plan?',
      'Your training',
      'Your training week',
      'Cardio',
      'Your cardio week',
      'Your week',
    ]);
    // One end-button name (set-up audit F7): Next.
    expect(ps.at(-1)?.next).toBeUndefined();
  });
});

describe('what each page is missing, by the names on the page (bugs 7 and 8)', () => {
  const gaps = (key: string, d: F.ExDraft) =>
    pageGaps(registryOf('exercise').find((p) => p.key === key) as never, d, { planner: false });
  it('nothing picked: Weight training, Cardio or both', () => {
    expect(gaps('ex-plan', F.exDraft()).map((g) => g.problem)).toEqual(['Choose Weight training, Cardio or both']);
  });
  it('Your training: Where, Lifting so far, Main aim', () => {
    expect(leftLine(gaps('ex-training', { ...F.exDraft(), ...ABLE, cardioSet: 'no' as const, gym: true }))).toBe(
      '3 left: Where, Lifting so far, Main aim',
    );
    expect(
      leftLine(gaps('ex-training', { ...F.exDraft(), ...ABLE, cardioSet: 'no' as const, gym: true, place: 'gym' })),
    ).toBe('2 left: Lifting so far, Main aim');
  });
  it('Your training week: the days, enough days for the sessions, and the length', () => {
    const d = lifter({ liftMins: null });
    expect(gaps('ex-lift-week', d).map((g) => g.problem)).toEqual([
      'Choose the days you could lift',
      'Choose how many weight training sessions a week',
      'Choose how long each workout lasts',
    ]);
    expect(
      gaps('ex-lift-week', lifter({ liftAvail: [1, 3], cardioAvail: [1, 3], lifts: 3 })).map((g) => [g.q, g.problem]),
    ).toEqual([['avail', 'Pick at least 3 days, or fewer sessions']]);
    expect(gaps('ex-lift-week', lifter({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5], lifts: 3 }))).toEqual([]);
  });
  it('the start time is optional (point 3b, 30 Dec): none missing without it', () => {
    expect(
      gaps(
        'ex-lift-week',
        lifter({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5], lifts: 3, place: 'home', gymTime: '' }),
      ),
    ).toEqual([]);
  });
  it('Cardio: what you like, the run question, the length and the long day', () => {
    const d: F.ExDraft = {
      ...F.exDraft(),
      ...ABLE,
      cardioSet: 'no' as const,
      gym: true,
      cardio: 'yes',
      liftAvail: ALL,
      cardioAvail: ALL,
    };
    expect(gaps('ex-cardio', d).map((g) => g.problem)).toEqual(['Choose at least one kind of cardio']);
    expect(gaps('ex-cardio', { ...d, cardioActs: ['run'] }).map((g) => g.problem)).toEqual([
      'Choose your running experience',
    ]);
    // The counts and length: on Your cardio week (1 Jan).
    expect(gaps('ex-cardio-week', { ...d, cardioActs: ['run'] }).map((g) => g.problem)).toEqual([
      'Choose how many cardio sessions a week',
      'Choose how long each cardio session lasts',
    ]);
    // On the run/walk start alone the ladder sets each run: neither length nor long day is asked.
    expect(
      gaps('ex-cardio-week', { ...d, cardioActs: ['run'], cardioExp: withAble({ run: runExp('5') }), cardioPer: 2 }),
    ).toEqual([]);
    expect(
      gaps('ex-cardio-week', { ...d, cardioActs: ['cycle'], cardioPer: 2, cardioMins: 30, cardioLong: 6 }),
    ).toEqual([]);
    // One session a week has no longer one.
    expect(gaps('ex-cardio-week', { ...d, cardioActs: ['cycle'], cardioMins: 30, cardioPer: 1 })).toEqual([]);
  });
  it('the days you could do cardio are asked on Cardio, weight training or not (G5, Q2)', () => {
    const d: F.ExDraft = {
      ...F.exDraft(),
      ...ABLE,
      cardioSet: 'no',
      cardio: 'yes',
      cardioActs: ['cycle'],
      cardioPer: 2,
      cardioMins: 30,
      cardioLong: 6,
    };
    expect(gaps('ex-cardio-week', d).map((g) => [g.q, g.label])).toEqual([
      ['cardio-avail', 'Days you could do cardio'],
    ]);
    expect(gaps('ex-cardio-week', { ...d, cardioAvail: [2, 4] })).toEqual([]);
    // With Weight training too: the days you could lift don't count for cardio.
    expect(gaps('ex-cardio-week', { ...d, gym: true, liftAvail: [1, 3, 5] }).map((g) => g.q)).toEqual(['cardio-avail']);
  });
  it('set sessions (on Your cardio week, set-up audit F9): nothing to answer; Classes liked asks for the class', () => {
    expect(gaps('ex-cardio-week', { ...F.exDraft(), ...ABLE, cardio: 'yes', cardioSet: 'yes' })).toEqual([]);
    expect(gaps('ex-cardio-week', { ...F.exDraft(), ...ABLE, cardio: 'yes' })).toEqual([]);
    expect(
      gaps('ex-cardio-week', F.likeClass({ ...F.exDraft(), ...ABLE, cardio: 'yes' }, true)).map((g) => g.q),
    ).toEqual(['cardio-add']);
  });
});

/* ---------- saving (build step 6) ---------- */
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
/** A new plan's first run with Exercise only. */
async function firstRun(): Promise<void> {
  const r: FirstRun = {
    first: 'Sam',
    last: 'Kerr',
    handle: '',
    sex: 'female',
    born: '1996-03',
    areas: { exercise: true, study: false, diet: false, planner: false },
    pic: null,
  };
  F.startQuick();
  expect(await finishFirstRun(r, false, deps)).toBe(true);
  // Your day, asked first (set-up audit C2): answered.
  if (F.flowView() === 'planner')
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '07:00', bed: '22:30', works: false })).toBeNull();
}
const both = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
  lifter({
    gymTime: '',
    liftAvail: ALL,
    cardioAvail: ALL,
    lifts: 3,
    cardio: 'yes',
    cardioActs: ['cycle'],
    cardioPer: 2,
    cardioMins: 30,
    cardioLong: 0,
    ...o,
  });

describe('Classes liked and the set sessions answer', () => {
  it('No unticks Classes; Yes again with the class still listed ticks it again, so Cardio has nothing missing', () => {
    const d = F.likeClass(
        {
          ...F.exDraft(),
          ...ABLE,
          cardioSet: 'no',
          cardio: 'yes',
          cardioList: [{ id: 'c1', day: 4, act: 'class', type: 'easy', cls: 'spin' }],
        },
        true,
      ),
      no = F.setAnswer(d, 'no');
    expect(no.cardioMore ?? []).not.toContain('class');
    const yes = F.setAnswer(no, 'yes');
    expect(yes.cardioMore).toContain('class');
    expect(F.exGaps('ex-cardio', { ...yes, liftAvail: [1, 4, 6], cardioAvail: [1, 4, 6] })).toEqual([]);
    // With no class listed, Yes leaves Classes as it was.
    expect(F.setAnswer({ ...no, cardioList: [] }, 'yes').cardioMore ?? []).not.toContain('class');
  });
});

describe('saving Your week', () => {
  it('keeps the days you could train, the length, the long day, and counts set sessions apart (D2, D10)', async () => {
    await firstRun();
    const d = both({ cardioSet: 'yes', cardioList: [{ id: 'c1', day: 6, act: 'class', type: 'easy', cls: 'spin' }] });
    expect(F.saveArea('exercise', d)).toBeNull();
    const c = cfg(),
      p = exerciseOf(c).plan;
    expect(c.settings.liftAvail).toEqual(ALL);
    expect(c.settings.cardioAvail).toEqual(ALL);
    expect([c.settings.lifts, p?.split?.id, p?.split?.length]).toEqual([3, 'fb3', 45]);
    expect((c.trainer as { length?: number } | undefined)?.length).toBe(45);
    expect([p?.cardio?.perWeek, p?.cardio?.fixed.length]).toEqual([3, 1]);
    expect([p?.cardio?.easyMins, p?.cardio?.longMins, p?.cardio?.longDay]).toEqual([30, 45, 0]);
    for (const k of c.order) expect(c.workouts[k]?.mins ?? 99).toBeLessThanOrEqual(50);
  });
  it('the gym and cardio days are the preview’s, swaps included', async () => {
    await firstRun();
    const d = both(),
      f = F.fillExercise(d),
      rest = ALL.find((x) => !f.gymDays?.includes(x) && !f.cardioDays?.includes(x)) as number,
      sw = F.swapDays(d, (f.gymDays ?? [])[0] as number, rest),
      want = F.fillExercise(sw);
    expect(F.saveArea('exercise', sw)).toBeNull();
    const p = exerciseOf(cfg()).plan;
    expect(p?.split?.weekdays).toEqual(want.gymDays);
    expect(p?.cardio?.days).toEqual([...(want.cardioDays ?? [])].sort((a, b) => a - b));
  });
  it('opens again with every day you could train still on (bug 9), and saving it unchanged writes nothing', async () => {
    await firstRun();
    expect(F.saveArea('exercise', both())).toBeNull();
    const before = JSON.stringify(cfg());
    F.openArea('exercise');
    const back = F.draftOf('exercise');
    expect(back.liftAvail).toEqual(ALL);
    expect(back.cardioAvail).toEqual(ALL);
    expect([back.lifts, back.liftMins, back.cardioPer, back.cardioMins, back.cardioLong]).toEqual([3, 45, 2, 30, 0]);
    expect(F.saveArea('exercise', back)).toBeNull();
    expect(JSON.stringify(cfg())).toBe(before);
  });
  it('a match added under Which sport? is kept (bug 2)', async () => {
    await firstRun();
    const was = lifter({
        gymTime: '',
        liftAvail: [1, 3, 5],
        cardioAvail: [1, 3, 5],
        lifts: 3,
        aim: 'run',
        sport: 'team',
      }),
      d = F.sessionAdded(was, {
        ...was,
        cardioExtra: [{ id: 'e1', act: 'other', name: 'Football', days: [6], type: 'tempo' }],
      });
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio?.extra?.map((x) => x.name)).toEqual(['Football']);
  });
  it('Run ticked and answered, then unticked: no run answer is saved (bug 10)', async () => {
    await firstRun();
    let d: F.ExDraft = {
      ...F.exDraft(),
      ...ABLE,
      cardio: 'yes',
      liftAvail: [2, 6],
      cardioAvail: [2, 6],
      cardioActs: ['run'],
      cardioExp: withAble({ run: runExp('30', '1y') }),
      cardioSet: 'yes',
      cardioList: [{ id: 'c1', day: 6, act: 'class', type: 'easy', cls: 'spin' }],
      cardioMore: ['class'],
    };
    d = F.toggleAct(d, 'run');
    expect(F.saveArea('exercise', d)).toBeNull();
    const c = exerciseOf(cfg()).plan?.cardio;
    expect([c?.own, c?.runAns, c?.rw, c?.runLevel]).toEqual([true, undefined, undefined, undefined]);
  });
  it('Weight training only: no cardio plan; Cardio only: no lifting', async () => {
    await firstRun();
    expect(
      F.saveArea('exercise', lifter({ gymTime: '', liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5], lifts: 3 })),
    ).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio).toBeUndefined();
    F.openArea('exercise');
    expect(F.saveArea('exercise', cyclist({ liftAvail: [2, 4], cardioAvail: [2, 4], cardioPer: 2 }))).toBeNull();
    expect([cfg().settings.lifts, exerciseOf(cfg()).plan?.cardio?.acts]).toEqual([0, ['cycle']]);
  });
});

/* ---------- the preview (build step 7) ---------- */
describe('Your week, the preview: what each day holds, from the plan as it will be saved', () => {
  it('gym days name their workout and its real minutes; cardio its session; a set session its name', () => {
    const d = both({
        cardioSet: 'yes',
        cardioExtra: [{ id: 'e1', act: 'other', name: 'Football', days: [6], type: 'tempo' }],
      }),
      w = F.previewWeek(d, '2026-12-28');
    expect(w.days.map((x) => x.day)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    const gym = w.days.filter((x) => x.items.some((i) => i.cls === 'g'));
    expect(gym).toHaveLength(3);
    for (const g of gym) expect(g.items[0]?.line).toMatch(/^Full body [AB] · about \d+ min$/);
    const sat = w.days.find((x) => x.day === 6);
    expect(sat?.items.map((i) => [i.pill, i.cls])).toEqual([['Football', 's']]);
    expect(sat?.swap).toBe(false);
    expect(w.summary).toBe('3 weights · 2 cardio · 1 set session · 1 rest day');
  });
  it('a walk added as a set session shows on its days; walks never take a day, but a walk day is not called Rest', () => {
    const d = both({
        cardioSet: 'yes',
        cardioExtra: [{ id: 'e1', act: 'walk', name: '', days: [0, 1, 2, 3, 4, 5, 6], type: 'easy' }],
      }),
      w = F.previewWeek(d, '2026-12-28');
    for (const x of w.days) expect(x.items.map((i) => i.pill)).toContain('Walk');
    // The days the plan leaves free are still free to swap (walks never take a day), shown as their walk alone
    // (walkthrough N3, after the merge: "Rest" over "Walk" read wrong).
    const free = w.days.filter((x) => x.kind === 'rest');
    expect(free.length).toBeGreaterThan(0);
    for (const r of free) {
      expect(r.items.map((i) => i.pill)).toEqual(['Walk']);
      expect(r.swap).toBe(true);
    }
    const base = F.previewWeek(both(), '2026-12-28').summary;
    expect(w.summary).toBe(`${base.replace(/ · \d+ rest days?$/, '')} · 7 walks · No rest day`);
  });
  it('cardio rows are the sessions the plan really has (bug 4): a new runner, 4 free days and 3 a week, gets 3', () => {
    const d: F.ExDraft = {
        ...F.exDraft(),
        ...ABLE,
        cardioSet: 'no',
        cardio: 'yes',
        cardioActs: ['run'],
        cardioExp: withAble({ run: runExp('10') }),
        cardioPer: 3,
        liftAvail: [1, 2, 4, 6],
        cardioAvail: [1, 2, 4, 6],
      },
      w = F.previewWeek(d, '2026-12-28');
    expect(w.days.flatMap((x) => x.items).filter((i) => i.cls === 'c')).toHaveLength(3);
  });
  it('days held only by a set session show, and nothing is missing (bug 6)', () => {
    const d: F.ExDraft = {
      ...F.exDraft(),
      ...ABLE,
      cardio: 'yes',
      cardioMore: ['class'],
      cardioSet: 'yes',
      cardioList: [{ id: 'c1', day: 6, act: 'class', type: 'easy', cls: 'spin' }],
    };
    expect(pagesOf('exercise', d).flatMap((p) => pageGaps(p, d))).toEqual([]);
    const w = F.previewWeek(d, '2026-12-28');
    expect(w.days.find((x) => x.day === 6)?.items[0]?.pill).toBe('Spin class');
  });
  it('no day left free says so', () => {
    const w = F.previewWeek(both({ cardioPer: 4, cardioLong: 6 }), '2026-12-28');
    expect(w.summary).toMatch(/No rest day$/);
  });
  it('each swap names the day it swaps with: the nearest day of that kind (D5)', () => {
    const d = both({ cardioLong: 'none' }),
      w = F.previewWeek(d, '2026-12-28'),
      f = F.fillExercise(d),
      gymDay = (f.gymDays ?? [])[0] as number,
      opts = F.swapOptions(d, gymDay);
    expect(opts.map((o) => o.label).sort()).toEqual(['Cardio', 'Rest', 'Weights'].sort());
    expect(opts.find((o) => o.label === 'Weights')?.with).toBeNull();
    for (const o of opts.filter((x) => x.with != null))
      expect(w.days.find((x) => x.day === o.with)?.kind).toBe(o.label === 'Cardio' ? 'cardio' : 'rest');
  });
  it('a swap that breaks a spacing rule is allowed and said in one line (D6)', () => {
    // The long session on Sunday, then Monday's lifting swapped onto Saturday whatever the legs: the line says what
    // changed, with the real reason (review, 27 Dec). Monday, the day after the long ride, takes weights to start with
    // since Tom's 1 Jan change to his 19 Dec rule, and its line says so.
    const d = both({ cardioPer: 2, cardioLong: 0 }),
      f = F.fillExercise(d);
    expect(f.gymDays).toEqual([1, 3, 5]);
    expect(F.previewWeek(d, '2026-12-28').notes).toEqual([
      'Long ride on Sunday: the day before legs (Full body A on Monday).',
    ]);
    const w = F.previewWeek(F.swapDays(d, 1, 6), '2026-12-28');
    // F3, H3: the long ride stays on the Sunday asked; the line says it is next to Saturday's legs.
    expect(w.notes).toEqual([
      'Long ride on Sunday, the day after legs (Full body A on Saturday): your legs may still be tired.',
      'Weights on Friday and Saturday: legs back to back.',
    ]);
    const s = F.previewWeek(
      {
        ...F.exDraft(),
        ...ABLE,
        cardioSet: 'no',
        cardio: 'yes',
        cardioActs: ['run'],
        cardioExp: withAble({ run: runExp('10') }),
        cardioPer: 3,
        liftAvail: [1, 2, 3],
        cardioAvail: [1, 2, 3],
        daysKey: null,
      },
      '2026-12-28',
    );
    // Set-up audit W14 (1 Jan): three runs on Monday to Wednesday can't be spaced out; the count stops at 2 on Your
    // cardio week, so none is left out two pages later.
    expect(s.notes).toEqual([]);
  });
});

describe('the longer session with Run on the run/walk start', () => {
  it('is not asked: the long one would be a run, and the ladder has none', () => {
    const d: F.ExDraft = {
      ...F.exDraft(),
      ...ABLE,
      cardioSet: 'no',
      gym: true,
      cardio: 'yes',
      cardioActs: ['run', 'cycle'],
      cardioExp: withAble({ run: runExp('20') }),
    };
    // Batch G: with runs and rides, each has its own usual length, so one length for all isn't asked either.
    expect([F.cardioMinsAsked(d), F.longAsked(d)]).toEqual([false, false]);
    // Nothing stored for it (review, 27 Dec), and the plan has no long session.
    const p = F.fillCardio(F.fillExercise({ ...d, cardioMins: 30, liftAvail: ALL, cardioAvail: ALL }), '2026-12-28');
    expect([p.noLong ?? null, p.longDay ?? null]).toEqual([null, null]);
    expect(weekPlan({ plan: p, date: '2026-12-28' }).sessions.filter((s) => s.type === 'long')).toEqual([]);
  });
});

/* ---------- Settings and the tab (build step 8) ---------- */
describe('Settings › Exercise opens the same pages (D8) and Exercise switched on later runs them on the tab (D9)', () => {
  it('a row opens its page from what is saved; Back there goes back to Settings; Save saves', async () => {
    await firstRun();
    expect(F.saveArea('exercise', both())).toBeNull();
    F.finishFlow();
    F.editExercise('ex-cardio');
    expect(F.flowView()).toBe('exercise');
    const d = F.draftOf('exercise');
    expect(F.pageOf('exercise', d)).toBe('ex-cardio');
    expect(F.backOf('exercise', d)).toEqual({ k: 'close' });
    expect(F.fineFrom()).toBe('settings');
    // Next goes on to Your cardio goal (decision 4); Back from there is Cardio, not Settings.
    expect(F.nextFrom('exercise', { ...d, cardioMins: 45 })).toBeNull();
    expect(F.pageOf('exercise', { ...d, cardioMins: 45 })).toBe('ex-goal');
    expect(F.backOf('exercise', { ...d, cardioMins: 45 })).toEqual({ k: 'page', key: 'ex-cardio' });
    expect(F.saveAndSee('exercise', { ...d, cardioMins: 45 })).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio?.easyMins).toBe(45);
    expect(F.flowView()).toBeNull();
  });
  it('switched on later: the pages start blank on the tab and saving sets Exercise up, steps left as they were', async () => {
    const { setArea } = await import('../../src/app/lib/actions.ts');
    const { needsSetup } = await import('../../src/app/lib/areas.ts');
    await firstRun();
    expect(F.saveArea('exercise', both())).toBeNull();
    F.finishFlow();
    setArea('exercise', false);
    setArea('exercise', true);
    expect(needsSetup('exercise')).toBe(true);
    expect(F.flowView()).toBeNull();
    const d = F.draftOf('exercise');
    expect([d.gym ?? null, d.cardio ?? null]).toEqual([null, null]);
    expect(pagesOf('exercise', d)[0]?.key).toBe('ex-plan');
    expect(F.saveArea('exercise', cyclist({ liftAvail: [2, 4], cardioAvail: [2, 4], cardioPer: 2 }))).toBeNull();
    expect(needsSetup('exercise')).toBe(false);
    expect(cfg().habits).toEqual([]);
  });
  it('on the tab, Next on the last page sets Exercise up and says so, with Undo', async () => {
    const { setArea } = await import('../../src/app/lib/actions.ts');
    const { needsSetup } = await import('../../src/app/lib/areas.ts');
    const U = await import('../../src/app/lib/ui.ts');
    await firstRun();
    expect(F.saveArea('exercise', both())).toBeNull();
    F.finishFlow();
    setArea('exercise', false);
    setArea('exercise', true);
    // A page before the last: on to the next, nothing said.
    const d = cyclist({ liftAvail: [2, 4], cardioAvail: [2, 4], cardioPer: 2 });
    F.keepDraft('exercise', d);
    F.goPage('exercise', 'ex-cardio-week');
    expect(F.tabNext('exercise', d)).toBeNull();
    expect(needsSetup('exercise')).toBe(true);
    expect(U.toastMsg).not.toMatch(/set up$/);
    expect(F.pageOf('exercise', d)).toBe('ex-preview');
    expect(F.tabNext('exercise', d)).toBeNull();
    expect(needsSetup('exercise')).toBe(false);
    // Nothing else left to set up and nothing logged yet: All set up (as a card's set-up says).
    expect(U.toastMsg).toBe('All set up');
    U.runUndo();
    expect(needsSetup('exercise')).toBe(true);
  });
});

/* ---------- re-homed from the old pages' tests (build step 9) ---------- */
describe('Help with a sport on Your training (re-homed from the sport-aim tests)', () => {
  const gaps = (d: F.ExDraft) =>
    pageGaps(registryOf('exercise').find((p) => p.key === 'ex-training') as never, d, { planner: false });
  it('Which sport? is asked once Help with a sport is picked, and named on its own', () => {
    expect(leftLine(gaps(lifter({ aim: 'run', sport: null })))).toBe('1 left: Which sport?');
    expect(gaps(lifter({ aim: 'run', sport: 'cycle' }))).toEqual([]);
    expect(gaps(lifter({ aim: 'general', sport: null }))).toEqual([]);
  });
  it('saved with the sport, in the answers and the split; opened again it comes back, nothing asked', async () => {
    await firstRun();
    const d = lifter({
      gymTime: '',
      liftAvail: [1, 3, 5],
      cardioAvail: [1, 3, 5],
      lifts: 3,
      aim: 'run',
      sport: 'cycle',
    });
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(exerciseOf(cfg()).plan?.split).toMatchObject({ aim: 'run', sport: 'cycle' });
    F.openArea('exercise');
    const back = F.draftOf('exercise');
    expect([back.aim, back.sport]).toEqual(['run', 'cycle']);
    expect(gaps(back)).toEqual([]);
  });
});
describe('home kit at Home (re-homed from the home-kit set-up tests)', () => {
  it('at home with Nothing answered: bodyweight, kept for Settings; with no answer, nothing is saved (H5, F2)', async () => {
    await firstRun();
    const home = lifter({ gymTime: '', place: 'home', liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5], lifts: 3 });
    expect(F.saveArea('exercise', home)).toBe('Choose what you have at home');
    expect(F.saveArea('exercise', { ...home, kit: [] })).toBeNull();
    expect(exerciseOf(cfg()).plan?.split).toMatchObject({ place: 'home', kit: [] });
    expect(cfg().settings.homeKit).toEqual([]);
  });
});

/* ---------- one name per idea (build step 10) ---------- */
describe('one name and one range per idea (the plan’s table)', () => {
  const read = (p: string): string =>
    readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8')
      .split('\n')
      .filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l))
      .join('\n');
  it('Exercise’s set-up never says "at most", "Gym workouts" or "Fixed sessions"', () => {
    for (const f of [
      'app/views/setup/YourWeek.tsx',
      'app/views/setup/QuickSteps.tsx',
      'app/views/setup/ExerciseParts.tsx',
    ])
      expect(read(f), f).not.toMatch(/at most|Gym workouts|Strength workouts|Fixed sessions|Gym time/);
  });
  it('the same names elsewhere: Set sessions, Weight training sessions a week, Days you could …', () => {
    expect(read('app/lib/ui.ts')).toContain("cardiofixed: 'Set sessions'");
    expect(read('app/views/train/Cardio.tsx')).toContain('<NavBar title="Set sessions" />');
    expect(read('app/components/sheets/plan.tsx')).toContain('title="Weight training sessions a week"');
    expect(read('app/components/sheets/goal.tsx')).toMatch(/label=\{`Days you could \$\{noun\}`\}/);
    expect(read('app/components/sheets/cardio.tsx')).toContain("COUNT_NAME = 'Cardio sessions a week'");
  });
  it('at Home, Your training week (its Start time always asked) and the week say nothing of a gym', async () => {
    const { createElement } = await import('react'),
      { renderToStaticMarkup } = await import('react-dom/server'),
      { SetupFlow } = (await import(
        /* @vite-ignore */ new URL('../../src/app/views/setup/Flow.tsx', import.meta.url).pathname
      )) as { SetupFlow: FunctionComponent<{ view: string }> };
    await firstRun();
    F.flowView();
    for (const page of ['ex-lift-week', 'ex-preview']) {
      F.keepDraft(
        'exercise',
        lifter({ place: 'home', gymTime: '', liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5], lifts: 3 }),
      );
      F.goPage('exercise', page);
      const h = renderToStaticMarkup(createElement(SetupFlow, { view: 'exercise' })).replace(/<[^>]+>/g, ' ');
      expect(h, page).not.toMatch(/\bgym\b/i);
    }
  });
});
describe('a goal plan’s days start from the days you could do cardio exactly (G5; walkthrough C3)', () => {
  it('Train for something offers them as set-up has them, gym days included', async () => {
    const src = readFileSync(new URL('../../src/app/components/sheets/goal.tsx', import.meta.url), 'utf8');
    expect(src).toMatch(/useState<number\[\]>\(\(\) => cur\?\.days \?\? cardioDaysSet\(\)\)/);
    expect(src).toMatch(/return \[\.\.\.\(cfg\(\)\.settings\.cardioAvail \?\? \[\]\)\];/);
  });
});

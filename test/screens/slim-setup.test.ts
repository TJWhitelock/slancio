// The slim first run (owner, 23 Dec: "plan first, fine-tune later"): a few combined pages, everything else from the
// rules the full pages use, the full pages kept as Fine-tune. Made-up people only; the clock is pinned.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { pagesOf } from '../../src/app/lib/pages.ts';
import { areaOn, needsSetup } from '../../src/app/lib/areas.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { keyDays, placeInDays, splitLegs } from '../../src/shared/model/gymdays.ts';
import { SPLITS, type SplitKey } from '../../src/shared/model/splits.ts';
import { splitWhy } from '../../src/shared/model/trainer.ts';
import type { CardioSession } from '../../src/shared/model/cardio.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { lookMonday, weekRows } from '../../src/app/lib/lastlook.ts';
import { addD, dow } from '../../src/shared/model/dates.ts';

const ALL = { exercise: true, study: false, diet: true, planner: false };
const run = (o: Partial<FirstRun> = {}): FirstRun => ({
  first: 'Sam',
  last: 'Kerr',
  handle: '',
  sex: 'female',
  born: '1996-03',
  areas: ALL,
  planBy: 'days',
  pic: null,
  ...o,
});
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
const keys = (d: F.ExDraft): string[] => pagesOf('exercise', d).map((p) => p.key);
async function slim(areas: FirstRun['areas'] = ALL): Promise<void> {
  loadDocs();
  F._resetFlowForTest();
  F.startQuick();
  expect(await finishFirstRun(run({ areas }), false, deps)).toBe(true);
}
const training = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  place: 'gym',
  level: 'some',
  aim: 'muscle',
  ...o,
});

beforeEach(() => {
  // The slim marker and kept answers are on this phone (localStorage).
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
  vi.setSystemTime(new Date('2026-12-23T12:00:00Z'));
});
afterEach(() => {
  F._resetFlowForTest();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const legsOf = (k: SplitKey, n = SPLITS[k].days): boolean[] => splitLegs(k, {}, n);

describe('placeInDays: the gym days picked from the days you could train (the placeGym rules)', () => {
  it('only ever days you could train, as many as asked', () => {
    for (const avail of [
      [1, 2, 4, 5, 6],
      [0, 3, 6],
      [1, 2, 3, 4, 5, 6, 0],
      [2, 3, 4],
    ]) {
      for (const k of ['fb2', 'fb3', 'ul4', 'ulppl5'] as SplitKey[]) {
        const legs = legsOf(k),
          got = placeInDays(legs, avail, SPLITS[k].weekdays, []);
        expect(got.length, `${k} ${avail}`).toBe(Math.min(legs.length, avail.length));
        for (const d of got) expect(avail).toContain(d);
      }
    }
  });
  it('no legs days in a row, so a rest day between full-body days where the days allow', () => {
    // Monday, Tuesday, Thursday, Friday, Saturday: three full-body days never fall on two days in a row.
    const got = placeInDays(legsOf('fb3'), [1, 2, 4, 5, 6], SPLITS.fb3.weekdays, []);
    const set = new Set(got);
    expect(got.filter((d) => set.has((d + 1) % 7))).toEqual([]);
  });
  it('the split’s usual days when they are all free', () => {
    expect(placeInDays(legsOf('ul4'), [1, 2, 3, 4, 5, 6, 0], SPLITS.ul4.weekdays, [])).toEqual([1, 2, 4, 5]);
  });
  it('never legs the day before or on a long run on a set day', () => {
    const long: CardioSession = { id: 'c1', day: 6, act: 'run', type: 'long', km: 10 },
      legs = legsOf('ul4'),
      got = placeInDays(legs, [1, 2, 3, 4, 5, 6], SPLITS.ul4.weekdays, keyDays([long]));
    const legDays = got.filter((_, i) => legs[i]);
    expect(legDays).not.toContain(5);
    expect(legDays).not.toContain(6);
  });
  it('upper and lower days: the usual days kept where free, then no gym days in a row', () => {
    // Upper/lower 4 usually Mon, Tue, Thu, Fri; with Monday off it keeps Tue, Thu, Fri and adds one, legs never in a row.
    const legs = legsOf('ul4'),
      got = placeInDays(legs, [2, 3, 4, 5, 6, 0], SPLITS.ul4.weekdays, []);
    expect(got.filter((d) => [2, 4, 5].includes(d))).toHaveLength(3);
    const legDays = got.filter((_, i) => legs[i]);
    expect(legDays.filter((d) => legDays.includes((d + 1) % 7))).toEqual([]);
  });
  it('fewer days than workouts: all of them', () => {
    expect(placeInDays(legsOf('ul4'), [3, 1], SPLITS.ul4.weekdays, []).sort()).toEqual([1, 3]);
  });
});

describe('who sees the slim pages', () => {
  it('a first run started as the slim one: two Exercise pages, two Nutrition pages, no Your week page', async () => {
    await slim();
    expect(F.quickNow()).toBe(true);
    // Your week stays off in a new plan (nothing new on Today).
    expect(F.flowAreas()).toEqual(['exercise', 'diet']);
    expect(keys(F.exDraft())).toEqual(['ex-training', 'ex-week']);
    expect(pagesOf('diet', F.dietDraft()).map((p) => p.key)).toEqual(['food-what', 'food-targets']);
    expect(pagesOf('planner', F.weekDraft())).toEqual([]);
    expect(pagesOf('study', F.studyDraft()).map((p) => p.key)).toEqual(['study']);
  });
  it('set sessions wanted (Yes, or Classes): listed on Your week, no page after it (owner, 25 Dec)', async () => {
    await slim();
    expect(keys({ ...F.exDraft(), cardioSet: 'yes' })).toEqual(['ex-training', 'ex-week']);
    expect(keys({ ...F.exDraft(), cardioMore: ['class'] })).toEqual(['ex-training', 'ex-week']);
  });
  it('a first run started before (no marker): the full pages, as they were', async () => {
    loadDocs();
    F._resetFlowForTest();
    expect(await finishFirstRun(run({ areas: { ...ALL, planner: true } }), false, deps)).toBe(true);
    expect(F.quickNow()).toBe(false);
    expect(keys(F.exDraft())[0]).toBe('ex-what');
    expect(pagesOf('planner', F.weekDraft()).map((p) => p.key)).toEqual(['week']);
  });
  it('one area picked: it can’t be dropped', async () => {
    await slim({ exercise: true, study: false, diet: false, planner: false });
    expect(F.canDrop()).toBe(false);
  });
});

describe('the slim pages say what is missing', () => {
  beforeEach(() => slim());
  it('Your training: where, experience, aim, and Which sport? for Help with a sport', () => {
    expect(F.quickExGaps('ex-training', F.exDraft()).map((g) => g.problem)).toEqual([
      'Choose where you train',
      'Choose your experience',
      'Choose what you want from training',
    ]);
    expect(F.quickExGaps('ex-training', training({ aim: 'run' })).map((g) => g.problem)).toEqual(['Choose your sport']);
    expect(F.quickExGaps('ex-training', training())).toEqual([]);
  });
  it('Your week: the days you could train; with Run, the running question and its follow-up', () => {
    expect(F.quickExGaps('ex-week', training()).map((g) => g.problem)).toEqual(['Choose the days you could train']);
    expect(F.quickExGaps('ex-week', training({ avail: [1, 3] }))).toEqual([]);
    const run = training({ avail: [1, 3, 5], cardioActs: ['run'] });
    expect(F.quickExGaps('ex-week', run).map((g) => g.problem)).toEqual([
      'Choose how long you can run without stopping',
    ]);
    expect(F.quickExGaps('ex-week', { ...run, cardioRun: '30' }).map((g) => g.problem)).toEqual([
      'Choose how long you’ve been running regularly',
    ]);
    expect(F.quickExGaps('ex-week', { ...run, cardioRun: '30', cardioRunFor: 'lt3' })).toEqual([]);
    // Not asked without Run.
    expect(F.quickExGaps('ex-week', training({ avail: [1, 3], cardioActs: ['cycle'] }))).toEqual([]);
  });
  it('What you eat: diet and allergies only; Your targets: body, day and aim', () => {
    expect(F.quickDietGaps('food-what', F.dietDraft()).map((g) => g.problem)).toEqual([
      'Choose what you eat',
      'Choose your allergies, or None',
    ]);
    const d: F.DietDraft = { ...F.dietDraft(), diet: 'any', allergens: [] };
    expect(F.quickDietGaps('food-what', d)).toEqual([]);
    // Exercise isn't set up yet here, so the sessions a week are asked (from Exercise once it is).
    expect(F.quickDietGaps('food-targets', d).map((g) => g.label)).toEqual([
      'Height and weight',
      'Your day, mostly',
      'Exercise sessions a week',
      'Your weight',
    ]);
  });
});

describe('what the slim answers plan (the same rules as the full pages)', () => {
  beforeEach(() => slim());
  it('the suggested split, gym days from the days you could train, cardio on the rest', () => {
    const d = training({ avail: [1, 2, 4, 5, 6], most: 4, cardioActs: ['cycle'] }),
      q = F.quickFill(d);
    expect(q.lifts).toBe(4);
    expect(q.split).toBe(F.suggested({ ...d, gym: true, lifts: 4 }));
    expect(q.equip).toBe('mix');
    expect(q.cardioUsual).toEqual({ cycle: { mins: 30 } });
    expect(q.gymDays).toHaveLength(4);
    for (const x of q.gymDays ?? []) expect([1, 2, 4, 5, 6]).toContain(x);
    expect(q.cardioWay).toBe('suggest');
    expect(q.cardioDays).toEqual([1, 2, 4, 5, 6].filter((x) => !q.gymDays?.includes(x)));
    expect(q.cardioPer).toBe(1);
    expect(q.stretch).toBeNull();
    expect(q.cardioRun ?? null).toBeNull();
  });
  it('workouts at most never above the days you could train', () => {
    expect(F.quickFill(training({ avail: [2, 5], most: 4 })).lifts).toBe(2);
  });
  it('home: Nothing (bodyweight) until the kit is set', () => {
    expect(F.quickFill(training({ place: 'home', avail: [1, 3, 5] })).kit).toEqual([]);
  });
  it('saved: the split on those days, the cardio plan on the days left, no stretch', () => {
    const d = training({ avail: [1, 2, 4, 5, 6], most: 4, cardioActs: ['cycle'] });
    expect(F.saveArea('exercise', d)).toBeNull();
    const ex = exerciseOf(cfg()).plan,
      gym = ex?.split?.weekdays ?? [];
    expect(cfg().settings.lifts).toBe(4);
    expect(gym).toHaveLength(4);
    for (const x of gym) expect([1, 2, 4, 5, 6]).toContain(x);
    expect(ex?.cardio?.days).toEqual([1, 2, 4, 5, 6].filter((x) => !gym.includes(x)));
    expect(ex?.cardio?.perWeek).toBe(1);
    expect(cfg().settings.stretchEnd ?? null).toBeNull();
    expect(needsSetup('exercise')).toBe(false);
  });
  it('a new runner (a minute or two): the run/walk start, as the cardio sheet gives it; no usual run length', () => {
    const d = training({ avail: [1, 2, 4, 5, 6], most: 3, cardioActs: ['run'], cardioRun: '1' });
    expect(F.quickFill(d).cardioUsual ?? {}).toEqual({});
    expect(F.saveArea('exercise', d)).toBeNull();
    const c = exerciseOf(cfg()).plan?.cardio;
    expect(c?.runAns).toBe('1');
    expect(c?.rw?.stage).toBeDefined();
    expect(c?.runLevel).toBe('new');
  });
  it('no run answer with Run picked: not saved, the question named', () => {
    expect(F.saveArea('exercise', training({ avail: [1, 3, 5], cardioActs: ['run'] }))).toBe(
      'Choose how long you can run without stopping',
    );
  });
  it('no gym time and no Your week: no gym blocks, the schedule as it was (nothing new on Today)', () => {
    expect(F.saveArea('exercise', training({ avail: [1, 3, 5] }))).toBeNull();
    for (let day = 0; day < 7; day++) expect(cfg().schedule[day] ?? [], String(day)).toEqual([]);
  });
  it('Your first week still shows each gym day’s workout, with no time, and nothing on the other days', () => {
    expect(F.saveArea('exercise', training({ avail: [1, 3, 5] }))).toBeNull();
    const mon = lookMonday(),
      gym = exerciseOf(cfg()).plan?.split?.weekdays ?? [];
    for (let i = 0; i < 7; i++) {
      const d = addD(mon, i),
        rows = weekRows(d);
      if (gym.includes(dow(d))) expect(rows[0], d).toMatchObject({ at: '', cls: 's-train', label: /about \d+ min$/ });
      else expect(rows, d).toEqual([]);
    }
  });
  it('no cardio liked and no set sessions: no cardio plan', () => {
    expect(F.saveArea('exercise', training({ avail: [1, 3, 5] }))).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio ?? null).toBeNull();
  });
  it('Nutrition: Track macros worked out, height and weight kept, weigh-ins as they were', () => {
    expect(F.saveArea('exercise', training({ avail: [1, 3, 5] }))).toBeNull();
    const d: F.DietDraft = {
      ...F.dietDraft(),
      diet: 'vegetarian',
      allergens: [],
      height: 170,
      weight: 70,
      day: 'sit',
      aim: 'lose',
    };
    expect(F.saveArea('diet', d)).toBeNull();
    const s = cfg().settings;
    expect(s.track.food).toBe('mfp');
    expect(s.kcal).toBeGreaterThan(0);
    expect(s.protein).toBeGreaterThan(0);
    expect(s.calc).toMatchObject({ height: 170, weight: 70, day: 'sit', aim: 'lose' });
    expect(s.weighDays).toEqual([]);
    expect(s.diet).toBe('vegetarian');
  });
});

describe('Your week, and the end of the slim first run', () => {
  beforeEach(() => slim());
  it('Your week left off; no Habits step; then Your first week', () => {
    // flowView marks the flow as started (as the screen does).
    expect(F.flowView()).toBe('exercise');
    expect(F.saveArea('exercise', training({ avail: [1, 3, 5] }))).toBeNull();
    const d: F.DietDraft = {
      ...F.dietDraft(),
      diet: 'any',
      allergens: [],
      height: 170,
      weight: 70,
      day: 'sit',
      aim: 'keep',
    };
    expect(F.saveArea('diet', d)).toBeNull();
    expect(F.inFlow()).toBe(false);
    expect(areaOn('planner')).toBe(false);
    const mon = cfg().schedule[1] ?? [];
    expect(mon.find((b) => b.label === 'Wake up')).toBeUndefined();
    expect(mon.find((b) => b.kind === 'gym')).toBeUndefined();
    expect(F.flowView()).toBe('last');
  });
  it('Fine-tune from Your first week: the full pages, from what was saved', () => {
    F.flowView();
    expect(F.saveArea('exercise', training({ avail: [1, 2, 4, 5, 6], most: 4 }))).toBeNull();
    expect(
      F.saveArea('diet', {
        ...F.dietDraft(),
        diet: 'any',
        allergens: [],
        height: 170,
        weight: 70,
        day: 'sit',
        aim: 'keep',
      }),
    ).toBeNull();
    F.openArea('exercise', 'gym-split');
    expect(F.flowView()).toBe('exercise');
    const d = F.draftOf('exercise');
    expect(d.lifts).toBe(4);
    expect(d.split).toBe(exerciseOf(cfg()).plan?.split?.id);
    expect(keys(d)[0]).toBe('ex-what');
    expect(F.pageOf('exercise', d)).toBe('gym-split');
  });
});

describe('Fine-tune from Settings', () => {
  it('opens the full pages; Back on the first page goes back to Settings, nothing saved', async () => {
    await slim();
    F.flowView();
    expect(F.saveArea('exercise', training({ avail: [1, 3, 5] }))).toBeNull();
    expect(
      F.saveArea('diet', {
        ...F.dietDraft(),
        diet: 'any',
        allergens: [],
        height: 170,
        weight: 70,
        day: 'sit',
        aim: 'keep',
      }),
    ).toBeNull();
    F.finishFlow();
    expect(F.flowView()).toBeNull();
    F.fineTune('exercise');
    expect(F.flowView()).toBe('exercise');
    expect(F.fineFrom()).toBe('settings');
    const d = F.draftOf('exercise');
    expect(F.backOf('exercise', d)).toEqual({ k: 'close' });
    F.closeFine();
    expect(F.flowView()).toBeNull();
    // Saved from Fine-tune: back to Settings, and the next area opened isn't Settings' any more.
    F.fineTune('exercise');
    expect(F.saveArea('exercise', F.draftOf('exercise'))).toBeNull();
    expect(F.flowView()).toBeNull();
    expect(F.fineFrom()).toBeNull();
  });
  it('an area still to set up isn’t opened', async () => {
    await slim();
    F.fineTune('diet');
    expect(F.fineFrom()).toBeNull();
  });
});

describe('the slim answers kept on this phone part-way through', () => {
  it('days you could train and workouts at most come back after a reload', async () => {
    await slim();
    F.keepDraft('exercise', training({ avail: [1, 3, 5], most: 2 }));
    F._resetFlowForTest();
    F.startQuick();
    const d = F.draftOf('exercise');
    expect(d.avail).toEqual([1, 3, 5]);
    expect(d.most).toBe(2);
  });
});

describe('Why this? under a suggested split', () => {
  it('twice a week or more said beside the research; the sets for the level', () => {
    const w = splitWhy({ days: 3, perMuscle: 'Three times a week' }, { level: 'back', aim: 'muscle' });
    expect(w).toMatch(/^At 3 workouts a week it trains each muscle three times a week, and twice a week or more/);
    expect(w).toMatch(/hard sets for each main muscle a week at your level/);
  });
  it('once a week: no research line', () => {
    const w = splitWhy({ days: 1, perMuscle: 'Once a week' }, { level: 'new', aim: 'general' });
    expect(w).toMatch(/^At 1 workout a week it trains each muscle once a week\./);
    expect(w).not.toMatch(/research/);
  });
});

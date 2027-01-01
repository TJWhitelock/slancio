// The slim first run (owner, 23 Dec: "plan first, fine-tune later"): a few combined pages, everything else from the
// rules the full pages use, the full pages kept as Fine-tune. Made-up people only; the clock is pinned.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { pagesOf } from '../../src/app/lib/pages.ts';
import { areaOn } from '../../src/app/lib/areas.ts';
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
  pic: null,
  ...o,
});
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
const _keys = (d: F.ExDraft): string[] => pagesOf('exercise', d).map((p) => p.key);
async function slim(areas: FirstRun['areas'] = ALL): Promise<void> {
  loadDocs();
  F._resetFlowForTest();
  F.startQuick();
  expect(await finishFirstRun(run({ areas }), false, deps)).toBe(true);
  // Your day, asked first (set-up audit C2): answered.
  if (F.flowView() === 'planner')
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '07:00', bed: '22:30', works: false })).toBeNull();
}
const training = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  cardioSet: 'no',
  lifts: 3,
  // Your week (27 Dec): Weight training picked, each workout's length asked.
  gym: true,
  liftMins: 45,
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
  it('one area picked: it can’t be dropped (Your day, asked first, can’t either)', async () => {
    await slim({ exercise: true, study: false, diet: false, planner: false });
    expect(F.canDrop('exercise')).toBe(true);
    expect(F.canDrop('planner')).toBe(false);
    await slim({ exercise: false, study: false, diet: true, planner: false });
    expect(F.canDrop('diet')).toBe(false);
  });
});

describe('the slim pages say what is missing', () => {
  beforeEach(() => slim());
  it('What you eat: diet, allergies, how food is tracked and meals a day; Your targets: body, day and aim', () => {
    expect(F.quickDietGaps('food-what', F.dietDraft()).map((g) => g.problem)).toEqual([
      'Choose what you eat',
      'Choose your allergies, or None',
      'Choose how you’ll log food',
      'Choose how many times a day you eat',
    ]);
    const d: F.DietDraft = { ...F.dietDraft(), eats: 4, diet: 'any', allergens: [], food: 'day' };
    expect(F.quickDietGaps('food-what', d)).toEqual([]);
    // Exercise isn't set up yet here, so the sessions a week are asked (from Exercise once it is).
    expect(F.quickDietGaps('food-targets', d).map((g) => g.label)).toEqual([
      'Height and weight',
      'Day to day',
      'Exercise sessions a week',
      'Your weight',
    ]);
  });
});

describe('what the slim answers plan (the same rules as the full pages)', () => {
  beforeEach(() => slim());
  it('no gym time: each workout on its day at no time, beside Your day’s wake-up and bedtime (F3, H1)', () => {
    expect(F.saveArea('exercise', training({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }))).toBeNull();
    for (let day = 0; day < 7; day++)
      expect(
        (cfg().schedule[day] ?? []).filter((b) => b.kind !== 'note').map((b) => `${b.kind} ${b.s}|${b.e}`),
        String(day),
      ).toEqual([1, 3, 5].includes(day) ? ['gym |'] : []);
  });
  it('Your first week still shows each gym day’s workout, with no time, and nothing on the other days', () => {
    expect(F.saveArea('exercise', training({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }))).toBeNull();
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
    expect(F.saveArea('exercise', training({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }))).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio ?? null).toBeNull();
  });
  it('Nutrition: food tracked as chosen, targets worked out, height and weight kept, weigh-ins as they were', () => {
    expect(F.saveArea('exercise', training({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }))).toBeNull();
    const d: F.DietDraft = {
      ...F.dietDraft(),
      eats: 4,
      diet: 'vegetarian',
      allergens: [],
      food: 'day',
      height: 170,
      weight: 70,
      day: 'sit',
      aim: 'lose',
      // How fast and weigh-ins, nothing picked for the person (set-up audit C7, C8); height and weight kept as ticked.
      pace: 'gentle',
      weigh: 'never',
      keep: true,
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
  it('Just show my targets keeps the worked-out targets', () => {
    expect(F.saveArea('exercise', training({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }))).toBeNull();
    const d: F.DietDraft = {
      ...F.dietDraft(),
      eats: 4,
      diet: 'any',
      allergens: [],
      food: 'aims',
      height: 170,
      weight: 70,
      day: 'sit',
      aim: 'keep',
    };
    expect(F.saveArea('diet', d)).toBeNull();
    expect(cfg().settings.track.food).toBe('aims');
    expect(cfg().settings.protein).toBeGreaterThan(0);
  });
  it('Tick meals: no targets, and nothing about height or weight asked', () => {
    expect(F.saveArea('exercise', training({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }))).toBeNull();
    const d: F.DietDraft = { ...F.dietDraft(), eats: 4, diet: 'any', allergens: [], food: 'meals', aim: 'keep' };
    expect(F.problemOf('diet', d)).toBeNull();
    expect(F.saveArea('diet', d)).toBeNull();
    expect([cfg().settings.track.food, cfg().settings.protein, cfg().settings.kcal]).toEqual(['meals', 0, 0]);
  });
});

describe('Your week, and the end of the slim first run', () => {
  beforeEach(() => slim());
  it('Your day asked first; no Habits step; then Your first week', () => {
    // flowView marks the flow as started (as the screen does).
    expect(F.flowView()).toBe('exercise');
    expect(F.saveArea('exercise', training({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }))).toBeNull();
    const d: F.DietDraft = {
      ...F.dietDraft(),
      eats: 4,
      diet: 'any',
      allergens: [],
      food: 'day',
      height: 170,
      weight: 70,
      day: 'sit',
      aim: 'keep',
    };
    expect(F.saveArea('diet', d)).toBeNull();
    expect(F.inFlow()).toBe(false);
    // Your day was asked first (set-up audit C2): its wake-up is on the week.
    expect(areaOn('planner')).toBe(true);
    const mon = cfg().schedule[1] ?? [];
    expect(mon.find((b) => b.label === 'Wake up')?.s).toBe('07:00');
    // F3, H1: Monday's workout is on the week, at no time.
    expect(mon.find((b) => b.kind === 'gym')?.s).toBe('');
    expect(F.flowView()).toBe('last');
  });
});

describe('Settings › Exercise and Fine-tune', () => {
  it('Exercise opens its pages; Back on that page goes back to Settings, nothing saved', async () => {
    await slim();
    F.flowView();
    expect(F.saveArea('exercise', training({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }))).toBeNull();
    expect(
      F.saveArea('diet', {
        ...F.dietDraft(),
        eats: 4,
        diet: 'any',
        allergens: [],
        food: 'day',
        height: 170,
        weight: 70,
        day: 'sit',
        aim: 'keep',
      }),
    ).toBeNull();
    F.finishFlow();
    expect(F.flowView()).toBeNull();
    F.editExercise('ex-plan');
    expect(F.flowView()).toBe('exercise');
    expect(F.fineFrom()).toBe('settings');
    const d = F.draftOf('exercise');
    expect(F.backOf('exercise', d)).toEqual({ k: 'close' });
    F.closeFine();
    expect(F.flowView()).toBeNull();
    // Saved from Settings: back to Settings, and the next area opened isn't Settings' any more.
    F.editExercise('ex-preview');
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

describe('Why this? under a suggested split', () => {
  it('how often, with no research claim (frequency is contested: final review S1); the sets for the level', () => {
    const w = splitWhy({ days: 3, perMuscle: 'Three times a week' }, { level: 'back', aim: 'muscle' });
    expect(w).toBe(
      'At 3 workouts a week it trains each muscle three times a week. About 8 hard sets for each main muscle a week at your level.',
    );
  });
  it('once a week: no research line', () => {
    const w = splitWhy({ days: 1, perMuscle: 'Once a week' }, { level: 'new', aim: 'general' });
    expect(w).toMatch(/^At 1 workout a week it trains each muscle once a week\./);
    expect(w).not.toMatch(/research/);
  });
});

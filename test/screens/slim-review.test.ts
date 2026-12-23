// The slim first run, the independent review's fixes (23 Dec): no combination of answers blocks Next, a way out of Your
// targets for under-18s and over-100s, and the should-fix items. Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import type { FunctionComponent } from 'react';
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
import { useDocs } from '../fixtures.ts';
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
const keys = (d: F.ExDraft): string[] => pagesOf('exercise', d).map((p) => p.key);
async function slim(areas: FirstRun['areas'] = ALL, born = '1996-03'): Promise<void> {
  useDocs();
  F._resetFlowForTest();
  F.startQuick();
  expect(await finishFirstRun(run({ areas, born }), false, deps)).toBe(true);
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

const LEVELS = ['new', 'back', 'some', 'experienced'] as const;
const DAYS = [1, 2, 3, 4, 5, 6, 0];
const food = (o: Partial<F.DietDraft> = {}): F.DietDraft => ({
  ...F.dietDraft(),
  diet: 'any',
  allergens: [],
  height: 170,
  weight: 70,
  day: 'sit',
  aim: 'keep',
  ...o,
});

describe('MUST 1: no level, days and workouts at most block Next', () => {
  it('every level × 1–7 days you could train × 1–6 at most saves', async () => {
    await slim();
    for (const level of LEVELS)
      for (let n = 1; n <= 7; n++)
        for (let most = 1; most <= 6; most++) {
          const d = training({ level, avail: DAYS.slice(0, n), most });
          expect(F.quickExGaps('ex-week', d), `${level} ${n} ${most}`).toEqual([]);
          expect(F.saveArea('exercise', d), `${level} ${n} ${most}`).toBeNull();
          const s = exerciseOf(cfg()).plan?.split;
          expect(s?.weekdays.length, `${level} ${n} ${most}`).toBe(cfg().settings.lifts);
        }
  });
  it('the stepper’s most: 3 for a new lifter (full body 3), 6 otherwise', async () => {
    await slim();
    expect(F.quickMax(training({ level: 'new' }))).toBe(3);
    for (const level of ['back', 'some', 'experienced'] as const) expect(F.quickMax(training({ level }))).toBe(6);
    expect(F.quickFill(training({ level: 'new', avail: [1, 2, 3, 4, 5], most: 5 })).lifts).toBe(3);
  });
});

describe('MUST 2: under 18 or over 100, Your targets offers own numbers or No targets, as the full pages do', () => {
  for (const born of ['2010-03', '1920-01'])
    it(`born ${born}: no calculator; a goal or No goal; floors as on main`, async () => {
      await slim(ALL, born);
      const d = food();
      expect(F.calcOutOfAge(d)).toBe(true);
      expect(F.quickDietGaps('food-targets', d).map((g) => g.problem)).toEqual([
        'Choose a calorie and protein goal, or No goal',
      ]);
      // Own numbers under the floor: the full pages' own words (kcalfloor.ts), nothing new.
      const own = { ...d, targets: 'own' as const, kcal: 600, protein: 60 };
      const main = F.dietGaps('diet-main', { ...own, food: 'mfp' });
      expect(F.quickDietGaps('food-targets', own)).toEqual(main);
      expect(main.length).toBeGreaterThan(0);
      // No goal: saved with no targets.
      expect(F.saveArea('exercise', training({ avail: [1, 3, 5] }))).toBeNull();
      expect(F.saveArea('diet', { ...d, targets: 'none' })).toBeNull();
      expect(cfg().settings.kcal).toBe(0);
      expect(cfg().settings.track.kcal).toBe(false);
      expect(cfg().settings.calc ?? null).toBeNull();
    });
  it('an adult: the calculator, as before', async () => {
    await slim();
    expect(F.calcOutOfAge(food())).toBe(false);
  });
});

describe('SHOULD: Fine-tune and the drafts', () => {
  async function finished(): Promise<void> {
    await slim();
    F.flowView();
    expect(F.saveArea('exercise', training({ avail: [2, 3, 6] }))).toBeNull();
    expect(F.saveArea('diet', food({ aim: 'lose' }))).toBeNull();
    F.finishFlow();
  }
  it('Don’t plan from Fine-tune leaves Settings mode', async () => {
    await finished();
    F.fineTune('diet');
    expect(F.fineFrom()).toBe('settings');
    F.dropArea('diet');
    expect(F.fineFrom()).toBeNull();
  });
  it('Nutrition opened again from what is saved keeps height, weight, day and aim', async () => {
    await slim();
    F.flowView();
    expect(F.saveArea('exercise', training({ avail: [2, 3, 6] }))).toBeNull();
    expect(F.saveArea('diet', food({ aim: 'lose', day: 'feet' }))).toBeNull();
    // A reload: nothing in memory.
    F._resetFlowForTest();
    const d = F.draftOf('diet');
    expect([d.height, d.weight, d.day, d.aim]).toEqual([170, 70, 'feet', 'lose']);
  });
  it('Fine-tune from Settings asks before replacing workouts the person changed; unchanged, it doesn’t', async () => {
    await finished();
    F.fineTune('exercise');
    const d = F.draftOf('exercise');
    // Nothing changed in the workouts: no question.
    expect(F.wouldReplace('exercise', { ...d, aim: 'strength' })).toBe(false);
    // An exercise taken out of the first workout: asked.
    const w = cfg().workouts[cfg().order[0] as string];
    w?.items.pop();
    expect(F.wouldReplace('exercise', { ...d, aim: 'strength' })).toBe(true);
    expect(F.saveAndSee('exercise', { ...d, aim: 'strength' })?.problem).toBe(F.REPLACE_TEXT);
    expect(F.flowView()).toBe('exercise');
    // The gym answers as they were: nothing replaced, no question.
    expect(F.wouldReplace('exercise', d)).toBe(false);
    F.okReplace();
    expect(F.saveAndSee('exercise', { ...d, aim: 'strength' })).toBeNull();
    expect(F.flowView()).toBeNull();
  });
});

describe('SHOULD: a rest day, runners, Walk', () => {
  beforeEach(() => slim());
  it('all seven days: at least one day with nothing', () => {
    for (const level of LEVELS)
      for (let most = 1; most <= 6; most++) {
        const q = F.quickFill(training({ level, avail: DAYS, most, cardioActs: ['cycle', 'swim'] })),
          used = new Set([...(q.gymDays ?? []), ...(q.cardioDays ?? [])]);
        expect(used.size, `${level} ${most}`).toBeLessThanOrEqual(6);
      }
  });
  it('a new runner: at most three cardio sessions a week', () => {
    const q = F.quickFill(training({ avail: DAYS, most: 2, cardioActs: ['run'], cardioRun: '1' }));
    expect(q.cardioPer).toBeLessThanOrEqual(3);
  });
  it('Walk with no walk session never blocks Next, and goes from a kept draft', () => {
    const d = {
      ...training(),
      gym: true,
      cardio: 'yes' as const,
      cardioMore: ['walk' as const],
      cardioActs: ['run' as const],
    };
    expect(F.cardioGaps('cardio-set', d).map((g) => g.problem)).not.toContain('Add your walk');
    F.keepDraft('exercise', d);
    F._resetFlowForTest();
    F.startQuick();
    expect(F.draftOf('exercise').cardioMore).toEqual([]);
  });
});

describe('placeInDays, directly', () => {
  const legsOf = (k: SplitKey, n = SPLITS[k].days): boolean[] => splitLegs(k, {}, n);
  it('as many days as workouts: still turned so legs never fall on days in a row', () => {
    const legs = legsOf('ulfb3'),
      got = placeInDays(legs, [1, 2, 3], SPLITS.ulfb3.weekdays, []),
      l = got.filter((_, i) => legs[i]);
    expect([...got].sort()).toEqual([1, 2, 3]);
    expect(l.filter((x) => l.includes((x + 1) % 7))).toEqual([]);
  });
  it('days that leave out the usual ones: picked from the days given only', () => {
    const got = placeInDays(legsOf('ul4'), [0, 3, 6, 2, 5], SPLITS.ul4.weekdays, []);
    expect(got).toHaveLength(4);
    for (const x of got) expect([0, 3, 6, 2, 5]).toContain(x);
  });
  it('the save uses the picked days, not the split’s usual ones', async () => {
    await slim();
    expect(F.saveArea('exercise', training({ avail: [0, 3, 6, 2, 5], most: 4 }))).toBeNull();
    for (const x of exerciseOf(cfg()).plan?.split?.weekdays ?? []) expect([0, 3, 6, 2, 5]).toContain(x);
  });
});

describe('the pages as drawn', () => {
  const draw = async (view: string): Promise<string> => {
    const { createElement } = await import('react'),
      { renderToStaticMarkup } = await import('react-dom/server'),
      { SetupFlow } = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
      )) as { SetupFlow: FunctionComponent<{ view: string }> };
    return renderToStaticMarkup(createElement(SetupFlow, { view }));
  };
  it('Your week: a new lifter’s stepper stops at 3, and says why', async () => {
    await slim();
    F.flowView();
    F.keepDraft('exercise', training({ level: 'new', avail: [1, 2, 3, 4, 5], most: 5 }));
    F.goPage('exercise', 'ex-week');
    const h = await draw('exercise');
    expect(h).toContain('New lifters start with up to 3 a week.');
    expect(h).toMatch(/<output class="num" aria-live="polite">3<\/output>/);
    expect(h).toMatch(/aria-label="More, gym workouts a week, at most" disabled=""/);
  });
  it('Your week with set sessions added: their count and Change, no Yes or No', async () => {
    await slim();
    F.flowView();
    F.keepDraft(
      'exercise',
      training({
        avail: [1, 3, 5],
        cardioSet: 'yes',
        cardioList: [{ id: 's1', day: 2, act: 'class', type: 'easy', cls: 'spin' }],
      }),
    );
    F.goPage('exercise', 'ex-week');
    const h = await draw('exercise');
    expect(h).toContain('1 set session');
    expect(h).not.toMatch(/role="radiogroup" aria-label="Matches, team training or classes on set days\?"/);
  });
  it('the set sessions’ page in the slim run: the list, not the question again', async () => {
    await slim();
    F.flowView();
    F.keepDraft('exercise', training({ avail: [1, 3, 5], cardioSet: 'yes' }));
    F.goPage('exercise', 'cardio-set');
    const h = await draw('exercise');
    expect(h).toContain('data-page="cardio-set"');
    expect(h).not.toContain('data-q="cardio-set"');
  });
  it('Your targets under 18: own numbers or No goal, no height and weight', async () => {
    await slim(ALL, '2010-03');
    F.flowView();
    expect(F.saveArea('exercise', training({ avail: [1, 3, 5] }))).toBeNull();
    F.keepDraft('diet', food());
    F.goPage('diet', 'food-targets');
    const h = await draw('diet');
    expect(h).toContain('The calculator is for ages 18 to 100. Enter your own numbers, or choose No goal.');
    expect(h).toContain('No goal');
    expect(h).not.toContain('Height (cm)');
  });
  it('Fine-tune from Settings: no Don’t plan on its first page', async () => {
    await slim();
    F.flowView();
    expect(F.saveArea('exercise', training({ avail: [2, 3, 6] }))).toBeNull();
    expect(F.saveArea('diet', food())).toBeNull();
    F.finishFlow();
    F.fineTune('exercise');
    expect(await draw('exercise')).not.toContain('Don’t plan');
  });
  it('Walk shows in Fine-tune’s cardio only while a walk is planned', async () => {
    await slim();
    F.flowView();
    expect(F.saveArea('exercise', training({ avail: [2, 3, 6] }))).toBeNull();
    expect(F.saveArea('diet', food())).toBeNull();
    F.finishFlow();
    F.fineTune('exercise');
    F.keepDraft('exercise', { ...F.draftOf('exercise'), cardio: 'yes' });
    F.goPage('exercise', 'cardio-acts');
    expect(await draw('exercise')).not.toContain('>Walk<');
    F.keepDraft('exercise', {
      ...F.draftOf('exercise'),
      cardioMore: ['walk'],
      cardioExtra: [{ id: 'w1', act: 'walk', days: [1], mins: 30, type: 'easy' }],
    });
    expect(await draw('exercise')).toMatch(/Walk</);
  });
});

describe('Today as it would have been', () => {
  it('the slim run saves what the full pages save for the same answers (Today reads the same plan)', async () => {
    const d = training({ avail: [1, 3, 5, 6], most: 3, cardioActs: ['cycle'] }),
      pick = () => {
        const c = cfg(),
          ex = exerciseOf(c).plan;
        return JSON.stringify({
          schedule: c.schedule,
          show: c.settings.show,
          steps: c.settings.steps,
          lifts: c.settings.lifts,
          track: c.settings.track,
          habits: c.habits,
          split: [ex?.split?.id, ex?.split?.weekdays],
          cardio: [ex?.cardio?.acts, ex?.cardio?.perWeek, ex?.cardio?.days],
        });
      };
    await slim();
    expect(F.saveArea('exercise', d)).toBeNull();
    const slimmed = pick();
    // The full pages (a first run started before), given the answers the slim run stands for.
    useDocs();
    F._resetFlowForTest();
    expect(await finishFirstRun(run({ areas: ALL }), false, deps)).toBe(true);
    expect(F.saveArea('exercise', F.quickFill(d))).toBeNull();
    expect(pick()).toBe(slimmed);
  });
});

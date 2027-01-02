// The slim first run, the independent review's fixes (23 Dec): no combination of answers blocks Next, a way out of Your
// targets for under-18s and over-100s, and the should-fix items. Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import type { FunctionComponent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { pagesOf } from '../../src/app/lib/pages.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { placeInDays, splitLegs } from '../../src/shared/model/gymdays.ts';
import { SPLITS, type SplitKey } from '../../src/shared/model/splits.ts';
import { useDocs as loadDocs } from '../fixtures.ts';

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
async function slim(areas: FirstRun['areas'] = ALL, born = '1996-03'): Promise<void> {
  loadDocs();
  F._resetFlowForTest();
  F.startQuick();
  expect(await finishFirstRun(run({ areas, born }), false, deps)).toBe(true);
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

const _LEVELS = ['new', 'back', 'some', 'experienced'] as const;
const _DAYS = [1, 2, 3, 4, 5, 6, 0];
const food = (o: Partial<F.DietDraft> = {}): F.DietDraft => ({
  ...F.dietDraft(),
  eats: 4,
  diet: 'any',
  allergens: [],
  food: 'day',
  height: 170,
  weight: 70,
  day: 'sit',
  aim: 'keep',
  ...o,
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
      const main = F.dietGaps('diet-main', { ...own, food: 'day' });
      expect(F.quickDietGaps('food-targets', own)).toEqual(main);
      expect(main.length).toBeGreaterThan(0);
      // No goal: saved with no targets.
      expect(F.saveArea('exercise', training({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }))).toBeNull();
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
    expect(F.saveArea('exercise', training({ liftAvail: [2, 3, 6], cardioAvail: [2, 3, 6] }))).toBeNull();
    expect(F.saveArea('diet', food({ aim: 'lose', pace: 'gentle', weigh: 'never', keep: true }))).toBeNull();
    F.finishFlow();
  }
  it('Nutrition’s Fine-tune from Settings: set-up’s own pages (walkthrough N6), one button, Save, with nothing after it to answer (N11)', async () => {
    await finished();
    F.fineTune('diet');
    const { createElement } = await import('react'),
      { renderToStaticMarkup } = await import('react-dom/server'),
      { SetupFlow } = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
      )) as { SetupFlow: FunctionComponent<{ view: string }> };
    // Calculated targets: set-up's own two pages, What you eat then Your targets (walkthrough N6).
    const d: F.DietDraft = { ...F.draftOf('diet'), eats: 4, targets: 'calc' };
    F.keepDraft('diet', d);
    expect(F.pageOf('diet', d)).toBe('food-what');
    const h = renderToStaticMarkup(createElement(SetupFlow, { view: 'diet' }));
    // Nothing on Your targets left to answer (the targets stay as worked out): one button, Save.
    expect(h).toMatch(/class="btn">Save</);
    expect(h).not.toMatch(/class="btn tonal">Save</);
    expect(h).not.toMatch(/class="btn">Next</);
  });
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
    expect(F.saveArea('exercise', training({ liftAvail: [2, 3, 6], cardioAvail: [2, 3, 6] }))).toBeNull();
    expect(
      F.saveArea('diet', food({ aim: 'lose', day: 'feet', pace: 'gentle', weigh: 'never', keep: true })),
    ).toBeNull();
    // A reload: nothing in memory.
    F._resetFlowForTest();
    const d = F.draftOf('diet');
    expect([d.height, d.weight, d.day, d.aim]).toEqual([170, 70, 'feet', 'lose']);
  });
  it('Settings › Exercise asks before replacing workouts the person changed; unchanged, it doesn’t', async () => {
    await finished();
    F.editExercise('ex-training');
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
    expect(
      F.saveArea('exercise', training({ liftAvail: [0, 3, 6, 2, 5], cardioAvail: [0, 3, 6, 2, 5], lifts: 4 })),
    ).toBeNull();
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
  // "Yes, add them" lists the sessions on the same page (owner, 25 Dec, the Recommended mockup): no page after it.
  const spin = { id: 's1', day: 2, act: 'class' as const, type: 'easy' as const, cls: 'spin' as const };
  // Classes and the Yes/No answer agree (owner, 25 Dec): the question itself says "classes on set days".
  const reopen = () => {
    F._resetFlowForTest(); // the app closed and opened again
    F.startQuick();
    return F.draftOf('exercise');
  };
  // A class (ids c1, c2…).
  const oldClass = { ...spin, id: 'c1' };
  it('a draft kept on the phone opens as it was kept: a No with a class kept opens as No', async () => {
    await slim();
    F.keepDraft(
      'exercise',
      training({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5], cardioSet: 'no', cardioList: [oldClass] }),
    );
    const d = reopen();
    expect(d.cardioSet).toBe('no');
    expect(d.cardioList?.map((x) => x.id)).toEqual(['c1']);
  });
  // Re-review 2: the workouts follow the days on, however they came on.
  it('the slim run has no set sessions’ page after Your week, Yes or not', async () => {
    await slim();
    for (const d of [
      training({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5], cardioSet: 'yes' }),
      training({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5], cardioSet: 'yes', cardioList: [spin] }),
      training({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5], cardioMore: ['class'] }),
    ])
      expect(_keys(d)).not.toContain('cardio-set');
  });
  it('Your targets: Your weight, with Lose, Keep steady and Gain, never Build muscle (owner, 25 Dec); Lose fat, build muscle while lifting (batch O3)', async () => {
    await slim();
    F.flowView();
    expect(F.saveArea('exercise', training({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }))).toBeNull();
    F.keepDraft('diet', food({ aim: null }));
    F.goPage('diet', 'food-targets');
    const h = await draw('diet');
    expect(h).toContain('Your weight');
    const radios = [...h.matchAll(/aria-label="Your weight".*?<\/div>/g)][0]?.[0].match(/role="radio"[^>]*>[^<]+</g);
    expect(radios?.map((x) => x.replace(/.*>([^<]+)<$/, '$1'))).toEqual([
      'Lose',
      'Keep steady',
      'Gain',
      'Lose fat, build muscle',
    ]);
    for (const old of ['Build muscle', 'Hold steady']) expect(h).not.toContain(old);
    expect(h).not.toMatch(/role="radio"[^>]*>Lose fat</);
    expect(h).not.toContain('Your weight may hardly change');
    // Picked: its line under the choice, and no weekly pace in the targets.
    F.keepDraft('diet', food({ aim: 'recomp' }));
    const re = await draw('diet');
    expect(re).toContain(
      '<small class="fhint">Your weight may hardly change. Watch your waist and your lifts over three months.</small>',
    );
    expect(re).toContain('because you lift while losing fat');
    expect(re).not.toContain('kg a week');
    expect(re).not.toContain('should stay about the same');
    // BMI under 18.5: neither losing choice, said in one line.
    F.keepDraft('diet', food({ aim: null, weight: 50 }));
    const thin = await draw('diet');
    expect(thin).not.toMatch(/role="radio"[^>]*>Lose/);
    expect(thin).toContain('Neither Lose nor Lose fat, build muscle is offered, and calorie targets stay at');
    expect(F.quickDietGaps('food-targets', food({ aim: null })).map((g) => [g.label, g.problem])).toContainEqual([
      'Your weight',
      'Choose your weight aim',
    ]);
  });
  it('Your targets under 18: own numbers or No goal, no height and weight', async () => {
    await slim(ALL, '2010-03');
    F.flowView();
    expect(F.saveArea('exercise', training({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }))).toBeNull();
    F.keepDraft('diet', food());
    F.goPage('diet', 'food-targets');
    const h = await draw('diet');
    expect(h).toContain('The calculator is for ages 18 to 100. Enter your own numbers, or choose No goal.');
    expect(h).toContain('No goal');
    expect(h).not.toContain('Height (cm)');
  });
  it('Settings › Exercise: no Don’t plan on its first page', async () => {
    await slim();
    F.flowView();
    expect(F.saveArea('exercise', training({ liftAvail: [2, 3, 6], cardioAvail: [2, 3, 6] }))).toBeNull();
    expect(F.saveArea('diet', food())).toBeNull();
    F.finishFlow();
    F.editExercise('ex-plan');
    expect(await draw('exercise')).not.toContain('Don’t plan');
  });
});

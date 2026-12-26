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
import { SETUP_DRAFT } from '../../src/app/lib/storage.ts';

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
  // "Yes, add them" lists the sessions on the same page (owner, 25 Dec, the Recommended mockup): no page after it.
  const spin = { id: 's1', day: 2, act: 'class' as const, type: 'easy' as const, cls: 'spin' as const };
  it('Your week with Yes: the question stays, the sessions are listed under it, with + Add another', async () => {
    await slim();
    F.flowView();
    F.keepDraft('exercise', training({ avail: [1, 3, 5], cardioSet: 'yes', cardioList: [spin] }));
    F.goPage('exercise', 'ex-week');
    const h = await draw('exercise');
    expect(h).toMatch(/role="radiogroup" aria-label="Matches, team training or classes on set days\?"/);
    expect(h).toContain('data-q="cardio-list"');
    expect(h).toContain('+ Add another');
    expect(h).toMatch(/aria-label="Remove [^"]+"/);
    expect(h).not.toContain('1 set session');
  });
  it('Your week with Yes and none added: + Add a session, and Next says to add one or choose No', async () => {
    await slim();
    F.flowView();
    const d = training({ avail: [1, 3, 5], cardioSet: 'yes' });
    F.keepDraft('exercise', d);
    F.goPage('exercise', 'ex-week');
    expect(await draw('exercise')).toContain('+ Add a session');
    expect(F.quickExGaps('ex-week', d)).toEqual([
      { q: 'cardio-add', label: 'Your set sessions', problem: 'Add a session, or choose No.' },
    ]);
    expect(F.quickExGaps('ex-week', { ...d, cardioList: [spin] })).toEqual([]);
  });
  it('Your week with No: no list, the sessions kept but not used; Yes uses them again', async () => {
    await slim();
    F.flowView();
    const no = training({ avail: [1, 3, 5], cardioSet: 'no', cardioList: [spin] });
    F.keepDraft('exercise', no);
    F.goPage('exercise', 'ex-week');
    expect(await draw('exercise')).not.toContain('data-q="cardio-list"');
    expect(F.quickExGaps('ex-week', no)).toEqual([]);
    expect(F.quickFill(no).cardioList ?? []).toEqual([]);
    expect(F.quickFill(no).cardio).toBe('no');
    const yes = F.quickFill({ ...no, cardioSet: 'yes' });
    expect(yes.cardioList?.map((x) => x.id)).toEqual(['s1']);
    expect(yes.cardio).toBe('yes');
  });
  // Classes and the Yes/No answer agree (owner, 25 Dec): the question itself says "classes on set days".
  it('ticking Classes answers Yes and adds no class; unticking leaves the answer; No unticks Classes and keeps sessions', async () => {
    await slim();
    const d = training({ avail: [1, 3, 5], cardioSet: 'no' }),
      on = F.likeClass(d, true);
    expect(on.cardioSet).toBe('yes');
    expect(on.cardioMore).toEqual(['class']);
    expect(F.sessionsIn(on)).toBe(0);
    // Unticked: the answer stays Yes.
    expect(F.likeClass(on, false)).toEqual({ ...on, cardioMore: [] });
    // No with Classes ticked: Classes unticked, the list hidden, the sessions kept for Yes again.
    const added = { ...on, cardioList: [spin] },
      no = F.setAnswer(added, 'no');
    expect(no).toEqual({ ...added, cardioSet: 'no', cardioMore: [] });
    expect(F.quickSets(no)).toBe(false);
    expect(F.quickFill(no).cardioList ?? []).toEqual([]);
    const yes = F.setAnswer(no, 'yes');
    expect(yes.cardioSet).toBe('yes');
    expect(F.quickFill(yes).cardioList?.map((x) => x.id)).toEqual(['s1']);
  });
  it('Classes liked with No (kept from before): no list, no class asked for, and no class in the plan', async () => {
    await slim();
    F.flowView();
    const d = training({ avail: [1, 3, 5], cardioSet: 'no', cardioMore: ['class'], cardioList: [spin] });
    F.keepDraft('exercise', d);
    F.goPage('exercise', 'ex-week');
    expect(await draw('exercise')).not.toContain('data-q="cardio-list"');
    expect(F.quickExGaps('ex-week', d)).toEqual([]);
    expect(F.quickFill(d).cardioMore ?? []).toEqual([]);
    expect(F.quickFill(d).cardio).toBe('no');
  });
  // Re-review (25 Dec): a draft kept on the phone by the build before, as it saved it.
  const keptByOldBuild = (o: Partial<F.ExDraft>) =>
    localStorage.setItem(
      SETUP_DRAFT,
      JSON.stringify({ v: 1, at: Date.now(), exercise: { ...training({ avail: [1, 3, 5] }), ...o } }),
    );
  const reopen = () => {
    F._resetFlowForTest(); // the app closed and opened again
    F.startQuick();
    return F.draftOf('exercise');
  };
  // A class as the old sheet added it (ids c1, c2…).
  const oldClass = { ...spin, id: 'c1' };
  it('a class added on the old page after Your week (answer unset) opens with Yes, the class listed and planned', async () => {
    await slim();
    keptByOldBuild({ cardioMore: ['class'], cardioList: [oldClass], cardioSet: null });
    const d = reopen();
    expect(d.cardioSet).toBe('yes');
    expect(d.cardioList?.map((x) => x.id)).toEqual(['c1']);
    expect(F.quickFill(d).cardioList?.map((x) => x.id)).toEqual(['c1']);
    F.flowView();
    F.goPage('exercise', 'ex-week');
    const h = await draw('exercise');
    expect(h).toMatch(/role="radio" aria-checked="true"[^>]*>Yes, add them</);
    expect(h).toContain('Spin class');
  });
  it('Classes ticked with a class added and No (the old page could leave it): opens with Yes', async () => {
    await slim();
    keptByOldBuild({ cardioMore: ['class'], cardioList: [oldClass], cardioSet: 'no' });
    expect(reopen().cardioSet).toBe('yes');
  });
  it('a No chosen with other sessions, and an unset answer with none, open as they were', async () => {
    await slim();
    keptByOldBuild({ cardioList: [{ ...oldClass, act: 'swim', cls: undefined }], cardioSet: 'no' });
    expect(reopen().cardioSet).toBe('no');
    keptByOldBuild({ cardioSet: null });
    expect(reopen().cardioSet).toBeNull();
  });
  it('No tapped, a class added, then Classes unticked (an old draft): opens with Yes', async () => {
    await slim();
    keptByOldBuild({ cardioMore: [], cardioList: [oldClass], cardioSet: 'no' });
    expect(reopen().cardioSet).toBe('yes');
  });
  it('a No chosen on this build with a class kept opens as No (only old drafts are mended)', async () => {
    await slim();
    F.keepDraft('exercise', training({ avail: [1, 3, 5], cardioSet: 'no', cardioList: [oldClass] }));
    expect(JSON.parse(localStorage.getItem(SETUP_DRAFT) ?? '{}').sets).toBe(1);
    const d = reopen();
    expect(d.cardioSet).toBe('no');
    expect(d.cardioList?.map((x) => x.id)).toEqual(['c1']);
  });
  it('an old draft mended stays mended when another area is kept on this build', async () => {
    await slim();
    keptByOldBuild({ cardioMore: ['class'], cardioList: [oldClass], cardioSet: null });
    F._resetFlowForTest();
    F.startQuick();
    F.keepDraft('diet', food());
    expect(reopen().cardioSet).toBe('yes');
  });
  // Re-review 2: the workouts follow the days on, however they came on.
  it('sessions then another day tapped, or the days tapped then the sessions: the same workouts', async () => {
    await slim();
    const tap = (d: F.ExDraft, days: number[]) =>
      days.reduce((x, day) => {
        const r = F.toggleQuickDay(x, day);
        if ('msg' in r) throw new Error(r.msg);
        return r.d;
      }, d);
    const sess = (days: number[]) => days.map((day, i) => ({ ...oldClass, id: `c${i + 1}`, day }));
    for (const [sessDays, more] of [
      [[1, 3, 5], [0]],
      [[2], [4]],
    ] as const) {
      const first = tap(training({ avail: [], cardioSet: 'yes', cardioList: sess([...sessDays]) }), [...more]),
        then = {
          ...tap(training({ avail: [], cardioSet: 'yes' }), [...sessDays, ...more]),
          cardioList: sess([...sessDays]),
        },
        a = F.quickFill(first),
        b = F.quickFill(then);
      expect(a.lifts, `${sessDays} then ${more}`).toBe(b.lifts);
      expect(a.gymDays, `${sessDays} then ${more}`).toEqual(b.gymDays);
    }
    // Three sessions and Sunday tapped: more than one workout.
    expect(F.quickFill(tap(training({ avail: [], cardioSet: 'yes', cardioList: sess([1, 3, 5]) }), [0])).lifts).toBe(3);
  });
  it('a session’s day counts as a day you could train: Next goes on, and the plan saves', async () => {
    await slim();
    const tue = { ...spin, day: 2 },
      d = training({ avail: [], cardioSet: 'yes', cardioList: [tue] });
    expect(F.quickExGaps('ex-week', d)).toEqual([]);
    const q = F.quickFill(d);
    // The one workout goes on the day there is: the session's.
    expect(q.lifts).toBe(1);
    expect(q.gymDays).toEqual([2]);
    expect(F.saveArea('exercise', q)).toBeNull();
  });
  it('Classes ticked with another session but no class: Next says Add your class, at + Add another', async () => {
    await slim();
    F.flowView();
    const d = training({
      avail: [1, 3, 5],
      cardioSet: 'yes',
      cardioMore: ['class'],
      cardioList: [{ ...spin, act: 'swim', cls: undefined }],
    });
    expect(F.quickExGaps('ex-week', d)).toEqual([
      { q: 'cardio-add', label: 'Your set sessions', problem: 'Add your class' },
    ]);
    F.keepDraft('exercise', d);
    F.goPage('exercise', 'ex-week');
    expect(await draw('exercise')).toMatch(/data-q="cardio-add"[^>]*>.*\+ Add another/);
  });
  it('the slim run has no set sessions’ page after Your week, Yes or not', async () => {
    await slim();
    for (const d of [
      training({ avail: [1, 3, 5], cardioSet: 'yes' }),
      training({ avail: [1, 3, 5], cardioSet: 'yes', cardioList: [spin] }),
      training({ avail: [1, 3, 5], cardioMore: ['class'] }),
    ])
      expect(_keys(d)).not.toContain('cardio-set');
  });
  it('a set session’s day stays a training day: in the plan, and its chip stays on', async () => {
    await slim();
    const sat = { ...spin, day: 6 },
      d = training({ avail: [1, 3, 5], cardioSet: 'yes', cardioList: [sat] });
    expect(F.quickFill(d).avail).toEqual([1, 3, 5, 6]);
    expect(F.toggleQuickDay(d, 6)).toEqual({ msg: 'Saturday stays on: your spin class.' });
    expect(F.toggleQuickDay(d, 1)).toEqual({ d: { ...d, avail: [3, 5] } });
    // With No the session doesn't hold its day.
    expect(F.toggleQuickDay({ ...d, cardioSet: 'no', avail: [1, 3, 5, 6] }, 6)).toEqual({
      d: { ...d, cardioSet: 'no', avail: [1, 3, 5] },
    });
  });
  it('Your targets: Your weight, with Lose, Keep steady and Gain, never Build muscle (owner, 25 Dec)', async () => {
    await slim();
    F.flowView();
    expect(F.saveArea('exercise', training({ avail: [1, 3, 5] }))).toBeNull();
    F.keepDraft('diet', food({ aim: null }));
    F.goPage('diet', 'food-targets');
    const h = await draw('diet');
    expect(h).toContain('Your weight');
    for (const l of ['Lose', 'Keep steady', 'Gain']) expect(h).toMatch(new RegExp(`role="radio"[^>]*>${l}<`));
    for (const old of ['Build muscle', 'Lose fat', 'Hold steady']) expect(h).not.toContain(old);
    // BMI under 18.5: no Lose, said in one line.
    F.keepDraft('diet', food({ aim: null, weight: 50 }));
    const thin = await draw('diet');
    expect(thin).not.toMatch(/role="radio"[^>]*>Lose</);
    expect(thin).toContain('Lose isn’t offered, and calorie targets stay at');
    expect(F.quickDietGaps('food-targets', food({ aim: null })).map((g) => [g.label, g.problem])).toContainEqual([
      'Your weight',
      'Choose Lose, Keep steady or Gain',
    ]);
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
    loadDocs();
    F._resetFlowForTest();
    expect(await finishFirstRun(run({ areas: ALL }), false, deps)).toBe(true);
    expect(F.saveArea('exercise', F.quickFill(d))).toBeNull();
    expect(pick()).toBe(slimmed);
  });
});

// Exercise set-up rework (19 Dec, the owner approved the plan and the 14 recommended mockups; Fable's review D9, D10 and
// story 8). C1: Where is Gym or Home, "Back after 3 months or more", one home-kit line, "Gentler start at 65 and over"
// on the Experience row, an eased session keeps its distance, time and time of day, and two drawing fixes (sub-lines
// at caption size, activity chips 44px tall). Made-up people only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { needsSetup } from '../../src/app/lib/areas.ts';
import { BOOKKEEPING, LS, SETUP_DRAFT } from '../../src/app/lib/storage.ts';
import { today } from '../../src/shared/model/dates.ts';
import { type CardioPlan, defaultCardio, easeFixed } from '../../src/shared/model/cardio.ts';
import { choose, cleanAnswers } from '../../src/shared/model/trainer.ts';
import { useDocs } from '../fixtures.ts';

type Screen = FunctionComponent<Record<string, unknown>>;
const V: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  V[name] = m[name] as Screen;
}
const text = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(V[name] as Screen, props))
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;| /g, ' ')
    .replace(/\s+/g, ' ');
const src = (p: string): string => readFileSync(fileURLToPath(new URL(`../../src/${p}`, import.meta.url)), 'utf8');
const css = src('app/styles.css');

const year = Number(today().slice(0, 4)),
  docs = useDocs;
async function fresh(born = '1996-03'): Promise<void> {
  docs();
  F._resetFlowForTest();
  const run: FirstRun = {
    first: 'Sam',
    last: 'Kerr',
    handle: '',
    sex: 'female',
    born,
    areas: { exercise: true, study: false, diet: false, planner: false },
    pic: null,
  };
  const deps = {
    saveProfile: async () => true as const,
    savePic: async () => true as const,
    makePic: async () => null,
  };
  expect(await finishFirstRun(run, false, deps)).toBe(true);
}
const gymDraft = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  gym: true,
  lifts: 3,
  ...(p.place === 'gym' ? { equip: 'mix' as const } : {}),
  ...p,
});
/** The Exercise step at one of its pages (onboarding redesign, 20 Dec: a page a question). */
const exercise = (d: F.ExDraft, page?: string): string => {
  F.keepDraft('exercise', d);
  if (page) F.goPage('exercise', page);
  return text('SetupFlow', { view: 'exercise' });
};
const KIT = 'Home uses dumbbells and a bench.';

beforeAll(async () => {
  await load('views/setup/Flow.tsx', 'SetupFlow');
  await load('views/settings/trainer.tsx', 'TrainerQuestions');
});

describe('C1: Where is Gym or Home', () => {
  beforeEach(() => fresh());
  it('"Both" is gone: the place is Gym or Home, and the answers say which', () => {
    // @ts-expect-error: "Both" is no longer an answer.
    const both: F.Place = 'both';
    expect(both).toBe('both');
    expect(F.trainerOf(gymDraft({ place: 'home' })).place).toBe('home');
    expect(F.trainerOf(gymDraft({ place: 'gym' })).place).toBe('gym');
    expect(src('app/views/setup/ExerciseStep.tsx')).not.toMatch(/l: 'Both'/);
  });
  it('the home-kit line is under Home on the Where page, before and after the choice, and on no other page', () => {
    expect(exercise(gymDraft(), 'gym-where')).toContain(`Home ${KIT}`);
    expect(exercise(gymDraft({ place: 'home' }), 'gym-where')).toContain(`Home ${KIT}`);
    expect(exercise(gymDraft({ place: 'home' }), 'gym-level')).not.toContain(KIT);
    expect(src('app/views/setup/ExerciseStep.tsx')).toMatch(/l: 'Home', meta: HOME_KIT/);
  });
  it('the split card says the same line for home, and no pull-up bar', () => {
    const notes = choose(cleanAnswers({ days: 3, place: 'home', level: 'some', aim: 'general' }), 'fb3').card.notes;
    expect(notes).toContain(KIT);
    expect(notes.join(' ')).not.toMatch(/pull-up bar|bodyweight versions/);
    expect(choose(cleanAnswers({ days: 3, place: 'gym' }), 'fb3').card.notes).not.toContain(KIT);
  });
});

describe('C1: Experience', () => {
  it('"Back after 3 months or more" in set-up and in Settings', async () => {
    await fresh();
    expect(exercise(gymDraft({ place: 'gym', level: 'back' }), 'gym-level')).toContain(
      'How much lifting have you done? New Back after 3 months or more',
    );
    const s = text('TrainerQuestions', { a: cleanAnswers({ days: 3 }), set: () => {} });
    expect(s).toContain('Back after 3 months or more');
    expect(s).not.toMatch(/Back after a break/);
  });
  it('"Gentler start at 65 and over" under the row only for someone 65 or over', async () => {
    await fresh(`${year - 70}-01`);
    expect(exercise(gymDraft({ place: 'gym', level: 'some' }), 'gym-level')).toContain(
      'Lots Gentler start at 65 and over',
    );
    await fresh(`${year - 40}-01`);
    expect(exercise(gymDraft({ place: 'gym', level: 'some' }), 'gym-level')).not.toContain('Gentler start');
  });
});

describe('C1: making a fixed session easy keeps its distance, time and time of day', () => {
  it('drops only the format and the hard type', () => {
    const p: CardioPlan = {
      ...defaultCardio(today()),
      own: true,
      fixed: [{ id: 'c1', day: 5, act: 'run', type: 'intervals', fmt: 'i400', km: 8, mins: 50, at: '07:00' }],
    };
    expect(easeFixed(p, 'c1')?.fixed).toEqual([
      { id: 'c1', day: 5, act: 'run', type: 'easy', km: 8, mins: 50, at: '07:00' },
    ]);
  });
});

describe('C1: drawing fixes the mockups found', () => {
  it('sub-lines under set-up rows are caption size, not heading size', () => {
    const rule = css.match(/\.fgroup div\.f > span small\.fsub\{[^}]*\}/)?.[0] ?? '';
    expect(rule).toContain('font-size:var(--t-cap)');
  });
  it('activity chips in set-up and the session editor are 44px tall', () => {
    expect(css).toMatch(/\.chips\.tap \.chip\{min-height:var\(--tap\);min-width:var\(--tap\)\}/);
    expect(src('app/views/setup/ExerciseStep.tsx')).toMatch(
      /className="chips tap" role="group" aria-labelledby="fl-q" data-q="cardio-acts"/,
    );
    expect(src('app/components/sheets/cardio.tsx')).toMatch(/label="Activity"[\s\S]{0,800}className="chips tap"/);
  });
});

/* ---------- C2: set-up drafts kept on the phone (owner, 19 Dec) ---------- */
function fakeStorage(): Storage & { m: Map<string, string> } {
  const m = new Map<string, string>();
  return {
    m,
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}
describe('C2: answers survive the app closing part-way through a step', () => {
  let ls: ReturnType<typeof fakeStorage>;
  const stored = (): unknown => JSON.parse(ls.m.get(SETUP_DRAFT) ?? 'null');
  const ALL = { exercise: true, study: true, diet: true, planner: true };
  async function freshAll(): Promise<void> {
    docs();
    F._resetFlowForTest();
    const run: FirstRun = {
      first: 'Sam',
      last: 'Kerr',
      handle: '',
      sex: 'female',
      born: '1996-03',
      areas: ALL,
      pic: null,
    };
    const deps = {
      saveProfile: async () => true as const,
      savePic: async () => true as const,
      makePic: async () => null,
    };
    expect(await finishFirstRun(run, false, deps)).toBe(true);
  }
  beforeEach(async () => {
    ls = fakeStorage();
    vi.stubGlobal('localStorage', ls);
    await freshAll();
  });
  afterEach(() => vi.unstubAllGlobals());
  const half = (): F.ExDraft => ({ ...F.exDraft(), gym: true, lifts: 3, place: 'home', gymTime: '18:00' });

  it('is this phone’s bookkeeping, never taken for a document', () => {
    expect(SETUP_DRAFT).toBe(`${LS}setupdraft`);
    expect(BOOKKEEPING.has(SETUP_DRAFT)).toBe(true);
  });
  it('each change is kept on the phone, and a reload opens the step with it', () => {
    F.keepDraft('exercise', half());
    expect(stored()).toEqual({ v: 1, at: expect.any(Number), exercise: half() });
    F.keepDraft('diet', { ...F.dietDraft(), diet: 'vegan' });
    expect(Object.keys(stored() as object).sort()).toEqual(['at', 'diet', 'exercise', 'v']);
    F._resetFlowForTest(); // the app closed: what was in memory has gone
    expect(F.draftOf('exercise')).toEqual(half());
    expect(F.draftOf('diet').diet).toBe('vegan');
  });
  it('a damaged or older value opens a blank step', () => {
    for (const bad of [
      'not json',
      '[]',
      JSON.stringify({ v: 2, exercise: half() }),
      JSON.stringify({ exercise: half() }),
      JSON.stringify({ v: 1, at: Date.now(), exercise: { lifts: 3 } }),
      JSON.stringify({ v: 1, at: Date.now(), exercise: { ...half(), cardioList: 'x' } }),
      JSON.stringify({ v: 1, at: Date.now(), exercise: { ...half(), lifts: { n: 3 } } }),
      JSON.stringify({ v: 1, at: Date.now(), exercise: null }),
    ]) {
      ls.m.set(SETUP_DRAFT, bad);
      F._resetFlowForTest();
      expect(F.draftOf('exercise'), bad).toEqual(F.exDraft());
    }
  });
  it('Next clears that area’s draft (the others stay); Don’t plan clears it; the last look clears all', () => {
    F.keepDraft('exercise', half());
    F.keepDraft('diet', { ...F.dietDraft(), diet: 'vegan' });
    const d = { ...half(), level: 'some' as const, aim: 'general' as const };
    d.split = F.suggested(d);
    F.keepDraft('exercise', d);
    expect(F.saveArea('exercise', d)).toBeNull();
    // The gym time waits for Your week in its answers (onboarding redesign, 20 Dec).
    expect(Object.keys(stored() as object).sort()).toEqual(['at', 'diet', 'planner', 'v']);
    F.keepDraft('study', { subjects: [{ ...F.subjectDraft(), name: 'Maths' }], gone: [] });
    F.dropArea('diet');
    expect(Object.keys(stored() as object).sort()).toEqual(['at', 'planner', 'study', 'v']);
    F.finishFlow();
    expect(ls.m.has(SETUP_DRAFT)).toBe(false);
  });
  it('an area already set up is never kept as a draft (it opens with what was saved)', () => {
    const d = { ...half(), level: 'some' as const, aim: 'general' as const };
    d.split = F.suggested(d);
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(needsSetup('exercise')).toBe(false);
    F.keepDraft('exercise', { ...d, lifts: 4 });
    expect(Object.keys((stored() as object | null) ?? {})).not.toContain('exercise');
    // Even a value left from before is not read for it.
    ls.m.set(SETUP_DRAFT, JSON.stringify({ v: 1, at: Date.now(), exercise: { ...d, lifts: 5 } }));
    F._resetFlowForTest();
    expect(F.draftOf('exercise').lifts).toBe(3);
  });
  it('an answer the step doesn’t offer comes back unanswered; the rest are kept (review of C2)', () => {
    const at = Date.now();
    ls.m.set(
      SETUP_DRAFT,
      JSON.stringify({
        v: 1,
        at,
        exercise: {
          ...half(),
          lifts: 9,
          place: 'moon',
          level: 'guru',
          aim: 'fly',
          equip: 'laser',
          split: 'fb9',
          gymDays: [1, 3, 'x', 9],
          cardio: 'maybe',
          cardioWay: 'other',
          cardioList: [
            { id: 'c1', day: 6, act: 'run', type: 'long', km: 10 },
            { id: 'c2', act: 'fly' },
          ],
          cardioRun: '99',
          cardioActs: ['run', 'fly'],
          cardioPer: 12,
          cardioMins: 33,
        },
        diet: {
          ...F.dietDraft(),
          diet: 'meat',
          allergens: ['celery', 'rocks'],
          food: 'x',
          targets: 'y',
          day: 'z',
          sessions: 9,
          aim: 'w',
          height: -3,
          weight: 'heavy',
        },
        planner: { ...F.weekDraft(), wake: '25:99', bed: '22:30', works: 'yes', gymTime: 'soon', gymMins: 9999 },
      }),
    );
    F._resetFlowForTest();
    const ex = F.draftOf('exercise');
    expect(ex).toMatchObject({
      gym: true,
      lifts: null,
      place: null,
      level: null,
      aim: null,
      equip: null,
      split: null,
      gymDays: [1, 3],
      cardio: null,
      cardioWay: null,
      cardioRun: null,
      cardioActs: ['run'],
      cardioPer: null,
      cardioMins: null,
    });
    expect(ex.cardioList).toHaveLength(1);
    const diet = F.draftOf('diet');
    expect(diet).toMatchObject({
      diet: null,
      food: null,
      targets: null,
      day: null,
      sessions: null,
      aim: null,
      height: null,
      weight: null,
    });
    expect(diet.allergens).toEqual(['celery']);
    expect(F.draftOf('planner')).toMatchObject({ wake: '', bed: '22:30', works: null, gymTime: '', gymMins: null });
  });
  it('answers kept more than a week are taken away, not opened (review of C2)', () => {
    const day = 864e5;
    ls.m.set(SETUP_DRAFT, JSON.stringify({ v: 1, at: Date.now() - 8 * day, exercise: half() }));
    F._resetFlowForTest();
    expect(F.draftOf('exercise')).toEqual(F.exDraft());
    expect(ls.m.has(SETUP_DRAFT)).toBe(false);
    // No time kept (from before this change): the same.
    ls.m.set(SETUP_DRAFT, JSON.stringify({ v: 1, exercise: half() }));
    F._resetFlowForTest();
    expect(F.draftOf('exercise')).toEqual(F.exDraft());
    expect(ls.m.has(SETUP_DRAFT)).toBe(false);
    // Six days: kept.
    ls.m.set(SETUP_DRAFT, JSON.stringify({ v: 1, at: Date.now() - 6 * day, exercise: half() }));
    F._resetFlowForTest();
    expect(F.draftOf('exercise')).toEqual(half());
  });
  it('storage that is full or switched off changes nothing on screen', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
    });
    expect(() => F.keepDraft('exercise', half())).not.toThrow();
    expect(F.draftOf('exercise')).toEqual(half());
  });
});

describe('C4: "Help my running" through set-up', () => {
  beforeEach(() => fresh());
  it('is saved as the aim, comes back when Exercise is opened again, and the answer says what it sets', async () => {
    const { exerciseOf } = await import('../../src/shared/model/exerciseplan.ts');
    const d = gymDraft({ place: 'gym', level: 'some', aim: 'run' });
    expect(exercise(d, 'gym-aim')).toContain(
      'Help my running General fitness reps, heavier sets on one or two leg lifts',
    );
    d.split = F.suggested(d);
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(exerciseOf(cfg()).plan?.split?.aim).toBe('run');
    F._resetFlowForTest();
    expect(F.draftOf('exercise').aim).toBe('run');
  });
});

describe('C5: one place for gym days', () => {
  beforeEach(() => fresh());
  const ready = (p: Partial<F.ExDraft> = {}): F.ExDraft =>
    gymDraft({ place: 'gym', level: 'some', aim: 'general', split: 'ppl3', ...p });
  it('shows seven day chips under Your workouts, the split’s days on, each with its workout’s short word', () => {
    const t = exercise(ready(), 'gym-days');
    expect(t).toContain('Gym days');
    expect(F.gymDaysOf(ready())).toEqual([1, 3, 5]);
    expect(F.gymWords(ready())).toEqual(['Push', 'Pull', 'Legs']);
    expect(F.gymWords(ready({ split: 'fb3' }))).toEqual(['Full', 'Full', 'Full']);
    expect(F.gymWords(ready({ split: 'ulfb3' }))).toEqual(['Upper', 'Lower', 'Full']);
    const html = renderToStaticMarkup(createElement(V.SetupFlow as Screen, { view: 'exercise' }));
    expect(html).toContain('aria-label="Monday, Push"');
    expect(html).toContain('aria-label="Friday, Legs"');
    expect(html).toContain('aria-label="Tuesday"');
  });
  it('asks for as many days as workouts', () => {
    expect(F.exProblem(ready({ gymDays: [1, 3] }))).toBe('Pick 3 gym days');
    expect(F.exProblem(ready({ gymDays: [1, 3, 4] }))).toBeNull();
  });
  it('saves the days picked in session order, and only the days when nothing else changed (swaps kept)', async () => {
    const { exerciseOf } = await import('../../src/shared/model/exerciseplan.ts');
    expect(F.saveArea('exercise', ready({ gymDays: [3, 5, 1] }))).toBeNull();
    expect(exerciseOf(cfg()).plan?.split?.weekdays).toEqual([3, 5, 1]);
    F._resetFlowForTest();
    const d = F.draftOf('exercise');
    expect(d.gymDays).toEqual([3, 5, 1]);
    // A swap the person made since: kept when only the days change.
    const push = cfg().workouts.push;
    if (push) cfg().workouts.push = { ...push, name: 'Push (mine)' };
    expect(F.saveArea('exercise', { ...d, gymDays: [3, 4, 1] })).toBeNull();
    expect(exerciseOf(cfg()).plan?.split?.weekdays).toEqual([3, 4, 1]);
    expect(cfg().workouts.push?.name).toBe('Push (mine)');
  });
  it('Your week opens with the split’s days and a session length from the split, and edits the same days', async () => {
    const { exerciseOf } = await import('../../src/shared/model/exerciseplan.ts');
    const { lengthChoice } = await import('../../src/shared/model/gymdays.ts');
    expect(F.saveArea('exercise', ready({ gymDays: [3, 5, 1] }))).toBeNull();
    const w = F.weekDraft();
    expect(w.gymDays).toEqual([3, 5, 1]);
    expect(w.gymMins).toBe(lengthChoice(cfg().order.map((k) => cfg().workouts[k]?.mins ?? 0)));
    const filled = { ...w, wake: '07:00', bed: '22:30', works: false, gymTime: '18:00' };
    // The gym's days are set in Exercise (onboarding redesign, 20 Dec): Your week doesn't ask them.
    expect(F.weekProblem(filled)).toBeNull();
    const { setUpPlanner } = await import('../../src/app/lib/changes/setup.ts');
    expect(
      setUpPlanner({
        wake: '07:00',
        bed: '22:30',
        workDays: [],
        workStart: '',
        workEnd: '',
        gymDays: [1, 3, 4],
        gymWeekday: '18:00',
        gymWeekend: '10:00',
        gymMins: 60,
      }).ok,
    ).toBe(true);
    expect(exerciseOf(cfg()).plan?.split?.weekdays).toEqual([3, 4, 1]);
    const gym = [0, 1, 2, 3, 4, 5, 6].filter((d) => (cfg().schedule[d] ?? []).some((b) => b.kind === 'gym'));
    expect(gym).toEqual([1, 3, 4]);
  });
  it('cardio only: Your week has no Gym group and asks nothing about the gym', () => {
    const d = {
      ...F.exDraft(),
      cardio: 'yes' as const,
      cardioWay: 'suggest' as const,
      cardioSet: 'no' as const,
      cardioActs: ['run' as const],
      cardioRun: '30' as const,
      cardioRunFor: '1y' as const,
      cardioPer: 3,
      cardioUsual: { run: { mins: 30 } },
    };
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(F.liftsNow()).toBe(false);
    const w = { ...F.weekDraft(), wake: '07:00', bed: '22:30', works: false };
    expect(w.gymDays).toEqual([]);
    expect(F.problemOf('planner', w)).toBeNull();
    F.keepDraft('planner', w);
    const html = text('SetupFlow', { view: 'planner' });
    expect(html).toContain('Wake up');
    expect(html).not.toContain('Gym');
  });
});

describe('C6: gym days placed round a fixed long or hard session', () => {
  beforeEach(() => fresh());
  const TEN = { id: 'c1', day: 6, act: 'run' as const, type: 'long' as const, km: 10, keep: true as const };
  const withRun = (p: Partial<F.ExDraft> = {}): F.ExDraft =>
    gymDraft({
      place: 'gym',
      level: 'some',
      aim: 'general',
      split: 'ppl3',
      cardio: 'yes',
      cardioWay: 'own',
      cardioList: [TEN],
      ...p,
    });
  it('turns Push, pull, legs round a Saturday long run, and says so on the row', () => {
    const d = withRun();
    expect(F.gymDaysOf(d)).toEqual([3, 5, 1]);
    const t = exercise(d, 'gym-days');
    expect(t).toContain('Legs moved to Monday: long run on Saturday');
    // Before the run is added: the usual days, no line.
    expect(F.gymDaysOf(withRun({ cardioList: [] }))).toEqual([1, 3, 5]);
  });
  it('the owner’s Mon, Fri and Sat: Legs Monday, Push Friday, Pull Saturday', async () => {
    const { exerciseOf } = await import('../../src/shared/model/exerciseplan.ts');
    const d = withRun({ gymDays: [1, 5, 6] });
    expect(F.gymDaysOf(d)).toEqual([5, 6, 1]);
    expect(F.gymWords(d)).toEqual(['Push', 'Pull', 'Legs']);
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(exerciseOf(cfg()).plan?.split?.weekdays).toEqual([5, 6, 1]);
  });
  it('Full body 3 and a Saturday 10 km: equal offers, none picked; no pick keeps the split with its note', async () => {
    const { exerciseOf } = await import('../../src/shared/model/exerciseplan.ts');
    const d = withRun({ split: 'fb3' });
    const pl = F.gymPlacement(d);
    expect(pl?.fits).toBe(false);
    // Owner, 19 Dec: with No hard session the day before legs on, the setting wins and a long run counts for it, so
    // Full body on Sunday (the day after the long run) isn't offered.
    expect(pl?.offers.map((o) => o.title)).toEqual(['Push, pull, legs', 'Full body 2 days']);
    // On Cardio's Your week, where the sessions are (onboarding redesign, 20 Dec).
    F.keepDraft('exercise', d);
    F.goPage('exercise', 'cardio-week');
    const t = text('SetupFlow', { view: 'exercise' });
    expect(t).toContain('Three full-body days leave no clear day before your long run.');
    expect(t).toContain('Push, pull, legs Mon, Wed, Fri · legs on Monday');
    expect(t).not.toContain('Full body Sun, Tue, Thu');
    expect(t).toContain('Full body 2 days Mon and Thu');
    const offers = renderToStaticMarkup(createElement(V.SetupFlow as Screen, { view: 'exercise' })).split(
      'Ways to fit your gym days',
    )[1];
    expect(offers?.split('</div>')[0]).toContain('aria-checked="false"');
    expect(offers?.split('</div>')[0]).not.toContain('aria-checked="true"');
    expect(F.exProblem(d)).toBeNull();
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(exerciseOf(cfg()).plan?.split).toMatchObject({ id: 'fb3', weekdays: [1, 3, 5] });
  });
  it('picking Push, pull, legs puts legs on Monday, and the offers stay to change', async () => {
    const { exerciseOf } = await import('../../src/shared/model/exerciseplan.ts');
    const d = withRun({ split: 'fb3' });
    const ppl = F.gymPlacement(d)?.offers[0];
    if (!ppl) throw new Error('no offer');
    const picked = F.pickOffer(d, ppl);
    expect(picked).toMatchObject({ split: 'ppl3', lifts: 3, gymDays: [3, 5, 1] });
    expect(F.gymPlacement(picked)?.offers).toHaveLength(2);
    const two = F.pickOffer(picked, F.gymPlacement(picked)?.offers[1] as never);
    expect(two).toMatchObject({ split: 'fb2', lifts: 2, gymDays: [1, 4], gymOffer: { was: 'fb3', lifts: 3 } });
    expect(F.saveArea('exercise', picked)).toBeNull();
    expect(exerciseOf(cfg()).plan?.split).toMatchObject({ id: 'ppl3', weekdays: [3, 5, 1] });
  });
});

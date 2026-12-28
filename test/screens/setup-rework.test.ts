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
    planBy: 'days',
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

describe('C1: Experience', () => {
  it('"Back after 3 months or more" in set-up and in Settings', async () => {
    await fresh();
    expect(exercise(gymDraft({ place: 'gym', level: 'back' }), 'ex-training')).toContain(
      'Lifting so far New Never lifted, or only a little Back after 3 months or more',
    );
    const s = text('TrainerQuestions', { a: cleanAnswers({ days: 3 }), set: () => {} });
    expect(s).toContain('Back after 3 months or more');
    expect(s).not.toMatch(/Back after a break/);
  });
  it('"Gentler start at 65 and over" under the row only for someone 65 or over', async () => {
    await fresh(`${year - 70}-01`);
    expect(exercise(gymDraft({ place: 'gym', level: 'some' }), 'ex-training')).toContain(
      'Lots A year or more, and you know the main lifts Gentler start at 65 and over',
    );
    await fresh(`${year - 40}-01`);
    expect(exercise(gymDraft({ place: 'gym', level: 'some' }), 'ex-training')).not.toContain('Gentler start');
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
  it('activity chips in set-up and the session editor are 44px tall', () => {
    expect(css).toMatch(/\.chips\.tap \.chip\{min-height:var\(--tap\);min-width:var\(--tap\)\}/);
    expect(src('app/views/setup/YourWeek.tsx')).toMatch(/className="chips tap" role="group"[^>]*data-q="cardio-acts"/);
    expect(src('app/components/sheets/cardio.tsx')).toMatch(/label="Activity"[\s\S]{0,800}className="chips tap"/);
  });
  it('sub-lines under set-up rows are caption size, not heading size', () => {
    const rule = css.match(/\.fgroup div\.f > span small\.fsub\{[^}]*\}/)?.[0] ?? '';
    expect(rule).toContain('font-size:var(--t-cap)');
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
      planBy: 'days',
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
  const half = (): F.ExDraft => ({ ...F.exDraft(), gym: true, lifts: 3, place: 'home', kit: [], gymTime: '18:00' });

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

describe('C1: Where is Gym or Home', () => {
  beforeEach(() => fresh());
  it('the split card says no such line', () => {
    const notes = choose(cleanAnswers({ days: 3, place: 'home', level: 'some', aim: 'general' }), 'fb3').card.notes;
    expect(notes).not.toContain(KIT);
    expect(choose(cleanAnswers({ days: 3, place: 'gym' }), 'fb3').card.notes).not.toContain(KIT);
  });
});

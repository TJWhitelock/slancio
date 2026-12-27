// Exercise set-up rework, chunk 3 (19 Dec; Fable's review D4–D8, stories 21–27, M1–M4, M6, M9, M16, M20; the owner's
// answers and the approved mockups, screens 6 and 7). C8: Walk and Other in set-up, the cardio plan and on Today as
// ordinary session rows. Made-up people only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { pagesOf } from '../../src/app/lib/pages.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { today } from '../../src/shared/model/dates.ts';
import type { CardioExtra, CardioSession } from '../../src/shared/model/cardio.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { useDocs } from '../fixtures.ts';

type Screen = FunctionComponent<Record<string, unknown>>;
const V: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  V[name] = m[name] as Screen;
}
const strip = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;| /g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ');
const text = (name: string, props: Record<string, unknown> = {}): string =>
  strip(renderToStaticMarkup(createElement(V[name] as Screen, props)));
const src = (p: string): string => readFileSync(fileURLToPath(new URL(`../../src/${p}`, import.meta.url)), 'utf8');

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
const docs = useDocs;
/** C11: a usual session for each activity (only those picked are kept). */
const USUAL = { run: { mins: 30 }, cycle: { mins: 30 }, swim: { mins: 30 }, row: { mins: 30 } };
const EVERY = [0, 1, 2, 3, 4, 5, 6];
const run = (id: string, day: number): CardioSession => ({ id, day, act: 'run', type: 'easy', mins: 30 });
const walk: CardioExtra = { id: 'e1', act: 'walk', type: 'easy', days: EVERY };
const match: CardioExtra = { id: 'e2', act: 'other', name: 'Football', type: 'tempo', days: [0] };
const cardioDraft = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({ ...F.exDraft(), cardio: 'yes', ...p });
/** The Exercise step at one of its pages (onboarding redesign, 20 Dec: Cardio as short pages). */
const exercise = (d: F.ExDraft, page?: string): string => {
  F.keepDraft('exercise', d);
  if (page) F.goPage('exercise', page);
  return text('SetupFlow', { view: 'exercise' });
};

beforeAll(async () => {
  await load('views/setup/Flow.tsx', 'SetupFlow');
  await load('components/sheets/cardio.tsx', 'SessionEditor');
});

describe('C8: Walk and Other in set-up', () => {
  beforeEach(() => fresh());
  it('a daily walk and three runs: listed, saved outside the three, and the calorie band counts three', () => {
    const d = cardioDraft({
      cardioWay: 'own',
      cardioList: [run('c1', 1), run('c2', 3), run('c3', 6)],
      cardioExtra: [walk],
    });
    const t = exercise(d, 'cardio-set');
    expect(t).toContain('Walk Every day');
    expect(t).toContain('Run 30 min');
    expect(F.exProblem(d)).toBeNull();
    expect(F.saveArea('exercise', d)).toBeNull();
    const c = exerciseOf(cfg()).plan?.cardio;
    expect(c?.perWeek).toBe(3);
    expect(c?.extra).toEqual([walk]);
    expect(F.planSessions()?.n).toBe(3);
    // Back to the step: the walk comes back as given.
    F._resetFlowForTest();
    expect(F.draftOf('exercise').cardioExtra).toEqual([walk]);
  });
  it('a walk alone is a cardio week', () => {
    const d = cardioDraft({ cardioWay: 'own', cardioList: [], cardioExtra: [walk] });
    expect(F.exProblem(d)).toBeNull();
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio?.extra).toEqual([walk]);
  });
  it('a hard Other on Sunday is a key day for the gym days (placed round it)', () => {
    const d = {
      ...cardioDraft({ cardioWay: 'own', cardioList: [], cardioExtra: [{ ...match, days: [6] }] }),
      gym: true,
      lifts: 3,
      place: 'gym' as const,
      equip: 'mix' as const,
      level: 'some' as const,
      aim: 'general' as const,
      split: 'ppl3' as const,
    };
    const pl = F.gymPlacement(d);
    expect(pl?.reason).toMatch(/football on Saturday/i);
  });
  it('a kept draft with walks is cleaned value by value', () => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    });
    F.keepDraft('exercise', cardioDraft({ cardioWay: 'own', cardioExtra: [walk, { ...match, days: [] }] }));
    F._resetFlowForTest();
    expect(F.draftOf('exercise').cardioExtra).toEqual([walk]);
  });
});

afterEach(() => vi.unstubAllGlobals());
describe('C8: the session editor (screen 7)', () => {
  const ed = (p: Record<string, unknown>): string =>
    text('SessionEditor', { taken: new Set<number>(), pick: { current: () => ({ ok: false, problem: '' }) }, ...p });
  it('a new session lists Walk and Other after the sports and the class', () => {
    expect(ed({ extras: true })).toMatch(/Running .*A class Walk Other/);
    expect(ed({})).not.toContain('Walk');
  });
  it('an Other: Name, the days with Every day, Easy (suggested) or Hard, Time (optional)', () => {
    const t = ed({ extras: true, startExtra: match });
    expect(t).toContain('Name');
    // The one day control (20 Dec): letters, each read as its full name.
    expect(t).toMatch(/M T W T F S S Every day/);
    expect(t).toContain('Easy Suggested');
    expect(t).toContain('Hard (a match, a hard class)');
    expect(t).toContain('Time (optional)');
    // No sports to switch to, and nothing about building or measuring.
    expect(t).not.toContain('Running');
    expect(t).not.toContain('Keep the same');
    expect(t).not.toContain('How it’s measured');
  });
  it('a walk has no name and no Easy or Hard', () => {
    const t = ed({ extras: true, startExtra: walk });
    expect(t).not.toContain('Name');
    expect(t).not.toContain('Hard (a match');
    expect(t).toContain('Every day');
  });
  it('hands back the walk or the Other, and names what is missing', () => {
    const pick = { current: (() => ({ ok: false, problem: '' })) as () => unknown };
    renderToStaticMarkup(
      createElement(V.SessionEditor as Screen, { taken: new Set(), pick, extras: true, startExtra: match }),
    );
    expect(pick.current()).toEqual({
      ok: true,
      x: { id: 'e2', act: 'other', name: 'Football', type: 'tempo', days: [0] },
    });
    renderToStaticMarkup(
      createElement(V.SessionEditor as Screen, {
        taken: new Set(),
        pick,
        extras: true,
        startExtra: { ...match, days: [] },
      }),
    );
    expect(pick.current()).toEqual({ ok: false, problem: 'Choose the days.' });
  });
});

describe('C8: on Today and the cardio plan', () => {
  beforeEach(() => fresh());
  it('walks and Others are planned sessions on their days: ordinary rows, nothing new on Today', async () => {
    const d = cardioDraft({ cardioWay: 'own', cardioList: [run('c1', 1)], cardioExtra: [walk, match] });
    expect(F.saveArea('exercise', d)).toBeNull();
    const { cardioPlannedOn } = await import('../../src/app/lib/exercise.ts');
    const t = today(),
      on = cardioPlannedOn(t);
    expect(on.some((s) => s.act === 'walk')).toBe(true);
    const sun = new Date(`${t}T12:00:00`).getDay() === 0;
    expect(on.some((s) => s.act === 'other')).toBe(sun);
    // Today draws cardio rows from the planned sessions; it has no Walk or Other element of its own.
    expect(src('app/views/today/Timeline.tsx')).not.toMatch(/k === 'walk'|k: 'walk'|'other' \?/);
  });
  it('the cardio plan lists them with their days', () => {
    const d = cardioDraft({ cardioWay: 'own', cardioList: [run('c1', 1)], cardioExtra: [walk, match] });
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(src('app/views/train/Cardio.tsx')).toContain('<ExtraRows p={p} />');
  });
});

describe('C9: the running question in Suggest a week', () => {
  beforeEach(() => fresh());
  const suggest = (p: Partial<F.ExDraft> = {}): F.ExDraft =>
    cardioDraft({ cardioWay: 'suggest', cardioSet: 'no', cardioActs: ['run'], cardioPer: 3, cardioUsual: USUAL, ...p });
  it('asked when Run is picked, and only then; required', () => {
    // Its own page (20 Dec), the question in full.
    expect(exercise(suggest(), 'cardio-run')).toContain(
      'How long can you run without stopping, at a pace where you could chat?',
    );
    expect(exercise(suggest({ cardioActs: ['cycle'] }), 'cardio-run')).not.toContain('How long can you run');
    expect(F.exProblem(suggest())).toBe('Choose how long you can run without stopping');
    expect(F.exProblem(suggest({ cardioActs: ['cycle'] }))).toBeNull();
  });
  it('"30 minutes or more" asks one follow-up: Running regularly for', () => {
    expect(exercise(suggest({ cardioRun: '20' }), 'cardio-run')).not.toContain('Running regularly for');
    const t = exercise(suggest({ cardioRun: '30' }), 'cardio-run');
    expect(t).toContain('Running regularly for');
    expect(F.exProblem(suggest({ cardioRun: '30' }))).toBe('Choose how long you’ve been running regularly');
    expect(F.exProblem(suggest({ cardioRun: '30', cardioRunFor: '3to12' }))).toBeNull();
  });
  it('saves the level and the day; under 30 minutes starts the run/walk ladder; it reads back', () => {
    expect(F.saveArea('exercise', suggest({ cardioRun: '5' }))).toBeNull();
    let c = exerciseOf(cfg()).plan?.cardio;
    expect(c).toMatchObject({ runAns: '5', runLevel: 'new', runFrom: today(), rw: { stage: 5, since: today() } });
    F._resetFlowForTest();
    expect(F.draftOf('exercise').cardioRun).toBe('5');
    expect(F.saveArea('exercise', { ...F.draftOf('exercise'), cardioRun: '30', cardioRunFor: '1y' })).toBeNull();
    c = exerciseOf(cfg()).plan?.cardio;
    expect(c?.rw).toBeUndefined();
    expect(c?.runLevel).toBe('lots');
    F._resetFlowForTest();
    expect(F.draftOf('exercise').cardioRunFor).toBe('1y');
  });
  it('the editor asks the follow-up too, and hands it back', () => {
    const pick = { current: (() => ({ ok: false, problem: '' })) as () => unknown };
    const html = renderToStaticMarkup(
      createElement(V.SessionEditor as Screen, {
        taken: new Set(),
        pick,
        run: { onLadder: false },
        start: { id: 'c1', day: 6, act: 'run', type: 'long', km: 10, keep: true },
      }),
    );
    expect(strip(html)).toContain('How long can you run without stopping');
    expect(strip(html)).not.toContain('Running regularly for');
  });
  it('one set of words for the running question, in the editor and on set-up’s page', () => {
    expect(src('app/views/setup/ExerciseStep.tsx')).toMatch(/items=\{RUN_ANSWERS\}/);
    expect(src('app/views/setup/ExerciseStep.tsx')).toMatch(/items=\{RUN_FOR\}/);
    expect(src('app/lib/pages.ts')).toMatch(/'cardio-run', RUN_QUESTION/);
    expect(src('app/components/sheets/cardio.tsx')).toContain('<RunQuestion');
  });
});

describe('C10: Suggest a week with fixed sessions, days and how many', () => {
  beforeEach(() => fresh());
  const suggest = (p: Partial<F.ExDraft> = {}): F.ExDraft =>
    cardioDraft({
      cardioWay: 'suggest',
      cardioSet: 'no',
      cardioActs: ['run'],
      cardioRun: '30',
      cardioRunFor: '3to12',
      cardioPer: 3,
      cardioUsual: USUAL,
      ...p,
    });
  const long: CardioSession = { id: 'c1', day: 6, act: 'run', type: 'long', km: 10 };
  it('the order of the pages: running question, set sessions, then days and sessions a week', () => {
    const ks = pagesOf('exercise', suggest({ cardioList: [long] })).map((p) => p.key);
    expect(ks.indexOf('cardio-run')).toBeLessThan(ks.indexOf('cardio-set'));
    expect(ks.indexOf('cardio-set')).toBeLessThan(ks.indexOf('cardio-days'));
    const t = exercise(suggest({ cardioList: [long] }), 'cardio-days');
    expect(t.indexOf('Days you can train')).toBeLessThan(t.indexOf('Sessions a week'));
  });
  it('sessions a week is 1 to 6, the runs line beside it as text, never picked', () => {
    expect(F.exProblem(suggest({ cardioPer: null }))).toBe('Choose cardio sessions a week');
    expect(F.suggestNotes(suggest()).sub).toBe('Suggested: 3 a week');
    const lifter = { ...suggest({ cardioRunFor: 'lt3' }), gym: true, lifts: 3 };
    expect(F.suggestNotes(lifter).sub).toBe('Suggested: 2 a week beside lifting');
    expect(F.suggestNotes(suggest({ cardioActs: ['cycle'] })).sub).toBeNull();
    expect(F.exDraft().cardioPer).toBeNull();
  });
  it('M2: more fixed sessions than picked: all kept, the row shows the count from your fixed sessions', () => {
    const four = [1, 3, 5, 6].map((day, i): CardioSession => ({ id: `c${i + 1}`, day, act: 'run', type: 'easy' }));
    const d = suggest({ cardioList: four });
    expect(F.suggestNotes(d)).toMatchObject({ shown: 4, sub: 'From your fixed sessions' });
    expect(exercise(d, 'cardio-days')).toContain('From your fixed sessions');
    expect(renderToStaticMarkup(createElement(V.SetupFlow as Screen, { view: 'exercise' }))).toContain(
      'aria-pressed="true">4</button>',
    );
    expect(F.saveArea('exercise', d)).toBeNull();
    const c = exerciseOf(cfg()).plan?.cardio;
    expect(c?.perWeek).toBe(4);
    expect(c?.fixed).toHaveLength(4);
    expect(c?.own).toBeUndefined();
  });
  it('M4: a fixed session on a day turned off turns it back on, with the reason', () => {
    const d = suggest({ cardioList: [long], cardioDays: [1, 3, 5] });
    expect(F.suggestNotes(d).daysReason).toBe('Saturday is on for your fixed long run.');
    expect(exercise(d, 'cardio-days')).toContain('Saturday is on for your fixed long run.');
    const html = renderToStaticMarkup(createElement(V.SetupFlow as Screen, { view: 'exercise' }));
    expect(html).toMatch(/aria-pressed="true" aria-label="Saturday"/);
    expect(html).toMatch(/aria-pressed="false" aria-label="Sunday"/);
  });
  it('M1: one day on: "1 day is on, so 1 session is suggested"', () => {
    expect(F.suggestNotes(suggest({ cardioDays: [6] })).capped).toBe('1 day is on, so 1 session is suggested');
    expect(F.suggestNotes(suggest({ cardioDays: [1, 3, 6] })).capped).toBeNull();
  });
  it('M3: an activity with no session is named', () => {
    // One session (race plans 6a, E1: with two, the hard one is the swim).
    const d = suggest({ cardioActs: ['run', 'swim'], cardioPer: 1 });
    expect(F.suggestNotes(d).missing).toBe('No swim this week: your session is a run.');
  });
  it('M9: set-day sessions carry across from My own week; saved with the days you can train', () => {
    const own = cardioDraft({
      cardioWay: 'own',
      cardioList: [long, { id: 'c2', day: 2, act: 'run', type: 'easy', any: true }],
    });
    const d = { ...own, ...suggest({ cardioList: own.cardioList, cardioDays: [1, 2, 3, 4, 5] }) };
    expect(F.suggestFixed(d).map((x) => x.id)).toEqual(['c1']);
    expect(F.saveArea('exercise', d)).toBeNull();
    const c = exerciseOf(cfg()).plan?.cardio;
    expect(c?.fixed.map((x) => x.id)).toEqual(['c1']);
    expect(c?.days).toEqual([1, 2, 3, 4, 5]);
    // Back again: the same answers, and nothing saved when nothing changed.
    F._resetFlowForTest();
    const back = F.draftOf('exercise');
    expect(back.cardioDays).toEqual([1, 2, 3, 4, 5]);
    const before = JSON.stringify(cfg().exercise);
    expect(F.saveArea('exercise', back)).toBeNull();
    expect(JSON.stringify(cfg().exercise)).toBe(before);
  });
  it('a fixed long run in Suggest places the gym days round it', () => {
    const d = {
      ...suggest({ cardioList: [long] }),
      gym: true,
      lifts: 3,
      place: 'gym' as const,
      equip: 'mix' as const,
      level: 'some' as const,
      aim: 'general' as const,
      split: 'ppl3' as const,
    };
    expect(F.gymPlacement(d)?.reason).toMatch(/long run on Saturday/);
  });
});

describe('C11: each activity’s usual session and the totals', () => {
  beforeEach(() => fresh());
  const suggest = (p: Partial<F.ExDraft> = {}): F.ExDraft =>
    cardioDraft({
      cardioWay: 'suggest',
      cardioSet: 'no',
      cardioActs: ['run', 'cycle'],
      cardioRun: '30',
      cardioRunFor: '3to12',
      cardioPer: 3,
      ...p,
    });
  it('a row per activity in place of Session length; each needed', () => {
    const t = exercise(suggest(), 'cardio-days');
    expect(t).toContain('A run, usually');
    expect(t).toContain('A ride, usually');
    expect(t).not.toContain('Session length');
    expect(F.exProblem(suggest())).toBe('Choose how long a run usually is');
    expect(F.exProblem(suggest({ cardioUsual: { run: { km: 5 } } }))).toBe('Choose how long a ride usually is');
    expect(F.exProblem(suggest({ cardioUsual: { run: { km: 5 }, cycle: { mins: 60 } } }))).toBeNull();
    expect(F.usualChoices('run').map((x) => x.l)).toEqual([
      '20 min',
      '30 min',
      '45 min',
      '1 h',
      '3 km',
      '5 km',
      '8 km',
      '10 km',
    ]);
    expect(F.usualChoices('swim').map((x) => x.l)).toEqual(['20 min', '30 min', '45 min', '500 m', '1000 m', '1500 m']);
  });
  it('saved as the plan’s usual sessions, read back, and the week’s runs use them', async () => {
    const d = suggest({ cardioUsual: { run: { km: 5 }, cycle: { mins: 60 } } });
    expect(exercise(d, 'cardio-days')).toContain('A run, usually');
    expect(renderToStaticMarkup(createElement(V.SetupFlow as Screen, { view: 'exercise' }))).toContain(
      'aria-pressed="true">5 km</button>',
    );
    expect(F.saveArea('exercise', d)).toBeNull();
    const c = exerciseOf(cfg()).plan?.cardio;
    expect(c?.usual).toEqual({ run: { km: 5 }, cycle: { mins: 60 } });
    F._resetFlowForTest();
    expect(F.draftOf('exercise').cardioUsual).toEqual({ run: { km: 5 }, cycle: { mins: 60 } });
  });
  it('Each week: one line per activity, never added across', () => {
    const n = F.suggestNotes(suggest({ cardioPer: 4, cardioUsual: { run: { km: 5 }, cycle: { mins: 60 } } }));
    expect(n.totals.length).toBeGreaterThan(0);
    for (const l of n.totals) expect(l).toMatch(/^(Run|Ride) · /);
    expect(new Set(n.totals.map((l) => l.split(' ')[0])).size).toBe(n.totals.length);
    // In the order met (race plans 6a, E1: Tuesday's hard session is the ride).
    expect(exercise(suggest({ cardioUsual: { run: { km: 5 }, cycle: { mins: 60 } } }), 'cardio-week')).toMatch(
      /Each week: (Ride · [^,]+, )?Run · /,
    );
  });
});

describe('Review fixes for C5–C7 in set-up', () => {
  beforeEach(() => fresh());
  const gymDraft = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({
    ...F.exDraft(),
    gym: true,
    lifts: 3,
    place: 'gym',
    equip: 'mix',
    level: 'some',
    aim: 'general',
    split: 'ulfb3',
    ...p,
  });
  it('2. with a Tuesday spin class, set-up never puts legs on Wednesday (the setting is on unless turned off)', () => {
    const spin: CardioSession = { id: 'c1', day: 2, act: 'class', type: 'easy', cls: 'spin' };
    // Upper, lower, full body on Mon, Wed, Fri has lower on Wednesday.
    const d = { ...gymDraft(), cardio: 'yes' as const, cardioWay: 'own' as const, cardioList: [spin] };
    const pl = F.gymPlacement(d);
    expect(pl?.fits).toBe(true);
    const days = F.gymDaysOf(d),
      words = F.gymWords(d);
    expect(words[days.indexOf(3)] ?? 'none').not.toMatch(/Lower|Full/);
  });
  it('3. a kept Your week draft takes the split’s days as they are now', async () => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    });
    // A first run with Your week too.
    docs();
    F._resetFlowForTest();
    const deps = {
      saveProfile: async () => true as const,
      savePic: async () => true as const,
      makePic: async () => null,
    };
    expect(
      await finishFirstRun(
        {
          first: 'Sam',
          last: 'Kerr',
          handle: '',
          sex: 'female',
          born: '1996-03',
          areas: { exercise: true, study: false, diet: false, planner: true },
          planBy: 'days',
          pic: null,
        },
        false,
        deps,
      ),
    ).toBe(true);
    expect(F.saveArea('exercise', gymDraft({ split: 'ppl3', gymDays: [1, 3, 5], gymTime: '18:00' }))).toBeNull();
    F.keepDraft('planner', { ...F.weekDraft(), gymDays: [2, 4, 6] });
    F._resetFlowForTest();
    expect(F.draftOf('planner').gymDays).toEqual([1, 3, 5]);
  });
  it('7. one test for lifting everywhere Your week asks about the gym', () => {
    for (const f of ['app/views/setup/AreaSetup.tsx', 'app/lib/changes/setup.ts'])
      expect(src(f)).not.toMatch(/settings\.lifts > 0/);
  });
});

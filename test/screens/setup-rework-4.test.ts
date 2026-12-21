// Exercise set-up rework, chunk 4 (19 Dec; Fable's review Q1–Q3, M8, M10, M13, M14; the owner's answers and the
// approved mockups, screens 6, 8, 9, 11, 13 and 14). Made-up people only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { today } from '../../src/shared/model/dates.ts';
import { type CardioSession, weekPlan } from '../../src/shared/model/cardio.ts';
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
const long: CardioSession = { id: 'c1', day: 6, act: 'run', type: 'long', km: 10 };
const cardioDraft = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({ ...F.exDraft(), cardio: 'yes', ...p });
const suggest = (p: Partial<F.ExDraft> = {}): F.ExDraft =>
  cardioDraft({
    cardioWay: 'suggest',
    cardioSet: 'no',
    cardioActs: ['run'],
    cardioRun: '30',
    cardioRunFor: '3to12',
    cardioPer: 3,
    cardioUsual: { run: { km: 5 } },
    ...p,
  });
const gym = (p: Partial<F.ExDraft> = {}): Partial<F.ExDraft> => ({
  gym: true,
  lifts: 3,
  place: 'gym',
  equip: 'mix',
  level: 'some',
  aim: 'general',
  split: 'ppl3',
  ...p,
});
const exercise = (d: F.ExDraft, page?: string): string => {
  F.keepDraft('exercise', d);
  if (page) F.goPage('exercise', page);
  return text('SetupFlow', { view: 'exercise' });
};

beforeAll(async () => {
  await load('views/setup/Flow.tsx', 'SetupFlow');
});

describe('C12: the suggested week, read-only, and Edit as my own week', () => {
  beforeEach(() => fresh());
  it('Cardio’s last page, Your week: each day’s gym and cardio, the legs from the placed gym days', () => {
    const d = suggest({ ...gym(), cardioList: [long] }),
      t = exercise(d, 'cardio-week');
    expect(t).toContain('Your week Tap a day to change it.');
    // Push, pull, legs placed round the Saturday long run: legs on Monday.
    expect(t).toMatch(/Mon Legs/);
    expect(t).toMatch(/Sat Long run 10 km/);
    expect(t).toMatch(/Run 5 km · easy/);
    expect(t).toContain('Looks right');
    // Before the questions are answered, Next on the area's last page (yoga batch C: "Stretch at the end of
    // sessions?") goes to the first one missing.
    F.flowView();
    expect(F.nextFrom('exercise', suggest({ ...gym(), cardioList: [long], cardioPer: null }))).toBeNull();
    expect(F.pageOf('exercise', suggest({ ...gym(), cardioList: [long], cardioPer: null }))).toBe('ex-stretch');
    expect(F.nextFrom('exercise', suggest({ ...gym(), cardioList: [long], cardioPer: null }))).toMatchObject({
      problem: 'Choose cardio sessions a week',
    });
    expect(F.pageOf('exercise', suggest({ ...gym(), cardioList: [long], cardioPer: null }))).toBe('cardio-days');
  });
  it('the preview and the saved week come from one place: what is shown is what is saved', () => {
    const d = suggest({ ...gym(), cardioList: [long] }),
      shown = F.weekPreview(d);
    expect(F.saveArea('exercise', d)).toBeNull();
    const c = exerciseOf(cfg()).plan?.cardio;
    expect(c).toBeTruthy();
    const w = weekPlan({ plan: c as never, date: today(), legs: F.draftLegsDays(d) });
    for (const s of w.sessions) expect(shown?.find((r) => r.day === s.day)?.items.length).toBeGreaterThan(0);
    expect(src('app/lib/flow.ts')).toMatch(/\? draftCardio\(d, t\)/);
  });
  it('Edit as my own week: this week’s sessions become My own week’s list, each editable', () => {
    const d = suggest({ ...gym(), cardioList: [long] }),
      own = F.editAsOwn(d);
    expect(own.cardioWay).toBe('own');
    expect(own.cardioList?.map((s) => s.day).sort()).toEqual(
      F.weekPreview(d)
        .filter((r) => r.items.some((x) => !/^(Push|Pull|Legs)$/.test(x)))
        .map((r) => r.day)
        .sort(),
    );
    expect(own.cardioList?.find((s) => s.day === 6)).toMatchObject({ type: 'long', km: 10 });
    const t = exercise(own, 'cardio-set');
    expect(t).toContain('Run 10 km');
    expect(t).toContain('Run 5 km');
  });
});

describe('C12: set-up no longer forks', () => {
  beforeEach(() => fresh());
  it('set-up no longer forks (20 Dec): set sessions first, then Suggest sessions or Just my own; a day of a suggested week asks before it becomes your own', () => {
    const s = src('app/views/setup/ExerciseStep.tsx');
    expect(s).not.toMatch(/switchNote|Keep my own week/);
    expect(s).toContain("l: 'Suggest sessions'");
    expect(s).toContain("l: 'Just my own'");
    expect(s).toMatch(/set\(F\.editAsOwn\(d\)\)/);
  });
  it('train/Cardio.tsx: Make your own week starts with this week’s sessions', () => {
    expect(src('app/views/train/Cardio.tsx')).toMatch(/const own = toOwn\(/);
  });
});

describe('C13: notes on rows, each with one fix that changes only the draft', () => {
  beforeEach(() => fresh());
  const ownWeek = (list: CardioSession[], p: Partial<F.ExDraft> = {}): F.ExDraft =>
    cardioDraft({ cardioWay: 'own', cardioList: list, cardioRun: '30', cardioRunFor: '3to12', ...p });
  it('Your workouts: a legs clash the chosen days keep, with a move to a free day', () => {
    const d = ownWeek([long], gym({ lifts: 2, split: 'fb2', gymDays: [4, 5] })),
      n = F.setupNotes(d);
    expect(n.gym?.text).toBe('Legs on Friday, long run on Saturday.');
    expect(n.gym?.fix?.label).toBe('Move Friday’s workout to Tuesday');
    expect(n.gym?.fix?.to.gymDays).toEqual([4, 2]);
    // The fix changes only the draft: nothing is saved, and the note goes once it's taken.
    expect(exerciseOf(cfg()).plan?.split).toBeFalsy();
    expect(F.setupNotes(n.gym?.fix?.to as F.ExDraft).gym).toBeNull();
    // On screen, under the gym days; Next still works.
    const t = exercise(d, 'gym-days');
    expect(t).toContain('Legs on Friday, long run on Saturday.');
    expect(t).toContain('Move Friday’s workout to Tuesday');
    expect(F.exProblem(d)).toBeNull();
    expect(F.saveArea('exercise', d)).toBeNull();
  });
  it('a session: two key sessions on days in a row; the hard one moves, never the long run', () => {
    const iv: CardioSession = { id: 'c2', day: 0, act: 'run', type: 'intervals', fmt: 'i4x4' },
      d = ownWeek([long, iv]),
      n = F.setupNotes(d);
    expect(n.sessions.c1).toBeUndefined();
    expect(n.sessions.c2?.text).toBe('Intervals the day after your long run.');
    expect(n.sessions.c2?.fix?.label).toBe('Move to Wednesday');
    expect(n.sessions.c2?.fix?.to.cardioList?.find((x) => x.id === 'c2')?.day).toBe(3);
    expect(exercise(d, 'cardio-week')).toContain('Intervals the day after your long run.');
    expect(F.exProblem(d)).toBeNull();
  });
  it('a session: a hard run for a new runner in the first six weeks, made easy with its distance kept', () => {
    const tempo: CardioSession = { id: 'c2', day: 3, act: 'run', type: 'tempo', km: 6 },
      d = ownWeek([tempo], { cardioRun: '5', cardioRunFor: null }),
      n = F.setupNotes(d);
    expect(n.sessions.c2?.text).toBe('New runners usually keep every run easy for the first 6 weeks.');
    expect(n.sessions.c2?.fix?.to.cardioList?.[0]).toMatchObject({ type: 'easy', km: 6 });
    expect(F.setupNotes(ownWeek([tempo])).sessions.c2).toBeUndefined();
  });
  it('a session: legs on the same day as a long run', () => {
    const d = ownWeek([long], gym({ lifts: 2, split: 'fb2', gymDays: [3, 6] }));
    expect(F.setupNotes(d).sessions.c1?.text).toBe('Legs the same day as this long run.');
  });
  it('sessions a week: one day on; an activity left with no session; more fixed than picked', () => {
    let n = F.setupNotes(suggest({ cardioDays: [6] }));
    expect(n.perWeek?.text).toBe('1 day is on, so 1 session is suggested.');
    expect(n.perWeek?.fix?.label).toBe('Turn every day on');
    expect(n.perWeek?.fix?.to.cardioDays).toBeNull();
    n = F.setupNotes(
      suggest({ cardioActs: ['run', 'swim'], cardioPer: 1, cardioUsual: { run: { km: 5 }, swim: { mins: 30 } } }),
    );
    expect(n.perWeek?.text).toMatch(/^No swim this week/);
    expect(n.perWeek?.fix).toMatchObject({ label: 'Make it 2' });
    const two: CardioSession = { id: 'c2', day: 2, act: 'run', type: 'easy', mins: 30 };
    n = F.setupNotes(suggest({ cardioPer: 1, cardioList: [long, two] }));
    expect(n.perWeek?.text).toBe('2 fixed sessions, all kept.');
    expect(n.perWeek?.fix?.to.cardioPer).toBe(2);
  });
  it('six gym days and cardio on the seventh: no clear day, a note only, never blocked', () => {
    const sun: CardioSession = { id: 'c1', day: 0, act: 'swim', type: 'easy', mins: 30 },
      d = ownWeek([sun], gym({ lifts: 6, split: 'ppl6' })),
      n = F.setupNotes(d);
    expect(n.gym).toEqual({ text: 'No clear day in your week.' });
    expect(F.exProblem(d)).toBeNull();
  });
  it('the cards still come after set-up', () => {
    expect(src('app/lib/flow.ts')).not.toMatch(/setupNotes\([^)]*\)[^\n]*exProblem/);
    expect(src('shared/model/cardiocards.ts')).toContain('export function cardioCards');
  });
});

describe('C15: the last look', () => {
  beforeEach(() => fresh());
  const last = (): string => text('SetupFlow', { view: 'last' });
  it('the Exercise line includes the cardio: a suggested week, or your own week', () => {
    expect(F.saveArea('exercise', suggest({ ...gym() }))).toBeNull();
    expect(F.exerciseLine()).toBe('Push, pull, legs, 3 days · Cardio: 3 sessions a week');
    expect(last()).toContain('Push, pull, legs, 3 days · Cardio: 3 sessions a week');
    const two: CardioSession = { id: 'c2', day: 2, act: 'run', type: 'easy', mins: 30 };
    const four = [long, two, { ...two, id: 'c3', day: 4 }, { ...two, id: 'c4', day: 1 }];
    expect(
      F.saveArea('exercise', cardioDraft({ cardioWay: 'own', cardioList: four, cardioRun: '30', cardioRunFor: '1y' })),
    ).toBeNull();
    expect(F.exerciseLine()).toBe('Cardio: your own week, 4 sessions');
  });
  it('one link, Training for an event?, opened after Go to Today', () => {
    expect(F.saveArea('exercise', suggest())).toBeNull();
    expect(last()).toContain('Training for an event?');
    expect(src('app/lib/flow.ts')).toMatch(/finishFlow\(\);\n\s*openSheet\(\{ k: 'goal' \}\)/);
  });
  it('new to lifting and running: one line, two equal choices; running two weeks later leaves the runs out till then', () => {
    const d = suggest({ ...gym({ level: 'new', split: 'fb3' }), cardioRun: '5', cardioRunFor: null });
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(F.newToBoth()).toBe(true);
    const t = last();
    expect(t).toContain('New to running and lifting: start lifting first and running two weeks later?');
    expect(t).toContain('Start running in two weeks');
    expect(t).toContain('Start both now');
    expect(F.startRunsLater()).toBeNull();
    const c = exerciseOf(cfg()).plan?.cardio;
    expect(c?.runStart).toBeTruthy();
    expect(F.newToBoth()).toBe(false);
    expect(F.exerciseLine()).toMatch(/, runs from \w{3} \d+ \w{3}$/);
    expect(weekPlan({ plan: c as never, date: today() }).sessions.some((s) => s.act === 'run')).toBe(false);
  });
  it('Start both now changes nothing; not asked when only one is new', () => {
    expect(F.saveArea('exercise', suggest({ ...gym({ level: 'new', split: 'fb3' }), cardioRun: '5' }))).toBeNull();
    const before = JSON.stringify(exerciseOf(cfg()).plan?.cardio);
    F.startBothNow();
    expect(F.newToBoth()).toBe(false);
    expect(JSON.stringify(exerciseOf(cfg()).plan?.cardio)).toBe(before);
    F._resetFlowForTest();
    expect(F.saveArea('exercise', suggest({ ...gym({ level: 'new', split: 'fb3' }) }))).toBeNull();
    expect(F.newToBoth()).toBe(false);
  });
});

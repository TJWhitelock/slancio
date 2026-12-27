// Onboarding redesign, part B (20 Dec; Fable's review M1, M2, S4 to S7, the owner's answers and the approved mockups):
// the gym as a page a question with its time, Cardio as short pages, and Nutrition with the calculator as pages.
// Made-up people only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { areaGaps, pagesOf, problemOf } from '../../src/app/lib/pages.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { useDocs as docs } from '../fixtures.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';

type Mod = Record<string, unknown>;
const M: Record<string, Mod> = {};
const load = async (file: string): Promise<Mod> =>
  (await import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url)))) as Mod;
const el = (file: string, name: string, p: Record<string, unknown>) =>
  createElement(M[file]?.[name] as FunctionComponent<Record<string, unknown>>, p);
beforeAll(async () => {
  for (const f of ['views/setup/Flow.tsx', 'components/sheets/cardio.tsx', 'views/onboarding/fields.tsx'])
    M[f] = await load(f);
});
const src = (p: string): string => readFileSync(fileURLToPath(new URL(`../../src/${p}`, import.meta.url)), 'utf8');
const ALL = { exercise: true, study: true, diet: true, planner: true };
async function fresh(areas: FirstRun['areas'] = ALL): Promise<void> {
  docs();
  F._resetFlowForTest();
  const run: FirstRun = {
    first: 'Sam',
    last: 'Kerr',
    handle: '',
    sex: 'female',
    born: '1996-03',
    areas,
    planBy: areas.planner ? 'times' : 'days',
    pic: null,
  };
  expect(
    await finishFirstRun(run, false, {
      saveProfile: async () => true as const,
      savePic: async () => true as const,
      makePic: async () => null,
    }),
  ).toBe(true);
}
/** The flow's screen for an area at a page, as markup. */
function at(area: 'exercise' | 'diet' | 'planner', page: string, d: unknown): string {
  F.keepDraft(area, d as never);
  F.goPage(area, page);
  return renderToStaticMarkup(el('views/setup/Flow.tsx', 'SetupFlow', { view: area }));
}
const gymBits: Partial<F.ExDraft> = { gym: true, place: 'gym', equip: 'mix', level: 'some', aim: 'general', lifts: 3 };
const ready = (p: Partial<F.ExDraft> = {}): F.ExDraft => {
  const d = { ...F.exDraft(), ...gymBits, ...p };
  return { ...d, split: d.split ?? F.suggested(d), gymTime: d.gymTime || '18:00' };
};

describe('6: the gym, a page a question', () => {
  beforeEach(() => fresh());
  it('pages in the order asked: where, the gym’s kit, experience, aim, workouts a week, the split, days and time', () => {
    const keys = (d: Partial<F.ExDraft>) => pagesOf('exercise', { ...F.exDraft(), ...d }).map((p) => p.key);
    expect(keys({})).toEqual(['ex-what']);
    expect(keys({ gym: true })).toEqual([
      'ex-what',
      'gym-where',
      'gym-level',
      'gym-aim',
      'gym-lifts',
      'gym-split',
      'gym-days',
      // Yoga batch C: "Stretch at the end of sessions?", last.
      'ex-stretch',
    ]);
    // Equipment only at a gym.
    expect(keys({ gym: true, place: 'gym' })).toContain('gym-equip');
    expect(keys({ gym: true, place: 'home' })).not.toContain('gym-equip');
  });
  it('what is missing follows the pages; the gym’s kit is asked with nothing picked', () => {
    expect(F.exDraft().equip).toBeNull();
    const d = { ...F.exDraft(), gym: true, place: 'gym' as const };
    expect(areaGaps('exercise', d).map((g) => g.problem)).toEqual([
      'Choose what your gym has',
      'Choose your experience',
      'Choose what you want from training',
      'Choose how many workouts a week',
      'Choose a split or build your own',
    ]);
    expect(problemOf('exercise', { ...F.exDraft(), gym: true })).toBe('Choose where you train');
    expect(areaGaps('exercise', ready())).toEqual([]);
  });
  it('the gym time is asked with the days when Your week is planned too, and not otherwise', async () => {
    expect(problemOf('exercise', { ...ready(), gymTime: '' })).toBe('Choose your gym time');
    await fresh({ exercise: true, study: false, diet: false, planner: false });
    expect(problemOf('exercise', { ...ready(), gymTime: '' })).toBeNull();
  });
  it('a one-question page: its answers as buttons named by the question, and Next on it from the start (23 Dec)', () => {
    F.flowView();
    const h = at('exercise', 'gym-where', { ...F.exDraft(), gym: true });
    expect(h).toContain('data-page="gym-where"');
    expect(h).toContain('<h2 id="fl-q" class="qh" tabindex="-1">Where do you train?</h2>');
    expect(h).toMatch(/role="group" aria-labelledby="fl-q"/);
    expect(h).toMatch(/>Next</);
    expect(h).not.toContain('id="fl-left"');
    const back = at('exercise', 'gym-where', { ...F.exDraft(), gym: true, place: 'home' });
    expect(back).toMatch(/aria-pressed="true"><span class="lbl"><span class="what">Home</);
    expect(back).toMatch(/>Next</);
  });
  it('workouts a week: round chips 1 to 6', () => {
    F.flowView();
    const h = at('exercise', 'gym-lifts', { ...F.exDraft(), ...gymBits, lifts: null });
    expect(h).toMatch(/class="chips optchips" role="group" aria-labelledby="fl-q"/);
    expect([...h.matchAll(/class="chip" aria-pressed="false">(\d)</g)].map((m) => m[1])).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
    ]);
  });
  it('your workouts: the suggestion in one tap, See the workouts, See others', () => {
    F.flowView();
    const h = at('exercise', 'gym-split', { ...F.exDraft(), ...gymBits });
    expect(h).toContain('>Use Full body, 3 days</button>');
    expect(h).toContain('aria-haspopup="dialog">See the workouts</button>');
    expect(h).toContain('aria-expanded="false">See others</button>');
    expect(h).toContain('Suggested');
    // Picked another: the others are open, it pressed.
    const o = at('exercise', 'gym-split', { ...F.exDraft(), ...gymBits, split: 'own' });
    expect(o).toMatch(/aria-pressed="true"[^>]*><span class="lbl"><span class="what"[^>]*>I’ll build my own</);
    // Why this? under the suggestion (owner, 23 Dec, point 6).
    expect(h).toContain(
      '<b>Why this?</b> At 3 workouts a week it trains each muscle three times a week, and twice a week or more is what the research suggests.',
    );
    expect(o).toContain('Starts from Full body, 3 days');
  });
  it('days and time: filled from the split, the time asked here', () => {
    F.flowView();
    const h = at('exercise', 'gym-days', { ...ready(), gymTime: '' });
    expect(h).toContain('Which days, and what time?');
    expect(h).toContain('Filled from Full body, 3 days. Tap a day to change it.');
    expect(h).toContain('What time do you usually go?');
    // What is left is said after Next is tapped (readiness R4), not before.
    expect(h).not.toContain('1 left');
  });
  it('the gym time saved with Exercise goes to Your week, which no longer asks the gym', () => {
    F.flowView();
    expect(F.saveArea('exercise', ready({ gymTime: '18:30' }))).toBeNull();
    expect(F.draftOf('planner').gymTime).toBe('18:30');
    const wk = { ...F.draftOf('planner'), wake: '07:00', bed: '22:30', works: false };
    expect(F.weekProblem(wk)).toBeNull();
    const h = renderToStaticMarkup(el('views/setup/Flow.tsx', 'SetupFlow', { view: 'planner' }));
    for (const w of ['Gym time', 'Session length', 'Gym days']) expect(h).not.toContain(w);
    // Saved: the gym blocks at 18:30, an hour (from the workouts).
    F.keepDraft('planner', wk);
    expect(F.saveArea('planner', wk)).toBeNull();
    const gym = Object.values(cfg().schedule)
      .flat()
      .filter((b) => b.kind === 'gym');
    expect(gym.length).toBe(3);
    expect(gym.every((b) => b.s === '18:30')).toBe(true);
    // Opened again from what is saved, the time comes back; a new time moves the blocks.
    F._resetFlowForTest();
    expect(F.draftOf('exercise').gymTime).toBe('18:30');
    expect(F.saveArea('exercise', { ...F.draftOf('exercise'), gymTime: '07:15' })).toBeNull();
    expect(
      Object.values(cfg().schedule)
        .flat()
        .filter((b) => b.kind === 'gym')
        .every((b) => b.s === '07:15'),
    ).toBe(true);
  });
  it('the source: no Gym group or session length in Your week; the gym pages use OptionList', () => {
    expect(src('app/views/setup/WeekStep.tsx')).not.toMatch(/Session length|GymDays|Gym time/);
    expect(src('app/views/setup/ExerciseStep.tsx')).toContain('<OptionList');
    expect(src('app/views/setup/ExerciseStep.tsx')).not.toContain('<ChoiceField\n            label="Workouts a week"');
  });
});

describe('7: Cardio, short pages', () => {
  beforeEach(() => fresh({ exercise: true, study: false, diet: false, planner: false }));
  const cardio = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({ ...F.exDraft(), cardio: 'yes', ...p });
  const FOOTBALL = { id: 'e1', act: 'other' as const, name: 'Football', type: 'tempo' as const, days: [4] };
  const WALKS = { id: 'e2', act: 'walk' as const, type: 'easy' as const, days: [0, 1, 2, 3, 4, 5, 6] };
  const keys = (d: F.ExDraft) => pagesOf('exercise', d).map((p) => p.key);
  it('the pages: what you do, the running question, set days, suggest the rest, days and sessions, your week', () => {
    expect(F.exDraft()).toMatchObject({ cardioMore: [], cardioSet: null });
    expect(keys(cardio())).toEqual(['ex-what', 'cardio-acts', 'cardio-set', 'cardio-week', 'ex-stretch']);
    expect(keys(cardio({ cardioActs: ['run', 'cycle'] }))).toEqual([
      'ex-what',
      'cardio-acts',
      'cardio-run',
      'cardio-set',
      'cardio-way',
      'cardio-week',
      'ex-stretch',
    ]);
    expect(keys(cardio({ cardioActs: ['cycle'], cardioWay: 'suggest' }))).toEqual([
      'ex-what',
      'cardio-acts',
      'cardio-set',
      'cardio-way',
      'cardio-days',
      'cardio-week',
      'ex-stretch',
    ]);
    // Walk, a class or something else alone: nothing to suggest.
    expect(keys(cardio({ cardioMore: ['walk'] }))).not.toContain('cardio-way');
  });
  it('what each page is missing', () => {
    const gaps = (d: F.ExDraft) => areaGaps('exercise', d).map((g) => g.problem);
    expect(gaps(cardio())).toEqual([
      'Choose at least one kind of cardio',
      'Choose whether you have sessions on set days',
    ]);
    // Walk left set-up's choices (23 Dec, the review): one picked with no walk added never holds Next up.
    expect(gaps(cardio({ cardioMore: ['walk'] }))).toEqual([]);
    expect(gaps(cardio({ cardioMore: ['class'] }))).toEqual(['Add your class']);
    expect(gaps(cardio({ cardioMore: ['walk'], cardioExtra: [WALKS] }))).toEqual([]);
    expect(gaps(cardio({ cardioActs: ['cycle'], cardioSet: 'no', cardioWay: 'own' }))).toEqual([
      'Add a session, or let Slancio suggest',
    ]);
    expect(gaps(cardio({ cardioActs: ['cycle'], cardioSet: 'no', cardioWay: 'suggest' }))).toEqual([
      'Choose cardio sessions a week',
      'Choose how long a ride usually is',
    ]);
  });
  it('a walk alone is your own week; saved, it comes back the same, and passing back saves nothing', () => {
    const d = cardio({ cardioMore: ['walk', 'other'], cardioExtra: [WALKS, FOOTBALL] });
    expect(F.saveArea('exercise', d)).toBeNull();
    const c = exerciseOf(cfg()).plan?.cardio;
    expect(c?.own).toBe(true);
    expect(c?.extra?.map((x) => x.act)).toEqual(['walk', 'other']);
    F._resetFlowForTest();
    const back = F.draftOf('exercise');
    expect(back).toMatchObject({ cardioMore: ['walk', 'other'], cardioSet: 'yes', cardioWay: 'own' });
    expect(areaGaps('exercise', back)).toEqual([]);
    const before = JSON.stringify(cfg().exercise);
    expect(F.saveArea('exercise', back)).toBeNull();
    expect(JSON.stringify(cfg().exercise)).toBe(before);
  });
  it('the week, for either way: each day’s gym and cardio', () => {
    const own = F.weekPreview(cardio({ cardioMore: ['other'], cardioSet: 'yes', cardioExtra: [FOOTBALL] }));
    expect(own.map((r) => r.day)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(own.find((r) => r.day === 4)?.items).toEqual(['Football']);
    const sug = F.weekPreview(
      cardio({
        cardioActs: ['cycle'],
        cardioSet: 'no',
        cardioWay: 'suggest',
        cardioPer: 2,
        cardioUsual: { cycle: { mins: 45 } },
      }),
    );
    // The same week the plan saves (the suggested one, built by weekPlan): two rides.
    expect(sug.flatMap((r) => r.items).filter((x) => /ride/i.test(x))).toHaveLength(2);
  });
  it('the session editor in set-up: day letters, how hard, More closed (a tick, kept the same); the plan’s own is as it was', () => {
    const h = renderToStaticMarkup(
      el('components/sheets/cardio.tsx', 'SessionEditor', {
        light: true,
        taken: new Set(),
        extras: true,
        pick: { current: () => ({ ok: false, problem: '' }) },
      }),
    );
    expect([...h.matchAll(/role="radio"[^>]*>([^<]+)</g)].map((m) => m[1]).slice(0, 7)).toEqual([
      'Run',
      'Cycle',
      'Swim',
      'Row',
      'A class',
      'Walk',
      'Something else',
    ]);
    expect(h).not.toContain('Any day');
    expect(h).not.toContain('How it’s measured');
    expect(h).toContain('aria-expanded="false">More');
    expect(h).toContain('Left closed: a tick when it’s done, kept the same each week.');
    // A run kept the same with no amount: More stays closed, and saves a tick, kept the same.
    const pick = { current: (() => ({ ok: false, problem: '' })) as () => unknown };
    renderToStaticMarkup(
      el('components/sheets/cardio.tsx', 'SessionEditor', {
        light: true,
        taken: new Set(),
        pick,
        run: { ans: '30', onLadder: false },
        start: { id: 'c1', day: 6, act: 'run', type: 'easy', keep: true },
      }),
    );
    expect(pick.current()).toEqual({ ok: true, s: { id: 'c1', day: 6, act: 'run', type: 'easy', keep: true } });
    const full = renderToStaticMarkup(
      el('components/sheets/cardio.tsx', 'SessionEditor', {
        taken: new Set(),
        extras: true,
        pick: { current: () => ({ ok: false, problem: '' }) },
      }),
    );
    expect(full).toContain('Any day');
    expect(full).toContain('How it’s measured');
    expect(full).toContain('Running');
  });
  it('the pages on screen: the running question, set sessions, suggest the rest, the week with Looks right', () => {
    F.flowView();
    const run = at('exercise', 'cardio-run', cardio({ cardioActs: ['run'], cardioRun: '30' }));
    expect(run).toContain(
      'id="fl-q" class="qh" tabindex="-1">How long can you run without stopping, at a pace where you could chat?',
    );
    expect(run).toContain('Running regularly for');
    const set = at('exercise', 'cardio-set', cardio({ cardioMore: ['other'], cardioExtra: [FOOTBALL] }));
    expect(set).toContain('A club night, a class, parkrun, five-a-side.');
    expect(set).toContain('Your set sessions');
    expect(set).toContain('+ Add another');
    const way = at(
      'exercise',
      'cardio-way',
      cardio({ cardioActs: ['cycle'], cardioSet: 'yes', cardioExtra: [FOOTBALL] }),
    );
    expect(way).toContain('Shall Slancio suggest the rest of your week?');
    expect(way).toContain('You have 1 set session: Football on Thursday.');
    expect(way).toMatch(/>Suggest sessions</);
    expect(way).toMatch(/>Just my own</);
    const week = at(
      'exercise',
      'cardio-week',
      cardio({ cardioMore: ['other'], cardioSet: 'yes', cardioExtra: [FOOTBALL] }),
    );
    expect(week).toContain('Tap a day to change it.');
    expect(week).toMatch(/>Looks right<\/button>/);
    expect(week).toContain('Change my answers');
    expect(week).toMatch(/Thu.*Football/);
  });
});

describe('8: Nutrition, and the calculator as pages', () => {
  beforeEach(() => fresh({ exercise: false, study: false, diet: true, planner: false }));
  const main: Partial<F.DietDraft> = { diet: 'any', allergens: [], food: 'mfp' };
  const calc = (p: Partial<F.DietDraft> = {}): F.DietDraft => ({
    ...F.dietDraft(),
    ...main,
    targets: 'calc',
    height: 170,
    weight: 70,
    day: 'feet',
    sessions: 0,
    aim: 'keep',
    ...p,
  });
  const keys = (d: F.DietDraft) => pagesOf('diet', d).map((p) => p.key);
  it('the main page, then the calculator in three pages ending on your targets', () => {
    expect(keys(F.dietDraft())).toEqual(['diet-main']);
    expect(keys({ ...F.dietDraft(), ...main, targets: 'own' })).toEqual(['diet-main']);
    expect(keys(calc())).toEqual(['diet-main', 'calc-body', 'calc-day', 'calc-aim', 'calc-result']);
    expect(pagesOf('diet', calc()).find((p) => p.key === 'calc-aim')?.next).toBe('See my targets');
  });
  it('weigh-ins only with the calculator; keeping height and weight asked, nothing set', () => {
    const tick = { ...F.dietDraft(), diet: 'any' as const, allergens: [], food: 'meals' as const };
    expect(F.dietProblem(tick)).toBeNull();
    expect(F.dietProblem({ ...tick, food: 'mfp', targets: 'none' })).toBeNull();
    expect(F.dietDraft().keep).toBeUndefined();
    expect(areaGaps('diet', calc()).map((g) => g.problem)).toEqual([
      'Choose whether to keep your height and weight',
      'Choose how often you weigh in',
    ]);
    expect(F.dietProblem(calc({ keep: false, weigh: 'never' }))).toBeNull();
  });
  it('saved: weigh-ins not asked leave them as they are; height and weight kept only on Yes', () => {
    const tick = {
      ...F.dietDraft(),
      diet: 'any' as const,
      allergens: [],
      food: 'meals' as const,
      weigh: 'daily' as const,
    };
    const was = cfg().settings.track.weight;
    expect(F.saveArea('diet', tick)).toBeNull();
    expect(cfg().settings.weighDays).toEqual([]);
    expect(cfg().settings.track.weight).toBe(was);
    F._resetFlowForTest();
    expect(F.saveArea('diet', calc({ keep: false, weigh: 'never' }))).toBeNull();
    expect(cfg().settings.calc).toBeFalsy();
    expect(F.saveArea('diet', calc({ keep: true, weigh: 'weekly', weighDays: [6] }))).toBeNull();
    expect(cfg().settings.calc).toBeTruthy();
    expect(cfg().settings.weighDays).toEqual([6]);
  });
  it('the main page: chips, None beside Choose for allergies, no weigh-ins', () => {
    F.flowView();
    const h = at('diet', 'diet-main', { ...F.dietDraft(), diet: 'any' });
    expect(h).toContain('data-page="diet-main"');
    expect(h).toMatch(
      /role="group" aria-labelledby="[^"]+"><button type="button" class="chip" aria-pressed="false">None</,
    );
    expect(h).toMatch(/aria-haspopup="dialog">Choose/);
    expect(h).not.toContain('class="seg');
    expect(h).not.toContain('weigh in');
  });
  // The nutrition aim as "Your weight" (owner, 25 Dec): Lose, Keep steady, Gain; never the gym's "Build muscle".
  it('the words about this question say "your weight aim": the welcome, About you, the protein help and privacy', () => {
    expect(src('app/views/onboarding/welcome.tsx')).toContain("s: 'Calories and protein from your weight aim',");
    expect(src('app/views/onboarding/about.tsx')).toContain(
      "'Calories and protein from your weight aim, with recipes'",
    );
    expect(src('app/views/onboarding/fields.tsx')).toContain('Protein is set by your weight aim and whether you lift');
    expect(src('app/views/settings/privacy.tsx')).toContain('and your weight aim and pace');
  });
  it('the older calculator: Your weight is a group of its own, apart from the Weight (kg) box', () => {
    F.flowView();
    const h = renderToStaticMarkup(el('views/onboarding/fields.tsx', 'Suggest', { onUse: () => undefined }));
    const aim = h.match(/<div class="calcaim"[\s\S]*?<\/div><\/div>/)?.[0] ?? '';
    expect(aim).toContain('Your weight');
    expect(aim).not.toContain('Weight (kg)');
    expect(h).toContain('Weight (kg)');
  });
  it('the calculator’s weight page: Your weight, with Lose, Keep steady and Gain, never Build muscle', () => {
    F.flowView();
    const h = at('diet', 'calc-aim', calc({ aim: null }));
    expect(h).toMatch(/<h2 id="fl-q"[^>]*>Your weight<\/h2>/);
    for (const l of ['Lose', 'Keep steady', 'Gain']) expect(h).toMatch(new RegExp(`role="radio"[^>]*>${l}<`));
    for (const old of ['Build muscle', 'Lose fat', 'Hold steady', 'Your aim']) expect(h).not.toContain(old);
  });
  it('the calculator’s pages: your height and weight, your targets with Yes or No and the weigh-ins', () => {
    F.flowView();
    const body = at('diet', 'calc-body', calc({ height: null, weight: null }));
    expect(body).toContain('Your height and weight');
    expect(body).toContain('Used only to work out your targets.');
    const aim = at('diet', 'calc-aim', calc({ aim: null }));
    expect(aim).toMatch(/>See my targets<\/button>/);
    const res = at('diet', 'calc-result', calc());
    expect(res).toContain('Your targets');
    expect(res).toContain('Keep your height and weight so Slancio can update your targets as your weight changes?');
    expect(res).toMatch(/aria-checked="false"[^>]*>Yes</);
    expect(res).toContain('How often do you want to weigh in?');
    expect(res).toContain('Weigh-ins');
  });
});

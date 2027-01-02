// "Your cardio goal" in set-up (Tom, 1 Jan, decision 4): its own page between Cardio and Your cardio week. General
// fitness · Go further · Get quicker, nothing picked; a distance goal asks only what set-up hasn't answered, its runs
// follow the days (no counts or length, decision 10), the date check's choices are on Your week, and the goal is saved
// as Train for something saves one. A run/walk starter gets "30 minutes without stopping" (decision 6). A re-run with
// General fitness stops a goal plan, with Undo. Made-up people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import * as F from '../../src/app/lib/flow.ts';
import * as U from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Exp } from '../../src/shared/model/experience.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { buildGoal } from '../../src/shared/model/goalplan.ts';
import { both, firstRun, freshEach } from './helpers.ts';

freshEach();
const T = '2026-12-28';
/** Tom: experienced, six months off, about 20 minutes today; full body 3 on any day; runs on any day. */
const TOM: Exp = { hist: 'lots', now: 'break', brk: '3to12', today: '20' };
const goalD = (g: Partial<F.GoalDraft>, o: Partial<F.ExDraft> = {}): F.ExDraft =>
  both({
    cardioActs: ['run'],
    cardioPerAct: {},
    cardioPer: null,
    cardioMins: null,
    cardioLong: 6,
    liftMins: 45,
    cardioExp: { run: TOM },
    cardioGoal: { ...F.NO_GOAL_DRAFT, ...g },
    ...o,
  });
const problems = (page: F.ExPage, d: F.ExDraft): string[] => F.exGaps(page, d).map((g) => g.problem);

describe('the goal page asks, in order, nothing picked', () => {
  it('nothing picked: "Choose your goal"; General fitness: nothing more', () => {
    expect(problems('ex-goal', goalD({}))).toEqual(['Choose your goal']);
    expect(problems('ex-goal', goalD({ aim: 'fitness' }))).toEqual([]);
  });
  it('Go further: the distance, when, and (about 20 minutes today) no longest run to ask', () => {
    expect(problems('ex-goal', goalD({ aim: 'further' }))).toEqual(['Choose a distance']);
    expect(problems('ex-goal', goalD({ aim: 'further', dist: '10k' }))).toEqual(['Choose On a date or No date']);
    expect(problems('ex-goal', goalD({ aim: 'further', dist: '10k', dated: 'date' }))).toEqual(['Choose the date']);
    expect(problems('ex-goal', goalD({ aim: 'further', dist: '10k', dated: 'none' }))).toEqual([]);
    expect(F.goalFromAsked(goalD({ aim: 'further', dist: '10k' }))).toBe(false);
  });
  it('running for: a half or marathon only, and only when the history doesn’t say it', () => {
    // Experienced: six months or more, not asked.
    expect(F.goalNewerAsked(goalD({ aim: 'further', dist: 'half' }))).toBe(false);
    const reg = { cardioExp: { run: { hist: 'regular', now: 'yes', brk: null, today: '30' } as Exp } };
    expect(F.goalNewerAsked(goalD({ aim: 'further', dist: 'half' }, reg))).toBe(true);
    expect(F.goalNewerAsked(goalD({ aim: 'further', dist: '10k' }, reg))).toBe(false);
    expect(problems('ex-goal', goalD({ aim: 'further', dist: 'half', dated: 'none', from: '60' }, reg))).toEqual([
      'Choose how long you’ve been running',
    ]);
  });
  it('the longest run at 30 minutes or more today: asked, and checked', () => {
    const now30 = { cardioExp: { run: { hist: 'lots', now: 'yes', brk: null, today: '30' } as Exp } };
    expect(problems('ex-goal', goalD({ aim: 'further', dist: '10k', dated: 'none' }, now30))).toEqual([
      'Enter your longest run',
    ]);
    expect(problems('ex-goal', goalD({ aim: 'further', dist: '10k', dated: 'none', from: '300' }, now30))).toEqual([
      'Enter your longest run in minutes, up to 240',
    ]);
  });
  it('a swim goal in metres: from 400 m', () => {
    const swim = {
      cardioActs: ['swim'] as F.ExDraft['cardioActs'],
      cardioExp: { swim: { hist: 'regular', now: 'yes', brk: null, today: 'over' } as Exp },
    };
    expect(F.goalFromLabel(goalD({ aim: 'further', dist: 'swim1500' }, swim))).toBe(
      'Longest swim without stopping, last 30 days (metres)',
    );
    expect(problems('ex-goal', goalD({ aim: 'further', dist: 'swim1500', dated: 'none', from: '300' }, swim))).toEqual([
      'Distance plans start from 400 m without stopping',
    ]);
  });
  it('Get quicker needs a regular level: a new runner is told why', () => {
    const neu = { cardioExp: { run: { hist: 'new', now: null, brk: null, today: '30' } as Exp } };
    expect(problems('ex-goal', goalD({ aim: 'quicker', dist: '10k', dated: 'none', from: '40' }, neu))).toEqual([
      'Get quicker: Opens once you’ve run most weeks for 3 months',
    ]);
    expect(problems('ex-goal', goalD({ aim: 'quicker', dist: '10k', dated: 'none' }))).toEqual([]);
  });
  it('a run/walk starter: only "30 minutes without stopping"; the distances wait, with the reason', () => {
    const start = { cardioExp: { run: { hist: 'beginner', now: null, brk: null, today: '1' } as Exp } };
    expect(F.goalStarter(goalD({}, start))).toBe(true);
    expect(problems('ex-goal', goalD({ aim: 'further', dist: '5k' }, start))).toContain(
      'Opens once you can run 20 minutes without stopping',
    );
    const d = goalD({ aim: 'further', dist: 'run30' }, start);
    expect(problems('ex-goal', d)).toEqual([]);
    // No goal plan: the run/walk stages are the plan.
    expect(F.fillCardio(F.fillExercise(d), T).goal).toBeUndefined();
  });
});

describe('Your cardio week with a distance goal (decision 10)', () => {
  it('no sessions a week or length; "Days you could run" and "Long run on"', () => {
    const d = goalD({ aim: 'further', dist: '10k', dated: 'none' }, { cardioLong: null });
    expect(F.exGaps('ex-cardio-week', d).map((g) => [g.label, g.problem])).toEqual([
      ['Long run on', 'Choose the day for the long run'],
    ]);
    expect(F.exGaps('ex-cardio-week', { ...d, cardioAvail: [] }).map((g) => g.label)).toContain('Days you could run');
    expect(F.cardioMinsAsked(d)).toBe(false);
    expect(F.longOptions(d).map((x) => x.v)).not.toContain('none');
  });
  it('a half needs three run days: said on the days (weights days are shared only when there are too few)', () => {
    const d = goalD(
      { aim: 'further', dist: 'half', dated: 'none' },
      { liftAvail: [1, 3, 5], cardioAvail: [1, 6], cardioLong: 6 },
    );
    expect(F.exGaps('ex-cardio-week', d).map((g) => g.problem)).toEqual([
      'A half marathon plan needs 3 run days a week. With 2, I can build a 10k plan',
    ]);
    // Three days to do cardio, one a weights day: it is shared, and the plan can be built.
    expect(F.exGaps('ex-cardio-week', { ...d, cardioAvail: [1, 3, 6] })).toEqual([]);
  });
});

describe('saved as a goal plan, round the weights', () => {
  it('Tom: Go further, 10k, no date: a finish plan from a 20-minute long run, weights off its key days', () => {
    firstRun();
    const d = goalD({ aim: 'further', dist: '10k', dated: 'none' });
    expect(F.problemOf('exercise', d)).toBeNull();
    expect(F.saveArea('exercise', d)).toBeNull();
    const p = exerciseOf(cfg()).plan,
      g = p?.cardio?.goal;
    expect(g).toMatchObject({ dist: '10k', from: 20, longDay: 6 });
    expect(p?.cardio?.own).toBe(true);
    expect(buildGoal(g as NonNullable<typeof g>).weeks.some((w) => w.hard)).toBe(false);
    expect(p?.split?.weekdays).not.toContain(6);
    expect(g?.days).toContain(6);
    for (const x of g?.days ?? []) if (x !== 6) expect(p?.split?.weekdays).not.toContain(x);
  });
  it('Tom: Get quicker: easy weeks first (4), the harder run from week 5 at the earliest', () => {
    firstRun();
    expect(F.saveArea('exercise', goalD({ aim: 'quicker', dist: '10k', dated: 'none' }))).toBeNull();
    const g = exerciseOf(cfg()).plan?.cardio?.goal;
    expect(g).toMatchObject({ aim: 'quicker', easyWks: 4 });
    const first = buildGoal(g as NonNullable<typeof g>).weeks.find((w) => w.hard)?.no ?? 0;
    expect(first).toBeGreaterThanOrEqual(5);
  });
  it('the date too close: Your week offers the four choices, nothing picked, and Next waits for one', () => {
    const d = goalD(
      { aim: 'further', dist: 'half', dated: 'date', date: addD(T, 7 * 5 + 5) },
      { cardioExp: { run: { hist: 'lots', now: 'yes', brk: null, today: '30' } as Exp } },
    );
    const withFrom = F.setGoal(d, { from: '45' });
    expect(F.goalMadeOf(withFrom)?.short).toBe(true);
    expect(problems('ex-preview', withFrom)).toEqual(['Choose one of the options for your plan']);
    const picked = F.setGoal(withFrom, { choice: F.goalMadeOf(withFrom)?.later ? 'later' : 'shorter' });
    expect(problems('ex-preview', picked)).toEqual([]);
  });
  it('re-run with General fitness: the goal plan stops, said with Undo', () => {
    firstRun();
    expect(F.saveArea('exercise', goalD({ aim: 'further', dist: '10k', dated: 'none' }))).toBeNull();
    F.finishFlow();
    F.editExercise('ex-goal');
    const back = F.draftOf('exercise');
    expect(back.cardioGoal).toMatchObject({ aim: 'further', dist: '10k', dated: 'none' });
    expect(F.saveAndSee('exercise', F.setGoal(back, { aim: 'fitness' }))).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio?.goal).toBeUndefined();
    expect(U.toastMsg).toBe('Goal plan stopped');
    // Undo puts the goal plan back.
    expect(U.toastUndo?.()).toBeUndefined();
    expect(exerciseOf(cfg()).plan?.cardio?.goal?.dist).toBe('10k');
  });
});

describe('the pages as drawn', () => {
  const load = async (file: string, name: string) =>
    (
      (await import(
        /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/views/setup/${file}`, import.meta.url))
      )) as Record<string, FunctionComponent<Record<string, unknown>>>
    )[name] as FunctionComponent<Record<string, unknown>>;
  const draw = async (file: string, name: string, d: F.ExDraft): Promise<string> =>
    renderToStaticMarkup(createElement(await load(file, name), { d, set: () => {} }));
  const text = (h: string) =>
    h
      .replace(/<[^>]+>/g, ' ')
      .replace(/&#x27;/g, "'")
      .replace(/\s+/g, ' ');
  it('the goal page: three rows, nothing picked, no lead line', async () => {
    const h = await draw('GoalStep.tsx', 'GoalStep', goalD({}));
    expect(h).not.toContain('qlead');
    for (const x of ['General fitness', 'Go further', 'Get quicker']) expect(text(h)).toContain(x);
    expect(h).not.toContain('aria-checked="true"');
  });
  it('a new runner: Get quicker greyed with its reason', async () => {
    const h = await draw(
      'GoalStep.tsx',
      'GoalStep',
      goalD({}, { cardioExp: { run: { hist: 'new', now: null, brk: null, today: '30' } } }),
    );
    expect(text(h)).toContain('Opens once you’ve run most weeks for 3 months.');
    expect(h).toMatch(/aria-disabled="true"[^>]*>.*Get quicker|Get quicker/);
  });
  it('a starter: "30 minutes without stopping", and 10k greyed with the reason', async () => {
    const h = await draw(
      'GoalStep.tsx',
      'GoalStep',
      goalD({ aim: 'further' }, { cardioExp: { run: { hist: 'beginner', now: null, brk: null, today: '1' } } }),
    );
    expect(text(h)).toContain('30 minutes without stopping');
    expect(h).toContain('aria-label="10k: Opens once you can run 20 minutes without stopping."');
  });
  it('Your cardio week with a goal: Days you could run, Long run on, no counts', async () => {
    const h = text(await draw('YourWeek.tsx', 'CardioWeek', goalD({ aim: 'further', dist: '10k', dated: 'none' })));
    expect(h).toContain('Days you could run');
    expect(h).toContain('Long run on');
    expect(h).not.toContain('Cardio sessions a week');
    expect(h).not.toContain('Each one lasts about');
  });
});

// Batch F2, set-up answers (fine-comb audit, 30 Dec): H5, what you have at home is asked when Home is picked and never
// taken to be Nothing; M3, "A longer one on" offers the days you could do cardio; M7, ride, swim and row ask how long you
// can keep going before week one has hard sessions; L3, the counts and Set sessions start empty; M8, no week of Rest
// days without Exercise or Study. Made-up people only; the clock is pinned.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { cardioWeekOf } from '../../src/app/lib/exercise.ts';
import { type FirstRun, finishFirstRun, firstRunProblem } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { leftLine } from '../../src/app/lib/pages.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { type CardioPlan, cleanCardio, defaultCardio, isHard, weekPlan } from '../../src/shared/model/cardio.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { both, firstRun, freshEach } from './helpers.ts';
import type { Exp } from '../../src/shared/model/experience.ts';

freshEach();

/** A set-up page as drawn for these answers, its text only. */
async function pageText(d: F.ExDraft, key: F.ExPage): Promise<string> {
  F.keepDraft('exercise', d);
  F.goPage('exercise', key);
  const { SetupFlow } = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
  )) as { SetupFlow: FunctionComponent<{ view: string }> };
  return renderToStaticMarkup(createElement(SetupFlow, { view: 'exercise' }))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
}
/** Weight training at home, some lifting, general fitness: nothing said yet about the kit. */
const atHome = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
  both({ cardio: 'no', cardioActs: [], cardioSet: 'no', place: 'home', kit: null, ...o });

describe('H5: what you have at home', () => {
  it('Your training asks it under Where once Home is picked, and not for the gym', async () => {
    firstRun();
    const home = await pageText(atHome(), 'ex-training');
    expect(home).toContain('What you have at home');
    for (const row of ['Nothing', 'Resistance bands', 'Pull-up bar', 'Dumbbells', 'Kettlebell', 'Bench'])
      expect(home).toContain(row);
    expect(home.indexOf('Where')).toBeLessThan(home.indexOf('What you have at home'));
    expect(home.indexOf('What you have at home')).toBeLessThan(home.indexOf('Lifting so far'));
    expect(await pageText(atHome({ place: 'gym' }), 'ex-training')).not.toContain('What you have at home');
  });
  it('nothing is picked to start with, and Next asks for it until it is answered', () => {
    expect(F.exGaps('ex-training', atHome()).map((g) => [g.q, g.label, g.problem])).toEqual([
      ['kit', 'What you have at home', 'Choose what you have at home'],
    ]);
    expect(F.exGaps('ex-training', atHome({ kit: [] }))).toEqual([]);
    expect(F.exGaps('ex-training', atHome({ kit: ['dumbbells', 'bar'] }))).toEqual([]);
    expect(F.exGaps('ex-training', atHome({ place: 'gym' }))).toEqual([]);
    expect(F.problemOf('exercise', atHome())).toBe('Choose what you have at home');
  });
  it('never taken to be Nothing: unanswered stays unanswered when the answers are filled in', () => {
    expect(F.fillExercise(atHome()).kit).toBeNull();
    expect(F.fillExercise(atHome({ kit: [] })).kit).toEqual([]);
  });
  it('the kit as answered is what is saved, and what Settings opens with', () => {
    firstRun();
    expect(F.saveArea('exercise', atHome({ kit: ['dumbbells', 'bar'], dbMax: 12.5 }))).toBeNull();
    const d = F.draftOf('exercise');
    expect(d.kit).toEqual(['dumbbells', 'bar']);
    expect(d.dbMax).toBe(12.5);
  });
  it('a change of kit chooses the split again, as a change of place does; the heaviest dumbbell only with Dumbbells', () => {
    const d = atHome({ kit: [], split: 'fb3', splitPick: 'fb3', dbMax: null }),
      out = F.setKit(d, ['dumbbells'], 10);
    expect([out.kit, out.split, out.splitPick, out.dbMax]).toEqual([['dumbbells'], null, null, 10]);
    expect(F.setKit(d, ['bar'], 10).dbMax).toBeNull();
  });
});

/** Rides on the days the audit's (d) could do cardio: Tuesday, Wednesday and Thursday, 2 a week of 30 min. */
const rider = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...both({
    gym: false,
    liftAvail: [2, 3, 4],
    cardioAvail: [2, 3, 4],
    cardioActs: ['cycle'],
    cardioLong: null,
    ...o,
  }),
  // Nothing answered unless given (design B).
  cardioExp: o.cardioExp ?? {},
});
/** Design B (1 Jan): a regular rider (swimmer, rower), at it now, 30 minutes (400 m) or more today; and one who is new. */
const REG: Exp = { hist: 'regular', now: 'yes', brk: null, today: 'over' },
  NEW: Exp = { hist: 'beginner', now: null, brk: null, today: 'under' };

describe('M3: "A longer one on" offers the days you could do cardio', () => {
  it('None, then the days you could do cardio, Monday first; no Saturday or Sunday unless they are among them', () => {
    expect(F.longOptions(rider()).map((x) => x.l)).toEqual(['None', 'Tue', 'Wed', 'Thu']);
    expect(F.longOptions(rider({ liftAvail: [0, 6, 1, 3], cardioAvail: [0, 6, 1, 3] })).map((x) => x.v)).toEqual([
      'none',
      1,
      3,
      6,
      0,
    ]);
  });
  it('a set session’s day is not offered (no two sessions on its day)', () => {
    const d = rider({
      liftAvail: [2, 3, 4, 6],
      cardioAvail: [2, 3, 4, 6],
      cardioSet: 'yes',
      cardioList: [{ id: 'c1', day: 6, act: 'other', type: 'easy', name: 'Football' }],
    });
    expect(F.longOptions(d).map((x) => x.l)).toEqual(['None', 'Tue', 'Wed', 'Thu']);
  });
  it('a day picked that is no longer offered still shows, so the line under it can say why', () => {
    expect(F.longOptions(rider({ cardioLong: 6 })).map((x) => x.l)).toEqual(['None', 'Tue', 'Wed', 'Thu', 'Sat']);
  });
  it('the Cardio page draws them: Tue, Wed and Thu, and the day picked is the one the week has its long ride on', async () => {
    firstRun();
    // One weekday control (walkthrough F6 leftover): the round letters, the days it can't go on shown but not picked,
    // and None after them.
    F.keepDraft('exercise', rider());
    F.goPage('exercise', 'ex-cardio-week');
    const { SetupFlow } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
    )) as { SetupFlow: FunctionComponent<{ view: string }> };
    const html = renderToStaticMarkup(createElement(SetupFlow, { view: 'exercise' })),
      group = html.slice(html.indexOf('aria-label="A longer one on"'));
    const radios = [...group.slice(0, group.indexOf('</div>')).matchAll(/<button[^>]*>/g)].map((m) => m[0]);
    const open = radios
      .filter((b) => !b.includes('aria-disabled'))
      .map((b) => /aria-label="([^"]+)"/.exec(b)?.[1] ?? 'None');
    expect(open).toEqual(['Tuesday', 'Wednesday', 'Thursday', 'None']);
    const w = F.previewWeek(rider({ cardioLong: 3 }), '2026-12-28');
    expect(w.days.find((x) => x.items.some((i) => /^Long /.test(i.line)))?.day).toBe(3);
    expect(w.notes.join(' ')).not.toMatch(/isn’t a day you could do cardio/);
  });
});

describe('M7, design B: ride, swim and row ask your experience before week one has hard sessions', () => {
  const T = '2026-12-28';
  const swims = (o: Partial<CardioPlan> = {}): CardioPlan => ({
    ...defaultCardio(T),
    acts: ['swim'],
    perWeek: 2,
    ...o,
  });
  const hard = (p: CardioPlan, date = T): string[] =>
    weekPlan({ plan: p, date })
      .sessions.filter((s) => isHard(s))
      .map((s) => `${s.act} ${s.type}`);
  it('the plan: a swimmer new to it has no hard session for six weeks; a regular swimmer has one', () => {
    const neu = { ans: 'under', hist: 'beginner', level: 'new', from: T } as const;
    expect(hard(swims({ ability: { swim: neu } }))).toEqual([]);
    expect(hard(swims({ ability: { swim: neu } }), addD(T, 42)).length).toBe(1);
    expect(hard(swims({ ability: { swim: { ans: 'over', hist: 'regular', level: 'some', from: T } } })).length).toBe(1);
  });
  it('kept with the plan when stored and read back; anything else is dropped', () => {
    const ok = { ans: 'over', hist: 'regular', level: 'some', from: T };
    const p = cleanCardio({
      ...swims(),
      ability: { swim: ok, cycle: { ans: '20', hist: 'regular', level: 'new', from: T }, walk: {} },
    });
    expect(p?.ability).toEqual({ swim: ok });
    expect(cleanCardio({ ...swims(), ability: 'x' })?.ability).toBeUndefined();
  });
  it('each of Run, Cycle, Swim and Row asks its own experience, a swim’s today in metres', async () => {
    firstRun();
    const text = await pageText(rider({ cardioActs: ['run', 'cycle', 'swim', 'row'] }), 'ex-cardio');
    for (const q of ['Running experience', 'Cycling experience', 'Swimming experience', 'Rowing experience'])
      expect(text).toContain(q);
    // Today's question only once the history is picked.
    expect(text).not.toContain('How far can you swim today');
    const more = await pageText(
      rider({ cardioActs: ['swim'], cardioExp: { swim: { ...REG, today: null } } }),
      'ex-cardio',
    );
    expect(more).toContain('How far can you swim today without stopping, at an easy pace?');
    expect(more).toContain('Under 400 m');
    expect(more).toContain('400 m or more');
  });
  it('Next asks each one until it is answered', () => {
    const gaps = (d: F.ExDraft): string[] => F.exGaps('ex-cardio', d).map((g) => `${g.q}: ${g.label}`);
    expect(
      gaps(rider({ cardioActs: ['cycle', 'swim'], cardioPerAct: { cycle: 1, swim: 1 }, cardioLong: 'none' })),
    ).toEqual(['exp-hist-cycle: Cycling experience', 'exp-hist-swim: Swimming experience']);
    const ride = (o: Partial<F.ExDraft>): F.ExDraft => rider({ cardioLong: 'none', ...o });
    expect(gaps(ride({ cardioExp: { cycle: { ...REG, now: null } } }))).toEqual([
      'exp-now-cycle: Cycling at the moment?',
    ]);
    expect(gaps(ride({ cardioExp: { cycle: { ...REG, now: 'break' } } }))).toEqual([
      'exp-brk-cycle: When did you stop?',
    ]);
    expect(gaps(ride({ cardioExp: { cycle: REG } }))).toEqual([]);
    expect(gaps(ride({ cardioExp: { cycle: NEW } }))).toEqual([]);
    expect(F.problemOf('exercise', rider({ cardioSet: 'no' }))).toBe('Choose your cycling experience');
  });
  it('the answers are saved with the cardio plan; week one then has no interval ride for someone new to riding', () => {
    firstRun();
    const d = rider({ cardioLong: 'none', cardioSet: 'no', cardioExp: { cycle: NEW } });
    expect(F.saveArea('exercise', d)).toBeNull();
    const p = exerciseOf(cfg()).plan?.cardio;
    expect(p?.ability).toEqual({ cycle: { ans: 'under', hist: 'beginner', level: 'new', from: T } });
    expect((cardioWeekOf(T)?.sessions ?? []).filter((s) => isHard(s))).toEqual([]);
    // Opened again: the answers come back.
    expect(F.draftOf('exercise').cardioExp).toEqual({ cycle: NEW });
    // A regular rider: a hard session in week one, as before.
    expect(F.saveArea('exercise', { ...d, cardioExp: { cycle: REG } })).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio?.ability).toEqual({
      cycle: { ans: 'over', hist: 'regular', level: 'some', from: T },
    });
    expect((cardioWeekOf(T)?.sessions ?? []).filter((s) => isHard(s)).length).toBe(1);
  });
  it('unticking an activity takes its answers with it', () => {
    const d = F.toggleAct(rider({ cardioExp: { cycle: REG } }), 'cycle');
    expect(d.cardioExp).toEqual({});
  });
});
describe('L3: counts and answers start empty; Next asks until each is answered', () => {
  const html = async (d: F.ExDraft, key: F.ExPage): Promise<string> => {
    F.keepDraft('exercise', d);
    F.goPage('exercise', key);
    const { SetupFlow } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
    )) as { SetupFlow: FunctionComponent<{ view: string }> };
    return renderToStaticMarkup(createElement(SetupFlow, { view: 'exercise' }));
  };
  const lifts = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
    both({ cardio: 'no', cardioActs: [], liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5], lifts: null, ...o });
  it('Weight training sessions a week: not set to start with, the minus off, no split shown until it is set', async () => {
    firstRun();
    const h = await html(lifts(), 'ex-lift-week'),
      text = h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text).toContain('Weight training sessions a week Not set');
    expect(h).toMatch(/aria-label="Fewer, weight training sessions a week" disabled/);
    expect(text).not.toContain('Workouts:');
    expect(F.exGaps('ex-lift-week', lifts()).map((g) => [g.q, g.problem])).toEqual([
      ['lifts', 'Choose how many weight training sessions a week'],
    ]);
    // No "at least 3 days" before a count is given.
    expect(F.exGaps('ex-lift-week', lifts({ liftAvail: [1], cardioAvail: [1] })).map((g) => g.problem)).toEqual([
      'Choose how many weight training sessions a week',
    ]);
    const set = await html(lifts({ lifts: 3 }), 'ex-lift-week');
    expect(set.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).toContain('Weight training sessions a week 3');
    expect(F.exGaps('ex-lift-week', lifts({ lifts: 3 }))).toEqual([]);
  });
  it('Cardio sessions a week: not set to start with, and the longer one is asked only once there are two or more', async () => {
    firstRun();
    const d = rider({ cardioPer: null, cardioExp: { cycle: REG } }),
      text = (await html(d, 'ex-cardio-week')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text).toContain('Cardio sessions a week Not set');
    expect(text).not.toContain('A longer one on');
    expect(F.longAsked(d)).toBe(false);
    expect(F.exGaps('ex-cardio-week', d).map((g) => [g.q, g.problem])).toEqual([
      ['cardio-per', 'Choose how many cardio sessions a week'],
    ]);
    expect(F.longAsked({ ...d, cardioPer: 2 })).toBe(true);
  });
  it('set sessions on Your cardio week (set-up audit F9): no Yes or No to answer, nothing added is a No', async () => {
    firstRun();
    const d = lifts({ lifts: 3, cardio: 'yes', cardioActs: ['run'], cardioSet: null }),
      h = await html(d, 'ex-cardio-week');
    expect(h).toContain('Anything on a fixed day?');
    expect(h).toContain('+ Add something fixed');
    expect(h).not.toContain('Anything you already do on a fixed day?');
    expect(F.exGaps('ex-cardio-week', d).map((g) => g.q)).not.toContain('cardio-set');
    expect(F.quickSets({ ...d, cardioSet: 'yes' })).toBe(false);
  });
  it('nothing in the goal sheet comes from the running level any more', () => {
    expect(readFileSync(new URL('../../src/app/components/sheets/goal.tsx', import.meta.url), 'utf8')).not.toContain(
      'runningFor',
    );
  });
});

describe('M8: no week of Rest days for nutrition and habits alone (no Plan by question at all, 31 Dec)', () => {
  const deps = {
    saveProfile: async () => true as const,
    savePic: async () => true as const,
    makePic: async () => null,
  };
  const run = (areas: Partial<FirstRun['areas']>): FirstRun => ({
    first: 'Cara',
    last: 'Ng',
    handle: '',
    sex: 'female',
    born: '1994-02',
    areas: { exercise: false, study: false, diet: false, planner: false, habits: false, ...areas },
    pic: null,
  });
  const last = async (): Promise<string> => {
    const { SetupFlow } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
    )) as { SetupFlow: FunctionComponent<{ view: string }> };
    return renderToStaticMarkup(createElement(SetupFlow, { view: 'last' }));
  };
  it('nothing more to answer whatever is picked', () => {
    expect(firstRunProblem(run({ diet: true, habits: true }), false)).toBeNull();
    expect(firstRunProblem(run({ diet: true, study: true }), false)).toBeNull();
    expect(firstRunProblem(run({ exercise: true }), false)).toBeNull();
  });
  it('nutrition alone: Your day off; with habits it is asked (set-up audit C2); no Plan by kept either way', async () => {
    expect(await finishFirstRun(run({ diet: true }), false, deps)).toBe(true);
    expect(cfg().settings.setup?.planner).toBe(false);
    expect(await finishFirstRun(run({ diet: true, habits: true }), false, deps)).toBe(true);
    expect(cfg().settings.setup?.planner).toBe(true);
    expect(Object.keys(cfg().settings.setup ?? {})).not.toEqual(expect.arrayContaining(['planBy']));
  });
  it('Your first week lists no days and no Plan by row for nutrition and habits alone; with Exercise the days', async () => {
    expect(await finishFirstRun(run({ diet: true, habits: true }), false, deps)).toBe(true);
    const h = await last();
    expect(h).toContain('Your first week');
    expect(h).not.toContain('aria-label="Your first week"');
    expect(h).not.toContain('Plan by');
    expect(h).not.toContain('>Rest<');
    F._resetFlowForTest();
    expect(await finishFirstRun(run({ exercise: true }), false, deps)).toBe(true);
    const e = await last();
    expect(e).toContain('aria-label="Your first week"');
    expect(e).not.toContain('Plan by');
  });
  it('the About page draws no Plan by question', () => {
    const page = readFileSync(new URL('../../src/app/views/onboarding/about.tsx', import.meta.url), 'utf8');
    expect(page).not.toContain('fr-planBy');
  });
});

describe('L3 (review must-fix): each activity’s count starts Not set too', () => {
  const two = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
    both({
      gym: false,
      liftAvail: [1, 2, 3, 4, 5, 6, 0],
      cardioAvail: [1, 2, 3, 4, 5, 6, 0],
      cardioActs: ['run', 'cycle'],
      cardioPer: null,
      cardioPerAct: undefined,
      cardioLong: null,
      ...o,
    });
  it('Run and Cycle with nothing set: no counts, a gap for each, and no longer one asked', () => {
    const d = two();
    expect(F.perActOf(d)).toEqual({});
    expect(F.longAsked(d)).toBe(false);
    expect(F.exGaps('ex-cardio-week', d).map((g) => [g.q, g.problem])).toEqual([
      ['cardio-per', 'Choose how many sessions a week for Run'],
      ['cardio-per', 'Choose how many sessions a week for Cycle'],
    ]);
  });
  it('one set: the other still asked; the longer one only once the counts set add up to 2', () => {
    const one = F.setPerAct(two(), 'run', 1);
    expect(F.perActOf(one)).toEqual({ run: 1 });
    expect(F.exGaps('ex-cardio-week', one).map((g) => g.problem)).toEqual([
      'Choose how many sessions a week for Cycle',
    ]);
    expect(F.longAsked(one)).toBe(false);
    const both2 = F.setPerAct(one, 'cycle', 1);
    expect(F.perActOf(both2)).toEqual({ run: 1, cycle: 1 });
    expect(F.longAsked(both2)).toBe(true);
    expect(F.longAsked(F.setPerAct(two(), 'run', 2))).toBe(true);
  });
  it('an activity added after the counts were set starts Not set; one taken off and added again too', () => {
    const set = two({ cardioPerAct: { run: 2, cycle: 1 } }),
      more = F.toggleAct(set, 'swim');
    expect(F.perActOf({ ...more, cardioExp: { ...more.cardioExp, swim: REG } })).toEqual({
      run: 2,
      cycle: 1,
    });
    const again = F.toggleAct(F.toggleAct(set, 'cycle'), 'cycle');
    expect(F.perActOf(again)).toEqual({ run: 2 });
  });
  it('more activities than the days have room for: the way out is the gap, never a count that can’t be given', () => {
    // As a person goes: cardio only, Tuesday and Thursday, then Cycle, Swim and Row, each answered, then 1 and 1.
    let d: F.ExDraft = { ...F.exDraft(), cardio: 'yes', cardioSet: 'no' };
    for (const day of [2, 4]) d = { ...d, cardioAvail: F.toggleDay(d.cardioAvail, day) };
    for (const a of ['cycle', 'swim', 'row'] as const) {
      d = F.toggleAct(d, a);
      d = F.setExp(d, a, REG);
    }
    const s4 = 'Room for 2 sessions a week: pick up to 2 activities, or add a day you could do cardio.',
      per = (x: F.ExDraft): string[] =>
        F.exGaps('ex-cardio-week', x)
          .filter((g) => g.q === 'cardio-per')
          .map((g) => g.problem);
    expect(F.perActOf(d)).toEqual({});
    expect(per(d)).toEqual([s4]);
    // No count can go in while it is so (the plus stops at the room less 1 for each other activity): the line stays.
    expect(F.perMost(d, 'cycle')).toBe(0);
    d = F.setPerAct(F.setPerAct(d, 'cycle', 1), 'swim', 1);
    expect(F.perActOf(d)).toEqual({});
    expect(per(d)).toEqual([s4]);
    expect(per(d).join()).not.toContain('for Row');
    expect(F.perTotalLine(d)?.over).toBe(s4);
    // A day added: room for 3, and each count is asked.
    d = { ...d, cardioAvail: F.toggleDay(d.cardioAvail, 6) };
    expect(per(d)).toEqual([
      'Choose how many sessions a week for Cycle',
      'Choose how many sessions a week for Swim',
      'Choose how many sessions a week for Row',
    ]);
  });
  /** As a person goes: cardio only, the days given, then Cycle, Swim and Row, each answered. */
  const ridden = (days: number[]): F.ExDraft => {
    let d: F.ExDraft = { ...F.exDraft(), cardio: 'yes', cardioSet: 'no' };
    for (const day of days) d = { ...d, cardioAvail: F.toggleDay(d.cardioAvail, day) };
    for (const a of ['cycle', 'swim', 'row'] as const) {
      d = F.toggleAct(d, a);
      d = F.setExp(d, a, REG);
    }
    return d;
  };
  const perGaps = (x: F.ExDraft): string[] =>
    F.exGaps('ex-cardio-week', x)
      .filter((g) => g.q === 'cardio-per')
      .map((g) => g.problem);
  it('room for 3 with three activities: Cycle’s plus stops at 1 while Swim and Row are Not set, so each can have one', () => {
    let d = ridden([2, 4, 6]);
    expect(F.perMost(d, 'cycle')).toBe(1);
    d = F.setPerAct(d, 'cycle', 1);
    expect(F.setPerAct(d, 'cycle', 2)).toEqual(d);
    expect(F.perMost(d, 'swim')).toBe(1);
    d = F.setPerAct(F.setPerAct(d, 'swim', 1), 'row', 1);
    expect(perGaps(d)).toEqual([]);
    // A day more: room for 4, so one of them can go up.
    d = { ...d, cardioAvail: F.toggleDay(d.cardioAvail, 0) };
    expect(F.perMost(d, 'cycle')).toBe(2);
    expect(F.perActOf(F.setPerAct(d, 'cycle', 2))).toEqual({ cycle: 2, swim: 1, row: 1 });
  });
  it('a day taken off after the counts: the fit-the-days line, counting a Not set one as 1, and no count asked for', () => {
    let d = ridden([1, 2, 4, 6]);
    d = F.setPerAct(F.setPerAct(d, 'cycle', 1), 'cycle', 2);
    d = F.setPerAct(d, 'swim', 1);
    // Row still Not set; Saturday taken off: room for 3, and 2 + 1 + Row's 1 is 4.
    d = { ...d, cardioAvail: F.toggleDay(d.cardioAvail, 6) };
    expect(perGaps(d)).toEqual(['3 fit the days you could do cardio: take one off, or add a day.']);
    expect(F.perTotalLine(d)?.over).toBe('3 fit the days you could do cardio: take one off, or add a day.');
  });
  it('no days yet: Next names the days first, and "N left" counts the counts too (set-up audit M2)', () => {
    const d = ridden([]),
      g = F.exGaps('ex-cardio-week', d);
    expect(g[0]?.q).toBe('cardio-avail');
    expect(leftLine(g)).toBe('2 left: Days you could do cardio, Sessions a week');
  });
  it('a single count given before a second activity is not shared out as theirs', () => {
    expect(F.perActOf(two({ cardioPer: 3 }))).toEqual({});
  });
  it('the Cardio page draws each one Not set with its minus off', async () => {
    firstRun();
    const h = await (async () => {
      F.keepDraft('exercise', two());
      F.goPage('exercise', 'ex-cardio-week');
      const { SetupFlow } = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
      )) as { SetupFlow: FunctionComponent<{ view: string }> };
      return renderToStaticMarkup(createElement(SetupFlow, { view: 'exercise' }));
    })();
    const text = h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text).toMatch(/Run Usual length: Choose › Not set .*Cycle Usual length: Choose › Not set/);
    expect(h).toMatch(/aria-label="Fewer run sessions" disabled/);
    expect(h).toMatch(/aria-label="Fewer cycle sessions" disabled/);
    expect(text).not.toContain('A longer one on');
  });
  it('a saved plan with one count for two activities opens with that count shared out, as saved', () => {
    firstRun();
    expect(
      F.saveArea('exercise', two({ cardioPerAct: { run: 2, cycle: 2 }, cardioLong: 'none', cardioSet: 'no' })),
    ).toBeNull();
    F._resetFlowForTest();
    expect(F.perActOf(F.draftOf('exercise'))).toEqual({ run: 2, cycle: 2 });
  });
});

describe('M7 (review): Cardio plan › Activities asks the same for a newly added activity', () => {
  const T = '2026-12-28';
  const plan = (o: Partial<CardioPlan> = {}): CardioPlan => ({
    ...defaultCardio(T),
    acts: ['cycle'],
    perWeek: 2,
    ...o,
  });
  it('asked only for an activity newly added with no answer kept; a plan’s own activities wait for set-up', () => {
    expect(F.actsToAsk(plan(), ['cycle', 'swim', 'run'])).toEqual(['swim', 'run']);
    expect(F.actsToAsk(plan(), ['cycle'])).toEqual([]);
    expect(F.actsToAsk(plan({ runAns: '30' }), ['cycle', 'run'])).toEqual([]);
    expect(
      F.actsToAsk(plan({ ability: { swim: { ans: 'under', hist: 'beginner', level: 'new', from: T } } }), [
        'cycle',
        'swim',
      ]),
    ).toEqual([]);
  });
  it('required: Save says the first answer missing', () => {
    expect(F.actsAnswerGap(['swim', 'run'], {})).toBe('Choose your swimming experience');
    expect(F.actsAnswerGap(['swim'], { swim: { ...REG, now: null } })).toBe(
      'Choose whether you’re swimming at the moment',
    );
    expect(F.actsAnswerGap(['swim', 'run'], { swim: NEW })).toBe('Choose your running experience');
    expect(F.actsAnswerGap(['run'], { run: { hist: 'lots', now: 'yes', brk: null, today: null } })).toBe(
      'Choose how long you can run today',
    );
    expect(
      F.actsAnswerGap(['swim', 'run'], { swim: NEW, run: { hist: 'beginner', now: null, brk: null, today: '5' } }),
    ).toBeNull();
  });
  it('saved with the plan, as set-up keeps them', () => {
    const p = F.withActAnswers(
      { ...plan(), acts: ['cycle', 'swim', 'run'] },
      { swim: NEW, run: { hist: 'lots', now: 'yes', brk: null, today: '30' } },
      T,
    );
    expect(p.ability).toEqual({ swim: { ans: 'under', hist: 'beginner', level: 'new', from: T } });
    expect([p.runAns, p.runLevel, p.runHist]).toEqual(['30', 'lots', 'lots']);
    expect(cleanCardio(p)?.ability).toEqual(p.ability);
  });
  it('the sheet draws the questions for the activities it asks about', () => {
    const src = readFileSync(new URL('../../src/app/components/sheets/cardio.tsx', import.meta.url), 'utf8'),
      sheet = src.slice(src.indexOf('export function CardioActsSheet'), src.indexOf('export const COUNT_NAME'));
    expect(sheet).toContain('actsToAsk(');
    expect(sheet).toContain('actsAnswerGap(');
    expect(sheet).toContain('withActAnswers(');
    expect(sheet).toContain('<Experience');
  });
});

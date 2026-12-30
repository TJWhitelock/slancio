// Batch F2, set-up answers (fine-comb audit, 30 Dec): H5, what you have at home is asked when Home is picked and never
// taken to be Nothing; M3, "A longer one on" offers the days you could train; M7, ride, swim and row ask how long you
// can keep going before week one has hard sessions; L3, the counts and Set sessions start empty; M8, Plan by only with
// Exercise or Study, and no week of Rest days without them. Made-up people only; the clock is pinned.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { endOfDayOnly, timesMode } from '../../src/app/lib/areas.ts';
import { abilityMeta } from '../../src/app/lib/cardiowords.ts';
import { cardioWeekOf } from '../../src/app/lib/exercise.ts';
import { type FirstRun, finishFirstRun, firstRunProblem, planByAsked } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { leftLine } from '../../src/app/lib/pages.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { type CardioPlan, cleanCardio, defaultCardio, isHard, weekPlan } from '../../src/shared/model/cardio.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { both, firstRun, freshEach } from './helpers.ts';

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

/** Rides on the days the audit's (d) could train: Tuesday, Wednesday and Thursday, 2 a week of 30 min. */
const rider = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
  both({
    gym: false,
    avail: [2, 3, 4],
    cardioActs: ['cycle'],
    cardioAbility: {},
    cardioAbilityFor: {},
    cardioLong: null,
    ...o,
  });

describe('M3: "A longer one on" offers the days you could train', () => {
  it('None, then the days you could train, Monday first; no Saturday or Sunday unless they are among them', () => {
    expect(F.longOptions(rider()).map((x) => x.l)).toEqual(['None', 'Tue', 'Wed', 'Thu']);
    expect(F.longOptions(rider({ avail: [0, 6, 1, 3] })).map((x) => x.v)).toEqual(['none', 1, 3, 6, 0]);
  });
  it('a set session’s day is not offered (no two sessions on its day)', () => {
    const d = rider({
      avail: [2, 3, 4, 6],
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
    const text = await pageText(rider(), 'ex-cardio'),
      after = text.slice(text.indexOf('A longer one on'));
    expect(after).toMatch(/^A longer one on None Tue Wed Thu /);
    expect(after).not.toMatch(/^A longer one on [^.]*\b(Sat|Sun)\b/);
    const w = F.previewWeek(rider({ cardioLong: 3 }), '2026-12-28');
    expect(w.days.find((x) => x.items.some((i) => /^Long /.test(i.line)))?.day).toBe(3);
    expect(w.notes.join(' ')).not.toMatch(/isn’t a day you could train/);
  });
});

describe('M7: ride, swim and row ask how long you can keep going before week one has hard sessions', () => {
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
  it('the plan: a swimmer new to it has no hard session for six weeks; one who has swum a year or more has one', () => {
    expect(hard(swims({ ability: { swim: { ans: '10', level: 'new', from: T } } }))).toEqual([]);
    expect(hard(swims({ ability: { swim: { ans: '10', level: 'new', from: T } } }), addD(T, 42)).length).toBe(1);
    expect(hard(swims({ ability: { swim: { ans: '30', level: 'lots', from: T } } })).length).toBe(1);
  });
  it('kept with the plan when stored and read back; anything else is dropped', () => {
    const p = cleanCardio({
      ...swims(),
      ability: { swim: { ans: '20', level: 'new', from: T }, cycle: { ans: '7', level: 'new', from: T }, walk: {} },
    });
    expect(p?.ability).toEqual({ swim: { ans: '20', level: 'new', from: T } });
    expect(cleanCardio({ ...swims(), ability: 'x' })?.ability).toBeUndefined();
  });
  it('each of Cycle, Swim and Row asks its own question, worded for it, with the run question’s follow-up', async () => {
    firstRun();
    const text = await pageText(rider({ cardioActs: ['run', 'cycle', 'swim', 'row'] }), 'ex-cardio');
    for (const q of [
      'How long can you run without stopping, at a pace where you could chat?',
      'How long can you ride without stopping, at a pace where you could chat?',
      'How long can you swim without stopping, at an easy pace?',
      'How long can you row without stopping, at a pace where you could chat?',
    ])
      expect(text).toContain(q);
    for (const a of ['Less than 10 minutes', '10 to 20 minutes', '20 to 30 minutes', '30 minutes or more'])
      expect(text).toContain(a);
    expect(text).not.toContain('Riding regularly for');
    const more = await pageText(rider({ cardioAbility: { cycle: '30' } }), 'ex-cardio');
    expect(more).toContain('Riding regularly for');
    expect(more).not.toContain('How long can you swim');
  });
  it('Next asks each one until it is answered, the follow-up too', () => {
    const gaps = (d: F.ExDraft): string[] => F.exGaps('ex-cardio', d).map((g) => `${g.q}: ${g.label}`);
    expect(
      gaps(rider({ cardioActs: ['cycle', 'swim'], cardioPerAct: { cycle: 1, swim: 1 }, cardioLong: 'none' })),
    ).toEqual(['cardio-ab-cycle: How long you can ride', 'cardio-ab-swim: How long you can swim']);
    const ride = (o: Partial<F.ExDraft>): F.ExDraft => rider({ cardioLong: 'none', ...o });
    expect(gaps(ride({ cardioAbility: { cycle: '30' } }))).toEqual(['cardio-ab-for-cycle: Riding regularly for']);
    expect(gaps(ride({ cardioAbility: { cycle: '30' }, cardioAbilityFor: { cycle: 'lt3' } }))).toEqual([]);
    expect(gaps(ride({ cardioAbility: { cycle: '10' } }))).toEqual([]);
    expect(F.problemOf('exercise', rider({ cardioSet: 'no' }))).toBe('Choose how long you can ride without stopping');
  });
  it('the answers are saved with the cardio plan; week one then has no interval ride for someone new to riding', () => {
    firstRun();
    const d = rider({ cardioLong: 'none', cardioSet: 'no', cardioAbility: { cycle: '10' } });
    expect(F.saveArea('exercise', d)).toBeNull();
    const p = exerciseOf(cfg()).plan?.cardio;
    expect(p?.ability).toEqual({ cycle: { ans: '10', level: 'new', from: T } });
    expect((cardioWeekOf(T)?.sessions ?? []).filter((s) => isHard(s))).toEqual([]);
    // Opened again: the answers come back.
    const back = F.draftOf('exercise');
    expect([back.cardioAbility, back.cardioAbilityFor]).toEqual([{ cycle: '10' }, {}]);
    // Ridden a year or more: a hard session in week one, as before.
    expect(
      F.saveArea('exercise', { ...d, cardioAbility: { cycle: '30' }, cardioAbilityFor: { cycle: '1y' } }),
    ).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio?.ability).toEqual({ cycle: { ans: '30', level: 'lots', from: T } });
    expect((cardioWeekOf(T)?.sessions ?? []).filter((s) => isHard(s)).length).toBe(1);
  });
  it('unticking an activity takes its answers with it', () => {
    const d = F.toggleAct(rider({ cardioAbility: { cycle: '30' }, cardioAbilityFor: { cycle: '1y' } }), 'cycle');
    expect([d.cardioAbility, d.cardioAbilityFor]).toEqual([{}, {}]);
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
    both({ cardio: 'no', cardioActs: [], avail: [1, 3, 5], lifts: null, ...o });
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
    expect(F.exGaps('ex-lift-week', lifts({ avail: [1] })).map((g) => g.problem)).toEqual([
      'Choose how many weight training sessions a week',
    ]);
    const set = await html(lifts({ lifts: 3 }), 'ex-lift-week');
    expect(set.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).toContain('Weight training sessions a week 3');
    expect(F.exGaps('ex-lift-week', lifts({ lifts: 3 }))).toEqual([]);
  });
  it('Cardio sessions a week: not set to start with, and the longer one is asked only once there are two or more', async () => {
    firstRun();
    const d = rider({ cardioPer: null, cardioAbility: { cycle: '30' }, cardioAbilityFor: { cycle: '1y' } }),
      text = (await html(d, 'ex-cardio')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text).toContain('Cardio sessions a week Not set');
    expect(text).not.toContain('A longer one on');
    expect(F.longAsked(d)).toBe(false);
    expect(F.exGaps('ex-cardio', d).map((g) => [g.q, g.problem])).toEqual([
      ['cardio-per', 'Choose how many cardio sessions a week'],
    ]);
    expect(F.longAsked({ ...d, cardioPer: 2 })).toBe(true);
  });
  it('Set sessions: neither No nor Yes to start with; Next asks; a saved plan with none opens on No', async () => {
    firstRun();
    const d = lifts({ lifts: 3, cardioSet: null }),
      h = await html(d, 'ex-sets');
    expect(h).toContain('Matches, team training or classes on set days?');
    expect(h).not.toMatch(/aria-checked="true"/);
    expect(F.exGaps('ex-sets', d).map((g) => [g.q, g.problem])).toEqual([['cardio-set', 'Choose No or Yes']]);
    expect(F.exGaps('ex-sets', { ...d, cardioSet: 'no' })).toEqual([]);
    expect(F.saveArea('exercise', { ...d, cardioSet: 'no' })).toBeNull();
    F._resetFlowForTest();
    expect(F.draftOf('exercise').cardioSet).toBe('no');
  });
  it('nothing in the goal sheet comes from the running level any more', () => {
    expect(readFileSync(new URL('../../src/app/components/sheets/goal.tsx', import.meta.url), 'utf8')).not.toContain(
      'runningFor',
    );
  });
});

describe('M8: Plan by only with Exercise or Study; no week of Rest days for nutrition and habits alone', () => {
  const deps = {
    saveProfile: async () => true as const,
    savePic: async () => true as const,
    makePic: async () => null,
  };
  const run = (areas: Partial<FirstRun['areas']>, planBy: FirstRun['planBy'] = null): FirstRun => ({
    first: 'Cara',
    last: 'Ng',
    handle: '',
    sex: 'female',
    born: '1994-02',
    areas: { exercise: false, study: false, diet: false, planner: false, habits: false, ...areas },
    planBy,
    pic: null,
  });
  const last = async (): Promise<string> => {
    const { SetupFlow } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
    )) as { SetupFlow: FunctionComponent<{ view: string }> };
    return renderToStaticMarkup(createElement(SetupFlow, { view: 'last' }));
  };
  it('asked only when Exercise or Study is picked', () => {
    expect(planByAsked(run({ diet: true, habits: true }).areas)).toBe(false);
    expect(planByAsked(run({ exercise: true }).areas)).toBe(true);
    expect(planByAsked(run({ study: true, diet: true }).areas)).toBe(true);
    expect(firstRunProblem(run({ diet: true, habits: true }), false)).toBeNull();
    expect(firstRunProblem(run({ diet: true, study: true }), false)?.field).toBe('planBy');
  });
  it('nutrition and habits alone: nothing is timed, and nothing taken as chosen, so every reminder stays offered', async () => {
    expect(await finishFirstRun(run({ diet: true, habits: true }), false, deps)).toBe(true);
    const st = cfg().settings.setup;
    expect([st?.planBy, st?.planChosen]).toEqual(['days', 'times']);
    expect(endOfDayOnly()).toBe(false);
    expect(timesMode()).toBe(false);
  });
  it('an answer given before Exercise and Study were unticked again is not used', async () => {
    expect(await finishFirstRun(run({ diet: true }, 'times'), false, deps)).toBe(true);
    expect(timesMode()).toBe(false);
    expect(cfg().settings.setup?.planChosen).toBe('times');
  });
  it('Your first week lists no days and no Plan by row for nutrition and habits alone; with Exercise it does', async () => {
    expect(await finishFirstRun(run({ diet: true, habits: true }), false, deps)).toBe(true);
    const h = await last();
    expect(h).toContain('Your first week');
    expect(h).not.toContain('aria-label="Your first week"');
    expect(h).not.toContain('Plan by');
    expect(h).not.toContain('>Rest<');
    F._resetFlowForTest();
    expect(await finishFirstRun(run({ exercise: true }, 'days'), false, deps)).toBe(true);
    const e = await last();
    expect(e).toContain('aria-label="Your first week"');
    expect(e).toContain('Plan by');
  });
  it('the About page draws the question only when it is asked', () => {
    const page = readFileSync(new URL('../../src/app/views/onboarding/about.tsx', import.meta.url), 'utf8');
    expect(page).toMatch(/planByAsked\(areas\) \? \(\s*<div className="fsec" id="fr-planBy">/);
  });
});

describe('L3 (review must-fix): each activity’s count starts Not set too', () => {
  const two = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
    both({
      gym: false,
      avail: [1, 2, 3, 4, 5, 6, 0],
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
    expect(F.exGaps('ex-cardio', d).map((g) => [g.q, g.problem])).toEqual([
      ['cardio-per', 'Choose how many sessions a week for Run'],
      ['cardio-per', 'Choose how many sessions a week for Cycle'],
    ]);
  });
  it('one set: the other still asked; the longer one only once the counts set add up to 2', () => {
    const one = F.setPerAct(two(), 'run', 1);
    expect(F.perActOf(one)).toEqual({ run: 1 });
    expect(F.exGaps('ex-cardio', one).map((g) => g.problem)).toEqual(['Choose how many sessions a week for Cycle']);
    expect(F.longAsked(one)).toBe(false);
    const both2 = F.setPerAct(one, 'cycle', 1);
    expect(F.perActOf(both2)).toEqual({ run: 1, cycle: 1 });
    expect(F.longAsked(both2)).toBe(true);
    expect(F.longAsked(F.setPerAct(two(), 'run', 2))).toBe(true);
  });
  it('an activity added after the counts were set starts Not set; one taken off and added again too', () => {
    const set = two({ cardioPerAct: { run: 2, cycle: 1 } }),
      more = F.toggleAct(set, 'swim');
    expect(F.perActOf({ ...more, cardioAbility: { swim: '30' }, cardioAbilityFor: { swim: '1y' } })).toEqual({
      run: 2,
      cycle: 1,
    });
    const again = F.toggleAct(F.toggleAct(set, 'cycle'), 'cycle');
    expect(F.perActOf(again)).toEqual({ run: 2 });
  });
  it('more activities than the days have room for: the way out is the gap, never a count that can’t be given', () => {
    // As a person goes: cardio only, Tuesday and Thursday, then Cycle, Swim and Row, each answered, then 1 and 1.
    let d: F.ExDraft = { ...F.exDraft(), cardio: 'yes', cardioSet: 'no' };
    for (const day of [2, 4]) d = ((r) => ('d' in r ? r.d : d))(F.toggleQuickDay(d, day));
    for (const a of ['cycle', 'swim', 'row'] as const) {
      d = F.toggleAct(d, a);
      d = F.setAbilityFor(F.setAbility(d, a, '30'), a, '1y');
    }
    const s4 = 'Room for 2 sessions a week: pick up to 2 activities, or add a day you could train.',
      per = (x: F.ExDraft): string[] =>
        F.exGaps('ex-cardio', x)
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
    d = ((r) => ('d' in r ? r.d : d))(F.toggleQuickDay(d, 6));
    expect(per(d)).toEqual([
      'Choose how many sessions a week for Cycle',
      'Choose how many sessions a week for Swim',
      'Choose how many sessions a week for Row',
    ]);
  });
  /** As a person goes: cardio only, the days given, then Cycle, Swim and Row, each answered. */
  const ridden = (days: number[]): F.ExDraft => {
    let d: F.ExDraft = { ...F.exDraft(), cardio: 'yes', cardioSet: 'no' };
    for (const day of days) d = ((r) => ('d' in r ? r.d : d))(F.toggleQuickDay(d, day));
    for (const a of ['cycle', 'swim', 'row'] as const) {
      d = F.toggleAct(d, a);
      d = F.setAbilityFor(F.setAbility(d, a, '30'), a, '1y');
    }
    return d;
  };
  const perGaps = (x: F.ExDraft): string[] =>
    F.exGaps('ex-cardio', x)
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
    d = ((r) => ('d' in r ? r.d : d))(F.toggleQuickDay(d, 0));
    expect(F.perMost(d, 'cycle')).toBe(2);
    expect(F.perActOf(F.setPerAct(d, 'cycle', 2))).toEqual({ cycle: 2, swim: 1, row: 1 });
  });
  it('a day taken off after the counts: the fit-the-days line, counting a Not set one as 1, and no count asked for', () => {
    let d = ridden([1, 2, 4, 6]);
    d = F.setPerAct(F.setPerAct(d, 'cycle', 1), 'cycle', 2);
    d = F.setPerAct(d, 'swim', 1);
    // Row still Not set; Saturday taken off: room for 3, and 2 + 1 + Row's 1 is 4.
    d = ((r) => ('d' in r ? r.d : d))(F.toggleQuickDay(d, 6));
    expect(perGaps(d)).toEqual(['3 fit the days you could train: take one off, or add a day.']);
    expect(F.perTotalLine(d)?.over).toBe('3 fit the days you could train: take one off, or add a day.');
  });
  it('no days yet: Next names the days only, not the counts too', () => {
    const d = ridden([]),
      g = F.exGaps('ex-cardio', d);
    expect(g.map((x) => x.q)).not.toContain('cardio-per');
    expect(leftLine(g)).toBe('1 left: Days you could train');
  });
  it('a single count given before a second activity is not shared out as theirs', () => {
    expect(F.perActOf(two({ cardioPer: 3 }))).toEqual({});
  });
  it('the Cardio page draws each one Not set with its minus off', async () => {
    firstRun();
    const h = await (async () => {
      F.keepDraft('exercise', two());
      F.goPage('exercise', 'ex-cardio');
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

describe('M7 (review): the line under each answer says what holds back', () => {
  it('under 30 minutes: no hard sessions for six weeks (the long one still comes); 30 or more: nothing said', () => {
    for (const a of ['5', '10', '20'] as const) expect(abilityMeta(a)).toBe('No hard sessions for the first six weeks');
    expect(abilityMeta('30')).toBeUndefined();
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
    expect(F.actsToAsk(plan({ ability: { swim: { ans: '10', level: 'new', from: T } } }), ['cycle', 'swim'])).toEqual(
      [],
    );
  });
  it('required: Save says the first answer missing, the follow-up too', () => {
    expect(F.actsAnswerGap(['swim', 'run'], {})).toBe('Choose how long you can swim without stopping');
    expect(F.actsAnswerGap(['swim'], { swim: { ans: '30', rf: null } })).toBe(
      'Choose how long you’ve been swimming regularly',
    );
    expect(F.actsAnswerGap(['swim', 'run'], { swim: { ans: '10', rf: null } })).toBe(
      'Choose how long you can run without stopping',
    );
    expect(F.actsAnswerGap(['run'], { run: { ans: '30', rf: null } })).toBe(
      'Choose how long you’ve been running regularly',
    );
    expect(F.actsAnswerGap(['swim', 'run'], { swim: { ans: '10', rf: null }, run: { ans: '5', rf: null } })).toBeNull();
  });
  it('saved with the plan: a swim answer as set-up keeps it, a run answer as the run question does', () => {
    const p = F.withActAnswers(
      { ...plan(), acts: ['cycle', 'swim', 'run'] },
      { swim: { ans: '20', rf: null }, run: { ans: '30', rf: '1y' } },
      T,
    );
    expect(p.ability).toEqual({ swim: { ans: '20', level: 'new', from: T } });
    expect([p.runAns, p.runLevel]).toEqual(['30', 'lots']);
    expect(cleanCardio(p)?.ability).toEqual({ swim: { ans: '20', level: 'new', from: T } });
  });
  it('the sheet draws the questions for the activities it asks about', () => {
    const src = readFileSync(new URL('../../src/app/components/sheets/cardio.tsx', import.meta.url), 'utf8'),
      sheet = src.slice(src.indexOf('export function CardioActsSheet'), src.indexOf('export const COUNT_NAME'));
    expect(sheet).toContain('actsToAsk(');
    expect(sheet).toContain('actsAnswerGap(');
    expect(sheet).toContain('withActAnswers(');
    expect(sheet).toContain('<RunQuestion');
    expect(sheet).toContain('<AbilityQuestion');
  });
});

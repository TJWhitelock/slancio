// Times in set-up (31 Dec: the "How should it plan your days?" question removed). Each step asks its own time, optional,
// blank being any time that day; a time set brings Your day (wake-up and bedtime, no work assumed). Times are shown,
// exported and reminded whether Your day is on or not. The slim Your week names the split it will use, and a pick
// there sticks. Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import type { FunctionComponent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { areaOn, needsSetup, setupOf } from '../../src/app/lib/areas.ts';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import { finishFirstRun, type FirstRun, firstRunProblem } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { nowItem, timeline } from '../../src/app/lib/dated.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { planSchedule } from '../../src/app/lib/remind.ts';
import { type CardioPlan, defaultCardio } from '../../src/shared/model/cardio.ts';
import { exerciseOf, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { SPLITS } from '../../src/shared/model/splits.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { runExp } from '../runexp.ts';

const ALL = { exercise: true, study: true, diet: false, planner: false };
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
/** A first run (no time asked on About you, 31 Dec). `day`: Your day switched on and answered first (up at 07:00, to
 *  bed at 22:30, no set work hours), as a time set in set-up brings it. */
async function start(day = false, quick = true): Promise<void> {
  loadDocs();
  F._resetFlowForTest();
  if (quick) F.startQuick();
  expect(await finishFirstRun(run(), false, deps)).toBe(true);
  // A new plan asks Your day first (set-up audit C2, 1 Jan). Without `day` it is switched off, as from Settings, so a
  // time set brings it back (timeSet).
  if (day) expect(F.saveArea('planner', { ...F.weekDraft(), wake: '07:00', bed: '22:30', works: false })).toBeNull();
  else (await import('../../src/app/lib/actions.ts')).setPlanner(false);
}
const training = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  // General fitness on Your cardio goal (1 Jan).
  cardioGoal: { ...F.NO_GOAL_DRAFT, aim: 'fitness' },
  cardioSet: 'no',
  gym: true,
  place: 'gym',
  level: 'some',
  aim: 'muscle',
  liftAvail: [1, 3, 5],
  cardioAvail: [1, 3, 5],
  lifts: 3,
  liftMins: 45,
  ...o,
});
/** Days swapped on Your week's preview: kept while nothing that places them changes. */
const swapped = (d: F.ExDraft, gymDays: number[]): F.ExDraft => ({ ...d, gymDays, daysKey: F.daysBasis(d) });
const labels = (day: number): string[] =>
  (cfg().schedule[day] ?? []).map((b) => `${b.label} ${b.s}${b.e ? `–${b.e}` : ''}`);
const draw = async (view: string): Promise<string> => {
  const { createElement } = await import('react'),
    { renderToStaticMarkup } = await import('react-dom/server'),
    { SetupFlow } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
    )) as { SetupFlow: FunctionComponent<{ view: string }> };
  return renderToStaticMarkup(createElement(SetupFlow, { view }));
};

beforeEach(() => {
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
  vi.setSystemTime(new Date('2026-12-26T12:00:00Z'));
});
afterEach(() => {
  F._resetFlowForTest();
  vi.useRealTimers();
});

describe('review of G4: Settings and Your day', () => {
  const MON = '2026-12-28';
  const spanish = (o: Partial<F.SubjectDraft> = {}): F.SubjectDraft => ({
    ...F.subjectDraft(),
    name: 'Spanish',
    target: 'daily',
    mins: 90,
    preset: null,
    days: [2, 4],
    ...o,
  });
  const gymT = (): string[] =>
    timeline(MON)
      .filter((x) => x.k === 'block' && x.b.kind === 'gym')
      .map((x) => x.t);
  /** A first run with no time anywhere, finished: Your day off, on Today. */
  const noTimes = async (): Promise<void> => {
    await start();
    expect(F.flowView()).toBe('exercise');
    expect(F.saveArea('exercise', training({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }))).toBeNull();
    expect(F.saveArea('study', { subjects: [spanish()], gone: [], time: '' })).toBeNull();
    F.finishFlow();
    expect(areaOn('planner')).toBe(false);
  };
  it('a Start time set from Settings › Exercise: Your day on, its card asks; no set-up page opens, and the field keeps the time', async () => {
    await noTimes();
    F.editExercise('ex-lift-week');
    expect(F.fineFrom()).toBe('settings');
    expect(F.saveArea('exercise', { ...F.draftOf('exercise'), gymTime: '18:00' })).toBeNull();
    expect(areaOn('planner')).toBe(true);
    expect(needsSetup('planner')).toBe(true);
    // Not set-up's page with Back to Your first week: back where Settings is, and the card asks.
    expect(F.flowView()).toBeNull();
    // Opened again before Your day is answered: the Start time shows the time held for it.
    F.editExercise('ex-lift-week');
    expect(F.draftOf('exercise').gymTime).toBe('18:00');
    F.closeFine();
  });
  it('Settings › Your day off stays off: a later Exercise save that changes no time leaves it off', async () => {
    await start(true);
    expect(
      F.saveArea('exercise', training({ gymTime: '18:00', liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] })),
    ).toBeNull();
    expect(F.saveArea('study', { subjects: [spanish()], gone: [], time: '19:30' })).toBeNull();
    F.finishFlow();
    const A = await import('../../src/app/lib/actions.ts');
    A.setArea('planner', false);
    // Only the length changed: Your day stays off, the gym still at 18:00, and nothing is said.
    (await import('../../src/app/lib/ui.ts')).toast('Quiet');
    F.editExercise('ex-lift-week');
    expect(F.saveArea('exercise', { ...F.draftOf('exercise'), liftMins: 60 })).toBeNull();
    expect(areaOn('planner')).toBe(false);
    expect(gymT()).toEqual(['18:00']);
    expect((await import('../../src/app/lib/ui.ts')).toastMsg).toBe('Quiet');
    // Study saved again with its time as it was: still off.
    F.openArea('study');
    expect(F.saveArea('study', { ...F.draftOf('study'), subjects: [spanish({ mins: 60 })] })).toBeNull();
    expect(areaOn('planner')).toBe(false);
    // A new gym time reaches the week only through Your day: it comes back on to carry it, and a message says so.
    const ui = await import('../../src/app/lib/ui.ts');
    ui.toast('Before');
    F.editExercise('ex-lift-week');
    expect(F.saveArea('exercise', { ...F.draftOf('exercise'), gymTime: '19:00' })).toBeNull();
    expect(areaOn('planner')).toBe(true);
    expect(ui.toastMsg).toBe('Your day is on, so your workout time can go in your week.');
  });
  it('in a first run, Your day is asked first; a time set after it brings no message', async () => {
    loadDocs();
    F._resetFlowForTest();
    F.startQuick();
    expect(await finishFirstRun(run(), false, deps)).toBe(true);
    expect(F.flowView()).toBe('planner');
    expect(F.saveArea('planner', { ...F.weekDraft(), wake: '07:00', bed: '22:30', works: false })).toBeNull();
    expect(F.flowView()).toBe('exercise');
    const ui = await import('../../src/app/lib/ui.ts');
    ui.toast('Before');
    expect(F.saveArea('exercise', training({ gymTime: '18:00' }))).toBeNull();
    expect(areaOn('planner')).toBe(true);
    expect(ui.toastMsg).toBe('Before');
  });
  it('the hints: one phrasing for blank, the study one says where study really goes, the weekend time counts', () => {
    const blank = 'Leave blank for any time that day.';
    expect(F.cardioTimeLine(training({ cardio: 'yes', cardioActs: ['run'] }))).toBe(blank);
    expect(F.studyTimeLine({ subjects: [spanish()], gone: [] })).toBe(blank);
    expect(F.studyTimeLine({ subjects: [spanish()], gone: [], time: '19:00' })).toBe(
      'Subjects go one after another, each moved after anything it clashes with, or before it if there’s no room after.',
    );
    // The switch there and on, the main field is the weekdays' and its line says so (walkthrough, 31 Dec); hidden, the
    // line stays as it is (review, 31 Dec).
    expect(F.gymTimeLine(training({ gymTime: '', gymTimeWeekend: '10:00', liftAvail: [1, 3, 6] }))).toMatch(
      /^Leave blank for any time on weekdays\./,
    );
    expect(F.gymTimeLine(training({ gymTime: '', gymTimeWeekend: '10:00' }))).toMatch(/^Leave blank for any time/);
  });
  it('the set-up time fields all say (optional), as the app’s other optional fields do', async () => {
    const { readFileSync } = await import('node:fs'),
      src = (f: string): string => readFileSync(new URL(`../../src/app/${f}`, import.meta.url), 'utf8');
    const week = src('views/setup/YourWeek.tsx');
    // Each, and its weekday form while "Different time at weekends" is on (walkthrough, 31 Dec).
    for (const l of ['Start time (optional)', 'Cardio start time (optional)', 'Weekday start time (optional)'])
      expect(week, l).toContain(`'${l}'`);
    expect(week).toContain("'Weekday cardio start time (optional)'");
    // The weekend time is the one switch component's, for the gym, cardio and study (31 Dec): "Weekend <noun>".
    expect(src('views/setup/parts.tsx')).toMatch(/label=\{`Weekend \$\{noun\} \(optional\)`\}/);
    expect(src('views/setup/StudyStep.tsx')).toContain("'Study time (optional)'");
    expect(src('views/setup/StudyStep.tsx')).toContain("'Weekday study time (optional)'");
    expect(src('components/sheets/plan.tsx')).toContain('label="Start time (optional)"');
  });
});

describe('no Plan by question (31 Dec): each step asks its own time, and Your day comes with one', () => {
  const MON = '2026-12-28';
  const spanish = (o: Partial<F.SubjectDraft> = {}): F.SubjectDraft => ({
    ...F.subjectDraft(),
    name: 'Spanish',
    target: 'daily',
    mins: 90,
    preset: null,
    days: [1, 2, 3, 4],
    ...o,
  });
  const gymT = (d: string): string[] =>
    timeline(d)
      .filter((x) => x.k === 'block' && x.b.kind === 'gym')
      .map((x) => `${x.t}${'any' in x && x.any ? ' any' : ''}`);
  const studyT = (d: string): string[] =>
    timeline(d)
      .filter((x) => x.k === 'block' && x.b.kind === 'study')
      .map((x) => `${x.t}${'any' in x && x.any ? ' any' : ''}`);
  it('"What should Slancio plan?" asks nothing about times; a first run asks Your day first (set-up audit C2)', async () => {
    const { readFileSync } = await import('node:fs'),
      about = readFileSync(new URL('../../src/app/views/onboarding/about.tsx', import.meta.url), 'utf8');
    expect(about).not.toMatch(/How should it plan|planBy|PLAN_BY/);
    expect(firstRunProblem(run(), false)).toBeNull();
    loadDocs();
    F._resetFlowForTest();
    expect(await finishFirstRun(run(), false, deps)).toBe(true);
    expect(areaOn('planner')).toBe(true);
    expect(F.flowAreas()).toEqual(['planner', 'exercise', 'study']);
    expect(cfg().settings.setup).not.toHaveProperty('planBy');
    expect(cfg().settings.setup).not.toHaveProperty('planChosen');
  });
  it('every step asks its own time, optional, whatever else is chosen; the hints say blank is any time that day', async () => {
    await start();
    expect(F.studyTimeAsked({ subjects: [spanish()], gone: [] })).toBe(true);
    expect(F.cardioTimeOn(training({ cardio: 'yes', cardioActs: ['run'] }))).toBe(true);
    F.flowView();
    F.keepDraft('exercise', training());
    F.goPage('exercise', 'ex-lift-week');
    let h = text(await draw('exercise'));
    expect(h).toContain('Start time');
    expect(h).toContain(
      'Leave blank for any time that day. Study and cardio can’t be planned around a workout with no time.',
    );
    // A Start time set (Tom, 01:42: 21:00 set, the no-time line still under it): no line about no time.
    F.keepDraft('exercise', training({ gymTime: '21:00' }));
    h = text(await draw('exercise'));
    expect(h).toContain('21:00');
    expect(h).not.toContain('Leave blank');
    expect(h).not.toContain('with no time');
    F.keepDraft('study', { subjects: [spanish()], gone: [] });
    h = text(await draw('study'));
    expect(h).toContain('Study time (optional)');
    expect(h).toContain('Leave blank for any time that day.');
    F.keepDraft('study', { subjects: [spanish()], gone: [], time: '19:30' });
    h = text(await draw('study'));
    expect(h).not.toContain('Leave blank');
    expect(h).toContain(
      'Subjects go one after another, each moved after anything it clashes with, or before it if there’s no room after.',
    );
  });
  it('the partner’s week: gym at 18:00 brings Your day, study with no time stays any time that day', async () => {
    await start();
    expect(
      F.saveArea('exercise', training({ gymTime: '18:00', liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] })),
    ).toBeNull();
    // A time set: Your day on and in the flow (wake-up and bedtime asked), after Study.
    expect(areaOn('planner')).toBe(true);
    expect(needsSetup('planner')).toBe(true);
    expect(F.flowAreas()).toEqual(['planner', 'exercise', 'study']);
    // Your day is never dropped in set-up (set-up audit C2).
    expect(F.canDrop('planner')).toBe(false);
    expect(F.saveArea('study', { subjects: [spanish({ days: [2, 4] })], gone: [], time: '' })).toBeNull();
    expect(F.flowAt()).toBe('planner');
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '07:00', bed: '22:30', works: false })).toBeNull();
    expect(gymT(MON)).toEqual(['18:00']);
    expect(studyT(addD(MON, 1))).toEqual([' any']);
    const st = (cfg().schedule[2] ?? []).find((b) => b.kind === 'study');
    expect([st?.s, st?.m]).toEqual(['', 90]);
  });
  it('Your day can’t be dropped in set-up, with a gym time or without (set-up audit C2)', async () => {
    await start();
    expect(F.saveArea('exercise', training({ gymTime: '18:00' }))).toBeNull();
    expect(F.canDrop('planner')).toBe(false);
    expect(F.saveArea('exercise', training({ gymTime: '' }))).toBeNull();
    expect(F.canDrop('planner')).toBe(false);
  });
  it('no time anywhere: Your day stays off, and the workouts and study are any time that day', async () => {
    await start();
    expect(F.saveArea('exercise', training({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }))).toBeNull();
    expect(F.saveArea('study', { subjects: [spanish({ days: [2, 4] })], gone: [], time: '' })).toBeNull();
    expect(areaOn('planner')).toBe(false);
    expect(F.inFlow()).toBe(false);
    expect(gymT(MON)).toEqual([' any']);
    expect(studyT(addD(MON, 1))).toEqual([' any']);
  });
  it('a study time, a set session’s time or a cardio start time brings Your day too', async () => {
    await start();
    expect(F.saveArea('study', { subjects: [spanish()], gone: [], time: '19:30' })).toBeNull();
    expect(areaOn('planner')).toBe(true);
    await start();
    const ride = { id: 'c1', day: 6, act: 'cycle' as const, type: 'tempo' as const, keep: true as const, at: '10:00' };
    expect(F.saveArea('exercise', training({ cardioSet: 'yes', cardioList: [ride] }))).toBeNull();
    expect(areaOn('planner')).toBe(true);
    await start();
    expect(
      F.saveArea(
        'exercise',
        training({
          cardio: 'yes',
          cardioActs: ['run'],
          cardioPer: 2,
          cardioMins: 30,
          cardioExp: { run: runExp('20') },
          cardioTime: '07:00',
        }),
      ),
    ).toBeNull();
    expect(areaOn('planner')).toBe(true);
  });
  it('a time is never taken off when read: Your day off, a workout at 18:30 is at 18:30 on Today, in reminders and the calendar', async () => {
    await start();
    expect(F.saveArea('exercise', training({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }))).toBeNull();
    expect(F.saveArea('study', { subjects: [spanish({ days: [2, 4] })], gone: [], time: '' })).toBeNull();
    const A = await import('../../src/app/lib/actions.ts');
    expect(A.addWorkoutDay({ weekday: 2, s: '18:30' }, null)).toBe(true);
    expect(areaOn('planner')).toBe(false);
    const tue = addD(MON, 1);
    expect(gymT(tue)).toEqual(['18:30']);
    expect(planSchedule(MON)).toContainEqual([`${tue}T18:30`, 'w']);
    const { buildIcs } = await import('../../src/app/lib/ics.ts'),
      ics = buildIcs(cfg(), MON, '2027-01-31', new Date('2026-12-26T12:00:00Z'));
    expect(ics).toMatch(/DTSTART:\d{8}T183000/);
    expect(ics).toContain('SUMMARY:Gym');
    // Study with no time has nothing to put in a calendar.
    expect(ics).not.toContain('SUMMARY:Spanish');
  });
  it('reminders are never cut to the end of the day: the schedule sent has no end-of-day flag', async () => {
    await start();
    const N = await import('../../src/app/lib/notify.ts');
    expect(Object.keys(N.scheduleBody())).toEqual(['items']);
    expect('sentNow' in N).toBe(false);
    const areas = await import('../../src/app/lib/areas.ts');
    for (const k of ['timesMode', 'endOfDayOnly', 'planByOf']) expect(k in areas, k).toBe(false);
  });
  it('a stored planBy or planChosen is dropped when cleaned (beta: nothing kept for old plans)', async () => {
    const { cleanSetup } = await import('../../src/shared/model/validate.ts'),
      { defaultCfg } = await import('../../src/shared/model/defaults.ts'),
      got = cleanSetup({ todo: [], planner: false, planBy: 'days', planChosen: 'days' });
    expect(got).not.toHaveProperty('planBy');
    expect(got).not.toHaveProperty('planChosen');
    expect(defaultCfg().settings.setup).not.toHaveProperty('planBy');
  });
  it('Your first week: no Plan by row; the Times row whenever something can be timed', async () => {
    await start();
    expect(F.saveArea('exercise', training())).toBeNull();
    expect(F.saveArea('study', { subjects: [spanish()], gone: [], time: '' })).toBeNull();
    const h = text(await draw('last'));
    expect(h).not.toContain('Plan by');
    expect(h).not.toMatch(/Just the days|Days and times/);
    expect(h).toMatch(/Times Not set Add/);
  });
  it('Settings › Your day is a plain switch: off keeps the gym time on the week', async () => {
    await start(true);
    expect(
      F.saveArea('exercise', training({ gymTime: '18:00', liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] })),
    ).toBeNull();
    expect(gymT(MON)).toEqual(['18:00']);
    const A = await import('../../src/app/lib/actions.ts');
    A.setArea('planner', false);
    expect(areaOn('planner')).toBe(false);
    expect(gymT(MON)).toEqual(['18:00']);
    expect(planSchedule(MON)).toContainEqual([`${MON}T18:00`, 'w']);
  });
  it('Add a workout day starts with no time; added so, the workout is any time that day', async () => {
    await start();
    expect(F.saveArea('exercise', training({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }))).toBeNull();
    const { createElement } = await import('react'),
      { renderToStaticMarkup } = await import('react-dom/server'),
      { AddWorkoutDaySheet } = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/sheets/plan.tsx', import.meta.url))
      )) as { AddWorkoutDaySheet: FunctionComponent },
      h = text(renderToStaticMarkup(createElement(AddWorkoutDaySheet)));
    expect(h).toMatch(/Start time \(optional\) Not set/);
    expect(h).not.toContain('18:00');
    const A = await import('../../src/app/lib/actions.ts');
    expect(A.addWorkoutDay({ weekday: 2, s: '', untimed: true }, null)).toBe(true);
    expect(gymT(addD(MON, 1))).toEqual([' any']);
  });
});

describe('Your day, brought on by a time set', () => {
  it('on and still to set up, with no wake-up or bedtime made up (point 4, 30 Dec); answered, still no work', async () => {
    await start();
    expect(
      F.saveArea('study', {
        subjects: [{ ...F.subjectDraft(), name: 'Spanish', target: 'daily', mins: 60, days: [2] }],
        gone: [],
        time: '19:00',
      }),
    ).toBeNull();
    expect(areaOn('planner')).toBe(true);
    expect(needsSetup('planner')).toBe(true);
    expect(labels(1)).toEqual([]);
    expect(labels(6)).toEqual([]);
    expect(F.flowAreas()).toContain('planner');
    // Answered: its own times, and still no work assumed.
    expect(F.saveArea('planner', { ...F.weekDraft(), wake: '06:15', bed: '23:10', works: false })).toBeNull();
    expect(needsSetup('planner')).toBe(false);
    expect(labels(1)).toEqual(['Wake up 06:15', 'Go to bed 23:10']);
    expect(
      Object.values(cfg().schedule)
        .flat()
        .filter((b) => b.label === 'Work'),
    ).toEqual([]);
  });
});

describe('Your training week: the Start time', () => {
  const gaps = (d: F.ExDraft) => F.exGaps('ex-lift-week', d);
  it('the start time is asked, optional (point 3b, 30 Dec), with Your day on or off', async () => {
    await start(true);
    expect(gaps(training())).toEqual([]);
    expect(gaps(training({ gymTime: '18:00' }))).toEqual([]);
    await start();
    expect(gaps(training())).toEqual([]);
  });
  it('saved with a workout time: each gym day has its workout at that time', async () => {
    await start(true);
    expect(F.saveArea('exercise', training({ gymTime: '18:00' }))).toBeNull();
    const days = exerciseOf(cfg()).plan?.split?.weekdays ?? [];
    expect(days.length).toBe(3);
    for (const d of days) expect((cfg().schedule[d] ?? []).find((b) => b.kind === 'gym')?.s).toBe('18:00');
    // Still no work assumed (owner, 26 Dec): the time adds none.
    expect(
      Object.values(cfg().schedule)
        .flat()
        .filter((b) => b.label === 'Work'),
    ).toEqual([]);
  });
  it('a new workout length later: the time held for the gym follows it, at the same start (final review S6)', async () => {
    await start(true);
    expect(F.saveArea('exercise', training({ gymTime: '18:00', liftMins: 75 }))).toBeNull();
    const mins = (): number[] =>
        (exerciseOf(cfg()).plan?.split?.weekdays ?? []).map((d) => {
          const g = (cfg().schedule[d] ?? []).find((b) => b.kind === 'gym');
          if (!g?.s || !g.e) return 0;
          const m = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
          return m(g.e) - m(g.s);
        }),
      starts = (): string[] =>
        (exerciseOf(cfg()).plan?.split?.weekdays ?? []).map(
          (d) => (cfg().schedule[d] ?? []).find((b) => b.kind === 'gym')?.s ?? '',
        );
    const long = mins();
    expect(long.length).toBe(3);
    F.finishFlow();
    expect(F.saveArea('exercise', training({ gymTime: '18:00', liftMins: 30 }))).toBeNull();
    const short = mins();
    expect(starts()).toEqual(['18:00', '18:00', '18:00']);
    expect(Math.max(...short)).toBeLessThan(Math.min(...long));
    expect(short).toEqual(short.map(() => 45));
  });
  it('a new length with the same gym time changes only each gym block’s end: other days’ own times stay (L1 review M2)', async () => {
    await start(true);
    expect(
      F.saveArea(
        'exercise',
        training({ gymTime: '18:00', liftMins: 75, liftAvail: [1, 3, 6], cardioAvail: [1, 3, 6] }),
      ),
    ).toBeNull();
    expect(exerciseOf(cfg()).plan?.split?.weekdays).toContain(6);
    // Saturday made the person's own: the gym in the morning, a later wake-up.
    const sat = cfg().schedule[6] ?? [];
    for (const b of sat) {
      if (b.kind === 'gym') Object.assign(b, { s: '10:00', e: '11:00' });
      if (b.kind === 'note' && b.label === 'Wake up') b.s = '08:30';
    }
    const before = structuredClone(cfg().schedule);
    F.finishFlow();
    // Exercise opens again with Saturday's own time as the weekends' (point 3, 30 Dec).
    expect(
      F.saveArea(
        'exercise',
        training({
          gymTime: '18:00',
          gymTimeWeekend: '10:00',
          liftMins: 30,
          liftAvail: [1, 3, 6],
          cardioAvail: [1, 3, 6],
        }),
      ),
    ).toBeNull();
    const after = cfg().schedule,
      gym = (d: number) => (after[d] ?? []).find((b) => b.kind === 'gym');
    expect([gym(6)?.s, gym(6)?.e]).toEqual(['10:00', '10:45']);
    expect((after[6] ?? []).find((b) => b.label === 'Wake up')?.s).toBe('08:30');
    for (const d of [1, 3]) expect([gym(d)?.s, gym(d)?.e]).toEqual(['18:00', '18:45']);
    // Everything else as it was: only the gym blocks' ends moved.
    const ends = (sch: typeof after) =>
      Object.fromEntries(
        Object.entries(sch).map(([d, bs]) => [d, bs.map((b) => (b.kind === 'gym' ? { ...b, e: '' } : b))]),
      );
    expect(ends(after)).toEqual(ends(before));
  });
  it('an Exercise save that leaves the length as it is leaves every gym block alone (L1 re-review must-fix)', async () => {
    await start(true);
    const d = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
      training({
        gymTime: '18:00',
        liftMins: 75,
        liftAvail: [1, 3, 6],
        cardioAvail: [1, 3, 6],
        cardio: 'yes',
        cardioActs: ['run'],
        cardioPer: 1,
        cardioMins: 30,
        cardioLong: 0,
        cardioExp: { run: runExp('20') },
        ...o,
      });
    expect(F.saveArea('exercise', d({ cardioTime: '07:00' }))).toBeNull();
    for (const b of cfg().schedule[6] ?? []) if (b.kind === 'gym') Object.assign(b, { s: '10:00', e: '11:00' });
    const gyms = () =>
      Object.fromEntries(
        Object.entries(cfg().schedule).map(([k, bs]) => [k, bs.filter((b) => b.kind === 'gym').map((b) => [b.s, b.e])]),
      );
    const before = gyms();
    F.finishFlow();
    // Only the Cardio start time changes (Exercise opens again with Saturday's own time as the weekends', point 3).
    expect(F.saveArea('exercise', d({ cardioTime: '07:30', gymTimeWeekend: '10:00' }))).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio?.at).toBe('07:30');
    expect(gyms()).toEqual(before);
    expect((cfg().schedule[6] ?? []).find((b) => b.kind === 'gym')?.e).toBe('11:00');
  });
  it('the split line: the split the sessions use, and a pick from the others sticks while the sessions offer it', async () => {
    await start();
    const d = training(),
      q = F.fillExercise(d),
      choices = F.splitChoices(q);
    expect(F.quickSplit(d)).toEqual({
      key: q.split,
      name: SPLITS[q.split as keyof typeof SPLITS].name,
      days: q.gymDays,
    });
    const other = choices.find((k) => k !== q.split);
    if (!other) throw new Error('no other split for 3 days');
    const picked = F.pickQuickSplit(d, other);
    expect(picked.splitPick).toBe(other);
    expect(F.fillExercise(picked).split).toBe(other);
    // Other days, the same sessions: the pick stays.
    expect(F.fillExercise({ ...picked, liftAvail: [1, 3, 6], cardioAvail: [1, 3, 6] }).split).toBe(other);
    // Fewer sessions than the pick has: the suggestion for them.
    expect(F.fillExercise({ ...picked, lifts: 2 }).split).toBe(F.fillExercise({ ...d, lifts: 2 }).split);
    // Picking the suggestion again is no pick.
    expect(F.pickQuickSplit(picked, q.split as Parameters<typeof F.pickQuickSplit>[1]).splitPick).toBeNull();
  });
  it('a split picked with Change survives a reload before Next, and once saved a reload and Back (re-review S3)', async () => {
    await start();
    const d = training(),
      sug = F.fillExercise(d).split,
      other = F.splitChoices(F.fillExercise(d)).find((k) => k !== sug);
    if (!other) throw new Error('no other split for 3 days');
    F.keepDraft('exercise', F.pickQuickSplit(d, other));
    F._resetFlowForTest();
    F.startQuick();
    const kept = F.draftOf('exercise');
    expect(kept.splitPick).toBe(other);
    expect(F.fillExercise(kept).split).toBe(other);
    expect(F.saveArea('exercise', kept)).toBeNull();
    expect(exerciseOf(cfg()).plan?.split?.id).toBe(other);
    F._resetFlowForTest();
    F.startQuick();
    const back = F.draftOf('exercise');
    expect(back.splitPick).toBe(other);
    expect(F.fillExercise({ ...back, liftAvail: [1, 3, 6], cardioAvail: [1, 3, 6] }).split).toBe(other);
  });
  it('a split saved with no pick kept: after a reload, other sessions suggest again (review must-fix 1)', async () => {
    await start();
    const d = training(),
      sug = F.fillExercise(d).split,
      other = F.splitChoices(F.fillExercise(d)).find((k) => k !== sug);
    if (!other) throw new Error('no other split for 3 days');
    expect(F.saveArea('exercise', F.pickQuickSplit(d, other))).toBeNull();
    (await import('../../src/app/lib/changes/plan.ts')).setSplitPick('');
    F._resetFlowForTest();
    F.startQuick();
    const back = F.draftOf('exercise');
    expect(back.split).toBe(other);
    expect(back.splitPick ?? null).toBeNull();
    // Nothing changed: the line names the split saved; other days keep it (days don't choose the split).
    expect(F.fillExercise(back).split).toBe(other);
    expect(F.fillExercise({ ...back, liftAvail: [2, 4, 6], cardioAvail: [2, 4, 6] }).split).toBe(other);
    // Another experience: the suggestion for it.
    expect(F.fillExercise({ ...back, level: 'experienced' }).split).toBe(
      F.fillExercise({ ...d, level: 'experienced' }).split,
    );
  });
});

describe('study time', () => {
  const spanish = (o: Partial<F.SubjectDraft> = {}): F.SubjectDraft => ({
    ...F.subjectDraft(),
    name: 'Spanish',
    target: 'daily',
    mins: 90,
    preset: null,
    days: [1, 2, 3, 4],
    ...o,
  });
  it('asked (optional) when a subject has study days, with Your day on or off; never for a weekly target', async () => {
    await start(true);
    expect(F.studyTimeAsked({ subjects: [spanish()], gone: [] })).toBe(true);
    expect(F.studyGaps({ subjects: [spanish()], gone: [] })).toEqual([]);
    expect(F.studyTimeAsked({ subjects: [spanish({ target: 'weekly', days: [] })], gone: [] })).toBe(false);
    await start();
    expect(F.studyTimeAsked({ subjects: [spanish()], gone: [] })).toBe(true);
  });
  it('each study day at the time; on a gym day study starts when the workout ends, never over it', async () => {
    await start(true);
    expect(F.saveArea('exercise', training({ gymTime: '19:00' }))).toBeNull();
    const gymDays = exerciseOf(cfg()).plan?.split?.weekdays ?? [],
      gymEnd = (cfg().schedule[gymDays[0] ?? 1] ?? []).find((b) => b.kind === 'gym')?.e;
    expect(gymEnd).toBeTruthy();
    expect(F.saveArea('study', { subjects: [spanish()], gone: [], time: '19:30' })).toBeNull();
    for (const d of [1, 2, 3, 4]) {
      const st = (cfg().schedule[d] ?? []).find((b) => b.kind === 'study');
      expect(st?.s, `day ${d}`).toBe(gymDays.includes(d) ? gymEnd : '19:30');
      expect(st?.e, `day ${d}`).toBe(gymDays.includes(d) ? addMins(gymEnd ?? '', 90) : '21:00');
    }
  });
  // Changed later from Your first week's Change: the full pages, from what was saved.
  const openEx = (): F.ExDraft => {
    F.openArea('exercise');
    return F.draftOf('exercise');
  };
  const studyOn = (d: number) => (cfg().schedule[d] ?? []).find((b) => b.kind === 'study');
  const gymOn = (d: number) => (cfg().schedule[d] ?? []).find((b) => b.kind === 'gym');
  const toM = (t: string): number => {
    const [h = 0, m = 0] = t.split(':').map(Number);
    return h * 60 + m;
  };
  const clear = (d: number): void => {
    const st = studyOn(d),
      g = gymOn(d);
    if (!st?.s || !g?.s) return;
    expect(toM(st.s) >= toM(g.e) || toM(st.e) <= toM(g.s), `day ${d}: study ${st.s}–${st.e}, gym ${g.s}–${g.e}`).toBe(
      true,
    );
  };
  it('the study time chosen is kept: the Times row and the field say it, even on a gym Monday (review S1)', async () => {
    await start(true);
    expect(F.saveArea('exercise', training({ gymTime: '18:00' }))).toBeNull();
    expect(F.saveArea('study', { subjects: [spanish()], gone: [], time: '18:30' })).toBeNull();
    expect(gymOn(1)?.s).toBe('18:00');
    expect(studyOn(1)?.s).not.toBe('18:30');
    expect(F.studyTimeNow()).toBe('18:30');
    expect(F.timesNow()).toContain('study 18:30');
    // After a reload the Study page opens with it.
    F._resetFlowForTest();
    expect(F.draftOf('study').time).toBe('18:30');
  });
  it('a later gym time moves study off the workout again (review must-fix 2)', async () => {
    await start(true);
    expect(F.saveArea('exercise', training({ gymTime: '18:00' }))).toBeNull();
    expect(F.saveArea('study', { subjects: [spanish()], gone: [], time: '18:30' })).toBeNull();
    expect(F.saveArea('exercise', { ...openEx(), gymTime: '19:00' })).toBeNull();
    expect(gymOn(1)?.s).toBe('19:00');
    for (const d of [1, 2, 3, 4]) clear(d);
    expect(studyOn(1)?.s).toBe(gymOn(1)?.e);
    // A day with no workout: at the time chosen.
    expect(studyOn(2)?.s).toBe('18:30');
  });
  it('other gym days: the new ones have study after the workout, the old ones go back to the time chosen', async () => {
    await start(true);
    expect(F.saveArea('exercise', training({ gymTime: '18:00' }))).toBeNull();
    expect(
      F.saveArea('study', { subjects: [spanish({ days: [1, 2, 3, 4, 5, 6] })], gone: [], time: '18:00' }),
    ).toBeNull();
    expect(F.saveArea('exercise', swapped(openEx(), [2, 4, 6]))).toBeNull();
    const days = exerciseOf(cfg()).plan?.split?.weekdays ?? [];
    expect([...days].sort()).toEqual([2, 4, 6]);
    for (const d of [1, 2, 3, 4, 5, 6]) clear(d);
    for (const d of [2, 4, 6]) expect(studyOn(d)?.s, `day ${d}`).toBe(gymOn(d)?.e);
    for (const d of [1, 3, 5]) expect(studyOn(d)?.s, `day ${d}`).toBe('18:00');
  });
  // Re-review M1 and S2: every change to the week's workouts re-places set-up's study, and only set-up's.
  const weekdays = async (time = '18:30') => {
    await start(true);
    expect(F.saveArea('exercise', training({ gymTime: '18:00' }))).toBeNull();
    expect(F.saveArea('study', { subjects: [spanish({ days: [1, 2, 3, 4, 5] })], gone: [], time })).toBeNull();
    return import('../../src/app/lib/actions.ts');
  };
  it('a study day copied by hand is the person’s own: a later gym change keeps it as it is (re-review M1)', async () => {
    const A = await weekdays('19:30');
    expect(gymOn(1)?.s).toBe('18:00');
    expect(A.copyDays(1, [6])).toBe(true);
    const sat = studyOn(6);
    expect(sat?.s).toBe('19:30');
    expect(sat?.by).toBeUndefined();
    expect(F.saveArea('exercise', { ...openEx(), gymTime: '19:00' })).toBeNull();
    // Saturday's copy: still there, at its own time, though the copied gym block sits on it now.
    expect(studyOn(6)).toEqual(sat);
    // Set-up's own (Monday) moved off the workout.
    clear(1);
  });
  it('Add a workout day at the study time: study goes after it (re-review S2)', async () => {
    const A = await weekdays();
    expect(gymOn(2)).toBeUndefined();
    expect(A.addWorkoutDay({ weekday: 2, s: '18:30' }, null)).toBe(true);
    expect(gymOn(2)?.s).toBe('18:30');
    clear(2);
    expect(studyOn(2)?.s).toBe(gymOn(2)?.e);
  });
  it('one change, one Undo: the workout added and the study it moved go back together', async () => {
    await weekdays();
    const wp = await import('../../src/app/lib/weekplan.ts'),
      { commit } = await import('../../src/app/lib/changes/dated.ts'),
      { readDay } = await import('../../src/app/lib/docs.ts'),
      before = structuredClone(cfg().schedule),
      r = wp.addWorkoutDay(cfg(), { weekday: 2, s: '18:30' }, { today: '2026-12-26', dayOf: readDay });
    if (!r.ok) throw new Error(r.problem);
    // Stored as any change is: the plan's save places the study, and the change's Undo puts both back.
    const back = commit(r);
    clear(2);
    expect(studyOn(2)?.s).not.toBe('18:30');
    expect(back()).toBeUndefined();
    expect(cfg().schedule).toEqual(before);
  });
  it('a workout moved to another day every week, onto the study time: study goes after it', async () => {
    const A = await weekdays('18:00');
    const g = gymOn(1);
    if (!g) throw new Error('no Monday workout');
    expect(studyOn(2)?.s).toBe('18:00');
    const r = A.moveWorkout({ from: '2026-12-28', id: g.id, to: '2026-12-29', mode: 'every', today: '2026-12-26' });
    expect(r.ok).toBe(true);
    expect(gymOn(2)?.s).toBe('18:00');
    clear(2);
    // Monday has no workout now: study back at the time chosen.
    expect(studyOn(1)?.s).toBe('18:00');
  });
  it('a to-do added to a day leaves its study set-up’s, so a later gym change still moves it', async () => {
    const A = await weekdays();
    expect(
      A.addItem({ day: 1, label: 'Call the bank', s: '12:00', e: '12:30', kind: 'routine', mins: null, weekly: true }),
    ).toBe(true);
    expect(studyOn(1)?.by).toBe('setup');
    expect(F.saveArea('exercise', { ...openEx(), gymTime: '19:00' })).toBeNull();
    clear(1);
    expect(studyOn(1)?.s).toBe(gymOn(1)?.e);
  });
  it('a study block edited or moved by hand is the person’s own (no longer set-up’s)', async () => {
    const A = await weekdays();
    const st = studyOn(2);
    if (!st) throw new Error('no study');
    expect(A.saveBlock(2, st.id, { label: st.label, s: '07:00', e: '08:30', kind: 'study' })).toBe(true);
    expect(studyOn(2)?.by).toBeUndefined();
    expect(studyOn(2)?.p).toBe(st.p);
    // Moved to Saturday every week: the person's own there too, and a gym change leaves it be.
    const th = studyOn(4);
    if (!th) throw new Error('no Thursday study');
    expect(A.moveStudyBlock({ from: '2026-12-31', id: th.id, to: '2027-01-02' }, 'every')).toBe(true);
    const sat = studyOn(6);
    expect(sat?.by).toBeUndefined();
    expect(sat?.p).toBe(th.p);
  });
  it('gym days changed later on Train: study comes off the new days too', async () => {
    await start(true);
    expect(F.saveArea('exercise', training({ gymTime: '18:00' }))).toBeNull();
    expect(
      F.saveArea('study', { subjects: [spanish({ days: [1, 2, 3, 4, 5, 6] })], gone: [], time: '18:00' }),
    ).toBeNull();
    const { setGymDays } = await import('../../src/app/lib/changes/exercise.ts');
    expect(setGymDays([2, 4, 6]).ok).toBe(true);
    for (const d of [1, 2, 3, 4, 5, 6]) clear(d);
    for (const d of [1, 3, 5]) expect(studyOn(d)?.s, `day ${d}`).toBe('18:00');
  });
  it('never past bed: before the workout when it can’t fit after; neither: no time that day, and Your first week says so', async () => {
    await start(true);
    expect(F.saveArea('exercise', training({ gymTime: '21:30' }))).toBeNull();
    const g = gymOn(1);
    expect(g?.s).toBe('21:30');
    // Bed 22:30: an hour after a 21:30 workout won't fit, so it ends when the workout starts.
    expect(F.saveArea('study', { subjects: [spanish({ mins: 60 })], gone: [], time: '21:30' })).toBeNull();
    expect(studyOn(1)?.e).toBe('21:30');
    expect(studyOn(1)?.s).toBe('20:30');
    expect(F.studyUnplaced()).toEqual([]);
    // Ten hours at 12:30, on a 12:00 workout: neither before it (wake 07:00) nor after it (bed 22:30), so no time on the
    // gym days, none made up, and it is said; the other days have the time chosen.
    expect(F.saveArea('exercise', { ...openEx(), gymTime: '12:00' })).toBeNull();
    expect(
      F.saveArea('study', {
        ...F.draftOf('study'),
        subjects: [{ ...F.draftOf('study').subjects[0], mins: 600 }] as F.SubjectDraft[],
        time: '12:30',
      }),
    ).toBeNull();
    const gd = exerciseOf(cfg()).plan?.split?.weekdays ?? [];
    for (const d of [1, 2, 3, 4]) {
      const st = studyOn(d);
      if (gd.includes(d)) expect([st?.s, st?.e, st?.m], `day ${d}`).toEqual(['', '', 600]);
      else expect([st?.s, st?.e], `day ${d}`).toEqual(['12:30', '22:30']);
      if (st?.s) expect(toM(st.e) - toM(st.s)).toBeGreaterThan(0);
    }
    expect(F.studyUnplaced()).toEqual([1, 2, 3, 4].filter((d) => gd.includes(d)));
  });
  it('a timed set session counts as a workout; two in a day: study after the last (review S2)', async () => {
    await start(true);
    const ride = {
        id: 'c1',
        day: 6,
        act: 'cycle' as const,
        type: 'tempo' as const,
        keep: true as const,
        at: '10:00',
        mins: 60,
      },
      football = {
        id: 'e1',
        act: 'other' as const,
        name: 'Football',
        type: 'tempo' as const,
        // On the ride's day: never weights on a set session's day (review, 27 Dec), so the two timed ones share it.
        days: [6],
        mins: 60,
        at: '19:00',
      };
    expect(
      F.saveArea(
        'exercise',
        training({
          gymTime: '18:00',
          liftAvail: [1, 3, 5, 6],
          cardioAvail: [1, 3, 5, 6],
          cardioSet: 'yes',
          cardioList: [ride],
          cardioExtra: [football],
        }),
      ),
    ).toBeNull();
    expect(gymOn(1)?.s).toBe('18:00');
    expect(F.saveArea('study', { subjects: [spanish({ days: [1, 6] })], gone: [], time: '10:00' })).toBeNull();
    expect(studyOn(6)?.s).toBe('11:00');
    expect(F.saveArea('study', { ...F.draftOf('study'), time: '18:30' })).toBeNull();
    // The ride at 10:00, then football 19:00–20:00: after the last.
    expect(studyOn(6)?.s).toBe('20:00');
  });
  it('no study time: study blocks hold the minutes and no time', async () => {
    await start();
    expect(F.saveArea('study', { subjects: [spanish()], gone: [] })).toBeNull();
    const st = (cfg().schedule[1] ?? []).find((b) => b.kind === 'study');
    expect(st?.s).toBe('');
    expect(st?.m).toBe(90);
  });
});

describe('the Times row on Your first week', () => {
  it('the gym time, the study time and each set session’s; empty until one is set', async () => {
    await start(true);
    expect(F.timesNow()).toBe('');
    const ride = { id: 'c1', day: 6, act: 'cycle' as const, type: 'tempo' as const, keep: true as const, at: '10:00' };
    expect(F.saveArea('exercise', training({ gymTime: '18:00', cardioSet: 'yes', cardioList: [ride] }))).toBeNull();
    expect(
      F.saveArea('study', {
        subjects: [{ ...F.subjectDraft(), name: 'Spanish', target: 'daily', mins: 60, days: [2, 4] }],
        gone: [],
        time: '19:30',
      }),
    ).toBeNull();
    expect(F.timesNow()).toMatch(/^Gym 18:00 · study 19:30 · [a-z ]+ Sat 10:00$/);
  });
});

describe('the Times row: the cardio’s time too (Tom’s review, 28 Dec)', () => {
  it('runs with no time of their own: any time that day, so the row says only the gym’s (point 7, 30 Dec)', async () => {
    await start(true);
    expect(
      F.saveArea(
        'exercise',
        training({
          gymTime: '21:00',
          liftAvail: [0, 1, 2, 3, 4, 5, 6],
          cardioAvail: [0, 1, 2, 3, 4, 5, 6],
          cardio: 'yes',
          cardioActs: ['run'],
          cardioPer: 2,
          cardioMins: 30,
          cardioLong: 0,
          cardioExp: { run: runExp('20') },
        }),
      ),
    ).toBeNull();
    expect(F.timesNow()).toBe('Gym 21:00');
  });
});

describe('the Times row opens where the times are', () => {
  const DAY = '2026-12-26';
  /** A cardio plan put in place as Exercise saves it. */
  const putCardio = (p: CardioPlan): void => {
    const r = saveCardio(cfg(), p, DAY);
    if (!r.ok) throw new Error(r.problem);
    putPlan(r.cfg);
  };
  const sub = (o: Partial<F.SubjectDraft> = {}): F.SubjectDraft => ({
    ...F.subjectDraft(),
    name: 'Spanish',
    target: 'daily',
    mins: 60,
    days: [2, 4],
    ...o,
  });
  it('gym and study: both, so it asks which; weekly study is placed on its days too (set-up audit C12)', async () => {
    await start(true);
    expect(F.saveArea('exercise', training({ gymTime: '18:00' }))).toBeNull();
    expect(F.saveArea('study', { subjects: [sub()], gone: [], time: '' })).toBeNull();
    expect(F.timesTargets()).toEqual(['exercise', 'study']);
    expect(
      F.saveArea('study', { ...F.draftOf('study'), subjects: [sub({ target: 'weekly', days: [2, 4], mins: 300 })] }),
    ).toBeNull();
    expect(F.timesTargets()).toEqual(['exercise', 'study']);
    // Study alone, weekly on its days: it can be timed, so the Times row is there.
    await start(true);
    F.dropArea('exercise');
    expect(
      F.saveArea('study', { subjects: [sub({ target: 'weekly', days: [2, 4], mins: 300 })], gone: [] }),
    ).toBeNull();
    expect(F.timesTargets()).toEqual(['study']);
  });
  it('planned cardio is a Times target of its own: the sheet opens whenever there are two (29 Dec)', async () => {
    const run: Partial<F.ExDraft> = { cardio: 'yes', cardioActs: ['run'], cardioPer: 2, cardioMins: 30, cardioLong: 0 };
    // Weights and cardio, no timed study (the usual "both"): the gym's time and the cardio's, so the sheet asks which.
    await start(true);
    expect(
      F.saveArea(
        'exercise',
        training({
          liftAvail: [1, 2, 3, 4, 5, 6, 0],
          cardioAvail: [1, 2, 3, 4, 5, 6, 0],
          gymTime: '18:00',
          cardioExp: { run: runExp('20') },
          ...run,
        }),
      ),
    ).toBeNull();
    expect(F.timesTargets()).toEqual(['exercise', 'cardio']);
    // No Cardio start time: any time that day, so no time is said (point 7, 30 Dec).
    expect(F.cardioTimes()).toBe('');
    expect(F.cardioTimesNow()).toBe('');
    // A 10k goal (from "Training for an event?"): its runs take the Cardio start time, so it can still be changed.
    const cur = exerciseOf(cfg()).plan?.cardio;
    if (!cur) throw new Error('no cardio plan');
    const goal = { dist: '10k' as const, date: addD(DAY, 47), days: [2, 4, 6], longDay: 6, from: 50, start: DAY };
    putCardio({ ...cur, at: '07:30', own: true, fixed: [], goal });
    expect(F.cardioTimes()).toBe('07:30');
    expect(F.timesTargets()).toEqual(['exercise', 'cardio']);
    // Cardio only, nothing else timed: the one target, the Cardio page.
    await start(true);
    expect(
      F.saveArea('exercise', {
        ...F.exDraft(),
        cardioSet: 'no' as const,
        liftAvail: [1, 3, 5],
        cardioAvail: [1, 3, 5],
        cardioExp: { run: runExp('20') },
        cardioGoal: { ...F.NO_GOAL_DRAFT, aim: 'fitness' },
        ...run,
      }),
    ).toBeNull();
    expect(F.timesTargets()).toEqual(['cardio']);
    // Cardio only with a set session at its own time (on Set sessions): both, so both pages can be reached (S2), and
    // the Sessions row names it.
    await start(true);
    const ride = { id: 'c1', day: 6, act: 'cycle' as const, type: 'tempo' as const, keep: true as const, at: '10:00' };
    expect(
      F.saveArea('exercise', {
        ...F.exDraft(),
        liftAvail: [1, 3, 5, 6],
        cardioAvail: [1, 3, 5, 6],
        cardioExp: { run: runExp('20') },
        cardioGoal: { ...F.NO_GOAL_DRAFT, aim: 'fitness' },
        ...run,
        cardioSet: 'yes',
        cardioList: [ride],
      }),
    ).toBeNull();
    expect(F.timesTargets()).toEqual(['exercise', 'cardio']);
    expect(F.setTimesNow()).toEqual([expect.stringMatching(/ Sat 10:00$/)]);
    // A timed walk is a set time too, named with its days.
    const own = exerciseOf(cfg()).plan?.cardio;
    if (!own) throw new Error('no cardio plan');
    putCardio({ ...own, extra: [{ id: 'e1', act: 'walk', type: 'easy', days: [4, 2], at: '07:00' }] });
    expect(F.setTimesNow()).toEqual([expect.stringMatching(/ Sat 10:00$/), 'walk Tue, Thu 07:00']);
    // Cardio with timed study: the Cardio page and Study, and no Sessions row (nothing else to time, S1).
    await start(true);
    expect(
      F.saveArea('exercise', {
        ...F.exDraft(),
        cardioSet: 'no' as const,
        liftAvail: [1, 3, 5],
        cardioAvail: [1, 3, 5],
        cardioExp: { run: runExp('20') },
        cardioGoal: { ...F.NO_GOAL_DRAFT, aim: 'fitness' },
        ...run,
      }),
    ).toBeNull();
    expect(F.saveArea('study', { subjects: [sub()], gone: [], time: '19:30' })).toBeNull();
    expect(F.timesTargets()).toEqual(['cardio', 'study']);
    // Set sessions only, one a class at no time of its own: the Planner's time for it isn't the Cardio start time's,
    // so no Cardio target (the Cardio page has no start time for it), only the sessions'.
    await start(true);
    putCardio({
      ...defaultCardio(DAY),
      own: true,
      acts: [],
      fixed: [{ id: 'c1', day: 2, act: 'class', type: 'easy', mins: 45 }],
    });
    expect(exerciseOf(cfg()).plan?.cardio?.fixed).toHaveLength(1);
    expect(F.cardioTimes()).toBe('');
    expect(F.timesTargets()).toEqual(['exercise']);
    // Names keep their capitals but for a plain first word ("walk", "spin class"); an Other's name is as typed.
    putCardio({
      ...defaultCardio(DAY),
      own: true,
      acts: [],
      fixed: [
        { id: 'c1', day: 2, act: 'class', cls: 'hiit', type: 'easy', mins: 45, at: '18:00' },
        { id: 'c2', day: 4, act: 'class', cls: 'spin', type: 'easy', mins: 45, at: '18:00' },
      ],
      extra: [{ id: 'e1', act: 'other', name: 'BJJ', type: 'easy', days: [6], at: '10:00' }],
    });
    expect(F.setTimesNow()).toEqual(['HIIT class Tue 18:00', 'spin class Thu 18:00', 'BJJ Sat 10:00']);
    // The Times row starts with a capital.
    expect(F.timesNow()).toBe('HIIT class Tue 18:00 · spin class Thu 18:00 · BJJ Sat 10:00');
    // Your own week with a run at its own time, the Cardio start time's: said once, by its name (not as cardio too).
    putCardio({
      ...defaultCardio(DAY),
      at: '07:30',
      own: true,
      acts: ['run'],
      fixed: [{ id: 'c1', day: 2, act: 'run', type: 'tempo', mins: 40, at: '07:30' }],
    });
    expect(F.cardioTimes()).toBe('');
    // Kept as tempo, it is named by its activity, as Today names it (review W11).
    expect(F.timesNow()).toMatch(/^Run Tue 07:30$/);
    // Weight training with no planned cardio: no Cardio target.
    await start(true);
    expect(F.saveArea('exercise', training({ gymTime: '18:00' }))).toBeNull();
    expect(F.timesTargets()).toEqual(['exercise']);
    expect(F.setTimesNow()).toEqual([]);
    // Your day off: the Cardio start time can still be set, so Cardio is a target too.
    await start();
    expect(
      F.saveArea('exercise', {
        ...F.exDraft(),
        cardioSet: 'no' as const,
        liftAvail: [1, 3, 5],
        cardioAvail: [1, 3, 5],
        cardioExp: { run: runExp('20') },
        cardioGoal: { ...F.NO_GOAL_DRAFT, aim: 'fitness' },
        ...run,
      }),
    ).toBeNull();
    expect(F.timesTargets()).toContain('cardio');
  });
  it('study with no room on a day: Your first week says which days', async () => {
    await start(true);
    expect(F.saveArea('exercise', training({ gymTime: '12:00' }))).toBeNull();
    expect(F.saveArea('study', { subjects: [sub({ mins: 600, days: [1, 2] })], gone: [], time: '12:30' })).toBeNull();
    const gd = (exerciseOf(cfg()).plan?.split?.weekdays ?? []).filter((d) => [1, 2].includes(d));
    expect(F.studyUnplaced()).toEqual(gd);
    // Final walk N1: not planned those days, said subject by subject.
    expect(text(await draw('last'))).toContain(
      `Spanish isn’t planned on ${gd.map((d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ')}: no room that day.`,
    );
  });
});

describe('a time set from Your first week (as Plan by did)', () => {
  it('Your day on and its page opened to ask (point 4), Back to Your first week; off and a time again keeps its times', async () => {
    await start();
    expect(F.flowView()).toBe('exercise');
    expect(F.saveArea('exercise', training())).toBeNull();
    expect(
      F.saveArea('study', {
        subjects: [{ ...F.subjectDraft(), name: 'Spanish', target: 'daily', mins: 60, days: [2] }],
        gone: [],
        time: '',
      }),
    ).toBeNull();
    expect(F.flowView()).toBe('last');
    expect(areaOn('planner')).toBe(false);
    // The Times row opens Exercise; a Start time saved there brings Your day, and its page opens.
    F.openArea('exercise', 'ex-lift-week');
    expect(F.saveArea('exercise', training({ gymTime: '18:00' }))).toBeNull();
    expect(areaOn('planner')).toBe(true);
    expect(needsSetup('planner')).toBe(true);
    const sleep = (): string[] => labels(1).filter((x) => /^(Wake up|Go to bed)/.test(x));
    expect(sleep()).toEqual([]);
    expect(F.flowView()).toBe('planner');
    expect(F.backOf('planner', F.draftOf('planner'))).toEqual({ k: 'look' });
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '07:00', bed: '22:30', works: false })).toBeNull();
    expect(F.flowView()).toBe('last');
    expect(sleep()).toEqual(['Wake up 07:00', 'Go to bed 22:30']);
    // Off in Settings, then a time set again: the person's own times kept, not asked again nor added twice.
    const A = await import('../../src/app/lib/actions.ts');
    A.setArea('planner', false);
    F.openArea('study');
    expect(F.saveArea('study', { ...F.draftOf('study'), time: '19:00' })).toBeNull();
    expect(areaOn('planner')).toBe(true);
    expect(needsSetup('planner')).toBe(false);
    expect(F.flowView()).toBe('last');
    expect(sleep()).toEqual(['Wake up 07:00', 'Go to bed 22:30']);
    // The gym time reached the week once Your day was answered.
    expect(labels(1).some((x) => / 18:00–/.test(x))).toBe(true);
  });
});

describe('Your day off keeps every planned time, and reminds at it', () => {
  it('Today, the hero and reminders keep the gym, study and session times with Your day off in Settings', async () => {
    await start(true);
    const ride = { id: 'c1', day: 6, act: 'cycle' as const, type: 'tempo' as const, keep: true as const, at: '10:00' };
    expect(F.saveArea('exercise', training({ gymTime: '18:00', cardioSet: 'yes', cardioList: [ride] }))).toBeNull();
    expect(
      F.saveArea('study', {
        subjects: [{ ...F.subjectDraft(), name: 'Spanish', target: 'daily', mins: 60, days: [0, 1, 2, 3, 4, 5, 6] }],
        gone: [],
        time: '06:30',
      }),
    ).toBeNull();
    const gymDay = (exerciseOf(cfg()).plan?.split?.weekdays ?? [])[0] ?? 1,
      on = (dow: number): string => {
        let d = '2026-12-28';
        while (new Date(`${d}T12:00:00Z`).getUTCDay() !== dow)
          d = new Date(new Date(`${d}T12:00:00Z`).getTime() + 864e5).toISOString().slice(0, 10);
        return d;
      },
      times = (d: string): string[] =>
        timeline(d)
          .filter((x) => x.k === 'cardio' || (x.k === 'block' && ['gym', 'study'].includes(x.b.kind)))
          .map((x) => x.t),
      shown = (d: string) =>
        timeline(d)
          .filter((x): x is Extract<typeof x, { k: 'block' }> => x.k === 'block' && ['gym', 'study'].includes(x.b.kind))
          .map((x) => `${x.b.s}${x.b.e}`)
          .join(''),
      planned = () => planSchedule('2026-12-28').filter(([, k]) => k === 'w' || k === 'y');
    expect(times(on(gymDay))).toContain('18:00');
    expect(times(on(6))).toContain('10:00');
    expect(planned().length).toBeGreaterThan(0);
    const A = await import('../../src/app/lib/actions.ts');
    A.setArea('planner', false);
    expect(times(on(gymDay))).toContain('18:00');
    expect(times(on(6))).toContain('10:00');
    expect(shown(on(gymDay))).not.toBe('');
    expect(planned().length).toBeGreaterThan(0);
    expect(nowItem(on(gymDay), '05:00')).not.toBeNull();
  });
});

describe('Add to Calendar (review must-fix 3)', () => {
  it('gym and study at their times with a reminder, Your day on or off', async () => {
    await start(true);
    expect(F.saveArea('exercise', training({ gymTime: '18:00' }))).toBeNull();
    expect(
      F.saveArea('study', {
        subjects: [{ ...F.subjectDraft(), name: 'Spanish', target: 'daily', mins: 60, days: [2, 4] }],
        gone: [],
        time: '06:30',
      }),
    ).toBeNull();
    const { buildIcs } = await import('../../src/app/lib/ics.ts'),
      ics = (): string => buildIcs(cfg(), '2026-12-28', '2027-01-31', new Date('2026-12-26T12:00:00Z'));
    expect(ics()).toMatch(/DTSTART:\d{8}T180000/);
    expect(ics()).toContain('SUMMARY:Spanish');
    expect(ics()).toContain('TRIGGER:-PT10M');
    const A = await import('../../src/app/lib/actions.ts');
    A.setArea('planner', false);
    expect(ics()).toMatch(/SUMMARY:(Gym|Spanish)/);
    expect(ics()).toContain('T063000');
    const { CalendarSheet } = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/sheets/settings.tsx', import.meta.url))
      )) as { CalendarSheet: FunctionComponent },
      { createElement } = await import('react'),
      { renderToStaticMarkup } = await import('react-dom/server'),
      words = (): string => text(renderToStaticMarkup(createElement(CalendarSheet)));
    expect(words()).not.toContain('Just the days');
    expect(words()).toContain('reminds you 10 minutes before gym and study');
    // Planned cardio with a start time is in the file too (final review S7).
    expect(words()).toContain('Saves your timed gym, cardio, study and to-do blocks');
  });
});

describe('Add to Calendar: planned cardio at its start time (final review S7)', () => {
  const runs = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
    training({
      gymTime: '18:00',
      liftAvail: [0, 1, 2, 3, 4, 5, 6],
      cardioAvail: [0, 1, 2, 3, 4, 5, 6],
      cardio: 'yes',
      cardioActs: ['run'],
      cardioPer: 2,
      cardioMins: 30,
      cardioLong: 0,
      cardioExp: { run: runExp('20') },
      ...o,
    });
  const ics = async (): Promise<string> =>
    (await import('../../src/app/lib/ics.ts')).buildIcs(
      cfg(),
      '2026-12-28',
      '2027-01-31',
      new Date('2026-12-26T12:00:00Z'),
    );
  const events = (t: string): string[] => t.split('BEGIN:VEVENT').slice(1);
  it('each planned session with a time: a weekly event, as long as the session', async () => {
    await start(true);
    expect(F.saveArea('exercise', runs({ cardioTime: '07:15' }))).toBeNull();
    const { cardioPlannedOn } = await import('../../src/app/lib/exercise.ts');
    const planned = Array.from({ length: 7 }, (_, i) => addD('2026-12-28', i)).flatMap((d) =>
      cardioPlannedOn(d).map((s) => ({ d, s })),
    );
    expect(planned.length).toBeGreaterThan(0);
    const cardio = events(await ics()).filter((e) => e.includes('UID:cardio-'));
    expect(cardio).toHaveLength(planned.length);
    for (const { d, s } of planned) {
      const e = cardio.find((x) => x.includes(`DTSTART:${d.replace(/-/g, '')}T071500`));
      expect(e, d).toBeTruthy();
      expect(e).toContain('RRULE:FREQ=WEEKLY;UNTIL=20270131T235959');
      if (s.mins) expect(e).toContain(`DURATION:PT${s.mins}M`);
    }
  });
  it('sessions with no time are left out; so is all cardio with Exercise off; Your day off keeps them', async () => {
    await start(true);
    expect(F.saveArea('exercise', runs())).toBeNull();
    expect(await ics()).not.toContain('UID:cardio-');
    F.finishFlow();
    expect(F.saveArea('exercise', runs({ cardioTime: '07:15' }))).toBeNull();
    expect(await ics()).toContain('UID:cardio-');
    const A = await import('../../src/app/lib/actions.ts');
    A.setArea('planner', false);
    expect(await ics()).toContain('UID:cardio-');
    A.setArea('exercise', false);
    expect(await ics()).not.toContain('UID:cardio-');
  });
});

describe('Your day off: every planned time stays in the lists, the editors and the exports (review S3, test gaps)', () => {
  const ssr = async (file: string, name: string, props: Record<string, unknown> = {}): Promise<string> => {
    const { createElement } = await import('react'),
      { renderToStaticMarkup } = await import('react-dom/server'),
      mod = (await import(
        /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
      )) as Record<string, FunctionComponent<Record<string, unknown>>>,
      C = mod[name];
    if (!C) throw new Error(`no ${name}`);
    return text(renderToStaticMarkup(createElement(C, props)));
  };
  it('Your week’s pages, Add a block, Add a workout day, a day’s extra, the block editor', async () => {
    await start(true);
    expect(F.saveArea('exercise', training({ gymTime: '18:00' }))).toBeNull();
    expect(
      F.saveArea('study', {
        subjects: [{ ...F.subjectDraft(), name: 'Spanish', target: 'daily', mins: 60, days: [2, 4] }],
        gone: [],
        time: '06:30',
      }),
    ).toBeNull();
    const { setUi, ui } = await import('../../src/app/lib/ui.ts'),
      dayCh = await import('../../src/app/lib/changes/day.ts'),
      gymDay = (exerciseOf(cfg()).plan?.split?.weekdays ?? [])[0] ?? 1,
      gym = (cfg().schedule[gymDay] ?? []).find((b) => b.kind === 'gym'),
      d = '2026-12-29';
    if (!gym) throw new Error('no gym block');
    setUi({ editingWeekday: gymDay, date: d });
    expect(ui.date).toBe(d);
    // An extra workout on the day at a time (a moved one).
    expect(
      dayCh.addItem(d, { label: 'Extra lift', s: '07:00', e: '08:00', kind: 'gym', mins: null, weekly: false }).ok,
    ).toBe(true);
    const extra = (await import('../../src/app/lib/docs.ts')).readDay(d).extra?.find((x) => x.label === 'Extra lift');
    if (!extra) throw new Error('no extra');
    const shown = {
      schedule: async () => ssr('views/settings/schedule.tsx', 'Schedule'),
      weekday: async () => ssr('views/settings/schedule.tsx', 'Weekday'),
      block: async () => ssr('components/sheets/day.tsx', 'BlockSheet', { id: gym.id, weekday: gymDay }),
      extra: async () => ssr('components/sheets/day.tsx', 'ExtraSheet', { id: extra.id }),
      add: async () => ssr('components/sheets/day.tsx', 'AddItemSheet', { weekday: 2, study: true }),
      addDay: async () => ssr('components/sheets/plan.tsx', 'AddWorkoutDaySheet'),
    };
    const extraT = () =>
      timeline(d)
        .filter((x): x is Extract<typeof x, { k: 'extra' }> => x.k === 'extra')
        .map((x) => `${x.t}|${x.x.s}`);
    // The times everywhere, and still with Your day off.
    const A = await import('../../src/app/lib/actions.ts');
    expect(await shown.schedule()).toMatch(/Workout 18:00/);
    expect(await shown.weekday()).toMatch(/18:00–\d\d:\d\d · /);
    expect(await shown.block()).toContain('Start');
    expect(await shown.extra()).toContain('Start');
    expect(await shown.add()).toContain('Start');
    expect(await shown.addDay()).toContain('Start');
    expect(extraT()).toEqual(['07:00|07:00']);
    A.setArea('planner', false);
    expect(await shown.schedule()).toMatch(/Workout 18:00/);
    expect(await shown.weekday()).toMatch(/18:00–\d\d:\d\d · /);
    expect(await shown.block()).toContain('Start');
    expect(await shown.extra()).toContain('Start');
    expect(await shown.add()).toContain('Start');
    expect(await shown.addDay()).toContain('Start');
    expect(extraT()).toEqual(['07:00|07:00']);
    // Add a workout day with no time: a workout with its length, no time made up.
    const wp = await import('../../src/app/lib/weekplan.ts'),
      free = [0, 1, 2, 3, 4, 5, 6].find((w) => !(cfg().schedule[w] ?? []).some((b) => b.kind === 'gym')) ?? 0,
      r = wp.addWorkoutDay(
        cfg(),
        { weekday: free, s: '', untimed: true },
        { today: d, dayOf: (await import('../../src/app/lib/docs.ts')).readDay },
      );
    expect(r.ok && [r.block.s, r.block.e, (r.block.m ?? 0) > 0]).toEqual(['', '', true]);
  });
  it('set sessions: the set-up list, Train’s Fixed sessions and Today keep the time with Your day off', async () => {
    await start(true);
    const ride = {
      id: 'c1',
      day: 6,
      act: 'cycle' as const,
      type: 'tempo' as const,
      keep: true as const,
      at: '10:00',
      mins: 60,
    };
    expect(F.saveArea('exercise', training({ gymTime: '18:00', cardioSet: 'yes', cardioList: [ride] }))).toBeNull();
    const d = { ...training({ cardioSet: 'yes' }), cardioList: [ride] },
      list = () => ssr('views/setup/ExerciseParts.tsx', 'OwnCardioList', { d, set: () => undefined }),
      fixed = () => ssr('views/train/Cardio.tsx', 'CardioFixedPage'),
      sat = () =>
        timeline('2027-01-02')
          .filter((x) => x.k === 'cardio')
          .map((x) => `${x.t}${x.k === 'cardio' ? x.e : ''}`);
    expect(await list()).toContain('Saturday · 10:00');
    expect(await fixed()).toContain('10:00');
    expect(sat()).toEqual([expect.stringMatching(/^10:00\d\d:\d\d$/)]);
    (await import('../../src/app/lib/actions.ts')).setArea('planner', false);
    expect(await list()).toContain('Saturday · 10:00');
    expect(await fixed()).toContain('10:00');
    expect(sat()).toEqual([expect.stringMatching(/^10:00\d\d:\d\d$/)]);
  });
  it('the study CSV: planned start and end, with Your day on or off', async () => {
    await start(true);
    expect(
      F.saveArea('study', {
        subjects: [{ ...F.subjectDraft(), name: 'Spanish', target: 'daily', mins: 60, days: [2] }],
        gone: [],
        time: '06:30',
      }),
    ).toBeNull();
    const { studyCsv } = await import('../../src/app/lib/csv.ts'),
      dayCh = await import('../../src/app/lib/changes/day.ts'),
      d = '2026-12-29';
    expect(
      dayCh.addItem(d, { label: 'Revision', s: '20:00', e: '21:00', kind: 'study', mins: null, weekly: false }).ok,
    ).toBe(true);
    const docs = await import('../../src/app/lib/docs.ts'),
      x = docs.readDay(d).extra?.find((y) => y.label === 'Revision');
    if (!x) throw new Error('no extra');
    const A = await import('../../src/app/lib/actions.ts'),
      { setUi } = await import('../../src/app/lib/ui.ts');
    setUi({ date: d });
    A.tickExtra(x.id);
    expect(studyCsv()).toContain(`${d},20:00,21:00,Revision,60`);
    A.setArea('planner', false);
    expect(studyCsv()).toContain(`${d},20:00,21:00,Revision,60`);
  });
  it('a time set on an existing week changes nothing on it until Your day is answered (its Work blocks stay)', async () => {
    await start();
    cfg().schedule = {
      ...cfg().schedule,
      1: [...(cfg().schedule[1] ?? []), { id: 'w1', s: '09:00', e: '17:00', label: 'Work', kind: 'note' }],
    };
    expect(
      F.saveArea('study', {
        subjects: [{ ...F.subjectDraft(), name: 'Spanish', target: 'daily', mins: 60, days: [2] }],
        gone: [],
        time: '19:00',
      }),
    ).toBeNull();
    expect(areaOn('planner')).toBe(true);
    expect(labels(1)).toEqual(['Work 09:00–17:00']);
  });
});

describe('Settings › Your day, a plain switch (review S4, S5)', () => {
  const w = () => planSchedule('2026-12-28').filter(([, k]) => k === 'w');
  const gymT = (): string[] =>
    timeline('2026-12-28')
      .filter((x) => x.k === 'block' && x.b.kind === 'gym')
      .map((x) => x.t);
  it('off, then on: the times and workout reminders stay throughout; on again offers its set-up card', async () => {
    await start(true);
    expect(
      F.saveArea('exercise', training({ gymTime: '18:00', liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] })),
    ).toBeNull();
    const { setArea } = await import('../../src/app/lib/actions.ts');
    expect(gymT()).toEqual(['18:00']);
    expect(w().length).toBeGreaterThan(0);
    setArea('planner', false);
    expect(gymT()).toEqual(['18:00']);
    expect(w().length).toBeGreaterThan(0);
    setArea('planner', true);
    // Its set-up card is offered again (wake, bed and work), and the times don't wait for it.
    expect(needsSetup('planner')).toBe(true);
    expect(gymT()).toEqual(['18:00']);
    expect(w().length).toBeGreaterThan(0);
  });
});

describe('re-review 2: study re-placed where every plan save goes through (docs.ts save)', () => {
  const toM = (t: string): number => {
    const [h = 0, m = 0] = t.split(':').map(Number);
    return h * 60 + m;
  };
  /** Each weekday's set-up study clear of its workouts (gym blocks and timed set sessions). */
  const clearAll = (): void => {
    const cardio = exerciseOf(cfg()).plan?.cardio;
    for (let d = 0; d < 7; d++) {
      const day = cfg().schedule[d] ?? [],
        st = day.find((b) => b.kind === 'study' && b.by === 'setup');
      if (!st?.s) continue;
      const busy = [
        ...day.filter((b) => b.kind === 'gym' && b.s).map((b) => [b.s, b.e]),
        ...(cardio?.fixed ?? [])
          .filter((x) => x.day === d && x.at)
          .map((x) => [x.at ?? '', addMins(x.at ?? '', x.mins || 60)]),
        ...(cardio?.extra ?? [])
          .filter((x) => x.days.includes(d) && x.at)
          .map((x) => [x.at ?? '', addMins(x.at ?? '', x.mins || 60)]),
      ];
      for (const [a = '', z = ''] of busy)
        expect(toM(st.s) >= toM(z) || toM(st.e) <= toM(a), `day ${d}: study ${st.s}–${st.e} on ${a}–${z}`).toBe(true);
    }
  };
  const studyOn = (d: number) => (cfg().schedule[d] ?? []).find((b) => b.kind === 'study');
  const morning = async (studyTime: string) => {
    await start(true);
    expect(F.saveArea('exercise', training({ gymTime: '07:00' }))).toBeNull();
    expect(
      F.saveArea('study', {
        subjects: [{ ...F.subjectDraft(), name: 'Spanish', target: 'daily', mins: 60, days: [1, 2, 3, 4, 5] }],
        gone: [],
        time: studyTime,
      }),
    ).toBeNull();
    return import('../../src/app/lib/actions.ts');
  };
  const cardioNow = async () => {
    const { defaultCardio } = await import('../../src/shared/model/cardio.ts');
    return (
      exerciseOf(cfg()).plan?.cardio ?? {
        ...defaultCardio('2026-12-26'),
        own: true,
        perWeek: 1,
        acts: ['run' as const],
      }
    );
  };
  it('a set run added on Train at the study time: study goes after it', async () => {
    const A = await morning('18:00');
    expect(studyOn(2)?.s).toBe('18:00');
    const c = await cardioNow();
    const run = { id: 'c9', day: 2, act: 'run' as const, type: 'easy' as const, at: '18:00', mins: 60 };
    expect(
      A.saveCardioPlan({ ...c, fixed: [...c.fixed, run], perWeek: Math.max(c.perWeek, c.fixed.length + 1) }, 'Saved'),
    ).toBe(true);
    clearAll();
    expect(studyOn(2)?.s).toBe('19:00');
  });
  it('a walk added on Train at the study time: the same', async () => {
    const A = await morning('18:00');
    const c = await cardioNow();
    const walk = { id: 'e9', act: 'walk' as const, type: 'easy' as const, days: [2], mins: 60, at: '18:00' };
    expect(A.saveCardioPlan({ ...c, extra: [...(c.extra ?? []), walk] }, 'Saved')).toBe(true);
    clearAll();
    expect(studyOn(2)?.s).toBe('19:00');
  });
  it('a race plan with new gym days, then Switch back: study off the workouts each time, back on the old days', async () => {
    const A = await morning('07:00');
    const { gymDayOptions } = await import('../../src/shared/model/gymdays.ts'),
      { defaultCardio } = await import('../../src/shared/model/cardio.ts'),
      before = exerciseOf(cfg()).plan?.split?.weekdays ?? [],
      goal = { dist: 'half' as const, date: '2027-04-17', days: [2, 4, 6], longDay: 6, from: 60, start: '2026-12-28' },
      pick = gymDayOptions(cfg(), goal, '2026-12-26').find(
        (o) => o.n > 0 && [...o.days].sort().join() !== [...before].sort().join(),
      );
    if (!pick) throw new Error('no option with other gym days');
    const p = { ...defaultCardio('2026-12-26'), own: true as const, goal };
    expect(A.startGoalPlan(p, pick, 'Started')).toBe(true);
    expect([...(exerciseOf(cfg()).plan?.split?.weekdays ?? [])].sort()).toEqual([...pick.days].sort());
    clearAll();
    // A weekday no longer a gym day has study at the time chosen again.
    for (const d of before.filter((x) => !pick.days.includes(x) && x >= 1 && x <= 5))
      expect(studyOn(d)?.s, `day ${d}`).toBe('07:00');
    const now = exerciseOf(cfg()).plan?.cardio;
    if (!now) throw new Error('no plan');
    expect(A.stopGoalPlan(now, true)).toBe(true);
    expect([...(exerciseOf(cfg()).plan?.split?.weekdays ?? [])].sort()).toEqual([...before].sort());
    clearAll();
  });
  it('a snapshot Undo puts the study back with the workouts', async () => {
    await morning('07:00');
    const { snapshot } = await import('../../src/app/lib/docs.ts'),
      exCh = await import('../../src/app/lib/changes/exercise.ts'),
      was = structuredClone(cfg().schedule),
      back = snapshot(['cfg']);
    expect(exCh.setGymDays([2, 4, 6]).ok).toBe(true);
    clearAll();
    expect(cfg().schedule).not.toEqual(was);
    back();
    expect(cfg().schedule).toEqual(was);
  });
  it('any plan save: workouts changed in place and saved, study comes off them', async () => {
    await morning('18:30');
    const { save } = await import('../../src/app/lib/docs.ts'),
      g = (cfg().schedule[1] ?? []).find((b) => b.kind === 'gym');
    if (!g) throw new Error('no Monday workout');
    g.s = '18:00';
    g.e = '19:00';
    save('cfg');
    clearAll();
    expect(studyOn(1)?.s).toBe('19:00');
  });
  it('no code writes the plan to this phone except through save() (or putDoc, for a copy from the account)', async () => {
    const { readFileSync, readdirSync } = await import('node:fs'),
      { join } = await import('node:path'),
      root = fileURLToPath(new URL('../../src/app', import.meta.url)),
      files: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true }))
        if (e.isDirectory()) walk(join(dir, e.name));
        else if (/\.tsx?$/.test(e.name)) files.push(join(dir, e.name));
    };
    walk(root);
    const docs = readFileSync(join(root, 'lib/docs.ts'), 'utf8');
    // writeLocal (the only write of a document to this phone) is called by putDoc and save alone.
    expect([...docs.matchAll(/writeLocal\(/g)].length).toBe(3);
    expect(docs).toMatch(/export function putDoc[\s\S]*?writeLocal\(n, doc\);[\s\S]*?\n}/);
    expect(docs).toMatch(
      /export function save\(name: DocName, part\?: string\): void \{[\s\S]*?placeStudyIn\([\s\S]*?writeLocal\(name, doc\);/,
    );
    // The plan's storage key is written in writeLocal alone: no other lsPut of a document key, in docs.ts or anywhere.
    const lsDoc = /lsPut\(\s*(?:LS\b|`\$\{LS\}|['"`]plantracker:)/g;
    expect([...docs.matchAll(lsDoc)].length).toBe(1);
    // (Tried a second time, once the plan's base has made room: base.ts.)
    expect(docs).toMatch(
      /function writeLocal\([^)]*\): void \{\n[^\n]*\n\s*for \([^\n]*!lsPut\(LS \+ n, json\)[^\n]*dropBase\(\);\n\}/,
    );
    // A plan that arrives from the account is placed once, on arrival.
    expect(readFileSync(join(root, 'lib/sync.ts'), 'utf8')).toMatch(/if \(changed\) settlePlan\(\);/);
    for (const f of files) {
      const src = readFileSync(f, 'utf8'),
        name = f.slice(root.length + 1);
      // Storage is written through lsPut (storage.ts) alone.
      if (name !== 'lib/storage.ts') expect(src, name).not.toMatch(/localStorage\.setItem\(|\bsetItem\(/);
      if (name === 'lib/docs.ts') continue;
      expect([...src.matchAll(lsDoc)].length, name).toBe(0);
      expect(src, name).not.toMatch(/writeLocal\(|lsPut\(\s*LS\b|['"]plantracker:cfg['"]/);
      // putDoc takes a copy from the account (another device's, placed there), never a change made here.
      if (/\bputDoc\(/.test(src)) expect(['lib/sync.ts'], name).toContain(name);
    }
  });
  it('a set-up study block opened and saved with nothing changed stays set-up’s', async () => {
    const A = await morning('18:30');
    const st = studyOn(2);
    if (!st) throw new Error('no study');
    expect(A.saveBlock(2, st.id, { label: st.label, s: st.s, e: st.e, kind: 'study' })).toBe(true);
    expect(studyOn(2)?.by).toBe('setup');
  });
  const items = (d: string) =>
    timeline(d)
      .flatMap((x) =>
        x.k === 'block' && (x.b.kind === 'study' || x.b.kind === 'gym')
          ? [`${x.b.kind} ${x.b.s}–${x.b.e}`]
          : x.k === 'extra'
            ? [`${x.x.kind} ${x.x.s}–${x.x.e}`]
            : [],
      )
      .sort();
  // Re-review 3: single-date shifting is dropped (the coordinator's fallback). Anything planned for one date is the
  // person's own and stays where they put it; the weekly plan's study is never touched by it.
  it('a workout moved just this once leaves the week’s study alone; Put back leaves that date at its usual time', async () => {
    const A = await morning('18:00');
    const g = (cfg().schedule[1] ?? []).find((b) => b.kind === 'gym');
    if (!g) throw new Error('no Monday workout');
    const week = structuredClone(cfg().schedule);
    const r = A.moveWorkout({
      from: '2026-12-28',
      id: g.id,
      to: '2026-12-29',
      mode: 'week',
      today: '2026-12-26',
      at: { s: '18:00', e: '19:00' },
    });
    expect(r.ok).toBe(true);
    expect(cfg().schedule).toEqual(week);
    expect(items('2026-12-29')).toEqual(['gym 18:00–19:00', 'study 18:00–19:00']);
    // Put back (the row's own): onto Monday again.
    A.unmoveWorkout('2026-12-28', g.id);
    expect(items('2026-12-29')).toEqual(['study 18:00–19:00']);
    expect((await import('../../src/app/lib/docs.ts')).readDay('2026-12-29').at).toBeUndefined();
  });
  it('study the person moves onto a workout in Plan week stays where they put it, through any later save', async () => {
    const A = await morning('18:00');
    const st = studyOn(1);
    if (!st) throw new Error('no study');
    expect(A.planAt('2026-12-28', st.id, { s: '07:00', e: '08:00' })).toBe(true);
    const { save } = await import('../../src/app/lib/docs.ts');
    save('cfg');
    // The gym holds the 45-minute workouts' time (final review S6).
    expect(items('2026-12-28')).toEqual(['gym 07:00–07:45', 'study 07:00–08:00']);
    // The weekly plan as it was, and "Back to its usual time" puts it back.
    expect(studyOn(1)?.s).toBe('18:00');
    expect(A.planAt('2026-12-28', st.id, null)).toBe(true);
    expect(items('2026-12-28')).toEqual(['gym 07:00–07:45', 'study 18:00–19:00']);
  });
  it('a day taken off a subject in Settings loses its study; added back, it gets it again at the study time', async () => {
    await morning('18:30');
    const studyCh = await import('../../src/app/lib/changes/study.ts'),
      { studyPlans } = await import('../../src/app/lib/studyplans.ts'),
      p = studyPlans()[0];
    if (!p) throw new Error('no plan');
    expect(studyOn(2)?.s).toBe('18:30');
    expect(studyCh.editPlan(p.id, { days: p.days.map((m, d) => (d === 2 ? 0 : m)) }).ok).toBe(true);
    expect(studyOn(2)).toBeUndefined();
    expect(studyCh.editPlan(p.id, { days: p.days }).ok).toBe(true);
    expect(studyOn(2)).toMatchObject({ s: '18:30', e: '19:30', by: 'setup', p: p.id });
    clearAll();
  });
  it('a study block the person deleted stays deleted when the subject’s minutes change in Settings (re-review 4)', async () => {
    const A = await morning('18:30');
    const studyCh = await import('../../src/app/lib/changes/study.ts'),
      { studyPlans } = await import('../../src/app/lib/studyplans.ts'),
      p = studyPlans()[0],
      st = studyOn(2);
    if (!p || !st) throw new Error('no plan');
    A.deleteBlock(2, st.id);
    expect(studyOn(2)).toBeUndefined();
    expect(studyCh.editPlan(p.id, { days: p.days.map((m) => (m ? 90 : 0)) }).ok).toBe(true);
    expect(studyOn(2)).toBeUndefined();
    // The others follow the new minutes.
    expect(studyOn(3)).toMatchObject({ s: '18:30', e: '20:00', m: 90 });
  });
  it('no study time: a day taken off a subject in Settings loses its block too; nothing is added (re-review 4)', async () => {
    await start();
    expect(
      F.saveArea('study', {
        subjects: [{ ...F.subjectDraft(), name: 'Spanish', target: 'daily', mins: 60, days: [1, 2, 3] }],
        gone: [],
      }),
    ).toBeNull();
    const studyCh = await import('../../src/app/lib/changes/study.ts'),
      { studyPlans } = await import('../../src/app/lib/studyplans.ts'),
      p = studyPlans()[0];
    if (!p) throw new Error('no plan');
    expect(setupOf().studyAt).toBeUndefined();
    expect(studyOn(2)).toMatchObject({ s: '', m: 60, by: 'setup' });
    expect(studyCh.editPlan(p.id, { days: p.days.map((m, d) => (d === 2 ? 0 : m)) }).ok).toBe(true);
    expect(studyOn(2)).toBeUndefined();
    expect(studyOn(1)).toMatchObject({ s: '', m: 60 });
    // A day added in Settings with no study time: nothing put on the week (as before this branch).
    expect(studyCh.editPlan(p.id, { days: p.days.map((m, d) => (d === 5 ? 60 : m)) }).ok).toBe(true);
    expect(studyOn(5)).toBeUndefined();
  });
  it('the study plan sheet promises nothing about the week staying as it is (re-review 4)', async () => {
    const { readFileSync } = await import('node:fs'),
      src = readFileSync(fileURLToPath(new URL('../../src/app/components/sheets/study.tsx', import.meta.url)), 'utf8'),
      copy = [...src.matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)</g)].map((m) => m[1] ?? '').join(' ');
    expect(copy).not.toMatch(/won.t (add|change|put)|not (added|put) on|doesn.t (add|change)|your week stays/i);
  });
  it('no room for study: kept with no time through a reload and later saves, and Your first week still says so', async () => {
    await start(true);
    expect(F.saveArea('exercise', training({ gymTime: '12:00' }))).toBeNull();
    expect(
      F.saveArea('study', {
        subjects: [{ ...F.subjectDraft(), name: 'Spanish', target: 'daily', mins: 600, days: [1, 2] }],
        gone: [],
        time: '12:30',
      }),
    ).toBeNull();
    const gd = (exerciseOf(cfg()).plan?.split?.weekdays ?? []).filter((d) => [1, 2].includes(d)),
      docs = await import('../../src/app/lib/docs.ts');
    expect(gd.length).toBeGreaterThan(0);
    expect(F.studyUnplaced()).toEqual(gd);
    // A reload: the plan read back from this phone and cleaned.
    const doc = docs.getDoc('cfg');
    if (!doc) throw new Error('no plan');
    docs.putDoc('cfg', JSON.parse(JSON.stringify(doc)) as { t: number; data: unknown });
    docs.save('cfg');
    for (const d of gd) expect([studyOn(d)?.s, studyOn(d)?.m], `day ${d}`).toEqual(['', 600]);
    expect(F.studyUnplaced()).toEqual(gd);
  });
  it('a plan arriving with study on a workout is placed once and sent back; an already placed one is left', async () => {
    await morning('18:30');
    const docs = await import('../../src/app/lib/docs.ts'),
      doc = docs.getDoc('cfg');
    if (!doc) throw new Error('no plan');
    // Another device (or an older app) moved Monday's workout onto study without placing it.
    const theirs = JSON.parse(JSON.stringify(doc)) as {
      t: number;
      data: { schedule: Record<number, { kind: string; s: string; e: string }[]> };
    };
    const g = theirs.data.schedule[1]?.find((b) => b.kind === 'gym');
    if (!g) throw new Error('no Monday workout');
    g.s = '18:00';
    g.e = '19:00';
    docs.putDoc('cfg', { t: doc.t + 10, data: theirs.data });
    expect(studyOn(1)?.s).toBe('18:30');
    const t = docs.getDoc('cfg')?.t ?? 0;
    expect(docs.settlePlan()).toBe(true);
    clearAll();
    expect(docs.getDoc('cfg')?.t).toBeGreaterThan(t);
    // Placed already: nothing saved, nothing sent.
    const t2 = docs.getDoc('cfg')?.t;
    expect(docs.settlePlan()).toBe(false);
    expect(docs.getDoc('cfg')?.t).toBe(t2);
  });
  it('the move is dated: the days before today read the study where it was', async () => {
    await morning('18:30');
    (await import('../../src/app/lib/changes/plan.ts')).endFlow();
    const { planOn } = await import('../../src/app/lib/dated.ts'),
      { save } = await import('../../src/app/lib/docs.ts'),
      g = (cfg().schedule[1] ?? []).find((b) => b.kind === 'gym');
    if (!g) throw new Error('no Monday workout');
    g.s = '18:00';
    g.e = '19:00';
    save('cfg');
    expect(studyOn(1)?.s).toBe('19:00');
    expect((planOn('2026-12-21').schedule[1] ?? []).find((b) => b.kind === 'study')?.s).toBe('18:30');
  });
});

describe('the slot search is bounded', () => {
  it('every slot clashing: it stops at the cap and the study has no time (no room), never loops', async () => {
    const { studySlot } = await import('../../src/app/lib/studyplace.ts');
    let calls = 0;
    // Whatever is asked, it runs into the same workout, which never lets it past.
    const always = (): readonly [number, number] => {
      calls++;
      return [600, 600];
    };
    expect(studySlot(600, 60, 420, 1350, always, 3)).toBeNull();
    expect(calls).toBeLessThan(20);
    // A real day: past two back-to-back workouts, as before.
    const busy: [number, number][] = [
      [1080, 1140],
      [1140, 1200],
    ];
    expect(studySlot(1110, 60, 420, 1350, (s) => busy.find(([a, z]) => s < z && a < s + 60), busy.length)).toBe(1200);
  });
});

describe('the re-review’s missed mutations', () => {
  it('Your week’s own set-up moving the gym time re-places study', async () => {
    await start(true);
    expect(F.saveArea('exercise', training({ gymTime: '18:00' }))).toBeNull();
    expect(
      F.saveArea('study', {
        subjects: [{ ...F.subjectDraft(), name: 'Spanish', target: 'daily', mins: 60, days: [1, 2, 3, 4, 5] }],
        gone: [],
        time: '18:30',
      }),
    ).toBeNull();
    const { setUpPlanner } = await import('../../src/app/lib/changes/setup.ts'),
      { plannerFrom } = await import('../../src/app/lib/setup.ts'),
      days = exerciseOf(cfg()).plan?.split?.weekdays ?? [];
    expect(
      setUpPlanner({
        ...plannerFrom(cfg().schedule),
        gymDays: [...days],
        gymWeekday: '19:00',
        gymWeekend: '19:00',
        gymMins: 60,
      }).ok,
    ).toBe(true);
    for (const d of days) {
      const g = (cfg().schedule[d] ?? []).find((b) => b.kind === 'gym'),
        st = (cfg().schedule[d] ?? []).find((b) => b.kind === 'study');
      expect(g?.s, `day ${d}`).toBe('19:00');
      // 18:30 for an hour would run into the 19:00 workout: after it.
      expect(st?.s, `day ${d}`).toBe(g?.e);
    }
  });
  it('Notification settings: the workout and study reminders, with Your day on or off', async () => {
    const { createElement } = await import('react'),
      { renderToStaticMarkup } = await import('react-dom/server'),
      { Notify } = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/settings/notify.tsx', import.meta.url))
      )) as { Notify: FunctionComponent },
      words = (): string => text(renderToStaticMarkup(createElement(Notify)));
    await start(true);
    // Food logged, so the breakfast reminder is sent and the page's sections show (final review S4).
    cfg().settings.track = { ...cfg().settings.track, food: 'meals' };
    // Notifications on this phone, as saved on it (the page shows its sections while it checks).
    const { REMIND } = await import('../../src/app/lib/storage.ts');
    localStorage.setItem(
      REMIND,
      JSON.stringify({
        account: '',
        endpoint: 'https://push.example/e1',
        meals: { breakfast: '08:00' },
        paused: false,
      }),
    );
    expect(words()).toContain('Before each workout');
    expect(words()).toContain('Each study block');
    (await import('../../src/app/lib/actions.ts')).setArea('planner', false);
    expect(words()).toContain('Before each workout');
    expect(words()).toContain('Each study block');
  });
  it('Notification settings: the workout reminder only with Exercise on (final review N14)', async () => {
    const { createElement } = await import('react'),
      { renderToStaticMarkup } = await import('react-dom/server'),
      { Notify } = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/settings/notify.tsx', import.meta.url))
      )) as { Notify: FunctionComponent },
      words = (): string => text(renderToStaticMarkup(createElement(Notify)));
    await start(true);
    const { REMIND } = await import('../../src/app/lib/storage.ts');
    localStorage.setItem(
      REMIND,
      JSON.stringify({ account: '', endpoint: 'https://push.example/e1', morning: '07:30', paused: false }),
    );
    expect(words()).toContain('Before each workout');
    const A = await import('../../src/app/lib/actions.ts');
    A.setArea('exercise', false);
    expect(words()).not.toContain('Before each workout');
    expect(words()).toContain('Each study block');
  });
});

describe('Your day off: every reminder still comes (no end-of-day-only limit, 31 Dec)', () => {
  /** A plan with a timed workout, timed study, a habit owed and a weigh-in. */
  const busyPlan = async () => {
    await start(true);
    expect(F.saveArea('exercise', training({ gymTime: '18:00' }))).toBeNull();
    expect(
      F.saveArea('study', {
        subjects: [{ ...F.subjectDraft(), name: 'Spanish', target: 'daily', mins: 60, days: [0, 1, 2, 3, 4, 5, 6] }],
        gone: [],
        time: '06:30',
      }),
    ).toBeNull();
    cfg().habits = [{ k: 'water', label: 'Water', kind: 'count', goal: 8 } as never, ...cfg().habits];
    // Meals ticked, so the breakfast reminder is offered (no meal reminders unless food is logged, final review S4).
    cfg().settings.track = { ...cfg().settings.track, weight: true, habits: true, food: 'meals' };
  };
  /** What the server sends this phone on 28 Dec with every reminder chosen (push.ts due), judged by the schedule. */
  const sentOn = async (): Promise<string[]> => {
    const { due } = await import('../../src/worker/push.ts'),
      sched = planSchedule('2026-12-28'),
      off = sched.some(([at, k]) => k === 'o' && at === '2026-12-28'),
      sub = {
        user: 'u',
        endpoint: 'e',
        t: 0,
        p256dh: '',
        auth: '',
        tz: 'UTC',
        morning: '07:30',
        evening: '21:00',
        m_sent: null,
        e_sent: null,
        meals: JSON.stringify({ breakfast: '08:00', lunch: '12:30', dinner: '18:30' }),
        meals_sent: null,
      },
      out: string[] = [];
    for (let h = 0; h < 24; h++)
      for (const m of [0, 30]) {
        const now = new Date(`2026-12-28T${String(h).padStart(2, '0')}:${m ? '30' : '00'}:00Z`);
        for (const k of due(sub, now, off)) if (!out.includes(k)) out.push(k);
      }
    return out;
  };
  it('the schedule: workout, study and habit entries, and no day closed to morning and meal reminders', async () => {
    await busyPlan();
    const kinds = () => new Set(planSchedule('2026-12-28').map(([, k]) => k));
    (await import('../../src/app/lib/actions.ts')).setArea('planner', false);
    expect([...kinds()]).toEqual(expect.arrayContaining(['w', 'y', 'h']));
    expect(planSchedule('2026-12-28').some(([at, k]) => k === 'o' && at === '2026-12-28')).toBe(false);
    expect(await sentOn()).toEqual(expect.arrayContaining(['m', 'e']));
  });
  it('Notification settings: every choice offered with Your day off, and no end-of-day-only line', async () => {
    const { createElement } = await import('react'),
      { renderToStaticMarkup } = await import('react-dom/server'),
      { Notify } = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/settings/notify.tsx', import.meta.url))
      )) as { Notify: FunctionComponent },
      words = (): string => text(renderToStaticMarkup(createElement(Notify)));
    await busyPlan();
    (await import('../../src/app/lib/actions.ts')).setArea('planner', false);
    const { REMIND } = await import('../../src/app/lib/storage.ts');
    localStorage.setItem(
      REMIND,
      JSON.stringify({
        account: '',
        endpoint: 'https://push.example/e1',
        morning: '07:30',
        weigh: true,
        meals: { breakfast: '08:00' },
        habits: { water: '20:00' },
        paused: false,
      }),
    );
    const all = words();
    for (const w of [
      'Today’s plan',
      'Say when it’s weigh-in day',
      'Breakfast',
      'Water',
      'Before each workout',
      'Each study block',
      'Anything left to tick',
      'Times you set yourself still come.',
    ])
      expect(all, w).toContain(w);
    expect(all).not.toContain('Just the days');
  });
});

describe('the pages as drawn', () => {
  it('Start time on Your training week, with the split line, Your day on or off; the Cardio start time on Cardio', async () => {
    await start(true);
    F.flowView();
    F.keepDraft('exercise', training());
    F.goPage('exercise', 'ex-lift-week');
    let h = await draw('exercise');
    // Batch D (Tom's review item 6): "Start time" ("Workout time" before), with its line read as its description.
    expect(h).toContain('Start time');
    // Optional (point 3b, 30 Dec), with the one line on what no time means.
    expect(h).toContain(
      'Leave blank for any time that day. Study and cardio can’t be planned around a workout with no time.',
    );
    expect(h).not.toMatch(/Workout time|Cardio start time/);
    expect(h).not.toContain('Each gym day');
    expect(h).toMatch(/Workouts: [^<]+</);
    // With cardio planned too: its start time is on the Cardio page (Tom, 29 Dec), none set, the automatic rule said.
    F.keepDraft('exercise', training({ cardio: 'yes', cardioActs: ['run'] }));
    h = await draw('exercise');
    expect(h).not.toContain('Cardio start time');
    F.goPage('exercise', 'ex-cardio-week');
    h = await draw('exercise');
    expect(h).toContain('Cardio start time');
    expect(h).toContain('Leave blank for any time that day.');
    await start();
    F.flowView();
    F.keepDraft('exercise', training({ cardio: 'yes' }));
    F.goPage('exercise', 'ex-lift-week');
    h = await draw('exercise');
    expect(h).toContain('Start time');
    expect(h).toMatch(/Workouts: [^<]+</);
  });
});

function text(h: string): string {
  return h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}
function addMins(t: string, m: number): string {
  const [h = 0, mm = 0] = t.split(':').map(Number),
    x = h * 60 + mm + m;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
}

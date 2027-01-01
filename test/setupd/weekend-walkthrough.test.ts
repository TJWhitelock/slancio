// Weekend times after a walkthrough as realistic people (31 Dec): the Times row says a kept weekend time; the pair of
// fields reads "Weekday …" and "Weekend …" with what blank means under each; Settings › Study › Plans and exams sets
// the study time and its weekend one after set-up; and Settings › Your day says the study's time. Made-up people only;
// the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { setupOf } from '../../src/app/lib/areas.ts';
import * as A from '../../src/app/lib/actions.ts';
import { setStudyTimes } from '../../src/app/lib/changes/setup.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import type { Block } from '../../src/shared/model/types.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { both, freshEach, src } from './helpers.ts';

freshEach();

const ALL = [0, 1, 2, 3, 4, 5, 6];
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
/** A slim first run with the areas given, Your day switched on and answered. */
async function begin(areas: { exercise?: boolean; study?: boolean }): Promise<void> {
  loadDocs();
  F._resetFlowForTest();
  F.startQuick();
  expect(
    await finishFirstRun(
      {
        first: 'Ada',
        last: 'Byrne',
        handle: '',
        sex: 'female',
        born: '1994-05',
        areas: { exercise: !!areas.exercise, study: !!areas.study, diet: false, planner: false },
        pic: null,
      },
      false,
      deps,
    ),
  ).toBe(true);
  A.setPlanner(true);
  expect(F.saveArea('planner', { ...F.weekDraft(), wake: '07:00', bed: '22:30', works: false })).toBeNull();
}
/** Tom's case: weights at a gym, all 7 days he could lift, 3 sessions of 45 minutes at 21:00; no cardio. */
const tom = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  cardioSet: 'no',
  gym: true,
  place: 'gym',
  level: 'some',
  aim: 'muscle',
  liftAvail: ALL,
  cardioAvail: ALL,
  lifts: 3,
  liftMins: 45,
  gymTime: '21:00',
  ...o,
});
/** Runs only: 3 a week of 30 minutes, any day, no longer one (they land on weekdays). */
const runner = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
  both({
    gym: false,
    lifts: null,
    gymTime: '',
    cardioActs: ['run'],
    cardioPerAct: {},
    cardioPer: 3,
    cardioAvail: ALL,
    cardioLong: 'none',
    ...o,
  });
/** One subject, 60 minutes a day on the days given. */
const studying = (days: number[], o: Partial<F.StudyDraft> = {}): F.StudyDraft => ({
  subjects: [{ ...F.subjectDraft(), name: 'Spanish', target: 'daily', mins: 60, preset: 'custom', days }],
  gone: [],
  ...o,
});
async function drawn(area: 'exercise' | 'study', page: string, d: F.ExDraft | F.StudyDraft): Promise<string> {
  F.flowView();
  F.keepDraft(area, d as never);
  F.goPage(area, page);
  const { SetupFlow } = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
  )) as { SetupFlow: FunctionComponent<{ view: string }> };
  return renderToStaticMarkup(createElement(SetupFlow, { view: area }));
}
async function settingsPage(file: string, name: string): Promise<string> {
  const mod = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/views/settings/${file}`, import.meta.url))
  )) as Record<string, FunctionComponent>;
  const C = mod[name];
  if (!C) throw new Error(`no ${name}`);
  return renderToStaticMarkup(createElement(C));
}
const studyOn = (d: number): Block | undefined => (cfg().schedule[d] ?? []).find((b) => b.kind === 'study');

describe('1. The Times row says a kept weekend time, with no weekend workout this week', () => {
  it('gym: "Gym 21:00, weekends 10:00" (the row and its sheet read gymTimesWords)', async () => {
    await begin({ exercise: true });
    expect(F.saveArea('exercise', tom({ gymTimeWeekend: '10:00' }))).toBeNull();
    expect(F.timesNow()).toBe('Gym 21:00, weekends 10:00');
    expect(F.gymTimesWords()).toBe('21:00, weekends 10:00');
    expect(src('app/views/setup/Flow.tsx')).toMatch(/gymAt = lifts \? F\.gymTimesWords\(\) : ''/);
  });
  it('gym: any time at weekends reads "on weekdays 21:00"', async () => {
    await begin({ exercise: true });
    expect(F.saveArea('exercise', tom({ gymTimeWeekend: '' }))).toBeNull();
    expect(F.timesNow()).toBe('Gym on weekdays 21:00');
  });
  it('cardio: "Cardio 07:00, weekends 09:00" with the runs on weekdays', async () => {
    await begin({ exercise: true });
    expect(F.saveArea('exercise', runner({ cardioTime: '07:00', cardioTimeWeekend: '09:00' }))).toBeNull();
    expect(F.cardioTimes()).toBe('07:00, weekends 09:00');
    expect(F.timesNow()).toBe('Cardio 07:00, weekends 09:00');
  });
});

describe('3. The pair reads Weekday … and Weekend …, with what blank means under each', () => {
  it('gym: switch off, "Start time"; on, "Weekday start time" and "Weekend start time"', async () => {
    await begin({ exercise: true });
    const off = await drawn('exercise', 'ex-lift-week', tom());
    expect(off).toContain('Start time (optional)');
    expect(off).not.toContain('Weekday start time');
    const on = await drawn('exercise', 'ex-lift-week', tom({ gymTime: '', gymTimeWeekend: '' }));
    expect(on).toContain('Weekday start time (optional)');
    expect(on).toContain('Weekend start time (optional)');
    expect(on).toContain('Leave blank for any time on weekdays.');
    expect(on).toContain('Leave blank for any time at weekends.');
    // A weekend time picked: its line goes, as the main one does once a time is set.
    const set = await drawn('exercise', 'ex-lift-week', tom({ gymTimeWeekend: '10:00' }));
    expect(set).not.toContain('Leave blank for any time at weekends.');
  });
  it('cardio: "Weekday cardio start time" and "Weekend cardio start time"', async () => {
    await begin({ exercise: true });
    const off = await drawn('exercise', 'ex-cardio-week', runner());
    expect(off).toContain('Cardio start time (optional)');
    expect(off).toContain('Leave blank for any time that day.');
    const on = await drawn('exercise', 'ex-cardio-week', runner({ cardioTimeWeekend: '' }));
    expect(on).toContain('Weekday cardio start time (optional)');
    expect(on).toContain('Weekend cardio start time (optional)');
    expect(on).toContain('Leave blank for any time on weekdays.');
    expect(on).toContain('Leave blank for any time at weekends.');
  });
  it('study: "Weekday study time" and "Weekend study time"', async () => {
    await begin({ study: true });
    const off = await drawn('study', 'study', studying([1, 6]));
    expect(off).toContain('Study time (optional)');
    expect(off).not.toContain('Weekday study time');
    const on = await drawn('study', 'study', studying([1, 6], { timeWeekend: '' }));
    expect(on).toContain('Weekday study time (optional)');
    expect(on).toContain('Weekend study time (optional)');
    expect(on).toContain('Leave blank for any time on weekdays.');
    expect(on).toContain('Leave blank for any time at weekends.');
  });
  it('the lines under the main fields', () => {
    expect(F.gymTimeLine(tom({ gymTime: '', gymTimeWeekend: '10:00' }))).toBe(
      'Leave blank for any time on weekdays. Study and cardio can’t be planned around a workout with no time.',
    );
    expect(F.cardioTimeLine(runner({ cardioTime: '', cardioTimeWeekend: '09:00' }))).toBe(
      'Leave blank for any time on weekdays.',
    );
    expect(F.studyTimeLine(studying([1, 6], { time: '', timeWeekend: '10:00' }))).toBe(
      'Leave blank for any time on weekdays.',
    );
  });
  it('2. the switch keeps the weekend time typed while it is turned off and on again (WeekendTime)', () => {
    const parts = src('app/views/setup/parts.tsx');
    expect(parts).toMatch(/export function WeekendTime\([\s\S]{0,900}useRef/);
  });
});

describe('4. Settings › Study › Plans and exams: the study time and its weekend one after set-up', () => {
  it('shows Study time, and the weekend switch only with weekday and weekend study days', async () => {
    await begin({ study: true });
    expect(F.saveArea('study', studying([1, 6]))).toBeNull();
    const page = await settingsPage('plans.tsx', 'StudySet');
    expect(page).toContain('Study time (optional)');
    expect(page).toMatch(/data-q="study-weekend"/);
    expect(F.saveArea('study', studying([1, 3]))).toBeNull();
    expect(await settingsPage('plans.tsx', 'StudySet')).not.toMatch(/data-q="study-weekend"/);
  });
  it('saved as set-up saves it: kept in set-up, and the study blocks placed again', async () => {
    await begin({ study: true });
    expect(F.saveArea('study', studying([1, 6]))).toBeNull();
    expect([studyOn(1)?.s, studyOn(6)?.s]).toEqual(['', '']);
    expect(setStudyTimes({ wk: '', we: '10:00' }).ok).toBe(true);
    expect(setupOf().studyAtWeekend).toBe('10:00');
    expect([studyOn(1)?.s, studyOn(6)?.s]).toEqual(['', '10:00']);
    expect(setStudyTimes({ wk: '19:30', we: '10:00' }).ok).toBe(true);
    expect([studyOn(1)?.s, studyOn(6)?.s]).toEqual(['19:30', '10:00']);
    // Cleared: back to any time that day.
    expect(setStudyTimes({ wk: '' }).ok).toBe(true);
    expect(setupOf().studyAt).toBeUndefined();
    expect(setupOf().studyAtWeekend).toBeUndefined();
    expect([studyOn(1)?.s, studyOn(6)?.s]).toEqual(['', '']);
  });
});

describe('5. Settings › Your day says the study’s time, as it does the workout’s', () => {
  it('"Study 10:00, 1 h" on Saturday; "Study 1 h" on a day at no time', async () => {
    await begin({ study: true });
    expect(F.saveArea('study', studying([1, 6], { time: '', timeWeekend: '10:00' }))).toBeNull();
    const page = await settingsPage('schedule.tsx', 'Schedule');
    expect(page).toContain('Study 10:00, 1 h');
    expect(page).toContain('Study 1 h<');
  });
});

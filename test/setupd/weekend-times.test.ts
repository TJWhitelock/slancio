// "Different time at weekends" for the gym, planned cardio and study (31 Dec, Tom: "during the week I go at x time but
// on weekends it's a different time or not specific ... the same for cardio" and study). One switch component and
// shared rules (weektimes.ts) for all three. Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { areaOn, setupOf } from '../../src/app/lib/areas.ts';
import { cfg, putPlan, save } from '../../src/app/lib/docs.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as A from '../../src/app/lib/actions.ts';
import * as F from '../../src/app/lib/flow.ts';
import { cardioAt, placeDay } from '../../src/app/lib/planner.ts';
import { lookMonday } from '../../src/app/lib/lastlook.ts';
import { studyPlans } from '../../src/app/lib/studyplans.ts';
import { savePlans } from '../../src/app/lib/changes/study.ts';
import { type CardioPlan, cleanCardio, defaultCardio, weekPlan } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { exerciseOf, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { cleanDoc } from '../../src/shared/model/validate.ts';
import { cleanWeekend, timeOnDay, timesWords, weekendDay } from '../../src/shared/model/weektimes.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { both, firstRun, freshEach, src } from './helpers.ts';

freshEach();

const MON = '2026-12-28';
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
/** A slim first run with Exercise and Study, Your day off (a time set brings it). */
async function begin(): Promise<void> {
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
        areas: { exercise: true, study: true, diet: false, planner: false },
        pic: null,
      },
      false,
      deps,
    ),
  ).toBe(true);
}
/** The set-up page for a draft, as drawn. */
async function drawn(area: 'exercise' | 'study', page: string, d: F.ExDraft | F.StudyDraft): Promise<string> {
  F.flowView();
  F.keepDraft(area, d as never);
  F.goPage(area, page);
  const { SetupFlow } = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
  )) as { SetupFlow: FunctionComponent<{ view: string }> };
  return renderToStaticMarkup(createElement(SetupFlow, { view: area }));
}
/** Runs only (no weights): 3 a week of 30 minutes on Tuesday, Thursday and Saturday, the longer one on Saturday. */
const runner = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
  both({
    gym: false,
    lifts: null,
    gymTime: '',
    cardioActs: ['run'],
    cardioPerAct: {},
    cardioPer: 3,
    cardioAvail: [2, 4, 6],
    cardioLong: 6,
    ...o,
  });

describe('weektimes.ts: the shared rules', () => {
  it('Saturday and Sunday are the weekend', () => {
    expect([0, 1, 2, 3, 4, 5, 6].filter(weekendDay)).toEqual([0, 6]);
  });
  it('says the times as the gym always has: one, both, or only the one with a time', () => {
    expect(timesWords({ wk: '18:00', we: '18:00' })).toBe('18:00');
    expect(timesWords({ wk: '18:00' })).toBe('18:00');
    expect(timesWords({ we: '10:00' })).toBe('10:00');
    expect(timesWords({ wk: '18:00', we: '10:00' })).toBe('18:00, weekends 10:00');
    expect(timesWords({ wk: '18:00', we: '' })).toBe('on weekdays 18:00');
    expect(timesWords({ wk: '', we: '10:00' })).toBe('at weekends 10:00');
    expect(timesWords({ wk: '', we: '' })).toBe('');
    expect(timesWords({})).toBe('');
  });
});

describe('One switch component for every weekend time', () => {
  it('lives in setup/parts.tsx, named by `q`, and the gym uses it (no copy left in YourWeek.tsx)', () => {
    const parts = src('app/views/setup/parts.tsx'),
      week = src('app/views/setup/YourWeek.tsx');
    expect(parts).toMatch(/export function WeekendTime\(/);
    expect(parts).toMatch(/data-q=\{`\$\{q\}-weekend`\}/);
    expect(parts).toMatch(/data-q=\{`\$\{q\}-time-weekend`\}/);
    expect(week).not.toMatch(/function WeekendTime/);
    expect(week).toMatch(/<WeekendTime q="gym"/);
  });
});

describe('weektimes.ts: a day’s time and a kept weekend time', () => {
  it("a Saturday or Sunday takes the weekend time while there is one ('' any time); other days the weekdays'", () => {
    expect(timeOnDay('07:00', '09:00', 6)).toBe('09:00');
    expect(timeOnDay('07:00', '09:00', 0)).toBe('09:00');
    expect(timeOnDay('07:00', '09:00', 3)).toBe('07:00');
    expect(timeOnDay('07:00', '', 6)).toBe('');
    expect(timeOnDay('07:00', undefined, 6)).toBe('07:00');
    expect(timeOnDay(undefined, '09:00', 2)).toBe('');
    expect(timeOnDay(undefined, undefined, 6)).toBe('');
  });
  it("kept only as '' or a time, and only when it differs from the weekdays'", () => {
    expect(cleanWeekend('09:00', '07:00')).toBe('09:00');
    expect(cleanWeekend('', '07:00')).toBe('');
    expect(cleanWeekend('09:00', undefined)).toBe('09:00');
    expect(cleanWeekend('', undefined)).toBeUndefined();
    expect(cleanWeekend('07:00', '07:00')).toBeUndefined();
    for (const bad of ['9:00', '24:00', 'soon', 900, null, undefined])
      expect(cleanWeekend(bad, '07:00'), String(bad)).toBeUndefined();
  });
});

/** A suggested week of runs on Tuesday, Thursday and Saturday. */
const plan = (o: Partial<CardioPlan> = {}): CardioPlan => ({
  ...defaultCardio(MON),
  acts: ['run'],
  perWeek: 3,
  days: [2, 4, 6],
  ...o,
});
const timesBy = (p: CardioPlan): Record<number, string | undefined> =>
  Object.fromEntries(weekPlan({ plan: p, date: MON }).sessions.map((s) => [s.day, s.at]));

describe('Cardio: the plan keeps a weekend start time (atWeekend)', () => {
  it("cleaned as the Worker cleans the plan: '' or a time, dropped when it is the weekdays' or bad", () => {
    expect(cleanCardio(plan({ at: '07:00', atWeekend: '09:00' }))?.atWeekend).toBe('09:00');
    expect(cleanCardio(plan({ at: '07:00', atWeekend: '' }))?.atWeekend).toBe('');
    expect(cleanCardio(plan({ atWeekend: '09:00' }))?.atWeekend).toBe('09:00');
    expect(cleanCardio(plan({ atWeekend: '' }))?.atWeekend).toBeUndefined();
    expect(cleanCardio(plan({ at: '07:00', atWeekend: '07:00' }))?.atWeekend).toBeUndefined();
    expect(cleanCardio({ ...plan({ at: '07:00' }), atWeekend: '9am' } as unknown as CardioPlan)?.atWeekend).toBe(
      undefined,
    );
  });
  it('each planned session takes the weekday or the weekend time by its day: all four ways', () => {
    expect(timesBy(plan({ at: '07:00', atWeekend: '09:00' }))).toEqual({ 2: '07:00', 4: '07:00', 6: '09:00' });
    expect(timesBy(plan({ at: '07:00', atWeekend: '' }))).toEqual({ 2: '07:00', 4: '07:00', 6: undefined });
    expect(timesBy(plan({ atWeekend: '09:00' }))).toEqual({ 2: undefined, 4: undefined, 6: '09:00' });
    expect(timesBy(plan())).toEqual({ 2: undefined, 4: undefined, 6: undefined });
    // The switch off: the weekends take the start time, as before.
    expect(timesBy(plan({ at: '07:00' }))).toEqual({ 2: '07:00', 4: '07:00', 6: '07:00' });
  });
  it('a set session keeps its own time (or none), at weekends too', () => {
    const w = weekPlan({
      plan: plan({
        at: '07:00',
        atWeekend: '09:00',
        perWeek: 4,
        fixed: [
          { id: 'c1', day: 0, act: 'cycle', type: 'easy', at: '11:00' },
          { id: 'c2', day: 1, act: 'swim', type: 'easy' },
        ],
      }),
      date: MON,
    });
    expect(w.sessions.find((s) => s.id === 'c1')?.at).toBe('11:00');
    expect(w.sessions.find((s) => s.id === 'c2')?.at).toBeUndefined();
    expect(w.sessions.find((s) => !s.fixed && s.day === 6)?.at).toBe('09:00');
  });
  it('the week (Today, Plan week and reminders read it) places a Saturday run at the weekend time', () => {
    const r = saveCardio(cfg(), plan({ at: '07:00', atWeekend: '09:00' }), MON);
    if (!r.ok) throw new Error(r.problem);
    // The Worker cleans the plan with the same rule (validate.ts cleanDoc → cleanCardio).
    expect(exerciseOf(cleanDoc('cfg', { t: 1, data: r.cfg }).data).plan?.cardio?.atWeekend).toBe('09:00');
    putPlan(r.cfg);
    const at = (i: number) => placeDay(addD(MON, i)).find((p) => p.kind === 'cardio')?.s;
    expect(at(1)).toBe('07:00');
    expect(at(5)).toBe('09:00');
  });
});

describe('Cardio page: Different time at weekends, as the gym has it', () => {
  it('asked only with a Saturday or Sunday among the days you could do cardio', () => {
    firstRun();
    expect(F.weekendCardio(runner())).toBe(true);
    expect(F.weekendCardio(runner({ cardioAvail: [1, 3, 5], cardioLong: 'none' }))).toBe(false);
    expect(F.weekendCardio(runner({ cardioAvail: [1, 3, 0], cardioLong: 0 }))).toBe(true);
    expect(F.weekendCardio(runner({ cardioActs: [] }))).toBe(false);
  });
  it('off to start: nothing filled in', () => {
    expect(F.exDraft().cardioTimeWeekend).toBeNull();
  });
  it('drawn under Cardio start time only with a weekend day to do cardio on; on, the weekend time is empty', async () => {
    await begin();
    const off = await drawn('exercise', 'ex-cardio-week', runner());
    expect(off).toMatch(
      /data-q="cardio-weekend".*role="switch" aria-checked="false"[^>]*>.*Different time at weekends/,
    );
    expect(off.indexOf('Cardio start time')).toBeLessThan(off.indexOf('Different time at weekends'));
    expect(off).not.toContain('Weekend start time');
    const on = await drawn('exercise', 'ex-cardio-week', runner({ cardioTimeWeekend: '' }));
    expect(on).toMatch(/data-q="cardio-weekend".*aria-checked="true"/);
    expect(on).toMatch(/data-q="cardio-time-weekend".*Weekend cardio start time \(optional\).*Not set/);
    expect(
      await drawn('exercise', 'ex-cardio-week', runner({ cardioAvail: [1, 3, 5], cardioLong: 'none' })),
    ).not.toContain('Different time at weekends');
  });
  it('saved with the plan only when on and asked; comes back when Exercise opens again', () => {
    firstRun();
    const fill = (o: Partial<F.ExDraft>) => F.fillCardio(F.fillExercise(runner(o)));
    expect(fill({ cardioTime: '07:00', cardioTimeWeekend: '09:00' })).toMatchObject({
      at: '07:00',
      atWeekend: '09:00',
    });
    expect(fill({ cardioTime: '07:00', cardioTimeWeekend: '' })).toMatchObject({ at: '07:00', atWeekend: '' });
    expect(fill({ cardioTime: '', cardioTimeWeekend: '09:00' }).atWeekend).toBe('09:00');
    expect(fill({ cardioTime: '07:00', cardioTimeWeekend: null }).atWeekend).toBeUndefined();
    // No weekend cardio day: the switch isn't there, so nothing is kept for it.
    expect(
      fill({ cardioAvail: [1, 3, 5], cardioLong: 'none', cardioTime: '07:00', cardioTimeWeekend: '09:00' }).atWeekend,
    ).toBeUndefined();
    expect(F.saveArea('exercise', runner({ cardioTime: '07:00', cardioTimeWeekend: '09:00' }))).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio).toMatchObject({ at: '07:00', atWeekend: '09:00' });
    expect(F.draftOf('exercise')).toMatchObject({ cardioTime: '07:00', cardioTimeWeekend: '09:00' });
    expect(F.saveArea('exercise', { ...F.draftOf('exercise'), cardioTimeWeekend: null })).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio?.atWeekend).toBeUndefined();
    expect(F.draftOf('exercise').cardioTimeWeekend).toBeNull();
  });
  it('kept on this phone between pages, cleaned when read back', () => {
    firstRun();
    F.keepDraft('exercise', runner({ cardioTimeWeekend: '09:00' }));
    F._resetFlowForTest();
    expect(F.draftOf('exercise').cardioTimeWeekend).toBe('09:00');
  });
  it('the Times row and its sheet say both times the gym’s way', () => {
    firstRun();
    const say = (o: Partial<F.ExDraft>): string => {
      expect(F.saveArea('exercise', runner(o))).toBeNull();
      return F.cardioTimes();
    };
    expect(say({ cardioTime: '07:00', cardioTimeWeekend: '09:00' })).toBe('07:00, weekends 09:00');
    expect(F.timesNow()).toBe('Cardio 07:00, weekends 09:00');
    expect(say({ cardioTime: '07:00', cardioTimeWeekend: '' })).toBe('on weekdays 07:00');
    expect(say({ cardioTime: '', cardioTimeWeekend: '09:00' })).toBe('at weekends 09:00');
    expect(say({ cardioTime: '07:00', cardioTimeWeekend: null })).toBe('07:00');
    expect(say({ cardioTime: '', cardioTimeWeekend: null })).toBe('');
  });
  it('with the switch on, the line under the weekday time says weekdays (walkthrough, 31 Dec), as the gym’s', () => {
    expect(F.cardioTimeLine(runner({ cardioTime: '', cardioTimeWeekend: '09:00' }))).toBe(
      'Leave blank for any time on weekdays.',
    );
    expect(F.cardioTimeLine(runner({ cardioTime: '', cardioTimeWeekend: null }))).toBe(
      'Leave blank for any time that day.',
    );
  });
  it('a weekend time alone is a time set: Your day comes on with it', async () => {
    await begin();
    // Your day switched off (as from Settings): a time set brings it back.
    A.setPlanner(false);
    expect(areaOn('planner')).toBe(false);
    expect(F.saveArea('exercise', runner({ cardioTime: '', cardioTimeWeekend: '09:00' }))).toBeNull();
    expect(areaOn('planner')).toBe(true);
  });
});

/** Spanish, 60 minutes on Monday, Wednesday and Saturday. */
const spanish = (o: Partial<F.SubjectDraft> = {}): F.SubjectDraft => ({
  ...F.subjectDraft(),
  name: 'Spanish',
  target: 'daily',
  mins: 60,
  preset: 'custom',
  days: [1, 3, 6],
  ...o,
});
const studying = (o: Partial<F.StudyDraft> = {}, sub: Partial<F.SubjectDraft> = {}): F.StudyDraft => ({
  subjects: [spanish(sub)],
  gone: [],
  ...o,
});
const studyOn = (d: number) => (cfg().schedule[d] ?? []).find((b) => b.kind === 'study');
/** A first run with Your day answered, so study is placed on the week. */
async function withDay(): Promise<void> {
  await begin();
  (await import('../../src/app/lib/actions.ts')).setPlanner(true);
  expect(F.saveArea('planner', { ...F.weekDraft(), wake: '07:00', bed: '22:30', works: false })).toBeNull();
}

describe('Study page: Different time at weekends, as the gym has it', () => {
  it('asked only with study days on a weekday and on a Saturday or Sunday', () => {
    expect(F.weekendStudy(studying())).toBe(true);
    expect(F.weekendStudy(studying({}, { days: [1, 3, 5] }))).toBe(false);
    expect(F.weekendStudy(studying({}, { days: [0, 2] }))).toBe(true);
    // Weekend days only: the study time is the weekends' already (31 Dec follow-up).
    expect(F.weekendStudy(studying({}, { days: [0] }))).toBe(false);
    // A weekly target has no days, so no time at all.
    expect(F.weekendStudy(studying({}, { target: 'weekly', days: [] }))).toBe(false);
  });
  it('off to start: nothing filled in', () => {
    expect(F.studyDraft().timeWeekend ?? null).toBeNull();
  });
  it('drawn under Study time only with a weekend study day; on, the weekend time is empty', async () => {
    await begin();
    const off = await drawn('study', 'study', studying({ time: '19:30' }));
    expect(off).toMatch(/data-q="study-weekend".*role="switch" aria-checked="false"[^>]*>.*Different time at weekends/);
    expect(off.indexOf('Study time (optional)')).toBeLessThan(off.indexOf('Different time at weekends'));
    expect(off).not.toContain('Weekend start time');
    const on = await drawn('study', 'study', studying({ time: '19:30', timeWeekend: '' }));
    expect(on).toMatch(/data-q="study-weekend".*aria-checked="true"/);
    expect(on).toMatch(/data-q="study-time-weekend".*Weekend study time \(optional\).*Not set/);
    expect(await drawn('study', 'study', studying({}, { days: [1, 3, 5] }))).not.toContain(
      'Different time at weekends',
    );
  });
  it('kept in set-up beside the study time, cleaned as the Worker cleans it', () => {
    const keep = (o: Record<string, unknown>) => cleanDoc('cfg', { t: 1, data: { settings: { setup: o } } }).data;
    expect(setupOf(keep({ studyAt: '19:30', studyAtWeekend: '10:00' })).studyAtWeekend).toBe('10:00');
    expect(setupOf(keep({ studyAt: '19:30', studyAtWeekend: '' })).studyAtWeekend).toBe('');
    expect(setupOf(keep({ studyAtWeekend: '10:00' })).studyAtWeekend).toBe('10:00');
    expect(setupOf(keep({ studyAtWeekend: '' })).studyAtWeekend).toBeUndefined();
    expect(setupOf(keep({ studyAt: '19:30', studyAtWeekend: '19:30' })).studyAtWeekend).toBeUndefined();
    expect(setupOf(keep({ studyAt: '19:30', studyAtWeekend: 'later' })).studyAtWeekend).toBeUndefined();
  });
  it('each study block takes the weekday or the weekend time by its day: all four ways', async () => {
    await withDay();
    const at = (o: Partial<F.StudyDraft>): (string | undefined)[] => {
      expect(F.saveArea('study', studying(o))).toBeNull();
      return [1, 3, 6].map((d) => studyOn(d)?.s);
    };
    expect(at({ time: '19:30', timeWeekend: '10:00' })).toEqual(['19:30', '19:30', '10:00']);
    expect(at({ time: '19:30', timeWeekend: '' })).toEqual(['19:30', '19:30', '']);
    expect(at({ time: '', timeWeekend: '10:00' })).toEqual(['', '', '10:00']);
    expect(at({ time: '', timeWeekend: '' })).toEqual(['', '', '']);
    // Off: the weekends take the study time, as before.
    expect(at({ time: '19:30', timeWeekend: null })).toEqual(['19:30', '19:30', '19:30']);
  });
  it('every later save of the plan places it again (docs.ts save → placeStudyIn), a weekend time alone too', async () => {
    await withDay();
    expect(F.saveArea('study', studying({ time: '', timeWeekend: '10:00' }))).toBeNull();
    const sat = studyOn(6);
    if (!sat) throw new Error('no Saturday study');
    Object.assign(sat, { s: '', e: '' });
    save('cfg');
    expect(studyOn(6)).toMatchObject({ s: '10:00', e: '11:00' });
    expect(studyOn(1)?.s).toBe('');
  });
  it('saved only when on and asked; comes back when Study opens again', async () => {
    await withDay();
    expect(F.saveArea('study', studying({ time: '19:30', timeWeekend: '10:00' }))).toBeNull();
    expect(setupOf()).toMatchObject({ studyAt: '19:30', studyAtWeekend: '10:00' });
    F._resetFlowForTest();
    expect(F.draftOf('study')).toMatchObject({ time: '19:30', timeWeekend: '10:00' });
    expect(F.saveArea('study', { ...F.draftOf('study'), timeWeekend: null })).toBeNull();
    expect(setupOf().studyAtWeekend).toBeUndefined();
    F._resetFlowForTest();
    expect(F.draftOf('study').timeWeekend ?? null).toBeNull();
    // No weekend study day: the switch isn't there, so nothing is kept for it.
    expect(F.saveArea('study', studying({ time: '19:30', timeWeekend: '10:00' }, { days: [1, 3, 5] }))).toBeNull();
    expect(setupOf().studyAtWeekend).toBeUndefined();
  });
  it('kept on this phone between pages, cleaned when read back', async () => {
    await begin();
    F.keepDraft('study', studying({ time: '19:30', timeWeekend: '10:00' }));
    F._resetFlowForTest();
    expect(F.draftOf('study').timeWeekend).toBe('10:00');
  });
  it('the Times row and its sheet say both times the gym’s way', async () => {
    await withDay();
    const say = (o: Partial<F.StudyDraft>): string => {
      expect(F.saveArea('study', studying(o))).toBeNull();
      return F.studyTimesWords();
    };
    expect(say({ time: '19:30', timeWeekend: '10:00' })).toBe('19:30, weekends 10:00');
    expect(F.timesNow()).toBe('Study 19:30, weekends 10:00');
    expect(say({ time: '19:30', timeWeekend: '' })).toBe('on weekdays 19:30');
    expect(say({ time: '', timeWeekend: '10:00' })).toBe('at weekends 10:00');
    expect(say({ time: '19:30', timeWeekend: null })).toBe('19:30');
    expect(say({ time: '', timeWeekend: null })).toBe('');
  });
  it('with the switch on, the line under the weekday time says weekdays (walkthrough, 31 Dec), as the gym’s', () => {
    expect(F.studyTimeLine(studying({ time: '', timeWeekend: '10:00' }))).toBe('Leave blank for any time on weekdays.');
    expect(F.studyTimeLine(studying({ time: '', timeWeekend: null }))).toBe('Leave blank for any time that day.');
  });
  it('a weekend time alone is a time set: Your day comes on with it, and the study is placed', async () => {
    await begin();
    // Your day switched off (as from Settings): a time set brings it back.
    A.setPlanner(false);
    expect(areaOn('planner')).toBe(false);
    expect(F.saveArea('study', studying({ time: '', timeWeekend: '10:00' }))).toBeNull();
    expect(areaOn('planner')).toBe(true);
    expect(F.studyUnplaced()).toEqual([]);
  });
});

describe('Review of 31 Dec: goal plans, the hint lines, the Times line and Settings’ study plans', () => {
  it('a goal plan in place counts its days: a Saturday long run shows the switch (SHOULD 2)', () => {
    firstRun();
    const goal = plan({
      own: true,
      days: undefined,
      fixed: [],
      goal: { dist: '10k', days: [2, 4, 6], longDay: 6, from: 50, start: MON },
    });
    const r = saveCardio(cfg(), goal, MON);
    if (!r.ok) throw new Error(r.problem);
    putPlan(r.cfg);
    expect(exerciseOf(cfg()).plan?.cardio?.goal?.days).toEqual([2, 4, 6]);
    // The set-up answers alone place nothing at the weekend; the goal's Saturday long run does.
    expect(F.weekendCardio(runner({ cardioAvail: [1, 3, 5], cardioLong: 'none' }))).toBe(true);
  });
  it('the “Leave blank” line stays while the switch is hidden, whatever it held (NIT 4)', () => {
    const blank = 'Leave blank for any time that day.';
    expect(
      F.gymTimeLine(both({ gymTime: '', gymTimeWeekend: '10:00', liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] })),
    ).toBe(`${blank} Study and cardio can’t be planned around a workout with no time.`);
    expect(
      F.cardioTimeLine(
        runner({ cardioAvail: [1, 3, 5], cardioLong: 'none', cardioTime: '', cardioTimeWeekend: '09:00' }),
      ),
    ).toBe(blank);
    expect(F.studyTimeLine(studying({ time: '', timeWeekend: '10:00' }, { days: [1, 3, 5] }))).toBe(blank);
  });
  it('the Times line reads the plan’s own times, not a one-day change on Saturday (NIT 5)', () => {
    firstRun();
    expect(F.saveArea('exercise', runner({ cardioTime: '07:00', cardioTimeWeekend: '09:00' }))).toBeNull();
    const sat = addD(lookMonday(), 5),
      run = placeDay(sat).find((p) => p.kind === 'cardio')?.cardio;
    if (!run) throw new Error('no Saturday run');
    expect(A.planAt(sat, cardioAt(run.id), { s: '11:00', e: '11:45' })).toBe(true);
    expect(placeDay(sat).find((p) => p.kind === 'cardio')?.s).toBe('11:00');
    expect(F.cardioTimes()).toBe('07:00, weekends 09:00');
  });
  it('Settings’ study plans: no weekend study day left, the weekend time goes (SHOULD 6)', async () => {
    await withDay();
    expect(F.saveArea('study', studying({ time: '19:30', timeWeekend: '10:00' }))).toBeNull();
    const [p] = studyPlans();
    if (!p) throw new Error('no plan');
    // Still a Saturday: kept.
    expect(savePlans([{ ...p, days: [0, 60, 0, 60, 0, 0, 60] }], MON).ok).toBe(true);
    expect(setupOf().studyAtWeekend).toBe('10:00');
    // Weekdays only: gone, so it can't come back by itself with a weekend day added later.
    expect(savePlans([{ ...p, days: [0, 60, 0, 60, 0, 60, 0] }], MON).ok).toBe(true);
    expect(setupOf().studyAtWeekend).toBeUndefined();
    expect(setupOf().studyAt).toBe('19:30');
  });
});

describe('Cardio matches study: the weekend time goes once no planned session can land at a weekend (31 Dec)', () => {
  const kept = (p: CardioPlan): string | undefined => {
    const r = saveCardio(cfg(), p, MON);
    if (!r.ok) throw new Error(r.problem);
    return exerciseOf(r.cfg).plan?.cardio?.atWeekend;
  };
  const times = { at: '07:00', atWeekend: '09:00' };
  it('a suggested week: kept while its days have a Saturday or Sunday (or are all seven), else gone', () => {
    firstRun();
    expect(kept(plan({ ...times, days: [2, 4, 6] }))).toBe('09:00');
    expect(kept(plan({ ...times, days: undefined }))).toBe('09:00');
    expect(kept(plan({ ...times, days: [1, 3, 5] }))).toBeUndefined();
    // A set session at the weekend keeps its own time, so it doesn't count.
    expect(
      kept(plan({ ...times, days: [1, 3, 5], fixed: [{ id: 'c1', day: 6, act: 'cycle', type: 'easy', at: '11:00' }] })),
    ).toBeUndefined();
  });
  it('your own week: kept while a listed session takes the time at a weekend (or on any day), else gone', () => {
    firstRun();
    const own = (fixed: CardioPlan['fixed']) => plan({ ...times, own: true, days: undefined, fixed });
    expect(kept(own([{ id: 'c1', day: 0, act: 'run', type: 'easy' }]))).toBe('09:00');
    expect(kept(own([{ id: 'c1', day: 2, act: 'run', type: 'easy', any: true }]))).toBe('09:00');
    expect(kept(own([{ id: 'c1', day: 2, act: 'run', type: 'easy' }]))).toBeUndefined();
    // A class keeps its timetable's time, and a session with its own time keeps it.
    expect(kept(own([{ id: 'c1', day: 6, act: 'class', type: 'easy', cls: 'spin' }]))).toBeUndefined();
    expect(kept(own([{ id: 'c1', day: 6, act: 'run', type: 'easy', at: '08:00' }]))).toBeUndefined();
  });
  it('a goal plan: kept while its run days have a Saturday or Sunday, else gone', () => {
    firstRun();
    const goal = (days: number[], longDay: number) =>
      plan({
        ...times,
        own: true,
        days: undefined,
        fixed: [],
        goal: { dist: '10k', days, longDay, from: 50, start: MON },
      });
    expect(kept(goal([2, 4, 6], 6))).toBe('09:00');
    expect(kept(goal([1, 3, 5], 5))).toBeUndefined();
  });
  it('a goal plan on weekdays only keeps it with a fourth easy session picked (it can land on any free day)', () => {
    firstRun();
    const g = plan({
      ...times,
      own: true,
      days: undefined,
      fixed: [],
      goal: { dist: 'marathon', days: [1, 3, 5], longDay: 5, from: 90, start: MON, fourth: 'run' },
    });
    // A fourth session is kept only where it fits (a half or marathon on three run days): this plan really has one.
    expect(cleanCardio(g)?.goal?.fourth).toBe('run');
    expect(kept(g)).toBe('09:00');
  });
  it('with a goal plan in place the switch follows the goal alone: weekday runs and no fourth session, no switch', () => {
    firstRun();
    const r = saveCardio(
      cfg(),
      plan({
        own: true,
        days: undefined,
        fixed: [],
        goal: { dist: '10k', days: [1, 3, 5], longDay: 5, from: 50, start: MON },
      }),
      MON,
    );
    if (!r.ok) throw new Error(r.problem);
    putPlan(r.cfg);
    // Set-up's own answers have a Saturday, but the goal's runs are what the time is for.
    expect(F.weekendCardio(runner())).toBe(false);
  });
});

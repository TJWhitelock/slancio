// "Different time at weekends" for the gym, planned cardio and study (31 Dec, Tom: "during the week I go at x time but
// on weekends it's a different time or not specific ... the same for cardio" and study). One switch component and
// shared rules (weektimes.ts) for all three. Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { areaOn } from '../../src/app/lib/areas.ts';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { placeDay } from '../../src/app/lib/planner.ts';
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
  it('asked only with a planned cardio day on a Saturday or Sunday', () => {
    firstRun();
    expect(F.weekendCardio(runner())).toBe(true);
    expect(F.weekendCardio(runner({ cardioAvail: [1, 3, 5], cardioLong: 'none' }))).toBe(false);
    expect(F.weekendCardio(runner({ cardioAvail: [1, 3, 0], cardioLong: 0 }))).toBe(true);
    expect(F.weekendCardio(runner({ cardioActs: [] }))).toBe(false);
  });
  it('off to start: nothing filled in', () => {
    expect(F.exDraft().cardioTimeWeekend).toBeNull();
  });
  it('drawn under Cardio start time only with a weekend cardio day; on, the weekend time is empty', async () => {
    await begin();
    const off = await drawn('exercise', 'ex-cardio', runner());
    expect(off).toMatch(
      /data-q="cardio-weekend".*role="switch" aria-checked="false"[^>]*>.*Different time at weekends/,
    );
    expect(off.indexOf('Cardio start time')).toBeLessThan(off.indexOf('Different time at weekends'));
    expect(off).not.toContain('Weekend start time');
    const on = await drawn('exercise', 'ex-cardio', runner({ cardioTimeWeekend: '' }));
    expect(on).toMatch(/data-q="cardio-weekend".*aria-checked="true"/);
    expect(on).toMatch(/data-q="cardio-time-weekend".*Weekend start time \(optional\).*Not set/);
    expect(await drawn('exercise', 'ex-cardio', runner({ cardioAvail: [1, 3, 5], cardioLong: 'none' }))).not.toContain(
      'Different time at weekends',
    );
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
  it('no “leave blank” line under Cardio start time while only the weekend has a time, as the gym’s', () => {
    expect(F.cardioTimeLine(runner({ cardioTime: '', cardioTimeWeekend: '09:00' }))).toBe('');
    expect(F.cardioTimeLine(runner({ cardioTime: '', cardioTimeWeekend: '' }))).toBe(
      'Leave blank for any time that day.',
    );
  });
  it('a weekend time alone is a time set: Your day comes on with it', async () => {
    await begin();
    expect(areaOn('planner')).toBe(false);
    expect(F.saveArea('exercise', runner({ cardioTime: '', cardioTimeWeekend: '09:00' }))).toBeNull();
    expect(areaOn('planner')).toBe(true);
  });
});

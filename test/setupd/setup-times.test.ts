// Times in set-up (onboarding feedback, 30 Dec, points 3 and 3b): Your training week's Start time is optional (none is
// any time that day, shown under Today's "Any time today" with no reminder), and with a Saturday or Sunday to lift on
// a "Different time at weekends" switch opens an optional "Weekend start time", empty to start. Each gym block takes
// the weekdays' or the weekends' time, or none. Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { needsSetup } from '../../src/app/lib/areas.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { timeline } from '../../src/app/lib/dated.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { planSchedule } from '../../src/app/lib/remind.ts';
import { splitDay } from '../../src/app/lib/today.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { freshEach, src, store } from './helpers.ts';

freshEach();

const MON = '2026-12-28';
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
const run = (): FirstRun => ({
  first: 'Sam',
  last: 'Kerr',
  handle: '',
  sex: 'female',
  born: '1996-03',
  areas: { exercise: true, study: true, diet: false, planner: false },
  pic: null,
});
/** A slim first run, with Your day switched on to set up (as a time set brings it), unless `day` is false. */
async function begin(day = true): Promise<void> {
  loadDocs();
  F._resetFlowForTest();
  F.startQuick();
  expect(await finishFirstRun(run(), false, deps)).toBe(true);
  if (day) (await import('../../src/app/lib/actions.ts')).setPlanner(true);
}
/** Your day as answered: up at 07:00, to bed at 22:30, no set work hours. */
const day = (o: Partial<F.WeekDraft> = {}): F.WeekDraft => ({
  ...F.weekDraft(),
  wake: '07:00',
  bed: '22:30',
  works: false,
  ...o,
});
/** Weight training at a gym, 3 sessions of 45 minutes on Monday, Wednesday and Saturday, no cardio. */
const lifter = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  cardioSet: 'no',
  gym: true,
  place: 'gym',
  level: 'some',
  aim: 'muscle',
  liftAvail: [1, 3, 6],
  cardioAvail: [1, 3, 6],
  lifts: 3,
  liftMins: 45,
  ...o,
});
const gymOn = (d: number) => (cfg().schedule[d] ?? []).find((b) => b.kind === 'gym');
const days = () => exerciseOf(cfg()).plan?.split?.weekdays ?? [];
const weekend = (d: number) => d === 0 || d === 6;
/** Your day on and answered first (as in Settings later), so Exercise's save writes the gym blocks. */
async function timesWithDay(): Promise<void> {
  await begin();
  expect(F.saveArea('planner', day())).toBeNull();
}

describe('Point 3: a different time at weekends', () => {
  it('asked only with a Saturday or Sunday among the days you could lift', async () => {
    await begin();
    expect(F.weekendGym(lifter())).toBe(true);
    expect(F.weekendGym(lifter({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }))).toBe(false);
    expect(F.weekendGym(lifter({ liftAvail: [0, 2, 4], cardioAvail: [0, 2, 4] }))).toBe(true);
  });
  it('off to start, and the weekend time starts empty: nothing pre-filled', () => {
    expect(F.exDraft().gymTimeWeekend).toBeNull();
    expect(F.draftGymTimes(lifter({ gymTime: '18:00' }))).toEqual({ wk: '18:00', we: '18:00' });
    expect(F.draftGymTimes(lifter({ gymTime: '18:00', gymTimeWeekend: '' }))).toEqual({ wk: '18:00', we: '' });
  });
  it('saved: weekday workouts at the Start time, weekend ones at the Weekend start time', async () => {
    await timesWithDay();
    expect(F.saveArea('exercise', lifter({ gymTime: '18:00', gymTimeWeekend: '10:00' }))).toBeNull();
    expect(days()).toHaveLength(3);
    for (const d of days()) {
      const b = gymOn(d);
      expect([d, b?.s, b?.e]).toEqual(weekend(d) ? [d, '10:00', '10:45'] : [d, '18:00', '18:45']);
    }
    expect(days().some(weekend)).toBe(true);
  });
  it('the switch off: the weekends take the Start time', async () => {
    await timesWithDay();
    expect(F.saveArea('exercise', lifter({ gymTime: '18:00' }))).toBeNull();
    for (const d of days()) expect(gymOn(d)?.s).toBe('18:00');
  });
  it('a weekend time added later with the weekday time unchanged still moves the weekend workout (not skipped)', async () => {
    await timesWithDay();
    expect(F.saveArea('exercise', lifter({ gymTime: '18:00' }))).toBeNull();
    F._resetFlowForTest();
    expect(F.saveArea('exercise', { ...F.draftOf('exercise'), gymTimeWeekend: '10:00' })).toBeNull();
    expect(gymOn(6)?.s).toBe('10:00');
    expect(gymOn(1)?.s).toBe('18:00');
  });
  it('times unchanged: a weekday made the person’s own keeps its time, and only the length follows (L1 review M2)', async () => {
    await timesWithDay();
    expect(F.saveArea('exercise', lifter({ gymTime: '18:00', gymTimeWeekend: '10:00' }))).toBeNull();
    for (const b of cfg().schedule[3] ?? []) if (b.kind === 'gym') Object.assign(b, { s: '07:00', e: '07:45' });
    F._resetFlowForTest();
    expect(F.saveArea('exercise', { ...F.draftOf('exercise'), liftMins: 60 })).toBeNull();
    expect(gymOn(3)?.s).toBe('07:00');
    expect([gymOn(1)?.s, gymOn(6)?.s]).toEqual(['18:00', '10:00']);
  });
  it('comes back from the plan when Exercise is opened again; one time for all: the switch off', async () => {
    await timesWithDay();
    expect(F.saveArea('exercise', lifter({ gymTime: '18:00', gymTimeWeekend: '10:00' }))).toBeNull();
    F._resetFlowForTest();
    expect(F.draftOf('exercise')).toMatchObject({ gymTime: '18:00', gymTimeWeekend: '10:00' });
    expect(F.saveArea('exercise', { ...F.draftOf('exercise'), gymTimeWeekend: null })).toBeNull();
    F._resetFlowForTest();
    expect(F.draftOf('exercise')).toMatchObject({ gymTime: '18:00', gymTimeWeekend: null });
  });
  it('kept on this phone while Exercise is still to set up, and cleaned when read back', async () => {
    await begin();
    F.keepDraft('exercise', lifter({ gymTime: '18:00', gymTimeWeekend: '10:00' }));
    F._resetFlowForTest();
    expect(F.draftOf('exercise').gymTimeWeekend).toBe('10:00');
    const k = [...store.keys()].find((x) => x.includes('setupdraft')) as string,
      o = JSON.parse(store.get(k) as string);
    o.exercise.gymTimeWeekend = '25:99';
    store.set(k, JSON.stringify(o));
    F._resetFlowForTest();
    expect(F.draftOf('exercise').gymTimeWeekend).toBe('');
  });
  it('Your day still to set up: both times wait in its answers, and its save writes them', async () => {
    await begin();
    expect(needsSetup('planner')).toBe(true);
    expect(F.saveArea('exercise', lifter({ gymTime: '18:00', gymTimeWeekend: '10:00' }))).toBeNull();
    // F3, H1: the workouts are on the week from Exercise's save, at no time until Your day gives them theirs.
    expect([gymOn(1)?.s, gymOn(6)?.s]).toEqual(['', '']);
    expect(F.draftOf('planner')).toMatchObject({ gymTime: '18:00', gymTimeWeekend: '10:00' });
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '07:00', bed: '22:30', works: false })).toBeNull();
    expect(gymOn(6)?.s).toBe('10:00');
    expect(gymOn(1)?.s).toBe('18:00');
  });
  it('the Times row: "Gym 18:00, weekends 10:00"', async () => {
    await timesWithDay();
    expect(F.saveArea('exercise', lifter({ gymTime: '18:00', gymTimeWeekend: '10:00' }))).toBeNull();
    expect(F.timesNow()).toBe('Gym 18:00, weekends 10:00');
    expect(F.gymTimesWords({ wk: '18:00', we: '18:00' })).toBe('18:00');
    expect(F.gymTimesWords({ we: '10:00' })).toBe('10:00');
  });
  it('Your training week draws the switch, and the weekend field only once it is on', async () => {
    await begin();
    F.flowView();
    const page = async (d: F.ExDraft): Promise<string> => {
      F.keepDraft('exercise', d);
      F.goPage('exercise', 'ex-lift-week');
      const { SetupFlow } = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
      )) as { SetupFlow: FunctionComponent<{ view: string }> };
      return renderToStaticMarkup(createElement(SetupFlow, { view: 'exercise' }));
    };
    const off = await page(lifter());
    expect(off).toMatch(/role="switch" aria-checked="false"[^>]*>.*Different time at weekends/);
    expect(off).not.toContain('Weekend start time');
    const on = await page(lifter({ gymTimeWeekend: '' }));
    expect(on).toContain('aria-checked="true"');
    expect(on).toMatch(/Weekend start time.*Not set/);
    expect(await page(lifter({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5] }))).not.toContain(
      'Different time at weekends',
    );
  });
});

describe('Point 3b: the start time is optional; none is any time that day', () => {
  it('Next no longer asks for it', async () => {
    await begin();
    expect(F.exGaps('ex-lift-week', lifter({ gymTime: '' }))).toEqual([]);
  });
  it('one short line beside it while it is blank, saying what blank means; none once a time is set (Tom, 01:42)', () => {
    expect(F.gymTimeLine(lifter({ gymTime: '' }))).toBe(
      'Leave blank for any time that day. Study and cardio can’t be planned around a workout with no time.',
    );
    expect(F.gymTimeLine(lifter({ gymTime: '21:00' }))).toBe('');
    const page = src('app/views/setup/YourWeek.tsx');
    expect(page).toMatch(
      /label=\{F\.gymWeekendOn\(d\) \? 'Weekday start time \(optional\)' : 'Start time \(optional\)'\}[\s\S]{0,120}line=\{F\.gymTimeLine\(d\)\}[\s\S]{0,20}optional/,
    );
  });
  it('no time: each workout at no time (its minutes kept), any time that day on Today, and no reminder', async () => {
    await timesWithDay();
    expect(F.saveArea('exercise', lifter({ gymTime: '' }))).toBeNull();
    for (const d of days()) expect(gymOn(d)).toMatchObject({ s: '', e: '', m: 45 });
    const d = addD(MON, days()[0] === 0 ? 6 : (days()[0] ?? 1) - 1),
      parts = splitDay(timeline(d));
    expect(parts.anytime.some((x) => x.k === 'block' && x.b.kind === 'gym')).toBe(true);
    expect(parts.schedule.some((x) => x.k === 'block' && x.b.kind === 'gym')).toBe(false);
    expect(planSchedule(MON).filter(([, k]) => k === 'w')).toEqual([]);
    expect(F.timesNow()).not.toContain('Gym');
  });
  it('only a weekend time: the weekdays at no time; only a weekday time: the weekends at none', async () => {
    await timesWithDay();
    expect(F.saveArea('exercise', lifter({ gymTime: '', gymTimeWeekend: '10:00' }))).toBeNull();
    expect(gymOn(6)).toMatchObject({ s: '10:00', e: '10:45' });
    expect(gymOn(1)).toMatchObject({ s: '', e: '', m: 45 });
    expect(F.timesNow()).toBe('Gym at weekends 10:00');
    F._resetFlowForTest();
    expect(F.draftOf('exercise')).toMatchObject({ gymTime: '', gymTimeWeekend: '10:00' });
    expect(F.saveArea('exercise', lifter({ gymTime: '18:00', gymTimeWeekend: '' }))).toBeNull();
    expect(gymOn(1)).toMatchObject({ s: '18:00', e: '18:45' });
    expect(gymOn(1)?.m).toBeUndefined();
    expect(gymOn(6)).toMatchObject({ s: '', e: '', m: 45 });
    expect(F.timesNow()).toBe('Gym on weekdays 18:00');
    // The weekend workout is reminded at no time; the weekday ones at 18:00.
    const w = planSchedule(MON).filter(([, k]) => k === 'w');
    expect(w.length).toBeGreaterThan(0);
    expect(w.every(([at]) => at.endsWith('T18:00'))).toBe(true);
  });
  it('a time taken off later: the workouts go to no time; a new length then follows for them too', async () => {
    await timesWithDay();
    expect(F.saveArea('exercise', lifter({ gymTime: '18:00' }))).toBeNull();
    F._resetFlowForTest();
    expect(F.saveArea('exercise', { ...F.draftOf('exercise'), gymTime: '' })).toBeNull();
    for (const d of days()) expect(gymOn(d)).toMatchObject({ s: '', e: '', m: 45 });
    F._resetFlowForTest();
    expect(F.saveArea('exercise', { ...F.draftOf('exercise'), liftMins: 60 })).toBeNull();
    for (const d of days()) expect(gymOn(d)?.s).toBe('');
    expect(gymOn(days()[0] ?? 1)?.m).toBeGreaterThan(45);
  });
  it('Your day still to set up: no time waits in its answers too, and its save writes workouts at no time', async () => {
    await begin();
    expect(needsSetup('planner')).toBe(true);
    expect(F.saveArea('exercise', lifter({ gymTime: '' }))).toBeNull();
    expect(F.draftOf('planner')).toMatchObject({ gymTime: '', gymTimeWeekend: '' });
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '07:00', bed: '22:30', works: false })).toBeNull();
    for (const d of days()) expect(gymOn(d)).toMatchObject({ s: '', e: '', m: 45 });
  });
});

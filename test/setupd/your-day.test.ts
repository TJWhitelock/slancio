// Your day asked in set-up (onboarding feedback, 30 Dec, point 4): with Days and times, the first run no longer sets
// wake-up at 07:00 and bedtime at 22:30 and marks Your day as set up. Your day stays in the flow, still to set up, with
// no wake-up or bedtime, and its page (Wake up, Go to bed, work) shows; wake-up and bedtime must be given, work as the
// page has it. The same from Your first week's Plan by. What reads wake-up and bedtime (the planner's frame, study
// placement, quiet hours) then reads the person's own. Just the days asks nothing. Made-up people; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { areaOn, needsSetup } from '../../src/app/lib/areas.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { ctxNow, pagesOf } from '../../src/app/lib/pages.ts';
import { frameOf } from '../../src/app/lib/planner.ts';
import { quietNight } from '../../src/app/lib/remind.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { freshEach, src } from './helpers.ts';

freshEach();

const MON = '2026-12-28';
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
const run = (planBy: FirstRun['planBy']): FirstRun => ({
  first: 'Sam',
  last: 'Kerr',
  handle: '',
  sex: 'female',
  born: '1996-03',
  areas: { exercise: true, study: true, diet: false, planner: false },
  planBy,
  pic: null,
});
async function begin(planBy: FirstRun['planBy']): Promise<void> {
  loadDocs();
  F._resetFlowForTest();
  F.startQuick();
  expect(await finishFirstRun(run(planBy), false, deps)).toBe(true);
}
const lifter = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  gym: true,
  place: 'gym',
  level: 'some',
  aim: 'muscle',
  avail: [1, 3, 5],
  lifts: 3,
  liftMins: 45,
  ...o,
});
const subject = (time: string): F.StudyDraft => ({
  subjects: [{ name: 'Maths', target: 'daily', mins: 60, preset: 'custom', days: [1, 3, 5], exam: '' }],
  gone: [],
  time,
});
const marks = () =>
  Object.values(cfg().schedule)
    .flat()
    .filter((b) => b.label === 'Wake up' || b.label === 'Go to bed');
const studyOn = (d: number) => (cfg().schedule[d] ?? []).find((b) => b.kind === 'study');
const draw = async (): Promise<string> => {
  const { SetupFlow } = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
  )) as { SetupFlow: FunctionComponent<{ view: string }> };
  return renderToStaticMarkup(createElement(SetupFlow, { view: 'planner' }));
};

describe('Days and times: Your day is asked in set-up', () => {
  it('on and still to set up, with no wake-up or bedtime made up', async () => {
    await begin('times');
    expect(areaOn('planner')).toBe(true);
    expect(needsSetup('planner')).toBe(true);
    expect(marks()).toEqual([]);
    expect(F.flowAreas()).toEqual(['exercise', 'study', 'planner']);
  });
  it('its page comes after the areas, in the slim first run too: Wake up, Go to bed and work, each empty', async () => {
    await begin('times');
    expect(F.saveArea('exercise', lifter({ gymTime: '18:00' }))).toBeNull();
    expect(F.saveArea('study', subject(''))).toBeNull();
    expect(F.flowView()).toBe('planner');
    expect(F.quickNow()).toBe(true);
    expect(pagesOf('planner', F.draftOf('planner'), ctxNow()).map((p) => p.key)).toEqual(['week']);
    const h = await draw();
    expect(h).toContain('data-page="week"');
    for (const w of ['Wake up', 'Go to bed', 'Do you work set hours?']) expect(h).toContain(w);
    expect(h.match(/>Not set</g)?.length).toBe(2);
    expect(h).not.toMatch(/07:00|22:30/);
  });
  it('wake-up and bedtime must be given; work is asked as the page has it', async () => {
    await begin('times');
    const d = F.draftOf('planner');
    expect([d.wake, d.bed]).toEqual(['', '']);
    expect(F.weekGaps(d).map((g) => g.q)).toEqual(['wake', 'bed', 'works']);
    expect(F.saveArea('planner', d)).toBe('Choose when you wake up');
    expect(F.saveArea('planner', { ...d, wake: '06:30' })).toBe('Choose when you go to bed');
    expect(needsSetup('planner')).toBe(true);
    expect(F.saveArea('planner', { ...d, wake: '06:30', bed: '23:00', works: false })).toBeNull();
    expect(needsSetup('planner')).toBe(false);
    for (const day of [0, 1, 2, 3, 4, 5, 6])
      expect((cfg().schedule[day] ?? []).filter((b) => b.kind === 'note').map((b) => `${b.label} ${b.s}`)).toEqual([
        'Wake up 06:30',
        'Go to bed 23:00',
      ]);
  });
  it('no 07:00 and 22:30 made up anywhere in set-up', () => {
    const first = src('app/lib/firstrun.ts'),
      ch = src('app/lib/changes/setup.ts');
    expect(first).not.toMatch(/defaultAnswers|usual\.wake|times: true/);
    expect(ch).not.toContain('usualTimes');
    expect(src('app/lib/flow.ts')).not.toContain('usualTimes');
  });
  it('Just the days: nothing asked, Your day stays off', async () => {
    await begin('days');
    expect(areaOn('planner')).toBe(false);
    expect(F.flowAreas()).toEqual(['exercise', 'study']);
    expect(F.saveArea('exercise', lifter())).toBeNull();
    expect(F.saveArea('study', subject(''))).toBeNull();
    expect(F.flowView()).not.toBe('planner');
    expect(marks()).toEqual([]);
  });
});

describe('what reads wake-up and bedtime reads the person’s own', () => {
  it('the planner’s frame and the quiet hours', async () => {
    await begin('times');
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '06:00', bed: '21:30', works: false })).toBeNull();
    const f = frameOf(MON);
    expect([f.wake, f.bed]).toEqual([6 * 60, 21 * 60 + 30]);
    expect(quietNight(MON)).toEqual({ from: `${MON}T20:30`, until: '2026-12-29T06:00', planner: true });
  });
  it('study, saved before Your day as set-up has them: placed round the workouts and before the bedtime given', async () => {
    await begin('times');
    expect(F.saveArea('exercise', lifter({ gymTime: '19:00' }))).toBeNull();
    expect(F.saveArea('study', subject('19:30'))).toBeNull();
    // Bed at 20:30: no room after the workout (19:45 to 20:45), so the hour before it.
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '07:00', bed: '20:30', works: false })).toBeNull();
    const gd = exerciseOf(cfg()).plan?.split?.weekdays ?? [];
    expect(gd).toEqual([1, 3, 5]);
    for (const d of gd) {
      expect((cfg().schedule[d] ?? []).find((b) => b.kind === 'gym')).toMatchObject({ s: '19:00', e: '19:45' });
      expect(studyOn(d)).toMatchObject({ s: '18:00', e: '19:00' });
    }
    expect(F.studyUnplaced()).toEqual([]);
  });
  it('no room before bed with the wake-up given: no study time those days, and Your first week says so', async () => {
    await begin('times');
    expect(F.saveArea('exercise', lifter({ gymTime: '19:00' }))).toBeNull();
    expect(F.saveArea('study', subject('19:30'))).toBeNull();
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '18:30', bed: '20:30', works: false })).toBeNull();
    expect(F.studyUnplaced()).toEqual([1, 3, 5]);
    for (const d of [1, 3, 5]) expect(studyOn(d)?.s).toBe('');
  });
});

describe('Plan by on Your first week: Days and times opens Your day', () => {
  it('from Just the days: Your day on, still to set up, its page shown; saved, back to Your first week', async () => {
    await begin('days');
    expect(F.flowView()).toBe('exercise');
    expect(F.saveArea('exercise', lifter())).toBeNull();
    expect(F.saveArea('study', subject(''))).toBeNull();
    expect(F.flowView()).toBe('last');
    F.setPlanBy('times');
    expect(needsSetup('planner')).toBe(true);
    expect(marks()).toEqual([]);
    expect(F.flowView()).toBe('planner');
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '07:15', bed: '22:45', works: false })).toBeNull();
    expect(F.flowView()).toBe('last');
    expect(marks().map((b) => b.s)).toContain('07:15');
  });
});

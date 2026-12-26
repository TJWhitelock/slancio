// "How should it plan your days?" (owner, 26 Dec, the Recommended mockups): Just the days or Days and times, asked once
// on "What should Slancio plan?". Days and times turns on Your week with its usual wake, bed and work (never asked in
// set-up) and asks only the gym time, a session's time and the study time; Just the days leaves Your week off and asks
// no time. The slim Your week names the split it will use, and a pick there sticks. Made-up people only; the clock is
// pinned.
import { fileURLToPath } from 'node:url';
import type { FunctionComponent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { areaOn, needsSetup } from '../../src/app/lib/areas.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun, type FirstRun, firstRunProblem } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { nowItem, timeline } from '../../src/app/lib/dated.ts';
import { planSchedule } from '../../src/app/lib/remind.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { SPLITS } from '../../src/shared/model/splits.ts';
import { useDocs as loadDocs } from '../fixtures.ts';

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
async function start(planBy: FirstRun['planBy'], quick = true): Promise<void> {
  loadDocs();
  F._resetFlowForTest();
  if (quick) F.startQuick();
  expect(await finishFirstRun(run({ planBy }), false, deps)).toBe(true);
}
const training = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  place: 'gym',
  level: 'some',
  aim: 'muscle',
  avail: [1, 3, 5],
  most: 3,
  ...o,
});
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

describe('the question on "What should Slancio plan?"', () => {
  it('nothing picked: Next asks to choose; either answer goes on; a plan made before it (no answer kept) too', () => {
    expect(firstRunProblem(run({ planBy: null }), false)).toEqual({
      field: 'planBy',
      why: 'Choose how Slancio should plan your days',
    });
    expect(firstRunProblem(run({ planBy: 'days' }), false)).toBeNull();
    expect(firstRunProblem(run({ planBy: 'times' }), false)).toBeNull();
    expect(firstRunProblem(run(), false)).toBeNull();
  });
  it('Days and times: Your week on and set up with its usual wake and bed, no work assumed, never asked', async () => {
    await start('times');
    expect(areaOn('planner')).toBe(true);
    expect(needsSetup('planner')).toBe(false);
    expect(labels(1)).toEqual(['Wake up 07:00', 'Go to bed 22:30']);
    expect(
      Object.values(cfg().schedule)
        .flat()
        .filter((b) => b.label === 'Work'),
    ).toEqual([]);
    expect(labels(6)).toEqual(['Wake up 07:00', 'Go to bed 22:30']);
    expect(F.flowAreas()).not.toContain('planner');
  });
  it('Just the days: Your week stays off, nothing on the week but what the areas plan', async () => {
    await start('days');
    expect(areaOn('planner')).toBe(false);
    expect(labels(1)).toEqual([]);
  });
});

describe('the slim Your week', () => {
  it('Days and times: the gym time is asked; Just the days: never', async () => {
    await start('times');
    expect(F.quickExGaps('ex-week', training()).map((g) => [g.q, g.problem])).toContainEqual([
      'gym-time',
      'Choose your gym time',
    ]);
    expect(F.quickExGaps('ex-week', training({ gymTime: '18:00' }))).toEqual([]);
    await start('days');
    expect(F.quickExGaps('ex-week', training())).toEqual([]);
  });
  it('saved with a gym time: each gym day has its workout at that time', async () => {
    await start('times');
    expect(F.saveArea('exercise', training({ gymTime: '18:00' }))).toBeNull();
    const days = exerciseOf(cfg()).plan?.split?.weekdays ?? [];
    expect(days.length).toBe(3);
    for (const d of days) expect((cfg().schedule[d] ?? []).find((b) => b.kind === 'gym')?.s).toBe('18:00');
    // Still no work assumed (owner, 26 Dec): the gym time adds none.
    expect(
      Object.values(cfg().schedule)
        .flat()
        .filter((b) => b.label === 'Work'),
    ).toEqual([]);
  });
  it('the split line: the split quickFill uses, and a pick from the others sticks while it fits the days', async () => {
    await start('days');
    const d = training(),
      q = F.quickFill(d),
      choices = F.splitChoices({ ...q, lifts: q.lifts });
    expect(F.quickSplit(d)).toEqual({
      key: q.split,
      name: SPLITS[q.split as keyof typeof SPLITS].name,
      days: q.gymDays,
    });
    const other = choices.find((k) => k !== q.split);
    if (!other) throw new Error('no other split for 3 days');
    expect(F.quickFill({ ...d, split: other }).split).toBe(other);
    // Fewer days than the pick needs: back to the suggestion for those days.
    const two = F.quickFill({ ...d, split: other, avail: [1, 4], most: 2 });
    expect(two.split).toBe(F.quickFill({ ...d, avail: [1, 4], most: 2 }).split);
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
  it('Days and times: asked (optional) when a subject has study days; Just the days: never', async () => {
    await start('times');
    expect(F.studyTimeAsked({ subjects: [spanish()], gone: [] })).toBe(true);
    expect(F.studyGaps({ subjects: [spanish()], gone: [] })).toEqual([]);
    expect(F.studyTimeAsked({ subjects: [spanish({ target: 'weekly', days: [] })], gone: [] })).toBe(false);
    await start('days');
    expect(F.studyTimeAsked({ subjects: [spanish()], gone: [] })).toBe(false);
  });
  it('each study day at the time; on a gym day study starts when the workout ends, never over it', async () => {
    await start('times');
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
  it('Just the days: study blocks hold the minutes and no time, as now', async () => {
    await start('days');
    expect(F.saveArea('study', { subjects: [spanish()], gone: [] })).toBeNull();
    const st = (cfg().schedule[1] ?? []).find((b) => b.kind === 'study');
    expect(st?.s).toBe('');
    expect(st?.m).toBe(90);
  });
});

describe('the Times row on Your first week', () => {
  it('the gym time, the study time and each set session’s; empty until one is set', async () => {
    await start('times');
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

describe('Plan by, switched on Your first week', () => {
  it('to Days and times: Your week on with its usual times, not asked; back to Just the days: off', async () => {
    await start('days');
    F.setPlanBy('times');
    expect(areaOn('planner')).toBe(true);
    expect(needsSetup('planner')).toBe(false);
    expect(labels(1)).toEqual(['Wake up 07:00', 'Go to bed 22:30']);
    F.setPlanBy('days');
    expect(areaOn('planner')).toBe(false);
    // On again: the times kept, not added twice, and still no work.
    F.setPlanBy('times');
    expect(labels(1)).toEqual(['Wake up 07:00', 'Go to bed 22:30']);
  });
});

describe('Just the days shows no planned time, and fires nothing at one', () => {
  it('Today, the hero and reminders lose the gym, study and session times; switching back brings them back', async () => {
    await start('times');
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
    F.setPlanBy('days');
    expect(times(on(gymDay)).filter(Boolean)).toEqual([]);
    expect(times(on(6)).filter(Boolean)).toEqual([]);
    expect(shown(on(gymDay))).toBe('');
    expect(planned()).toEqual([]);
    expect(nowItem(on(gymDay), '05:00')).toBeNull();
    // Kept on the week, so switching back brings them back unchanged.
    expect((cfg().schedule[gymDay] ?? []).find((b) => b.kind === 'gym')?.s).toBe('18:00');
    F.setPlanBy('times');
    expect(times(on(gymDay))).toContain('18:00');
    expect(times(on(6))).toContain('10:00');
    expect(planned().length).toBeGreaterThan(0);
  });
});

describe('the pages as drawn', () => {
  it('Days and times: Gym time on the slim Your week, with the split line; Just the days: the line, no time', async () => {
    await start('times');
    F.flowView();
    F.keepDraft('exercise', training());
    F.goPage('exercise', 'ex-week');
    let h = await draw('exercise');
    expect(h).toContain('Gym time');
    expect(h).toMatch(/Workouts: [^<]+</);
    await start('days');
    F.flowView();
    F.keepDraft('exercise', training());
    F.goPage('exercise', 'ex-week');
    h = await draw('exercise');
    expect(h).not.toContain('Gym time');
    expect(h).toMatch(/Workouts: [^<]+</);
  });
});

function addMins(t: string, m: number): string {
  const [h = 0, mm = 0] = t.split(':').map(Number),
    x = h * 60 + mm + m;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
}

// "How should it plan your days?" (owner, 26 Dec, the Recommended mockups): Just the days or Days and times, asked once
// on "What should Slancio plan?". Days and times turns on Your week with its usual wake and bed, no work assumed (never
// asked in set-up), and asks only the gym time, a session's time and the study time; Just the days leaves Your week off
// and asks no time, and shows, exports and reminds at none. The slim Your week names the split it will use, and a pick
// there sticks. Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import type { FunctionComponent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { areaOn, needsSetup, setupOf } from '../../src/app/lib/areas.ts';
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
    // Chosen on the question: kept as the person's choice (so only the end-of-day reminder comes).
    expect(setupOf().planChosen).toBe('days');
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
    const picked = F.pickQuickSplit(d, other);
    expect(picked.splitPick).toBe(other);
    expect(F.quickFill(picked).split).toBe(other);
    // Fewer days than the pick needs: back to the suggestion for those days.
    const two = F.quickFill({ ...picked, avail: [1, 4], most: 2 });
    expect(two.split).toBe(F.quickFill({ ...d, avail: [1, 4], most: 2 }).split);
    // Picking the suggestion again is no pick: it follows the days from then on.
    expect(F.pickQuickSplit(picked, q.split as Parameters<typeof F.pickQuickSplit>[1]).splitPick).toBeNull();
  });
  it('a split picked with Change survives a reload before Next, and once saved a reload, Back and another day (re-review S3)', async () => {
    await start('days');
    const d = training(),
      sug = F.quickFill(d).split,
      other = F.splitChoices({ ...F.quickFill(d) }).find((k) => k !== sug);
    if (!other) throw new Error('no other split for 3 days');
    // Picked, not yet saved: kept on this phone with the step's answers.
    F.keepDraft('exercise', F.pickQuickSplit(d, other));
    F._resetFlowForTest();
    F.startQuick();
    const kept = F.draftOf('exercise');
    expect(kept.splitPick).toBe(other);
    expect(F.quickFill(kept).split).toBe(other);
    // Saved with it, then a reload and Back: the pick is the person's, so swapping a day keeps it while it fits.
    expect(F.saveArea('exercise', kept)).toBeNull();
    expect(exerciseOf(cfg()).plan?.split?.id).toBe(other);
    F._resetFlowForTest();
    F.startQuick();
    const back = F.draftOf('exercise');
    expect(back.splitPick).toBe(other);
    expect(F.quickFill({ ...back, avail: [1, 3, 6] }).split).toBe(other);
    // Days it doesn't fit: the suggestion for them.
    expect(F.quickFill({ ...back, avail: [1, 4], most: 2 }).split).toBe(
      F.quickFill({ ...d, avail: [1, 4], most: 2 }).split,
    );
  });
  it('a split saved with no pick kept: after a reload, changing the days suggests again (review must-fix 1)', async () => {
    await start('days');
    const d = training(),
      sug = F.quickFill(d).split,
      other = F.splitChoices({ ...F.quickFill(d) }).find((k) => k !== sug);
    if (!other) throw new Error('no other split for 3 days');
    expect(F.saveArea('exercise', F.pickQuickSplit(d, other))).toBeNull();
    expect(exerciseOf(cfg()).plan?.split?.id).toBe(other);
    expect(setupOf().splitPick).toBe(other);
    // As a plan saved before the pick was kept with it.
    (await import('../../src/app/lib/changes/plan.ts')).setSplitPick('');
    // A reload: the draft comes back from the saved plan, its split with it.
    F._resetFlowForTest();
    F.startQuick();
    const back = F.draftOf('exercise');
    expect(back.split).toBe(other);
    expect(back.splitPick ?? null).toBeNull();
    // Nothing changed: the line names the split saved.
    expect(F.quickFill(back).split).toBe(other);
    expect(F.quickSplit(back)?.key).toBe(other);
    // Other days (still three): the suggestion for them, not the split saved.
    const moved = { ...back, avail: [2, 4, 6] };
    expect(F.quickFill(moved).split).toBe(sug);
    // So is a split kept on this phone part-way through (a kept draft holds no pick).
    F._resetFlowForTest();
    expect(F.quickFill({ ...d, split: other }).split).toBe(sug);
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
    await start('times');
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
    await start('times');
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
    await start('times');
    expect(F.saveArea('exercise', training({ gymTime: '18:00' }))).toBeNull();
    expect(
      F.saveArea('study', { subjects: [spanish({ days: [1, 2, 3, 4, 5, 6] })], gone: [], time: '18:00' }),
    ).toBeNull();
    expect(F.saveArea('exercise', { ...openEx(), gymDays: [2, 4, 6] })).toBeNull();
    const days = exerciseOf(cfg()).plan?.split?.weekdays ?? [];
    expect([...days].sort()).toEqual([2, 4, 6]);
    for (const d of [1, 2, 3, 4, 5, 6]) clear(d);
    for (const d of [2, 4, 6]) expect(studyOn(d)?.s, `day ${d}`).toBe(gymOn(d)?.e);
    for (const d of [1, 3, 5]) expect(studyOn(d)?.s, `day ${d}`).toBe('18:00');
  });
  // Re-review M1 and S2: every change to the week's workouts re-places set-up's study, and only set-up's.
  const weekdays = async (time = '18:30') => {
    await start('times');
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
    await start('times');
    expect(F.saveArea('exercise', training({ gymTime: '18:00' }))).toBeNull();
    expect(
      F.saveArea('study', { subjects: [spanish({ days: [1, 2, 3, 4, 5, 6] })], gone: [], time: '18:00' }),
    ).toBeNull();
    const { setGymDays } = await import('../../src/app/lib/actions.ts');
    expect(setGymDays([2, 4, 6])).toBe(true);
    for (const d of [1, 2, 3, 4, 5, 6]) clear(d);
    for (const d of [1, 3, 5]) expect(studyOn(d)?.s, `day ${d}`).toBe('18:00');
  });
  it('never past bed: before the workout when it can’t fit after; neither: no time that day, and Your first week says so', async () => {
    await start('times');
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
    await start('times');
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
        days: [1],
        mins: 60,
        at: '19:00',
      };
    expect(
      F.saveArea(
        'exercise',
        training({
          gymTime: '18:00',
          avail: [1, 3, 5, 6],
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
    // Gym 18:00 then football 19:00–20:00: after both.
    expect(studyOn(1)?.s).toBe('20:00');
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

describe('the Times row opens where the times are', () => {
  const sub = (o: Partial<F.SubjectDraft> = {}): F.SubjectDraft => ({
    ...F.subjectDraft(),
    name: 'Spanish',
    target: 'daily',
    mins: 60,
    days: [2, 4],
    ...o,
  });
  it('gym and daily study: both, so it asks which; weekly study only: none, and no Times row (review nit)', async () => {
    await start('times');
    expect(F.saveArea('exercise', training({ gymTime: '18:00' }))).toBeNull();
    expect(F.saveArea('study', { subjects: [sub()], gone: [], time: '' })).toBeNull();
    expect(F.timesTargets()).toEqual(['exercise', 'study']);
    expect(
      F.saveArea('study', { ...F.draftOf('study'), subjects: [sub({ target: 'weekly', days: [], mins: 300 })] }),
    ).toBeNull();
    expect(F.timesTargets()).toEqual(['exercise']);
    // Study alone, weekly: nothing can be timed, so no Times row.
    await start('times');
    F.dropArea('exercise');
    expect(F.saveArea('study', { subjects: [sub({ target: 'weekly', days: [], mins: 300 })], gone: [] })).toBeNull();
    expect(F.timesTargets()).toEqual([]);
    F.skipHabits();
    expect(text(await draw('last'))).not.toMatch(/Times (Not set|.* )?(Add|Change)/);
  });
  it('study with no room on a day: Your first week says which days', async () => {
    await start('times');
    expect(F.saveArea('exercise', training({ gymTime: '12:00' }))).toBeNull();
    expect(F.saveArea('study', { subjects: [sub({ mins: 600, days: [1, 2] })], gone: [], time: '12:30' })).toBeNull();
    const gd = (exerciseOf(cfg()).plan?.split?.weekdays ?? []).filter((d) => [1, 2].includes(d));
    expect(F.studyUnplaced()).toEqual(gd);
    F.skipHabits();
    expect(text(await draw('last'))).toContain(
      `Study has no set time on ${gd.map((d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ')}: no room around the workouts before bed.`,
    );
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

describe('Add to Calendar (review must-fix 3)', () => {
  it('Days and times: gym and study at their times with a reminder; Just the days: neither, and no reminder', async () => {
    await start('times');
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
    F.setPlanBy('days');
    expect(ics()).not.toMatch(/SUMMARY:(Gym|Spanish)/);
    expect(ics()).not.toContain('T180000');
    expect(ics()).not.toContain('T063000');
    expect(ics()).not.toContain('VALARM');
    const { CalendarSheet } = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/sheets/settings.tsx', import.meta.url))
      )) as { CalendarSheet: FunctionComponent },
      { createElement } = await import('react'),
      { renderToStaticMarkup } = await import('react-dom/server'),
      words = (): string => text(renderToStaticMarkup(createElement(CalendarSheet)));
    expect(words()).toContain('Gym and study have no set times with Just the days, so they aren’t in it.');
    expect(words()).not.toContain('reminds you 10 minutes before gym and study');
    F.setPlanBy('times');
    expect(ics()).toMatch(/DTSTART:\d{8}T180000/);
    expect(words()).toContain('reminds you 10 minutes before gym and study');
  });
});

describe('Just the days: no planned time in the lists, the editors or the exports (review S3, test gaps)', () => {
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
    await start('times');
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
    // Days and times: the times everywhere.
    expect(await shown.schedule()).toMatch(/Workout 18:00/);
    expect(await shown.weekday()).toMatch(/18:00–\d\d:\d\d · /);
    expect(await shown.block()).toContain('Start');
    expect(await shown.extra()).toContain('Start');
    expect(await shown.add()).toContain('Start');
    expect(await shown.addDay()).toContain('Start');
    expect(extraT()).toEqual(['07:00|07:00']);
    F.setPlanBy('days');
    expect(await shown.schedule()).not.toMatch(/Workout \d/);
    expect(await shown.weekday()).not.toMatch(/18:00/);
    expect(await shown.block()).not.toContain('Start');
    expect(await shown.extra()).not.toContain('Start');
    expect(await shown.add()).not.toContain('Start');
    expect(await shown.addDay()).not.toContain('Start');
    expect(extraT()).toEqual(['|']);
    // Add a workout day with no time: a workout with its length, no time made up.
    const wp = await import('../../src/app/lib/weekplan.ts'),
      free = [0, 1, 2, 3, 4, 5, 6].find((w) => !(cfg().schedule[w] ?? []).some((b) => b.kind === 'gym')) ?? 0,
      r = wp.addWorkoutDay(
        cfg(),
        { weekday: free, s: '', untimed: true },
        { today: d, dayOf: (await import('../../src/app/lib/docs.ts')).readDay },
      );
    expect(r.ok && [r.block.s, r.block.e, (r.block.m ?? 0) > 0]).toEqual(['', '', true]);
    // Back to Days and times: the times as they were.
    F.setPlanBy('times');
    expect(await shown.schedule()).toMatch(/Workout 18:00/);
    expect(extraT()).toEqual(['07:00|07:00']);
  });
  it('set sessions: the set-up list, Train’s Fixed sessions and Today drop the time; it comes back', async () => {
    await start('times');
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
      list = () => ssr('views/setup/ExerciseStep.tsx', 'OwnCardioList', { d, set: () => undefined }),
      fixed = () => ssr('views/train/Cardio.tsx', 'CardioFixedPage'),
      sat = () =>
        timeline('2027-01-02')
          .filter((x) => x.k === 'cardio')
          .map((x) => `${x.t}${x.k === 'cardio' ? x.e : ''}`);
    expect(await list()).toContain('Saturday · 10:00');
    expect(await fixed()).toContain('10:00');
    expect(sat()).toEqual([expect.stringMatching(/^10:00\d\d:\d\d$/)]);
    F.setPlanBy('days');
    expect(await list()).toContain('Saturday');
    expect(await list()).not.toContain('10:00');
    expect(await fixed()).not.toContain('10:00');
    expect(sat()).toEqual(['']);
    F.setPlanBy('times');
    expect(await fixed()).toContain('10:00');
  });
  it('the study CSV: planned start and end only with Days and times; the minutes either way', async () => {
    await start('times');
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
    F.setPlanBy('days');
    expect(studyCsv()).toContain(`${d},,,Revision,60`);
  });
  it('Days and times on an existing week keeps its Work blocks (usualTimes never drops a person’s work)', async () => {
    await start('days');
    const { usualTimes } = await import('../../src/app/lib/changes/setup.ts');
    cfg().schedule = {
      ...cfg().schedule,
      1: [...(cfg().schedule[1] ?? []), { id: 'w1', s: '09:00', e: '17:00', label: 'Work', kind: 'note' }],
    };
    usualTimes();
    expect(labels(1)).toEqual(['Wake up 07:00', 'Work 09:00–17:00', 'Go to bed 22:30']);
  });
});

describe('Plan by kept with the plan (review S4, S5)', () => {
  const w = () => planSchedule('2026-12-28').filter(([, k]) => k === 'w');
  const gymT = (): string[] =>
    timeline('2026-12-28')
      .filter((x) => x.k === 'block' && x.b.kind === 'gym')
      .map((x) => x.t);
  it('Settings › Your week off, then on: the times and workout reminders are back at once, the card or not', async () => {
    await start('times');
    expect(F.saveArea('exercise', training({ gymTime: '18:00', avail: [1, 3, 5] }))).toBeNull();
    const { setArea } = await import('../../src/app/lib/actions.ts');
    expect(gymT()).toEqual(['18:00']);
    expect(w().length).toBeGreaterThan(0);
    setArea('planner', false);
    expect(gymT()).toEqual(['']);
    expect(w()).toEqual([]);
    setArea('planner', true);
    // Its set-up card is offered again (wake, bed and work), but the times don't wait for it.
    expect(needsSetup('planner')).toBe(true);
    expect(gymT()).toEqual(['18:00']);
    expect(w().length).toBeGreaterThan(0);
  });
  it('an existing plan (no Plan by kept): Days and times when its week has a timed workout or study, else Just the days', async () => {
    const { planByOf, timesMode } = await import('../../src/app/lib/areas.ts'),
      { cleanCfg } = await import('../../src/shared/model/validate.ts');
    loadDocs();
    const c = cfg();
    // Your week off, a timed workout: Days and times, so its reminders carry on.
    c.settings.setup = { todo: [], planner: false, nudge: true };
    c.schedule = { ...c.schedule, 1: [{ id: 'g1', s: '18:00', e: '19:00', label: 'Gym session', kind: 'gym' }] };
    expect(planByOf()).toBe('times');
    expect(timesMode()).toBe(true);
    expect(cleanCfg(structuredClone(c)).settings.setup?.planBy).toBe('times');
    // Untimed workouts and study only: Just the days.
    c.schedule = Object.fromEntries(
      Object.entries(c.schedule).map(([k, day]) => [
        k,
        day.map((b) => (b.kind === 'gym' || b.kind === 'study' ? { ...b, s: '', e: '', m: 60 } : b)),
      ]),
    );
    expect(planByOf()).toBe('days');
    expect(cleanCfg(structuredClone(c)).settings.setup?.planBy).toBe('days');
    // Your week on: Days and times, as it showed before.
    c.settings.setup = { todo: [], planner: true, nudge: true };
    expect(planByOf()).toBe('times');
    // Once kept, it is what it says, whatever the week.
    c.settings.setup = { todo: [], planner: true, nudge: true, planBy: 'days' };
    expect(planByOf()).toBe('days');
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
    await start('times');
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
    expect(docs).toMatch(/function writeLocal\([^)]*\): void \{\n\s*lsPut\(LS \+ n,/);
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
    expect(items('2026-12-28')).toEqual(['gym 07:00–08:00', 'study 07:00–08:00']);
    // The weekly plan as it was, and "Back to its usual time" puts it back.
    expect(studyOn(1)?.s).toBe('18:00');
    expect(A.planAt('2026-12-28', st.id, null)).toBe(true);
    expect(items('2026-12-28')).toEqual(['gym 07:00–08:00', 'study 18:00–19:00']);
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
  it('Just the days: a day taken off a subject in Settings loses its block too; nothing is added (re-review 4)', async () => {
    await start('days');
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
    // A day added in Settings with Just the days: nothing put on the week (as before this branch).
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
    await start('times');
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
    await start('times');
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
  it('Notification settings: the workout and study reminders only with Days and times', async () => {
    const { createElement } = await import('react'),
      { renderToStaticMarkup } = await import('react-dom/server'),
      { Notify } = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/settings/notify.tsx', import.meta.url))
      )) as { Notify: FunctionComponent },
      words = (): string => text(renderToStaticMarkup(createElement(Notify)));
    await start('times');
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
    F.setPlanBy('days');
    expect(words()).not.toContain('Before each workout');
    expect(words()).not.toContain('Each study block');
  });
});

describe('Just the days: only the end-of-day reminder (owner, 26 Dec 20:59)', () => {
  /** A plan with a timed workout, timed study, a habit owed and a weigh-in, Days and times. */
  const busyPlan = async () => {
    await start('times');
    expect(F.saveArea('exercise', training({ gymTime: '18:00' }))).toBeNull();
    expect(
      F.saveArea('study', {
        subjects: [{ ...F.subjectDraft(), name: 'Spanish', target: 'daily', mins: 60, days: [0, 1, 2, 3, 4, 5, 6] }],
        gone: [],
        time: '06:30',
      }),
    ).toBeNull();
    cfg().habits = [{ k: 'water', label: 'Water', kind: 'count', goal: 8 } as never, ...cfg().habits];
    cfg().settings.track = { ...cfg().settings.track, weight: true, habits: true };
  };
  /** What the server sends this phone on 28 Dec with every reminder chosen (push.ts due), judged by the schedule. */
  const sentOn = async (): Promise<string[]> => {
    const { due } = await import('../../src/worker/push.ts'),
      sched = planSchedule('2026-12-28'),
      off = sched.some(([at, k]) => k === 'o' && at === '2026-12-28'),
      sub = {
        user: 'u',
        endpoint: 'e',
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
  it('the schedule: no workout, study, habit or weigh-in entries, every day closed to morning and meal reminders', async () => {
    await busyPlan();
    const kinds = () => new Set(planSchedule('2026-12-28').map(([, k]) => k));
    expect([...kinds()]).toEqual(expect.arrayContaining(['w', 'y', 'h']));
    expect(await sentOn()).toEqual(expect.arrayContaining(['m', 'e']));
    F.setPlanBy('days');
    expect([...kinds()].filter((k) => ['w', 'y', 'h', 'g'].includes(k))).toEqual([]);
    for (let i = 0; i < 14; i++) {
      const d = new Date(Date.UTC(2026, 11, 28 + i)).toISOString().slice(0, 10);
      expect(
        planSchedule('2026-12-28').some(([at, k]) => k === 'o' && at === d),
        d,
      ).toBe(true);
    }
    // Only "Anything left to tick" comes: no morning or meal reminder, whatever this phone has chosen.
    expect(await sentOn()).toEqual(['e']);
    // Switching back brings the others back unchanged.
    F.setPlanBy('times');
    expect([...kinds()]).toEqual(expect.arrayContaining(['w', 'y', 'h']));
    expect(planSchedule('2026-12-28').some(([at, k]) => k === 'o' && at === '2026-12-28')).toBe(false);
    expect(await sentOn()).toEqual(expect.arrayContaining(['m', 'e']));
  });
  it('a plan from before the question with Your week off (worked out as days) keeps every reminder, here and as sent (re-review 5 M1)', async () => {
    loadDocs();
    const c = cfg(),
      { cleanCfg } = await import('../../src/shared/model/validate.ts'),
      { planByOf } = await import('../../src/app/lib/areas.ts');
    c.settings.setup = { todo: [], planner: false, nudge: true };
    c.schedule = Object.fromEntries(
      Object.entries(c.schedule).map(([k, day]) => [
        k,
        day.map((b) => (b.kind === 'gym' || b.kind === 'study' ? { ...b, s: '', e: '', m: 60 } : b)),
      ]),
    );
    c.habits = [{ k: 'water', label: 'Water', kind: 'count', goal: 8 } as never, ...c.habits];
    c.settings.track = { ...c.settings.track, habits: true };
    // The update: cleaned once, Plan by worked out and stored, as not chosen.
    const after = cleanCfg(structuredClone(c));
    expect(after.settings.setup?.planBy).toBe('days');
    expect(after.settings.setup?.planChosen).toBeUndefined();
    c.settings.setup = after.settings.setup;
    expect(planByOf()).toBe('days');
    // What is sent: no day closed to morning and meal reminders, habits as before, no end-of-day flag.
    const sched = planSchedule('2026-12-28');
    expect(sched.some(([at, k]) => k === 'o' && at === '2026-12-28')).toBe(false);
    expect(sched.some(([, k]) => k === 'h')).toBe(true);
    const { scheduleBody } = await import('../../src/app/lib/notify.ts');
    expect('endOnly' in scheduleBody()).toBe(false);
    // Notification settings: every row as before, and no "With Just the days" line.
    const { createElement } = await import('react'),
      { renderToStaticMarkup } = await import('react-dom/server'),
      { Notify } = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/settings/notify.tsx', import.meta.url))
      )) as { Notify: FunctionComponent },
      { REMIND } = await import('../../src/app/lib/storage.ts');
    localStorage.setItem(
      REMIND,
      JSON.stringify({
        account: '',
        endpoint: 'https://push.example/e1',
        morning: '07:30',
        meals: { breakfast: '08:00' },
        habits: { water: '20:00' },
        evening: '21:00',
        paused: false,
      }),
    );
    const words = text(renderToStaticMarkup(createElement(Notify)));
    for (const w of ['Today’s plan', 'Breakfast', 'Water', 'Anything left to tick']) expect(words, w).toContain(w);
    expect(words).not.toContain('With Just the days');
    // Planned times stay hidden for it, as it had no timed workout or study to show.
    expect(
      Object.values(cfg().schedule)
        .flat()
        .some((b) => (b.kind === 'gym' || b.kind === 'study') && !!b.s),
    ).toBe(false);
    // Your week switched on and off again in Settings is not choosing a reminder rule: as before.
    const A = await import('../../src/app/lib/actions.ts');
    A.setArea('planner', true);
    A.setArea('planner', false);
    expect(setupOf().planChosen).toBeUndefined();
    expect('endOnly' in scheduleBody()).toBe(false);
    // Choosing Just the days on Plan by (Your first week): now only the end of day.
    F.setPlanBy('days');
    expect(setupOf().planChosen).toBe('days');
    expect(scheduleBody().endOnly).toBe(true);
  });
  it('an older plan with Your week off and a set session at a time is worked out as Days and times (re-review 6 S1)', async () => {
    loadDocs();
    const c = cfg(),
      { cleanCfg } = await import('../../src/shared/model/validate.ts'),
      { planByOf } = await import('../../src/app/lib/areas.ts'),
      { defaultCardio } = await import('../../src/shared/model/cardio.ts'),
      { saveCardio } = await import('../../src/shared/model/exerciseplan.ts');
    c.settings.setup = { todo: [], planner: false, nudge: true };
    c.schedule = Object.fromEntries(
      Object.entries(c.schedule).map(([k, day]) => [
        k,
        day.map((b) => (b.kind === 'gym' || b.kind === 'study' ? { ...b, s: '', e: '', m: 60 } : b)),
      ]),
    );
    expect(planByOf()).toBe('days');
    for (const session of [
      { fixed: [{ id: 'c1', day: 6, act: 'cycle' as const, type: 'tempo' as const, at: '10:00', mins: 60 }] },
      {
        extra: [{ id: 'e1', act: 'other' as const, name: 'Football', type: 'tempo' as const, days: [2], at: '19:00' }],
      },
    ]) {
      const r = saveCardio(c, { ...defaultCardio('2026-12-21'), own: true, perWeek: 1, ...session }, '2026-12-21');
      if (!r.ok) throw new Error(r.problem);
      c.exercise = r.cfg.exercise;
      expect(planByOf(), JSON.stringify(session)).toBe('times');
      expect(cleanCfg(structuredClone(c)).settings.setup?.planBy).toBe('times');
    }
  });
  it('only a chosen Just the days limits reminders: chose Days and times, then Your week off in Settings, keeps them all (re-review 6 S2)', async () => {
    const A = await import('../../src/app/lib/actions.ts'),
      { scheduleBody } = await import('../../src/app/lib/notify.ts'),
      { planByOf } = await import('../../src/app/lib/areas.ts'),
      { cleanSetup } = await import('../../src/shared/model/validate.ts');
    await start('times');
    expect(setupOf().planChosen).toBe('times');
    A.setArea('planner', false);
    expect(planByOf()).toBe('days');
    expect(setupOf().planChosen).toBe('times');
    expect('endOnly' in scheduleBody()).toBe(false);
    expect(planSchedule('2026-12-28').some(([at, k]) => k === 'o' && at === '2026-12-28')).toBe(false);
    // Chose Just the days: Your week on brings every reminder back, off limits them again; the choice never changes.
    await start('days');
    expect(setupOf().planChosen).toBe('days');
    A.setArea('planner', true);
    expect('endOnly' in scheduleBody()).toBe(false);
    A.setArea('planner', false);
    expect(scheduleBody().endOnly).toBe(true);
    expect(setupOf().planChosen).toBe('days');
    // Plan by on Your first week sets the choice both ways.
    F.setPlanBy('times');
    expect(setupOf().planChosen).toBe('times');
    // A plan saved with the earlier "chosen" marker reads it as the mode it had then; anything else goes.
    expect(cleanSetup({ todo: [], planBy: 'days', planChosen: true }).planChosen).toBe('days');
    expect(cleanSetup({ todo: [], planBy: 'times', planChosen: true }).planChosen).toBe('times');
    expect(cleanSetup({ todo: [], planChosen: true }).planChosen).toBeUndefined();
    expect(cleanSetup({ todo: [], planBy: 'days', planChosen: 'maybe' }).planChosen).toBeUndefined();
  });
  it('saving reminders with a chosen Just the days sends the schedule at once, whatever is chosen (re-review 5)', async () => {
    const { NONE, scheduleNeeded } = await import('../../src/app/lib/notify.ts'),
      morning = { ...NONE, morning: '07:30', meals: { breakfast: '08:00' } };
    await start('times');
    expect(scheduleNeeded(morning)).toBe(false);
    F.setPlanBy('days');
    expect(scheduleNeeded(morning)).toBe(true);
  });
  it('the schedule sent carries the end-of-day flag with Just the days, and leaves it out with Days and times', async () => {
    await busyPlan();
    const { scheduleBody } = await import('../../src/app/lib/notify.ts');
    expect('endOnly' in scheduleBody()).toBe(false);
    F.setPlanBy('days');
    expect(scheduleBody().endOnly).toBe(true);
    F.setPlanBy('times');
    expect('endOnly' in scheduleBody()).toBe(false);
  });
  it('Notification settings: only “Anything left to tick” (and Feed) with Just the days, a short line, the rest back after', async () => {
    const { createElement } = await import('react'),
      { renderToStaticMarkup } = await import('react-dom/server'),
      { Notify } = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/settings/notify.tsx', import.meta.url))
      )) as { Notify: FunctionComponent },
      words = (): string => text(renderToStaticMarkup(createElement(Notify)));
    await busyPlan();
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
    const timed = words();
    for (const w of ['Today’s plan', 'Say when it’s weigh-in day', 'Breakfast', 'Water', 'Anything left to tick'])
      expect(timed, w).toContain(w);
    F.setPlanBy('days');
    // Only the morning (and the rest) chosen: none of it is sent with Just the days, so the main switch reads off and
    // offers the end of day; nothing is switched on by itself.
    const html = (): string => renderToStaticMarkup(createElement(Notify));
    expect(html()).toMatch(/aria-checked="false"[^>]*aria-labelledby="ntf-on"/);
    expect(JSON.parse(localStorage.getItem(REMIND) ?? '{}').evening).toBeUndefined();
    // With the end of day chosen too:
    localStorage.setItem(
      REMIND,
      JSON.stringify({
        account: '',
        endpoint: 'https://push.example/e1',
        morning: '07:30',
        weigh: true,
        meals: { breakfast: '08:00' },
        habits: { water: '20:00' },
        evening: '21:00',
        paused: false,
      }),
    );
    const days = words();
    for (const w of [
      'Today’s plan',
      'Say when it’s weigh-in day',
      'Breakfast',
      'Water',
      'Before each workout',
      'Each study block',
    ])
      expect(days, w).not.toContain(w);
    expect(days).toContain('Anything left to tick');
    expect(days).toContain('With Just the days, Slancio only reminds you at the end of the day.');
    expect(days).toContain('Quiet hours');
    expect(days).toContain('Feed');
    F.setPlanBy('times');
    expect(words()).toContain('Today’s plan');
  });
});

describe('an older app’s save (format 36, re-review S1)', () => {
  it('keeps Just the days, the study time, Days and times’ marker and the split picked', async () => {
    const carry = await import('../../src/shared/model/carry.ts'),
      { cleanCfg } = await import('../../src/shared/model/validate.ts');
    expect(carry.FMT).toBe(carry.FMT_PLANBY);
    expect(carry.unknownTo('cfg', 35)).toEqual(['setup.plan']);
    expect(carry.unknownTo('cfg', carry.FMT)).toEqual([]);
    loadDocs();
    const stored = structuredClone(cfg());
    stored.settings.setup = {
      todo: [],
      planner: false,
      nudge: true,
      planBy: 'days',
      planChosen: 'days',
      studyAt: '18:30',
      splitPick: 'ppl3',
    };
    // Timed workouts kept on the week (Days and times would be worked out from them).
    stored.schedule = {
      ...stored.schedule,
      1: [{ id: 'g1', s: '18:00', e: '19:00', label: 'Gym session', kind: 'gym' }],
    };
    // An older app knows none of the four: its cleaning took them out.
    const older = structuredClone(stored);
    older.settings.setup = { todo: [], planner: false, nudge: true };
    const back = cleanCfg(carry.carryForward('cfg', older, stored, carry.unknownTo('cfg', 35)) as never);
    expect(back.settings.setup).toEqual(stored.settings.setup);
    // Days and times' marker too.
    stored.settings.setup = { todo: [], planner: true, nudge: true, planBy: 'times', times: true };
    older.settings.setup = { todo: [], planner: true, nudge: true };
    expect(
      cleanCfg(carry.carryForward('cfg', older, stored, carry.unknownTo('cfg', 35)) as never).settings.setup,
    ).toEqual(stored.settings.setup);
    // A save from this version is taken as it is: Plan by changed here wins.
    const now = structuredClone(stored);
    now.settings.setup = { todo: [], planner: false, nudge: true, planBy: 'days' };
    expect(
      cleanCfg(carry.carryForward('cfg', now, stored, carry.unknownTo('cfg', carry.FMT)) as never).settings.setup,
    ).toEqual(now.settings.setup);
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
    // "Each gym day" is read as the field's description.
    const hint = /<small class="fhint" id="([^"]+)">Each gym day<\/small>/.exec(h)?.[1];
    expect(hint).toBeTruthy();
    expect(h).toContain(`aria-describedby="${hint}"`);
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

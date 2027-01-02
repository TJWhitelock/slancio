// Set-up audit W5 and C19 (1 Jan), the shift worker end to end: Your day first with a rota of 4 on, 4 off (Day
// 07:00–19:00, Day, Night 19:00–07:00, Night), then weights 2 a week at 10:00 on any day. No workout, study or cardio
// is ever planned inside a shift or the sleep after a night; "My days off" puts the workouts on the rota's days off.
// Made-up people; the clock is pinned.
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import type { Goal } from '../../src/shared/model/goalplan.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { blocksFor } from '../../src/app/lib/plan.ts';
import { workFitOn } from '../../src/app/lib/dated.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { placeDay, workDay } from '../../src/app/lib/planner.ts';
import { cardioPlannedOn, cardioWeekOf } from '../../src/app/lib/exercise.ts';
const cardioPlannedWeek = (mon: string) => cardioWeekOf(mon)?.sessions ?? [];
import { STUDY_WALK_FROM } from '../../src/app/lib/dated.ts';
import { ROTA_FIT_FROM } from '../../src/shared/model/rotaweek.ts';
import { setWorkDay } from '../../src/app/lib/workplan.ts';
import { commit } from '../../src/app/lib/changes/dated.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { WorkHours } from '../../src/shared/model/work.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { ABLE, freshEach } from './helpers.ts';

freshEach();

const MON = '2027-01-04';
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
const rota: WorkHours = {
  v: 1,
  mode: 'rota',
  week: Array(7).fill(null),
  rota: {
    kind: 'onoff',
    from: MON,
    on: 4,
    off: 4,
    types: [
      { name: 'Day', s: '07:00', e: '19:00' },
      { name: 'Night', s: '19:00', e: '07:00' },
    ],
    days: [0, 0, 1, 1],
  },
};
async function shiftWorker(o: Partial<F.ExDraft> = {}, at = MON): Promise<void> {
  vi.setSystemTime(new Date(`${at}T08:00:00`));
  loadDocs({}, (c) => {
    for (let k = 0; k < 7; k++) c.schedule[k] = [];
  });
  F._resetFlowForTest();
  F.startQuick();
  expect(
    await finishFirstRun(
      {
        first: 'Kim',
        last: '',
        handle: '',
        sex: 'female',
        born: '1991-04',
        areas: { exercise: true, study: false, diet: false, planner: false },
        pic: null,
      },
      false,
      deps,
    ),
  ).toBe(true);
  expect(F.flowView()).toBe('planner');
  expect(
    F.saveArea('planner', {
      ...F.draftOf('planner'),
      wake: '06:00',
      bed: '23:00',
      works: true,
      work: at === MON ? rota : { ...rota, rota: { ...(rota.rota as NonNullable<WorkHours['rota']>), from: at } },
    }),
  ).toBeNull();
  expect(F.flowView()).toBe('exercise');
  expect(
    F.saveArea('exercise', {
      ...F.exDraft(),
      ...ABLE,
      cardioSet: 'no',
      gym: true,
      place: 'gym',
      level: 'some',
      aim: 'general',
      lifts: 2,
      liftAvail: [0, 1, 2, 3, 4, 5, 6],
      liftMins: 45,
      gymTime: '10:00',
      ...o,
    }),
  ).toBeNull();
  F.finishFlow();
}
const DAY5 = { s: '09:00', e: '17:00' };
const mins = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

describe('the shift worker', () => {
  it('no timed workout inside a shift, or the sleep after a night, over four weeks', async () => {
    await shiftWorker();
    let gyms = 0;
    for (let i = 1; i < 28; i++) {
      const d = addD(MON, i),
        fit = workFitOn(d);
      for (const b of blocksFor(d).base.filter((x) => x.kind === 'gym' && x.s)) {
        gyms++;
        const s = mins(b.s),
          e = s + 45;
        for (const w of fit?.busy ?? []) expect(s < w.e && w.s < e, `${d} ${b.s}`).toBe(false);
      }
      for (const p of placeDay(d).filter((x) => x.s))
        for (const w of fit?.busy ?? []) expect(mins(p.s) < w.e && w.s < mins(p.s) + p.mins, `${d}`).toBe(false);
    }
    expect(gyms).toBeGreaterThan(0);
  });
  it('a Day shift: the 10:00 workout moves to 19:30, after work', async () => {
    await shiftWorker({ liftAvail: [1, 4] });
    // Thursday 21 Jan is the rota's 18th day: a Day shift (07:00–19:00).
    const thu = '2027-01-21';
    expect(
      blocksFor(thu)
        .base.filter((b) => b.kind === 'gym')
        .map((b) => b.s),
    ).toEqual(['19:30']);
    // Monday 11 Jan is a day off: kept at 10:00.
    expect(
      blocksFor('2027-01-11')
        .base.filter((b) => b.kind === 'gym')
        .map((b) => b.s),
    ).toEqual(['10:00']);
  });
  it('"My days off": offered once the rota is known, and each week’s workouts go on that week’s days off', async () => {
    await shiftWorker({ liftOff: true });
    expect(F.offDaysNow()).toBe('rota');
    expect(exerciseOf(cfg()).plan?.split?.daysOff).toBe(true);
    let n = 0;
    for (let i = 1; i < 28; i++) {
      const d = addD(MON, i);
      for (const b of blocksFor(d).base.filter((x) => x.kind === 'gym')) {
        n++;
        expect(workDay(d).shift, `${d} ${b.label}`).toBeNull();
      }
    }
    // Two a week, four weeks (the first from Tuesday).
    expect(n).toBeGreaterThanOrEqual(7);
    expect(F.draftOf('exercise').liftOff).toBe(true);
  });
  it('"My days off" with the same hours each week ticks the weekdays off', async () => {
    await shiftWorker();
    const w = { v: 1 as const, mode: 'same' as const, week: [null, DAY5, DAY5, DAY5, DAY5, DAY5, null] };
    expect(F.saveArea('planner', { ...F.draftOf('planner'), works: true, work: w })).toBeNull();
    expect(F.offDaysNow()).toEqual([0, 6]);
    const d = F.pickDaysOff(F.draftOf('exercise'));
    expect([d.liftAvail, d.liftOff]).toEqual([[0, 6], false]);
    expect(F.daysOffPicked(d)).toBe(true);
  });
  it('Your week says which workouts move clear of work, or are left off', async () => {
    await shiftWorker({ liftAvail: [1, 4] });
    F.editExercise('ex-preview');
    const notes = F.workNotes(F.draftOf('exercise'), '2027-01-19');
    // Next week from Mon 25 Jan: Monday is a day off (kept, so not said), Thursday 28 Jan a Day shift (07:00–19:00).
    expect(notes).toEqual(['Thursday: the workout moves to 19:30, clear of work.']);
    // "My days off" (review S5, R3): its line, then the day off that follows a night shift (Thu 7 Jan 19:00–07:00),
    // whose workout moves from 10:00 so there's sleep first.
    expect(F.workNotes({ ...F.draftOf('exercise'), liftOff: true })).toEqual([
      F.DAYS_OFF_LINE,
      'Friday: the workout moves to 15:00, clear of work.',
    ]);
  });
  it('Your week says which cardio moves clear of work too, a goal plan’s runs included (review of the merge)', async () => {
    await shiftWorker({ liftAvail: [1, 3] });
    const c = exerciseOf(cfg()).plan?.cardio,
      g: Goal = { dist: '10k', date: addD(MON, 84), days: [2, 4, 5], longDay: 5, from: 30, start: MON };
    expect(A.saveCardioPlan({ ...(c ?? defaultCardio(MON)), own: true, goal: g, at: '10:00' }, 'Saved')).toBe(true);
    F.editExercise('ex-preview');
    const notes = F.workNotes(F.draftOf('exercise'), '2027-01-19');
    // Next week from Mon 25 Jan: Tuesday is a day off (kept, so not said); Thursday 28 and Friday 29 Jan are Day shifts
    // (07:00–19:00), so those runs move to the nearest free time, before work (up at 06:00, half an hour's travel).
    expect(notes).toEqual([
      'Thursday: the easy run moves to 06:00, clear of work.',
      'Friday: the long run moves to 06:00, clear of work.',
    ]);
    // "My days off" (review S5): its line first, then the runs that still move.
    expect(F.workNotes({ ...F.draftOf('exercise'), liftOff: true }, '2027-01-19')).toEqual([
      F.DAYS_OFF_LINE,
      'Thursday: the easy run moves to 06:00, clear of work.',
      'Friday: the long run moves to 06:00, clear of work.',
    ]);
  });
  it('"My days off" (walkthrough N4, N9): Your week shows the days Today uses, spread over the days off, the first week too', async () => {
    await shiftWorker({ liftOff: true });
    const gymDates = (from: string): string[] =>
      [0, 1, 2, 3, 4, 5, 6].map((i) => addD(from, i)).filter((d) => blocksFor(d).base.some((b) => b.kind === 'gym'));
    // The first week, from Monday 4 Jan: days off Fri 8 to Sun 10, so the two workouts go Friday and Sunday, not
    // Friday and Saturday with Sunday resting.
    expect(gymDates(MON)).toEqual(['2027-01-08', '2027-01-10']);
    // The next week, from Mon 11 Jan: days off Mon 11, Sat 16 and Sun 17; Today uses Monday and Sunday. Your week shows
    // the days Today uses for the week it shows (one source).
    const next = addD(MON, 7);
    expect(gymDates(next)).toEqual(['2027-01-11', '2027-01-17']);
    F.editExercise('ex-preview');
    const w = F.previewWeek(F.draftOf('exercise'), MON);
    const mon = w.days[0]?.date ?? '';
    expect(w.days.filter((x) => x.items.some((i) => i.cls === 'g')).map((x) => x.date)).toEqual(gymDates(mon));
    // Settings says so: My days off, not "Every day"; Your day's weekly rows don't claim a weekday for them.
    const { ExerciseSettings } = (await import(
      /* @vite-ignore */ new URL('../../src/app/views/settings/areas.tsx', import.meta.url).pathname
    )) as { ExerciseSettings: FunctionComponent };
    const txt = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(txt(renderToStaticMarkup(createElement(ExerciseSettings)))).toContain(
      'Days and times My days off · 2 a week',
    );
    const { Schedule } = (await import(
      /* @vite-ignore */ new URL('../../src/app/views/settings/schedule.tsx', import.meta.url).pathname
    )) as { Schedule: FunctionComponent };
    const sch = txt(renderToStaticMarkup(createElement(Schedule)));
    expect(sch).toContain(F.DAYS_OFF_LINE);
    expect(sch).not.toMatch(/(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) Workout/);
  });
});
describe('cardio with a rota (review R3, walkthrough N9)', () => {
  // Two rides any day, no longer one; weights on "My days off" at 10:00 (the walkthrough's shift worker).
  const rides = {
    liftOff: true,
    cardio: 'yes' as const,
    cardioActs: ['cycle' as const],
    cardioPer: 2,
    cardioPerAct: {},
    cardioAvail: [0, 1, 2, 3, 4, 5, 6] as F.ExDraft['cardioAvail'],
    cardioMins: 45,
    cardioLong: 'none' as const,
  };
  const weekOf = (mon: string) =>
    [0, 1, 2, 3, 4, 5, 6].map((i) => {
      const d = addD(mon, i);
      return {
        d,
        work: !!workDay(d).shift,
        gym: blocksFor(d).base.some((b) => b.kind === 'gym'),
        rides: cardioPlannedOn(d).filter((x) => !x.fixed),
      };
    });
  it('rides go on days off first: never on a workout day or a shift while a day off has nothing', async () => {
    await shiftWorker(rides);
    for (let k = 0; k < 4; k++) {
      const week = weekOf(addD(MON, 7 * k)),
        spare = week.filter((x) => !x.work && !x.gym && !x.rides.length);
      for (const x of week.filter((y) => y.rides.length && (y.gym || y.work)))
        expect(
          spare.map((y) => y.d),
          `${x.d}: a ride there while a day off is free`,
        ).toEqual([]);
    }
    // The first week (Mon 4 Jan, shifts Monday to Thursday): Saturday, a day off with nothing, takes a ride; before,
    // the rides went on Monday's and Thursday's shifts.
    expect(
      weekOf(MON)
        .filter((x) => x.rides.length)
        .map((x) => x.d),
    ).toEqual(['2027-01-08', '2027-01-09']);
  });
  it('a hard session is never on a shift while a day off has no session', async () => {
    await shiftWorker(rides);
    for (let k = 0; k < 8; k++) {
      const week = weekOf(addD(MON, 7 * k)),
        spare = week.filter((x) => !x.work && !x.rides.length);
      for (const x of week.filter((y) => y.work && y.rides.some((r) => r.hard)))
        expect(
          spare.map((y) => y.d),
          `${x.d}: a hard ride on a shift`,
        ).toEqual([]);
    }
  });
  it('Your week shows the rides on the days Today has them', async () => {
    await shiftWorker(rides);
    vi.setSystemTime(new Date('2027-01-13T08:00:00'));
    F.editExercise('ex-preview');
    const w = F.previewWeek(F.draftOf('exercise'), '2027-01-13'),
      shown = w.days.filter((x) => x.items.some((i) => i.cls === 'c')).map((x) => x.date);
    expect(shown).toEqual(
      weekOf(w.days[0]?.date ?? '')
        .filter((x) => x.rides.length)
        .map((x) => x.d),
    );
  });
  it('Your first week says when work moves a session from its time (review R3)', async () => {
    await shiftWorker(rides);
    // Friday 8 Jan follows Thursday's night shift (19:00–07:00): the 10:00 workout moves so there's sleep first.
    expect(F.firstShiftNotes()).toEqual(['Friday: the workout moves to 15:00, clear of work.']);
    const { SetupFlow } = (await import(
      /* @vite-ignore */ new URL('../../src/app/views/setup/Flow.tsx', import.meta.url).pathname
    )) as { SetupFlow: FunctionComponent<{ view: string }> };
    F._resetFlowForTest();
    const h = renderToStaticMarkup(createElement(SetupFlow, { view: 'last' })).replace(/<[^>]+>/g, ' ');
    expect(h).toContain('Friday: the workout moves to 15:00, clear of work.');
  });
  it('a long ride moved off a shift says so, on Your week and Your first week (re-check nit)', async () => {
    // The longer ride on Sunday: Sunday 31 Jan is a Night shift (from Saturday 30 Jan, 4 on from Thursday 28).
    await shiftWorker({ ...rides, cardioLong: 0 });
    vi.setSystemTime(new Date('2027-01-20T09:00:00'));
    F.editExercise('ex-preview');
    const notes = F.workNotes(F.draftOf('exercise'), '2027-01-20');
    expect(notes.filter((n) => /^Long ride on \w+day: Sunday is a work day\.$/.test(n))).toHaveLength(1);
    // Your first week from a start in that week says it too.
    expect(F.longShiftNote(cardioPlannedWeek('2027-01-25'), 0)).toMatch(
      /^Long ride on \w+day: Sunday is a work day\.$/,
    );
    // Sunday 17 Jan a day off with a workout on it: the long ride goes elsewhere, and says why (re-check nit).
    expect(F.longShiftNote(cardioPlannedWeek('2027-01-11'), 0)).toMatch(
      /^Long ride on \w+day: Sunday already has a workout\.$/,
    );
  });
  it('days before ROTA_FIT_FROM keep the rides they had', async () => {
    expect(ROTA_FIT_FROM).toBe(STUDY_WALK_FROM);
    // A plan from Monday 21 Dec 2026, the same rota from that day: the week before the gate keeps the plan's own days
    // (Monday's and Thursday's, shifts or not); the week after it fits round the rota.
    await shiftWorker(rides, '2026-12-21');
    const days = exerciseOf(cfg()).plan?.cardio?.days ?? [],
      rideDays = (mon: string) => weekOf(mon).filter((x) => x.rides.length);
    expect(days.length).toBeGreaterThan(0);
    const before = rideDays('2026-12-21');
    expect(before.length).toBe(2);
    for (const x of before) expect(days, x.d).toContain(new Date(`${x.d}T12:00:00`).getDay());
    expect(before.some((x) => x.work)).toBe(true);
    expect(rideDays('2027-01-04').some((x) => x.work)).toBe(false);
  });
  it('a change to the work hours mid-week never moves a ride already gone by (re-check of R3)', async () => {
    await shiftWorker(rides);
    const rideDates = (from: string, n: number) =>
      Array.from({ length: n }, (_, i) => addD(from, i)).filter((d) => cardioPlannedOn(d).some((x) => !x.fixed));
    vi.setSystemTime(new Date('2027-01-13T09:00:00'));
    const was = rideDates('2027-01-11', 2);
    expect(was).toEqual(['2027-01-11']);
    // Wednesday 13 Jan: leave on Thursday 14 and Friday 15, two days off with nothing on them.
    for (const d of ['2027-01-14', '2027-01-15']) {
      const r = setWorkDay(cfg(), d, { k: 'leave' });
      if (!r.ok) throw new Error(r.problem);
      commit(r);
    }
    expect(rideDates('2027-01-11', 2)).toEqual(was);
    // The rest of the week follows the new hours: Thursday's leave takes the second workout (Monday kept its own), and
    // the second ride moves from Saturday 16 (after a night shift, before the leave) to Sunday 17, a clear day off.
    const week = weekOf('2027-01-11');
    expect(week.filter((x) => x.gym).map((x) => x.d)).toEqual(['2027-01-11', '2027-01-14']);
    expect(rideDates('2027-01-13', 5)).toEqual(['2027-01-17']);
  });
  it('"My days off": leave added on Wednesday for Saturday leaves Monday’s and Tuesday’s workout and ride as they were (re-check)', async () => {
    await shiftWorker({ ...rides, lifts: 3, cardioPer: 1 });
    const gyms = (mon: string) =>
        weekOf(mon)
          .filter((x) => x.gym)
          .map((x) => x.d),
      ridesOn = (mon: string) =>
        weekOf(mon)
          .filter((x) => x.rides.length)
          .map((x) => x.d);
    vi.setSystemTime(new Date('2027-01-20T09:00:00'));
    const g = gyms('2027-01-18'),
      r = ridesOn('2027-01-18'),
      gone = (ds: string[]) => ds.filter((d) => d < '2027-01-20');
    expect(g).toEqual(['2027-01-18', '2027-01-19', '2027-01-24']);
    const r0 = setWorkDay(cfg(), '2027-01-23', { k: 'leave' });
    if (!r0.ok) throw new Error(r0.problem);
    commit(r0);
    expect(gone(gyms('2027-01-18'))).toEqual(gone(g));
    expect(gone(ridesOn('2027-01-18'))).toEqual(gone(r));
    // Three workouts still: the leave day takes the one still to place.
    expect(gyms('2027-01-18')).toHaveLength(3);
  });
  it('"My days off": a change to the workouts mid-week leaves the days before it, read in any order (re-check)', async () => {
    await shiftWorker({ ...rides, lifts: 3, cardioPer: 1 });
    vi.setSystemTime(new Date('2027-01-20T09:00:00'));
    const before = weekOf('2027-01-18')
      .filter((x) => x.gym && x.d < '2027-01-20')
      .map((x) => x.d);
    F._resetFlowForTest();
    F.editExercise('ex-lift-week');
    expect(F.saveAndSee('exercise', { ...F.draftOf('exercise'), lifts: 2 })).toBeNull();
    // Sunday read first, then the days gone by.
    const sun = blocksFor('2027-01-24').base.some((b) => b.kind === 'gym');
    expect(typeof sun).toBe('boolean');
    expect(
      weekOf('2027-01-18')
        .filter((x) => x.gym && x.d < '2027-01-20')
        .map((x) => x.d),
    ).toEqual(before);
  });
  it('a past week keeps its rides after the days you could do cardio change; this week and later follow the new days', async () => {
    await shiftWorker(rides);
    const rideDates = (from: string, n: number) =>
      Array.from({ length: n }, (_, i) => addD(from, i)).filter((d) => cardioPlannedOn(d).some((x) => !x.fixed));
    const was = rideDates(MON, 14);
    expect(was.length).toBe(4);
    // Wednesday 20 Jan: Change → Your cardio week, Saturday and Sunday only, Save.
    vi.setSystemTime(new Date('2027-01-20T09:00:00'));
    F._resetFlowForTest();
    F.editExercise('ex-cardio-week');
    expect(F.saveAndSee('exercise', { ...F.draftOf('exercise'), cardioAvail: [0, 6] })).toBeNull();
    expect(rideDates(MON, 14)).toEqual(was);
    // From today on, rides only on Saturdays and Sundays.
    const after = rideDates('2027-01-20', 26);
    expect(after.length).toBeGreaterThan(0);
    for (const d of after) expect([0, 6], d).toContain(new Date(`${d}T12:00:00`).getDay());
  });
});

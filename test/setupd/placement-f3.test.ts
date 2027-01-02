// Batch F3, two findings of the fine-comb audit (30 Dec). H1: with no Start time, the weights workouts are written to
// the week (at no time, any time that day) when Exercise is saved, so Today has them; nothing makes a time up, and Your
// day later gives them the time asked, or none. H3: "A longer one on <day>" keeps the
// long session on that day, even next to a legs day (the legs switches, on by default, never beat it), with one note
// saying so; Settings says the day the week really has it. Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { needsSetup } from '../../src/app/lib/areas.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { cardioWeekOf } from '../../src/app/lib/exercise.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { splitDay, timeline, type Item } from '../../src/app/lib/today.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { type CardioPlan, defaultCardio, weekPlan } from '../../src/shared/model/cardio.ts';
import { addD, dayFull, hm } from '../../src/shared/model/dates.ts';
import { exerciseOf, legsDays } from '../../src/shared/model/exerciseplan.ts';
import { gymSchedule } from '../../src/shared/model/gymdays.ts';
import type { Block } from '../../src/shared/model/types.ts';
import { cleanBlocks } from '../../src/shared/model/validate.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { ABLE, dayFirst, freshEach, withAble } from './helpers.ts';
import { runExp } from '../runexp.ts';

freshEach();

const MON = '2026-12-28';
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
/** A slim first run, Exercise only; `day`: Your day switched on too (as a time set brings it). */
async function begin(day = false): Promise<void> {
  loadDocs();
  F._resetFlowForTest();
  F.startQuick();
  const r: FirstRun = {
    first: 'Ben',
    last: 'Hale',
    handle: '',
    sex: 'male',
    born: '1995-06',
    areas: { exercise: true, study: false, diet: false, planner: false },
    pic: null,
  };
  expect(await finishFirstRun(r, false, deps)).toBe(true);
  // Your day is asked first (set-up audit C2): answered, unless the test keeps it still to set up.
  if (!day) dayFirst();
}
/** The audit's (b): weight training at a gym, some lifting, general fitness, Monday, Wednesday and Friday, 45 min. */
const lifter = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  ...ABLE,
  cardioSet: 'no',
  gym: true,
  place: 'gym',
  level: 'some',
  aim: 'general',
  liftAvail: [1, 3, 5],
  cardioAvail: [1, 3, 5],
  lifts: 3,
  liftMins: 45,
  ...o,
});
const gymOn = (d: number): Block[] => (cfg().schedule[d] ?? []).filter((b) => b.kind === 'gym');
const gymDays = (): number[] => [1, 2, 3, 4, 5, 6, 0].filter((d) => gymOn(d).length > 0);
const allGym = (): Block[] => Object.values(cfg().schedule).flatMap((bs) => bs.filter((b) => b.kind === 'gym'));
const name = (x: Item): string =>
  x.k === 'block' ? x.b.label : x.k === 'extra' ? x.x.label : x.k === 'cardio' ? `cardio ${x.label}` : x.k;

describe('H1: no Start time still puts the workouts on their days', () => {
  it('Exercise saved: a gym block on each workout day, at no time, its length kept as minutes', async () => {
    await begin();
    expect(allGym()).toEqual([]);
    expect(F.saveArea('exercise', lifter())).toBeNull();
    expect(gymDays()).toEqual([1, 3, 5]);
    for (const b of allGym()) {
      expect([b.s, b.e]).toEqual(['', '']);
      expect(b.m).toBeGreaterThanOrEqual(45);
    }
    expect(JSON.stringify(allGym())).not.toMatch(/"s":"\d/);
  });
  it('Today on those days: the workout under Any time today; none on the other days', async () => {
    await begin();
    expect(F.saveArea('exercise', lifter())).toBeNull();
    for (const i of [0, 2, 4]) expect(splitDay(timeline(addD(MON, i))).anytime.map(name)).toContain('Gym session');
    for (const i of [1, 3, 5, 6]) expect(timeline(addD(MON, i)).map(name)).not.toContain('Gym session');
  });
  it('passing back through Exercise unchanged writes nothing more', async () => {
    await begin();
    expect(F.saveArea('exercise', lifter())).toBeNull();
    const was = JSON.stringify(cfg().schedule);
    expect(F.saveArea('exercise', F.draftOf('exercise'))).toBeNull();
    expect(JSON.stringify(cfg().schedule)).toBe(was);
  });
  it('a fourth day: four workouts, every one at no time (no 18:00 or 10:00 made up)', async () => {
    await begin();
    expect(F.saveArea('exercise', lifter())).toBeNull();
    expect(F.saveArea('exercise', lifter({ liftAvail: [1, 2, 4, 6], cardioAvail: [1, 2, 4, 6], lifts: 4 }))).toBeNull();
    expect(gymDays()).toEqual(
      exerciseOf(cfg())
        .plan?.split?.weekdays.slice()
        .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)),
    );
    expect(allGym()).toHaveLength(4);
    for (const b of allGym()) expect([b.s, b.e]).toEqual(['', '']);
  });
  it('weight training taken off again: the workouts leave the week', async () => {
    await begin();
    expect(F.saveArea('exercise', lifter())).toBeNull();
    expect(
      F.saveArea('exercise', {
        ...lifter(),
        gym: false,
        cardio: 'yes',
        cardioActs: ['swim'],
        cardioPer: 2,
        cardioMins: 30,
        cardioLong: 'none',
      }),
    ).toBeNull();
    expect(allGym()).toEqual([]);
  });
  it('a new workout length: the workouts at no time take it, and Settings › Your day shows it', async () => {
    await begin();
    expect(F.saveArea('exercise', lifter())).toBeNull();
    const was = allGym()[0]?.m ?? 0;
    expect(F.saveArea('exercise', lifter({ liftMins: 75 }))).toBeNull();
    const now = allGym().map((b) => b.m ?? 0);
    expect(now[0]).toBeGreaterThan(was);
    expect(new Set(now).size).toBe(1);
    for (const b of allGym()) expect([b.s, b.e]).toEqual(['', '']);
    setUi({ editingWeekday: 1 });
    const { Weekday } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/settings/schedule.tsx', import.meta.url))
    )) as { Weekday: FunctionComponent };
    expect(renderToStaticMarkup(createElement(Weekday))).toContain(`${hm(now[0] ?? 0)} · Gym`);
  });
  it('weight training taken off: a gym block the person added themselves stays', async () => {
    await begin();
    expect(F.saveArea('exercise', lifter())).toBeNull();
    cfg().schedule[2] = [
      ...(cfg().schedule[2] ?? []),
      { id: 'own', s: '07:00', e: '08:00', label: 'Pilates', kind: 'gym' },
    ];
    expect(
      F.saveArea('exercise', {
        ...lifter(),
        gym: false,
        cardio: 'yes',
        cardioActs: ['swim'],
        cardioPer: 2,
        cardioMins: 30,
        cardioLong: 'none',
      }),
    ).toBeNull();
    expect(allGym().map((b) => b.id)).toEqual(['own']);
  });
  it('the mark survives a save of the day (Edit a day: delete, add, save another block); editing the workout itself drops it', async () => {
    await begin();
    expect(F.saveArea('exercise', lifter())).toBeNull();
    A.deleteBlock(1, 'nothing');
    expect(gymOn(1)[0]?.by).toBe('setup');
    expect(
      A.addItem({ day: 3, label: 'Reading', s: '07:00', e: '07:30', kind: 'routine', mins: null, weekly: true }),
    ).toBe(true);
    expect(gymOn(3)[0]?.by).toBe('setup');
    const g5 = gymOn(5)[0] as Block;
    expect(A.saveBlock(5, g5.id, { label: 'Legs and back', s: '', e: '', kind: 'gym' })).toBe(true);
    expect(gymOn(5)[0]?.by).toBeUndefined();
    expect(
      F.saveArea('exercise', {
        ...lifter(),
        gym: false,
        cardio: 'yes',
        cardioActs: ['swim'],
        cardioPer: 2,
        cardioMins: 30,
        cardioLong: 'none',
      }),
    ).toBeNull();
    // Set-up's go, Monday's and Wednesday's included; the one the person made their own stays.
    expect(allGym().map((b) => b.label)).toEqual(['Legs and back']);
  });
  it('the set-up mark on a gym block is kept when the plan is cleaned (stored and read back); a note’s is not', () => {
    const out = cleanBlocks([
      { id: 'g', s: '', e: '', m: 45, label: 'Gym session', kind: 'gym', by: 'setup' },
      { id: 'n', s: '07:00', e: '', label: 'Wake up', kind: 'note', by: 'setup' },
    ]);
    expect(out.map((b) => b.by ?? null)).toEqual(['setup', null]);
  });
  it('Your day still to set up: the workouts stay at no time until a time is given', async () => {
    await begin(true);
    expect(F.saveArea('exercise', lifter())).toBeNull();
    A.setArea('planner', true);
    expect(needsSetup('planner')).toBe(true);
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '06:30', bed: '23:00' })).toBeNull();
    expect(gymDays()).toEqual([1, 3, 5]);
    for (const b of allGym()) expect([b.s, b.e]).toEqual(['', '']);
    expect(F.timesNow()).not.toMatch(/Gym/);
  });
});

describe('H1 with Your day: the blocks written before Your day take its answers', () => {
  it('a Start time: the workouts at it once Your day is saved', async () => {
    await begin(true);
    expect(F.saveArea('exercise', lifter({ gymTime: '18:00' }))).toBeNull();
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '06:30', bed: '23:00' })).toBeNull();
    expect(gymDays()).toEqual([1, 3, 5]);
    for (const b of allGym()) expect(b.s).toBe('18:00');
  });
  it('no Start time: still at no time once Your day is saved', async () => {
    await begin(true);
    expect(F.saveArea('exercise', lifter({ gymTime: '' }))).toBeNull();
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '06:30', bed: '23:00' })).toBeNull();
    expect(gymDays()).toEqual([1, 3, 5]);
    for (const b of allGym()) expect([b.s, b.e]).toEqual(['', '']);
  });
});

describe('gymSchedule: a new gym day in a week of workouts at no time gets none', () => {
  it('no usual time made up', () => {
    const sch: Record<number, Block[]> = {
      1: [{ id: 'g1', s: '', e: '', m: 45, label: 'Gym session', kind: 'gym' }],
      3: [{ id: 'g3', s: '', e: '', m: 45, label: 'Gym session', kind: 'gym' }],
    };
    const out = gymSchedule(sch, [1, 3, 6], [1, 3], () => 'new');
    expect(out[6]).toEqual([{ id: 'new', s: '', e: '', m: 45, label: 'Gym session', kind: 'gym', by: 'setup' }]);
  });
  it('a week with a time still gives a new day that time', () => {
    const sch: Record<number, Block[]> = {
      1: [{ id: 'g1', s: '07:00', e: '08:00', label: 'Gym session', kind: 'gym' }],
    };
    expect(gymSchedule(sch, [1, 3], [1], () => 'new')[3]).toEqual([
      { id: 'new', s: '07:00', e: '08:00', label: 'Gym session', kind: 'gym', by: 'setup' },
    ]);
  });
});

/* ---------- H3 ---------- */
const T = '2026-12-28';
/** The audit's (a): weights Monday, Wednesday and Friday, Saturday and Sunday free; runs, 30 minutes or more for 3 to
 *  12 months, 2 a week of 30 min, the longer one on Sunday. */
const priya = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
  lifter({
    liftAvail: [1, 3, 5, 6, 0],
    cardioAvail: [1, 3, 5, 6, 0],
    cardio: 'yes',
    cardioActs: ['run'],
    cardioExp: withAble({ run: runExp('30', '3to12') }),
    cardioPer: 2,
    cardioMins: 30,
    cardioLong: 0,
    ...o,
  });
const longOf = (d: F.ExDraft): number | null => {
  for (const x of F.previewWeek(d, T).days) for (const i of x.items) if (/^Long /.test(i.line)) return x.day;
  return null;
};

describe('H3: the longer one stays on the day asked', () => {
  it('Sunday, the day before Monday’s legs: the long run on Sunday, and one line saying so', () => {
    const d = priya(),
      f = F.fillExercise(d),
      w = F.previewWeek(d, T);
    expect(f.gymDays).toEqual([1, 3, 5]);
    expect(longOf(d)).toBe(0);
    expect(w.notes.join(' ')).not.toMatch(/No long run|moved to/);
    expect(w.notes).toContain('Long run on Sunday: the day before legs (Full body A on Monday).');
    expect(w.notes.filter((n) => /^Long run on /.test(n))).toHaveLength(1);
  });
  it('Saturday, the day after Friday’s legs: kept, and the line gives the reason', () => {
    // Saturday the only day besides the weights: Friday's legs can't move.
    const d = priya({ liftAvail: [1, 3, 5, 6], cardioAvail: [1, 3, 5, 6], cardioLong: 6 }),
      w = F.previewWeek(d, T);
    expect(F.fillExercise(d).gymDays).toEqual([1, 3, 5]);
    expect(longOf(d)).toBe(6);
    const line = w.notes.find((n) => /^Long run on Saturday/.test(n)) ?? '';
    expect(line).toMatch(
      /^Long run on Saturday, the day after legs \(Full body \w on Friday\): your legs may still be tired\.$/,
    );
    expect(w.notes.join(' ')).not.toContain('usually avoided');
  });
  it('the why line never says no legs the day before the long session when legs are the day after it', () => {
    const w = F.previewWeek(priya(), T);
    expect(w.why).not.toContain('No legs the day before');
    // The long session clear of legs on both sides: still said.
    expect(
      F.previewWeek(priya({ liftAvail: [1, 3, 4, 5, 6, 0], cardioAvail: [1, 3, 4, 5, 6, 0], cardioLong: 6 }), T).why,
    ).toContain('No legs the day before your long session.');
  });
  it('a swap that moves the long run next to legs: one line, saying both', () => {
    const d = priya({ liftAvail: [0, 1, 2, 3, 4, 5, 6], cardioAvail: [0, 1, 2, 3, 4, 5, 6] }),
      longLines = (x: F.ExDraft): string[] => F.previewWeek(x, T).notes.filter((n) => /^Long run/.test(n));
    // Weights Monday, Wednesday and Friday with every day free (Monday after the long run is a soft note since 1 Jan).
    expect(longLines(F.swapDays(d, 0, 2))).toEqual([
      'Long run moved to Tuesday with the swap, the day after legs (Full body A on Monday) and the day before legs (Full body B on Wednesday): your legs may still be tired.',
    ]);
    // The workout Friday's row shows (Full body A), not the split's order (follow-up to G5).
    expect(longLines(F.swapDays(d, 6, 0))).toEqual([
      'Long run moved to Saturday with the swap, the day after legs (Full body A on Friday): your legs may still be tired.',
    ]);
    for (const x of F.previewWeek(d, T).days)
      for (const o of F.swapOptions(d, x.day).filter((y) => y.with != null))
        expect(longLines(F.swapDays(d, x.day, o.with as number)).length).toBeLessThanOrEqual(1);
  });
  it('the Cardio plan’s legs switches say the long session stays on the day chosen; none said without one', async () => {
    const page = async (): Promise<string> => {
      const { CardioPlanPage } = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/train/Cardio.tsx', import.meta.url))
      )) as { CardioPlanPage: FunctionComponent };
      return renderToStaticMarkup(createElement(CardioPlanPage));
    };
    await begin();
    expect(F.saveArea('exercise', priya())).toBeNull();
    expect(await page()).toContain('The long session stays on Sunday, as you chose, even next to legs.');
    expect(F.saveArea('exercise', priya({ cardioLong: 'none' }))).toBeNull();
    expect(await page()).not.toContain('as you chose');
    // Not said where the week doesn't have it on that day: Sunday isn't a day to train, so the long run is elsewhere.
    expect(
      F.saveArea('exercise', priya({ liftAvail: [1, 3, 5, 6], cardioAvail: [1, 3, 5, 6], cardioLong: 0 })),
    ).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio?.longDay).toBe(0);
    expect(cardioWeekOf(T)?.sessions.find((x) => x.type === 'long' && !x.fixed)?.day).not.toBe(0);
    expect(await page()).not.toContain('as you chose');
    // Nor with no weights: no legs to be next to.
    expect(
      F.saveArea('exercise', {
        ...priya(),
        gym: false,
        liftAvail: [1, 3, 5, 6, 0],
        cardioAvail: [1, 3, 5, 6, 0],
      }),
    ).toBeNull();
    expect(cardioWeekOf(T)?.sessions.find((x) => x.type === 'long' && !x.fixed)?.day).toBe(0);
    expect(await page()).not.toContain('as you chose');
    // Nor with legs days that aren't next to it (F3 review's nit): two workouts, Saturday's long run clear of both.
    expect(
      F.saveArea(
        'exercise',
        priya({ lifts: 2, liftAvail: [1, 2, 3, 4, 5, 6, 0], cardioAvail: [1, 2, 3, 4, 5, 6, 0], cardioLong: 6 }),
      ),
    ).toBeNull();
    const legs = legsDays(exerciseOf(cfg()).plan ?? null).map((l) => l.day);
    expect(legs.length).toBeGreaterThan(0);
    expect(legs.filter((d) => d === 5 || d === 0)).toEqual([]);
    expect(cardioWeekOf(T)?.sessions.find((x) => x.type === 'long' && !x.fixed)?.day).toBe(6);
    expect(await page()).not.toContain('as you chose');
  });
  it('with another free day too, the day asked is still one of the cardio days (O1’s scored search)', () => {
    const d = priya({ liftAvail: [1, 3, 4, 5, 6, 0], cardioAvail: [1, 3, 4, 5, 6, 0], cardioLong: 6 }),
      f = F.fillExercise(d);
    expect(f.cardioDays).toContain(6);
    expect(longOf(d)).toBe(6);
  });
  it('saved: the plan’s weeks have the long run on Sunday, and Settings says so', async () => {
    await begin();
    expect(F.saveArea('exercise', priya())).toBeNull();
    const w = cardioWeekOf(addD(T, 7));
    expect(w?.sessions.find((s) => s.type === 'long')?.day).toBe(0);
    const { ExerciseSettings } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/settings/areas.tsx', import.meta.url))
    )) as { ExerciseSettings: FunctionComponent };
    expect(renderToStaticMarkup(createElement(ExerciseSettings))).toContain('longer one Sun');
  });
  it('Settings says the day the week really has the long session on, never one it hasn’t', async () => {
    await begin();
    // A longer one on Sunday, with only Monday, Wednesday and Friday to train: the long ride goes to Friday.
    expect(
      F.saveArea('exercise', {
        ...F.exDraft(),
        ...ABLE,
        cardioSet: 'no',
        cardio: 'yes',
        cardioActs: ['cycle'],
        cardioPer: 2,
        cardioMins: 30,
        cardioLong: 0,
        liftAvail: [1, 3, 5],
        cardioAvail: [1, 3, 5],
      }),
    ).toBeNull();
    const day = cardioWeekOf(T)?.sessions.find((s) => s.type === 'long')?.day;
    expect(day).not.toBe(0);
    const { ExerciseSettings } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/settings/areas.tsx', import.meta.url))
    )) as { ExerciseSettings: FunctionComponent };
    const h = renderToStaticMarkup(createElement(ExerciseSettings));
    expect(h).not.toContain('longer one Sun');
    if (day != null) expect(h).toContain(`longer one ${dayFull(day).slice(0, 3)}`);
  });
});

describe('H3 in the week builder: only the day asked is kept next to legs', () => {
  const run = (o: Partial<CardioPlan> = {}): CardioPlan => ({
    ...defaultCardio(MON),
    acts: ['run'],
    perWeek: 3,
    days: [2, 4, 6, 0],
    ...o,
  });
  const week = (p: CardioPlan, legs: number[]) => weekPlan({ plan: p, date: MON, legs: legs.map((day) => ({ day })) });
  it('the day asked, next to legs: kept there, with the switches on', () => {
    const p = run({ longDay: 0 });
    expect(p.noHardBeforeLegs && p.noHardAfterLegs).toBe(true);
    expect(week(p, [1, 3, 5]).sessions.find((s) => s.type === 'long')?.day).toBe(0);
    expect(week(run({ longDay: 6 }), [1, 3, 5]).sessions.find((s) => s.type === 'long')?.day).toBe(6);
  });
  it('no day asked: never the day after legs; the day before only when no day clear of legs has room (Tom, 1 Jan)', () => {
    // Legs Mon, Wed, Fri and runs on Tue, Thu, Sat or Sun: Sunday, the day before Monday's legs, is the soft note.
    expect(week(run(), [1, 3, 5]).sessions.find((s) => s.type === 'long')?.day).toBe(0);
    // With a day clear of legs on both sides (Saturday, legs Mon, Wed, Thu), that day.
    expect(week(run(), [1, 3, 4]).sessions.find((s) => s.type === 'long')?.day).toBe(6);
  });
  it('hard sessions keep the switches: none the day before or after legs', () => {
    // Legs on Monday; Tuesday (a hard session's usual first day) is the day after them, and Wednesday to Friday are free
    // of legs on both sides (Saturday is next to Sunday's long run).
    const p = run({ longDay: 0, perWeek: 4, days: [2, 3, 4, 5, 6, 0] }),
      w = week(p, [1]),
      hard = w.sessions.filter((x) => x.hard);
    expect(w.sessions.find((s) => s.type === 'long')?.day).toBe(0);
    expect(hard.length).toBeGreaterThan(0);
    for (const s of hard) expect([3, 4, 5]).toContain(s.day);
  });
  it('the rest of the rules still hold for the day asked: never the day after a long or hard set session', () => {
    const p = run({ longDay: 0, fixed: [{ id: 'c1', day: 6, act: 'run', type: 'tempo' }] }),
      long = week(p, []).sessions.find((s) => s.type === 'long' && !s.fixed);
    expect(long?.day).not.toBe(0);
  });
  it('a new runner’s spacing still holds: no long run next to a run', () => {
    const p = run({
        longDay: 0,
        runLevel: 'new',
        runFrom: MON,
        fixed: [{ id: 'c1', day: 1, act: 'run', type: 'easy' }],
        perWeek: 3,
      }),
      w = week(p, []);
    expect(w.sessions.find((s) => s.type === 'long' && !s.fixed)?.day).not.toBe(0);
    const runDays = w.sessions.filter((s) => s.act === 'run').map((s) => s.day);
    for (const x of runDays) expect(runDays).not.toContain((x + 1) % 7);
  });
});

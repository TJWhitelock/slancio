// Your week, the review's fixes (27 Dec): the Cardio plan's count gives that many sessions, never more cardio than free
// days, the longer session's lines name the real reason and every move, the automatic layout keeps legs off days in a
// row and the day before a hard set session where the days allow (and says so where they don't), swaps only onto days
// you could train, and the should-fixes (Change programme's minutes, nothing stored for a long day not asked, a
// settings edit keeps the plan's lengths, Weight training off clears the split, one name per idea). Made-up people
// only; the clock is pinned.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { FunctionComponent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { type CardioExtra, weekPlan } from '../../src/shared/model/cardio.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { cleanAnswers } from '../../src/shared/model/trainer.ts';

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
  vi.setSystemTime(new Date('2026-12-28T12:00:00Z'));
  loadDocs();
  F._resetFlowForTest();
});
afterEach(() => {
  F._resetFlowForTest();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ALL = [0, 1, 2, 3, 4, 5, 6];
const T = '2026-12-28';
const football: CardioExtra = { id: 'e1', act: 'other', name: 'Football', days: [6], type: 'tempo' };
const lifter = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  gym: true,
  place: 'gym',
  level: 'some',
  aim: 'general',
  liftMins: 45,
  gymTime: '',
  ...o,
});
const cyclist = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  cardio: 'yes',
  cardioActs: ['cycle'],
  cardioMins: 30,
  cardioPer: 2,
  cardioLong: 'none',
  avail: ALL,
  ...o,
});
const both = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
  lifter({
    avail: ALL,
    lifts: 3,
    cardio: 'yes',
    cardioActs: ['cycle'],
    cardioPer: 2,
    cardioMins: 30,
    cardioLong: 0,
    ...o,
  });
/** The review's person (and the 390 px screenshot): Monday and Wednesday to Sunday, 3 weights at the gym, Run and
 *  Cycle twice a week with the longer one on Sunday, and hard football on Saturday. */
const reviewed = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
  both({
    avail: [1, 3, 4, 5, 6, 0],
    cardioActs: ['run', 'cycle'],
    cardioRun: '30',
    cardioRunFor: '3to12',
    cardioSet: 'yes',
    cardioExtra: [football],
    ...o,
  });
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
async function firstRun(): Promise<void> {
  const r: FirstRun = {
    first: 'Sam',
    last: 'Kerr',
    handle: '',
    sex: 'female',
    born: '1996-03',
    areas: { exercise: true, study: false, diet: false, planner: false },
    planBy: 'days',
    pic: null,
  };
  F.startQuick();
  expect(await finishFirstRun(r, false, deps)).toBe(true);
}
const inRow = (days: readonly number[]): boolean => days.some((d) => days.includes((d + 1) % 7));
const longOf = (d: F.ExDraft) => {
  const w = F.previewWeek(d, T);
  for (const x of w.days) for (const i of x.items) if (/^Long /.test(i.line)) return { day: x.day, w };
  return { day: null, w };
};

describe('the automatic layout (must-fix 5)', () => {
  it('the review’s person: no weights the day before Saturday’s match, no legs round a Sunday that can’t hold the long run', () => {
    const d = reviewed(),
      f = F.fillExercise(d),
      w = F.previewWeek(d, T);
    expect(f.gymDays).toHaveLength(3);
    expect(f.gymDays).not.toContain(5);
    expect(f.gymDays).not.toContain(6);
    // Sunday can't hold it (football the day before), so the gym days aren't bent round it: Monday is used.
    expect(f.gymDays).toContain(1);
    expect(w.notes.some((n) => n.includes('back to back'))).toBe(inRow(f.gymDays ?? []));
    expect(w.notes).toContain('No long run: Football on Saturday.');
    expect(w.notes.join(' ')).not.toMatch(/No longer session/);
  });
  it('legs the day before a hard set session, or on days in a row, only when the days leave nothing else, and said', () => {
    const d = lifter({ avail: [3, 4, 5, 6], lifts: 3, cardioSet: 'yes', cardioExtra: [football] }),
      f = F.fillExercise(d);
    expect(f.gymDays).toEqual([3, 4, 5]);
    expect(F.previewWeek(d, T).notes).toEqual([
      'Weights on Wednesday, Thursday and Friday: legs back to back.',
      'Weights on Friday: legs the day before Football.',
    ]);
  });
  it('a swap that puts legs on days in a row says so', () => {
    const d = both({ cardioLong: 'none' }),
      f = F.fillExercise(d),
      g = f.gymDays ?? [];
    expect(inRow(g)).toBe(false);
    // Swap a gym day with the day after another gym day.
    const from = g.find(
        (x) => !g.includes((x + 6) % 7) && g.some((y) => y !== x && !g.includes((y + 1) % 7)),
      ) as number,
      to = g.map((y) => (y + 1) % 7).find((x) => !g.includes(x) && x !== from) as number,
      s = F.swapDays(d, from, to),
      sf = F.fillExercise(s);
    expect(inRow(sf.gymDays ?? [])).toBe(true);
    expect(F.previewWeek(s, T).notes.some((n) => /^Weights on .*: legs back to back\.$/.test(n))).toBe(true);
  });
  it('six workouts never go on a match day: the days besides set sessions must be enough', () => {
    const d = lifter({ avail: [1, 2, 3, 4, 5, 6], lifts: 6, cardioSet: 'yes', cardioExtra: [football] });
    expect(F.fillExercise(d).gymDays ?? []).not.toContain(6);
    expect(F.exGaps('ex-sets', d).length).toBeGreaterThan(0);
    expect(F.exGaps('ex-lift-week', d).map((g) => g.q)).toContain('avail');
  });
});

describe('the longer session’s lines (must-fixes 3 and 4)', () => {
  it('moved: named with the real reason', () => {
    const d = cyclist({ cardioLong: 0, cardioSet: 'yes', cardioExtra: [football] });
    expect(longOf(d).day).toBe(3);
    expect(F.previewWeek(d, T).notes).toEqual(['Long ride moved to Wednesday: Football on Saturday.']);
  });
  it('a long day that isn’t a day you could train says so', () => {
    const d = cyclist({ avail: [1, 3, 5], cardioLong: 0 });
    expect(longOf(d).day).toBe(5);
    expect(F.previewWeek(d, T).notes).toEqual(['Long ride moved to Friday: Sunday isn’t a day you could train.']);
  });
  it('a swap moves the long session with it', () => {
    const d = cyclist({ cardioLong: 0 }),
      rest = F.swapOptions(d, 0).find((o) => o.label === 'Rest')?.with as number,
      s = F.swapDays(d, 0, rest);
    expect(s.cardioLong).toBe(rest);
    expect(longOf(s).day).toBe(rest);
  });
  it('whatever is swapped, the long session never moves or goes without a line', () => {
    for (const base of [both({ cardioLong: 0 }), both({ cardioLong: 6 }), reviewed(), cyclist({ cardioLong: 6 })]) {
      const days = F.previewWeek(base, T).days;
      for (const x of days)
        for (const o of F.swapOptions(base, x.day).filter((y) => y.with != null)) {
          const s = F.swapDays(base, x.day, o.with as number),
            { day, w } = longOf(s),
            picked = s.cardioLong;
          const said = w.notes.some((n) => /^(Long \w+ moved to|No long )/.test(n));
          if (typeof picked === 'number') expect(day === picked || said, `${x.day}↔${o.with}`).toBe(true);
        }
    }
  });
});

describe('cardio never more than the free days (must-fix 2)', () => {
  it('cardio only, Monday: the most is 1, and 1 is planned and saved', async () => {
    const d = cyclist({ avail: [1], cardioPer: 4 });
    expect(F.cardioMax(d)).toBe(1);
    expect(F.cardioPerOf(d)).toBe(1);
    expect(F.previewWeek(d, T).summary).toMatch(/^1 cardio/);
    await firstRun();
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio?.perWeek).toBe(1);
  });
  it('with weight training: the days left after it', () => {
    expect(F.cardioMax(both({ avail: [1, 2, 3, 4], cardioPer: 3 }))).toBe(1);
    expect(F.cardioMax(both({ avail: ALL }))).toBe(4);
    // A set session's day isn't free either.
    expect(F.cardioMax(both({ avail: ALL, cardioSet: 'yes', cardioExtra: [football] }))).toBe(3);
  });
  it('no free day at all: the Cardio page says why', () => {
    expect(F.exGaps('ex-cardio', both({ avail: [1, 3, 5] })).map((g) => g.q)).toContain('cardio-per');
  });
  it('the new-runner cap still applies', () => {
    expect(F.cardioMax(cyclist({ cardioActs: ['run'], cardioRun: '10' }))).toBe(3);
  });
});

describe('the Cardio plan’s count (must-fix 1)', () => {
  it('raising it gives that many sessions, on days you could train; no more than there are', async () => {
    await firstRun();
    expect(F.saveArea('exercise', cyclist({ avail: [1, 2, 3, 4, 5] }))).toBeNull();
    const p = exerciseOf(cfg()).plan?.cardio;
    if (!p) throw new Error('no plan');
    expect(F.cardioCountMost(p)).toBe(5);
    const four = F.cardioCount(p, 4);
    expect(four.days).toHaveLength(4);
    for (const x of four.days ?? []) expect([1, 2, 3, 4, 5]).toContain(x);
    expect(weekPlan({ plan: four, date: T }).sessions.filter((s) => !s.fixed)).toHaveLength(4);
    const one = F.cardioCount(p, 1);
    expect(one.days).toHaveLength(1);
    expect(F.cardioCountLine(p)).toBe('Up to 5: the days you could train that are free.');
  });
  it('a new runner can pick up to 3', async () => {
    await firstRun();
    expect(F.saveArea('exercise', cyclist({ cardioActs: ['run'], cardioRun: '10' }))).toBeNull();
    const p = exerciseOf(cfg()).plan?.cardio;
    if (!p) throw new Error('no plan');
    expect(F.cardioCountMost(p)).toBe(3);
    expect(F.cardioCountLine(p)).toBe('New runners start with up to 3 a week.');
  });
});

describe('swaps only onto days you could train (nit)', () => {
  it('a day you can’t train has no Swap, and none is offered onto it', () => {
    const d = both({ avail: [1, 2, 3, 5], cardioPer: 1, cardioLong: 'none' }),
      w = F.previewWeek(d, T);
    expect(w.days.find((x) => x.day === 0)?.swap).toBe(false);
    expect(F.swapOptions(d, 0)).toEqual([]);
    for (const day of [1, 2, 3, 5])
      for (const o of F.swapOptions(d, day)) if (o.with != null) expect([1, 2, 3, 5]).toContain(o.with);
  });
});

describe('should-fixes', () => {
  it('nothing is stored for the long day when it wasn’t asked; 2 sessions later asks it', async () => {
    await firstRun();
    expect(F.saveArea('exercise', cyclist({ cardioPer: 1, cardioLong: null }))).toBeNull();
    const p = exerciseOf(cfg()).plan?.cardio;
    expect([p?.noLong ?? null, p?.longDay ?? null]).toEqual([null, null]);
    F.finishFlow();
    F.editExercise('ex-cardio');
    const d = F.draftOf('exercise');
    expect(d.cardioLong ?? null).toBeNull();
    expect(F.exGaps('ex-cardio', { ...d, cardioPer: 2 }).map((g) => g.q)).toContain('cardio-long');
  });
  it('a settings edit keeps the plan’s longer length and usual lengths unless it changes them', async () => {
    const A = await import('../../src/app/lib/actions.ts');
    await firstRun();
    expect(F.saveArea('exercise', cyclist({ cardioLong: 6 }))).toBeNull();
    const p = exerciseOf(cfg()).plan?.cardio;
    if (!p) throw new Error('no plan');
    A.saveCardioPlan({ ...p, longMins: 90, usual: { cycle: { mins: 40 } } }, 'test');
    F.finishFlow();
    F.editExercise('ex-cardio');
    const d = F.draftOf('exercise'),
      c = F.fillCardio(F.fillExercise(d));
    expect([c.longMins, c.usual?.cycle?.mins]).toEqual([90, 40]);
    // A new length is a change: the longer one follows it.
    expect(F.fillCardio(F.fillExercise({ ...d, cardioMins: 60 })).longMins).toBe(90);
    expect(F.fillCardio(F.fillExercise({ ...d, cardioMins: 45 })).longMins).toBe(65);
  });
  it('Weight training turned off clears the split', async () => {
    await firstRun();
    expect(F.saveArea('exercise', both())).toBeNull();
    expect(exerciseOf(cfg()).plan?.split).toBeTruthy();
    F.finishFlow();
    expect(F.saveArea('exercise', cyclist())).toBeNull();
    expect(cfg().settings.lifts).toBe(0);
    expect(exerciseOf(cfg()).plan?.split ?? null).toBeNull();
  });
  it('Change programme shows the saved length’s minutes', async () => {
    await firstRun();
    expect(F.saveArea('exercise', both({ liftMins: 30 }))).toBeNull();
    const { createElement } = await import('react'),
      { renderToStaticMarkup } = await import('react-dom/server'),
      { SplitSheet } = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/sheets/trainer.tsx', import.meta.url))
      )) as { SplitSheet: FunctionComponent<{ id: string; a: unknown }> },
      a = cleanAnswers(cfg().trainer ?? {}),
      h = renderToStaticMarkup(createElement(SplitSheet, { id: 'fb3', a }));
    const m = /about (\d+) minutes each/.exec(h);
    expect(Number(m?.[1])).toBeLessThanOrEqual(35);
  });
  it('the trainer’s answers keep 75 minutes', () => {
    expect(cleanAnswers({ length: 75 }).length).toBe(75);
  });
  it('one name per idea: Set session, and Days you could train', () => {
    const read = (p: string) => readFileSync(new URL(`../../src/app/${p}`, import.meta.url), 'utf8');
    for (const p of ['components/sheets/cardio.tsx', 'views/train/Cardio.tsx'])
      expect(read(p), p).not.toMatch(/[Ff]ixed session (saved|added|removed)|Add a fixed session/);
    expect(read('views/train/Cardio.tsx')).not.toContain('Sessions a week and lengths');
    expect(read('views/onboarding/about.tsx')).not.toMatch(/days you can train/);
    expect(read('components/sheets/goal.tsx')).not.toMatch(/the days you can /);
  });
});

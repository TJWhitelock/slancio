// Your week, the review's fixes (27 Dec): the Cardio plan's count gives that many sessions, never more cardio than free
// days, the longer session's lines name the real reason and every move, the automatic layout keeps legs off days in a
// row and the day before a hard set session where the days allow (and says so where they don't), swaps only where both days
// can take what they get (G5), and the should-fixes (Change programme's minutes, nothing stored for a long day not asked, a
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
import { cardioWeek, exerciseOf, legsDays } from '../../src/shared/model/exerciseplan.ts';
import { dayFull, dow } from '../../src/shared/model/dates.ts';
import { cleanAnswers } from '../../src/shared/model/trainer.ts';
import { ABLE, withAble } from '../setupd/helpers.ts';
import { runExp } from '../runexp.ts';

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
  ...ABLE,
  cardioSet: 'no',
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
  ...ABLE,
  cardioSet: 'no',
  cardio: 'yes',
  cardioActs: ['cycle'],
  cardioMins: 30,
  cardioPer: 2,
  cardioLong: 'none',
  liftAvail: ALL,
  cardioAvail: ALL,
  ...o,
});
const both = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
  lifter({
    liftAvail: ALL,
    cardioAvail: ALL,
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
    liftAvail: [1, 3, 4, 5, 6, 0],
    cardioAvail: [1, 3, 4, 5, 6, 0],
    cardioActs: ['run', 'cycle'],
    cardioPerAct: { run: 1, cycle: 1 },
    cardioExp: withAble({ run: runExp('30', '3to12') }),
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
    const d = lifter({
        liftAvail: [3, 4, 5, 6],
        cardioAvail: [3, 4, 5, 6],
        lifts: 3,
        cardioSet: 'yes',
        cardioExtra: [football],
      }),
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
    // (It may go on to say why free days next to a hard or long session took none: item 4, 31 Dec.)
    expect(F.previewWeek(s, T).notes.some((n) => /^Weights on .*: legs back to back\./.test(n))).toBe(true);
  });
  it('six workouts never go on a match day: the days besides set sessions must be enough', () => {
    const d = lifter({
      liftAvail: [1, 2, 3, 4, 5, 6],
      cardioAvail: [1, 2, 3, 4, 5, 6],
      lifts: 6,
      cardioSet: 'yes',
      cardioExtra: [football],
    });
    expect(F.fillExercise(d).gymDays ?? []).not.toContain(6);
    // Set sessions are added on Your cardio week (set-up audit F9, 1 Jan): the gap is there.
    expect(F.exGaps('ex-cardio-week', d).length).toBeGreaterThan(0);
    expect(F.exGaps('ex-lift-week', d).map((g) => g.q)).toContain('avail');
  });
});

describe('the longer session’s lines (must-fixes 3 and 4)', () => {
  it('moved: named with the real reason', () => {
    const d = cyclist({ cardioLong: 0, cardioSet: 'yes', cardioExtra: [football] });
    expect(longOf(d).day).toBe(3);
    expect(F.previewWeek(d, T).notes).toEqual(['Long ride moved to Wednesday: Football on Saturday.']);
  });
  it('a long day that isn’t a day you could do cardio says so', () => {
    const d = cyclist({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5], cardioLong: 0 });
    expect(longOf(d).day).toBe(5);
    expect(F.previewWeek(d, T).notes).toEqual(['Long ride moved to Friday: Sunday isn’t a day you could do cardio.']);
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

describe('cardio: one a day on the days you could train, weights days once no free day is left (re-review)', () => {
  it('cardio only, Monday: the most is 1, and 1 is planned and saved', async () => {
    const d = cyclist({ liftAvail: [1], cardioAvail: [1], cardioPer: 4 });
    expect(F.cardioMax(d)).toBe(1);
    expect(F.cardioPerOf(d)).toBe(1);
    expect(F.previewWeek(d, T).summary).toMatch(/^1 cardio/);
    await firstRun();
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio?.perWeek).toBe(1);
  });
  it('with weight training: the days you could train, not the days left after it; a set session’s day takes none', () => {
    expect(F.cardioMax(both({ liftAvail: [1, 2, 3, 4], cardioAvail: [1, 2, 3, 4], cardioPer: 3 }))).toBe(4);
    expect(F.cardioMax(both({ liftAvail: ALL, cardioAvail: ALL }))).toBe(7);
    expect(F.cardioMax(both({ liftAvail: ALL, cardioAvail: ALL, cardioSet: 'yes', cardioExtra: [football] }))).toBe(6);
  });
  it('Monday, Wednesday and Friday with 3 weights: cardio shares a weights day, said, and saved as shown', async () => {
    const d = both({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5], cardioPer: 1, cardioLong: 'none' });
    expect(F.exGaps('ex-cardio', d)).toEqual([]);
    const w = F.previewWeek(d, T),
      shared = w.days.filter((x) => x.kind === 'both');
    expect(shared).toHaveLength(1);
    expect(shared[0]?.items.map((i) => i.pill)).toEqual(['Weights', 'Cardio']);
    expect(w.notes).toContain(`Cardio and weights on ${dayFull(shared[0]?.day as number)}.`);
    await firstRun();
    expect(F.saveArea('exercise', d)).toBeNull();
  });
  it('set sessions on every day you could train: a gap on Cardio and on Set sessions', () => {
    const d = cyclist({ liftAvail: [6], cardioAvail: [6], cardioSet: 'yes', cardioExtra: [football] });
    expect(F.exGaps('ex-cardio-week', d).map((g) => g.q)).toContain('cardio-per');
    expect(F.exGaps('ex-cardio-week', d).map((g) => g.problem)).toContain(
      'Set sessions take every day you could do cardio: add a day for cardio',
    );
  });
  it('a set session added after the Cardio page leaves fewer days: said on Set sessions and Your week, never silent', () => {
    const d = cyclist({
        liftAvail: [1, 2, 3],
        cardioAvail: [1, 2, 3],
        cardioPer: 3,
        cardioSet: 'yes',
        cardioExtra: [{ ...football, days: [2] }],
      }),
      line = '2 cardio sessions, not 3: set sessions take the other days you could do cardio.';
    expect(F.cardioCutLine(d)).toBe(line);
    const w = F.previewWeek(d, T);
    expect(w.notes).toContain(line);
    expect(w.summary).toMatch(/^2 cardio/);
    expect(F.cardioCutLine({ ...d, cardioPer: 2 })).toBeNull();
  });
  it('the new-runner cap still applies', () => {
    expect(F.cardioMax(cyclist({ cardioActs: ['run'], cardioExp: withAble({ run: runExp('10') }) }))).toBe(3);
  });
});

describe('the Cardio plan’s count (must-fix 1)', () => {
  it('raising it gives that many sessions, on days you could train; no more than there are', async () => {
    await firstRun();
    expect(F.saveArea('exercise', cyclist({ liftAvail: [1, 2, 3, 4, 5], cardioAvail: [1, 2, 3, 4, 5] }))).toBeNull();
    const p = exerciseOf(cfg()).plan?.cardio;
    if (!p) throw new Error('no plan');
    expect(F.cardioCountMost(p)).toBe(5);
    const four = F.cardioCount(p, 4);
    expect(four.days).toHaveLength(4);
    for (const x of four.days ?? []) expect([1, 2, 3, 4, 5]).toContain(x);
    expect(weekPlan({ plan: four, date: T }).sessions.filter((s) => !s.fixed)).toHaveLength(4);
    const one = F.cardioCount(p, 1);
    expect(one.days).toHaveLength(1);
    expect(F.cardioCountLine(p)).toBe('Up to 5: one a day on the days you could do cardio.');
  });
  it('a new runner can pick up to 3', async () => {
    await firstRun();
    expect(
      F.saveArea('exercise', cyclist({ cardioActs: ['run'], cardioExp: withAble({ run: runExp('10') }) })),
    ).toBeNull();
    const p = exerciseOf(cfg()).plan?.cardio;
    if (!p) throw new Error('no plan');
    expect(F.cardioCountMost(p)).toBe(3);
    expect(F.cardioCountLine(p)).toBe('New runners start with up to 3 a week.');
  });
});

describe('swaps only onto days you could train (nit)', () => {
  it('a day you can’t train has no Swap, and none is offered onto it', () => {
    const d = both({ liftAvail: [1, 2, 3, 5], cardioAvail: [1, 2, 3, 5], cardioPer: 1, cardioLong: 'none' }),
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
    F.editExercise('ex-cardio-week');
    const d = F.draftOf('exercise');
    expect(d.cardioLong ?? null).toBeNull();
    expect(F.exGaps('ex-cardio-week', { ...d, cardioPer: 2 }).map((g) => g.q)).toContain('cardio-long');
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
    // The sessions' own range, or one figure (one source for a workout's length, Tom's review 28 Dec).
    const m = /about (?:\d+ to )?(\d+) min each/.exec(h);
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

describe('what the preview shows is what saves (re-review must-fixes 1 and 2)', () => {
  it('every previewed layout, swapped or not, saves the same weights days and cardio on the same days', async () => {
    const people: F.ExDraft[] = [
      both(),
      both({ liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5], cardioPer: 2, cardioLong: 'none' }),
      both({ liftAvail: [1, 2, 3, 4], cardioAvail: [1, 2, 3, 4], cardioPer: 3, cardioLong: 6 }),
      both({
        liftAvail: ALL,
        cardioAvail: ALL,
        lifts: 4,
        cardioPer: 3,
        cardioLong: 6,
        cardioSet: 'yes',
        cardioExtra: [football],
      }),
      reviewed(),
      cyclist({ cardioLong: 6, cardioPer: 3 }),
      cyclist({
        liftAvail: [1, 2, 3],
        cardioAvail: [1, 2, 3],
        cardioPer: 3,
        cardioSet: 'yes',
        cardioExtra: [{ ...football, days: [2] }],
      }),
      lifter({ liftAvail: [1, 3, 5, 6], cardioAvail: [1, 3, 5, 6], lifts: 3 }),
    ];
    const cases: F.ExDraft[] = [];
    for (const d of people) {
      cases.push(d);
      for (const x of F.previewWeek(d, T).days)
        for (const o of F.swapOptions(d, x.day)) if (o.with != null) cases.push(F.swapDays(d, x.day, o.with));
    }
    expect(cases.length).toBeGreaterThan(40);
    for (const [i, d] of cases.entries()) {
      loadDocs();
      F._resetFlowForTest();
      await firstRun();
      const w = F.previewWeek(d, T),
        shown = (cls: 'g' | 'c') =>
          w.days
            .filter((x) => x.items.some((y) => y.cls === cls))
            .map((x) => x.day)
            .sort(),
        longShown = w.days.find((x) => x.items.some((y) => y.cls === 'c' && /^Long /.test(y.line)))?.day ?? null;
      expect(F.saveArea('exercise', d), `case ${i}`).toBeNull();
      const plan = exerciseOf(cfg()).plan,
        week = cardioWeek(cfg(), T, null),
        sessions = (week?.sessions ?? []).filter((s) => !s.fixed && s.act !== 'walk');
      expect([...(plan?.split?.weekdays ?? [])].sort(), `case ${i} weights`).toEqual(
        cfg().settings.lifts ? shown('g') : [],
      );
      expect([...new Set(sessions.map((s) => dow(s.date)))].sort(), `case ${i} cardio`).toEqual(shown('c'));
      expect(
        sessions.find((s) => s.type === 'long') ? dow(sessions.find((s) => s.type === 'long')?.date ?? T) : null,
        `case ${i} long`,
      ).toBe(longShown);
    }
  });
});

describe('the wiring the re-review found untested', () => {
  const draw = async (file: string, name: string, props: Record<string, unknown>): Promise<string> => {
    const { createElement } = await import('react'),
      { renderToStaticMarkup } = await import('react-dom/server'),
      m = (await import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url)))) as Record<
        string,
        FunctionComponent<Record<string, unknown>>
      >;
    return renderToStaticMarkup(createElement(m[name] as FunctionComponent<Record<string, unknown>>, props));
  };
  it('the Cardio page’s stepper stops at the days, with its line', async () => {
    const at = await draw('views/setup/YourWeek.tsx', 'CardioWeek', {
      d: cyclist({ liftAvail: [1, 2], cardioAvail: [1, 2], cardioPer: 3 }),
      set: () => {},
    });
    expect(at).toMatch(/aria-label="More, cardio sessions a week"[^>]*disabled/);
    expect(at).toContain('Up to 2: one a day on the days you could do cardio.');
    const free = await draw('views/setup/YourWeek.tsx', 'CardioWeek', { d: cyclist({ cardioPer: 2 }), set: () => {} });
    expect(free).not.toMatch(/aria-label="More, cardio sessions a week"[^>]*disabled/);
    expect(free).not.toContain('Up to ');
  });
  it('a long day that can’t hold the long session doesn’t bend the weights days round it (holds)', () => {
    const d = both({
      liftAvail: [0, 1, 2, 4],
      cardioAvail: [0, 1, 2, 4],
      lifts: 2,
      cardioLong: 0,
      cardioSet: 'yes',
      cardioExtra: [football],
    });
    expect([...(F.fillExercise(d).gymDays ?? [])].sort()).toEqual([1, 4]);
  });
  it('when every layout breaks a rule, the milder one: legs the day after the match, not the day before (hardN)', () => {
    const d = lifter({
      liftAvail: [3, 4, 5, 0],
      cardioAvail: [3, 4, 5, 0],
      lifts: 3,
      cardioSet: 'yes',
      cardioExtra: [football],
    });
    expect([...(F.fillExercise(d).gymDays ?? [])].sort()).toEqual([0, 3, 4]);
    expect(F.previewWeek(d, T).notes).toEqual([
      // Item 4 (31 Dec): why Friday, a day you could lift, took none.
      'Weights on Wednesday and Thursday: legs back to back. Friday is next to your football on Saturday.',
      'Weights on Sunday: legs the day after Football.',
    ]);
  });
  it('Change programme’s cards show the saved length’s minutes', async () => {
    await firstRun();
    expect(F.saveArea('exercise', both({ liftMins: 30 }))).toBeNull();
    const h = await draw('views/settings/trainer.tsx', 'SplitChoice', {
      a: cleanAnswers(cfg().trainer ?? {}),
      onChoose: () => {},
    });
    const mins = [...h.matchAll(/About (\d+) min a session/g)].map((m) => Number(m[1]));
    expect(mins.length).toBeGreaterThan(0);
    expect(Math.max(...mins)).toBeLessThanOrEqual(35);
  });
  it('a swap that moves the long session says so', () => {
    const d = cyclist({ cardioLong: 0 }),
      rest = F.swapOptions(d, 0).find((o) => o.label === 'Rest')?.with as number,
      s = F.swapDays(d, 0, rest);
    expect(F.previewWeek(s, T).notes).toContain(`Long ride moved to ${dayFull(rest)} with the swap.`);
    // Picked again on the Cardio page: nothing more to say.
    expect(F.previewWeek({ ...s, longPicked: null }, T).notes).toEqual([]);
  });
  it('“No long …” always has its reason', () => {
    for (const base of [both({ cardioLong: 0 }), both({ cardioLong: 6 }), reviewed(), cyclist({ cardioLong: 6 })])
      for (const x of F.previewWeek(base, T).days)
        for (const o of F.swapOptions(base, x.day).filter((y) => y.with != null)) {
          const notes = F.previewWeek(F.swapDays(base, x.day, o.with as number), T).notes;
          for (const n of notes.filter((y) => /^No long /.test(y))) expect(n).toMatch(/^No long \w+: .+\.$/);
        }
  });
  it('the split line on Your training week names the split, not days the preview may change', async () => {
    const h = await draw('views/setup/YourWeek.tsx', 'LiftWeek', { d: both(), set: () => {} });
    expect(h).toContain('Workouts: Full body, 3 days');
    expect(h).not.toMatch(/Workouts: Full body, 3 days[^<]*<\/span><small>/);
  });
});

describe('weights days for cardio: days without legs first, in set-up and on the Cardio plan (third review)', () => {
  // Upper/lower on Tuesday, Wednesday, Friday and Sunday: the usual cardio order would take Wednesday, a legs day.
  const ul = both({ liftAvail: [0, 2, 3, 5], cardioAvail: [0, 2, 3, 5], lifts: 4, cardioPer: 1, cardioLong: 'none' });
  it('set-up puts cardio on a day without legs once the free days run out', () => {
    const f = F.fillExercise(ul),
      w = F.previewWeek(ul, T),
      shared = w.days.filter((x) => x.kind === 'both');
    expect(f.split).toBe('ul4');
    expect(shared).toHaveLength(1);
    expect(shared[0]?.items[0]?.line).toMatch(/^Upper/);
  });
  it('the Cardio plan’s count takes weights days once free days run out, days without legs first', async () => {
    await firstRun();
    // Upper/lower on Sunday, Monday, Wednesday and Thursday, cardio on Thursday: the next by the usual order would be
    // Wednesday, a legs day.
    expect(F.saveArea('exercise', { ...ul, liftAvail: [0, 1, 3, 4], cardioAvail: [0, 1, 3, 4] })).toBeNull();
    const p = exerciseOf(cfg()).plan?.cardio,
      gym = exerciseOf(cfg()).plan?.split?.weekdays ?? [],
      legs = legsDays(exerciseOf(cfg()).plan).map((x) => x.day);
    if (!p) throw new Error('no plan');
    expect(F.cardioCountMost(p)).toBe(4);
    const two = F.cardioCount(p, 2);
    expect(two.days).toHaveLength(2);
    for (const x of two.days ?? []) {
      expect(gym).toContain(x);
      expect(legs).not.toContain(x);
    }
  });
  it('Your cardio week says when a set session cuts the cardio (set sessions there, set-up audit F9)', async () => {
    const { createElement } = await import('react'),
      { renderToStaticMarkup } = await import('react-dom/server'),
      m = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/YourWeek.tsx', import.meta.url))
      )) as { CardioWeek: FunctionComponent<{ d: F.ExDraft; set: () => void }> },
      d = cyclist({
        liftAvail: [1, 2, 3],
        cardioAvail: [1, 2, 3],
        cardioPer: 3,
        cardioSet: 'yes',
        cardioExtra: [{ ...football, days: [2] }],
      });
    expect(renderToStaticMarkup(createElement(m.CardioWeek, { d, set: () => {} }))).toContain(
      '2 cardio sessions, not 3: set sessions take the other days you could do cardio.',
    );
  });
});

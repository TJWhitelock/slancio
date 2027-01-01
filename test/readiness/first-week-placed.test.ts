// The first week from a mid-week start, through set-up (first-week fix, 31 Dec; persona walk): the workouts go on the
// days still left from the start by the spacing rules, nothing is planned at a time already gone when the plan
// started, no session shows or counts on a day before the start, and the first workout is A. Today, Exercise, the
// score and Week review agree on the same sessions. Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { blocksFor, firstWeekLine, firstWeekStats, weekScore, weekStats } from '../../src/app/lib/dated.ts';
import { cfg, putDay } from '../../src/app/lib/docs.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { dayRows, lookMonday } from '../../src/app/lib/lastlook.ts';
import { suggestion } from '../../src/app/lib/plan.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD, dow } from '../../src/shared/model/dates.ts';
import { exerciseOf, legsDays, legsInWeek } from '../../src/shared/model/exerciseplan.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { both, freshEach } from '../setupd/helpers.ts';

freshEach();
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
type Screen = FunctionComponent<Record<string, unknown>>;
const load = async (file: string, name: string): Promise<Screen> =>
  (
    (await import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url)))) as Record<
      string,
      Screen
    >
  )[name] as Screen;
const words = async (file: string, name: string, props: Record<string, unknown> = {}): Promise<string> =>
  renderToStaticMarkup(createElement(await load(file, name), props))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');

/** A first run at `at` (local time): Exercise with Your day, the answers saved, then Start. */
async function setUp(at: string, d: Partial<F.ExDraft>, startAt?: string): Promise<void> {
  vi.setSystemTime(new Date(at));
  loadDocs({}, (c) => {
    for (let k = 0; k < 7; k++) c.schedule[k] = [];
  });
  F._resetFlowForTest();
  F.startQuick();
  await finishFirstRun(
    {
      first: 'Ada',
      last: 'Byrne',
      handle: '',
      sex: 'female',
      born: '1994-05',
      areas: { exercise: true, study: false, diet: false, planner: true },
      pic: null,
    },
    false,
    deps,
  );
  expect(F.saveArea('exercise', both(d))).toBeNull();
  expect(
    F.saveArea('planner', { ...F.draftOf('planner'), wake: '07:00', bed: '23:00', works: false } as never),
  ).toBeNull();
  // Start tapped later than set-up ended, when asked.
  if (startAt) vi.setSystemTime(new Date(startAt));
  F.finishFlow();
}
/** Each day's rows from `from`, as Your first week and Today list them ("21:00 Full body A · about 45 min"). */
const rows = (from: string, n: number): string[] =>
  Array.from({ length: n }, (_, i) => {
    const x = addD(from, i);
    return dayRows(x, 5)
      .map((r) => `${r.at ? `${r.at} ` : ''}${r.label}`)
      .join(' | ');
  });
const weightsOnly = {
  cardio: 'no',
  cardioActs: [],
  cardioPer: null,
  cardioPerAct: {},
  cardioLong: null,
  liftMins: 45,
  gymTime: '18:00',
  gymTimeWeekend: null,
} as Partial<F.ExDraft>;
/** Tom's answers: full body 3 on any day at 21:00, runs twice a week of 30 minutes at 07:00 on weekdays (any time at
 *  weekends), the longer one on Sunday. */
const tom = {
  liftMins: 45,
  gymTime: '21:00',
  cardioActs: ['run'],
  cardioPerAct: {},
  cardioPer: 2,
  cardioLong: 0,
  cardioTime: '07:00',
  cardioTimeWeekend: '',
} as Partial<F.ExDraft>;
const THU = '2026-12-31';

describe('Tom: set-up finished on Thursday 31 Dec at 21:15', () => {
  it('Thursday has nothing left; Friday Full body A at 21:00, Saturday the easy run, Sunday the long run', async () => {
    await setUp(`${THU}T21:15:00`, tom);
    expect(cfg().settings.startedAt).toBe(`${THU}T21:15`);
    expect(rows(THU, 4)).toEqual(['', '21:00 Full body A · about 45 min', 'Easy run · 30 min', 'Long run · 45 min']);
  });
  it('no session on the days before the start', async () => {
    await setUp(`${THU}T21:15:00`, tom);
    expect(rows('2026-12-28', 3)).toEqual(['', '', '']);
  });
  // Monday, the day after the long run, takes weights since Tom's 1 Jan change to his 19 Dec rule (a soft note), so
  // nothing is back to back.
  it('the next week is the usual week: weights Monday, Wednesday and Friday, the easy run Thursday at 07:00', async () => {
    await setUp(`${THU}T21:15:00`, tom);
    const next = rows('2027-01-04', 7);
    expect(next.map((r, i) => (r.includes('Full body') ? i : -1)).filter((i) => i >= 0)).toEqual([0, 2, 4]);
    expect(next[3]).toBe('07:00 Easy run · 30 min');
    expect(next[6]).toBe('Long run · 45 min');
  });
  it('the targets are what is placed: 1 lift and 2 cardio; the score counts the same', async () => {
    await setUp(`${THU}T21:15:00`, tom);
    const st = firstWeekStats(weekStats(THU));
    expect([st.liftTarget, st.cardioTarget]).toEqual([1, 2]);
    const parts = weekScore('2027-01-03', '2027-01-03')?.parts ?? [];
    expect(parts.find((x) => x.k === 'lifts')?.of).toBe(1);
    expect(parts.find((x) => x.k === 'cardio')?.of).toBe(2);
  });
  it('Today on Thursday: no "still open" run; Exercise and Week review say 0 of 1 lifts and 0 of 2 cardio', async () => {
    await setUp(`${THU}T21:15:00`, tom);
    setUi({ date: THU, tab: 'gym', week: THU, sheet: null });
    const ex = await words('views/train/Home.tsx', 'Train');
    expect(ex).toMatch(/Lifts .*0 of 1/);
    expect(ex).toMatch(/Cardio .*0 of 2/);
    expect(await words('views/Week.tsx', 'Week')).toMatch(/Workouts 0 of 1/);
    setUi({ tab: 'today' });
    expect(await words('views/Today.tsx', 'Today')).not.toMatch(/Easy run/);
  });
});

describe('weekday and weekend times (#199): a first-week workout takes its side of the week’s time', () => {
  // Tom's lifting with 4 a week, weights only (with his Sunday long run, Saturday is the day before it: no legs).
  it('Tom’s lifting, 4 a week, weekdays 21:00 and weekends 10:00, from Thursday 21:15: Friday 21:00, Saturday 10:00', async () => {
    await setUp(`${THU}T21:15:00`, { ...weightsOnly, lifts: 4, gymTime: '21:00', gymTimeWeekend: '10:00' });
    expect(rows(THU, 3)).toEqual(['', '21:00 Upper A · about 45 min', '10:00 Lower A · about 45 min']);
  });
});

/** The workouts placed in the first week from `start` (to its Sunday). */
const placedFrom = (start: string): string[] => {
  const n = 7 - ((dow(start) + 6) % 7);
  return rows(start, n).filter((r) => /Full body|Upper|Lower|Push|Pull|Legs/.test(r));
};

describe('after the first week, the legs days stay where the usual week has them (review M2)', () => {
  it('upper/lower 4 with the long run on Sunday, set up Saturday 10:00: no legs on a Monday in weeks 2 and 3', async () => {
    await setUp('2027-01-02T10:00:00', { ...tom, lifts: 4, gymTime: '18:00' });
    // Saturday's workout (A, upper) would move Monday's to Lower, the day after the long run: none, and the line says
    // so (re-check of M2).
    expect(placedFrom('2027-01-02').length).toBe(0);
    expect(firstWeekLine('2027-01-02')).toBe(
      'No weights this first week: a workout would move next week’s legs next to your long run on Sunday.',
    );
    for (const mon of ['2027-01-04', '2027-01-11']) {
      const r = rows(mon, 1)[0] ?? '';
      expect(r, mon).not.toMatch(/Lower/);
    }
    // The walk's legs days are the usual week's, the ones the cardio plan reads (legsDays).
    const usual = legsDays(exerciseOf(cfg()).plan ?? null).map((l) => l.day),
      wk = rows('2027-01-04', 7);
    const lower = wk.flatMap((r, i) => (/Lower/.test(r) ? [dow(addD('2027-01-04', i))] : []));
    expect(lower.length).toBeGreaterThan(0);
    expect(lower.every((d) => usual.includes(d))).toBe(true);
  });
});

describe('lining up with the usual week is a cost, not a rule (re-check of M2)', () => {
  it('5 a week from Thursday 09:00: workouts are placed', async () => {
    await setUp('2027-01-14T09:00:00', { ...weightsOnly, lifts: 5 });
    expect(placedFrom('2027-01-14').length).toBeGreaterThan(0);
    // Thursday to Sunday would be four in a row; the usual week has three at most (re-check nit: its own words).
    expect(firstWeekLine('2027-01-14')).toBe(
      '3 workouts this first week: another workout would mean more days in a row than your usual week has.',
    );
  });
  it('upper/lower 4 from Saturday 10:00, weights only: Saturday takes a workout', async () => {
    await setUp('2027-01-16T10:00:00', { ...weightsOnly, lifts: 4 });
    expect(placedFrom('2027-01-16').length).toBeGreaterThan(0);
    expect(rows('2027-01-16', 2)).toEqual(['18:00 Upper A · about 45 min', '']);
  });
  it('upper/lower 4 from Wednesday 09:00: Wednesday, Thursday and Saturday, as the approved table', async () => {
    await setUp('2027-01-13T09:00:00', { ...weightsOnly, lifts: 4 });
    const wk = rows('2027-01-13', 5);
    expect(wk.map((r) => /Upper|Lower/.test(r))).toEqual([true, true, false, true, false]);
    // The next week's legs moved with the rotation (Monday and Thursday, not Tuesday and Friday); the cardio plan's
    // reader and Your week's preview (its notes) read the same days.
    const mon = '2027-01-18',
      lower = rows(mon, 7).flatMap((r, i) => (/Lower/.test(r) ? [dow(addD(mon, i))] : []));
    expect(lower).toEqual([1, 4]);
    expect(legsInWeek(cfg(), mon).map((l) => l.day)).toEqual(lower);
    expect(F.previewLegs(F.draftOf('exercise') as F.ExDraft, '2027-01-13')).toEqual(lower);
  });
  it('the cardio plan reads the legs the weeks after really have: no legs note on a day without legs', async () => {
    await setUp('2027-01-16T10:00:00', { ...tom, lifts: 4, gymTime: '18:00' });
    for (const mon of ['2027-01-18', '2027-01-25']) {
      const wk = rows(mon, 7),
        lower = wk.flatMap((r, i) => (/Lower/.test(r) ? [dow(addD(mon, i))] : [])),
        read = legsInWeek(cfg(), mon)
          .map((l) => l.day)
          .sort();
      expect(read, mon).toEqual(lower.sort());
    }
  });
});

describe('weekFrom is kept until something changes (re-check nit)', () => {
  it('worked out once per change count: a change without a new count keeps it; a new count works it out again', async () => {
    await setUp('2027-01-13T09:00:00', { ...weightsOnly, lifts: 4 });
    const EP = await import('../../src/shared/model/exerciseplan.ts');
    let v = 1;
    EP.keepWeekFromBy(() => v);
    const c = cfg(),
      p = EP.exerciseOf(c).plan;
    expect(EP.weekFrom(c, '2027-01-20', p)).toBe(3);
    // Only Wednesday left to lift on (changed in place, the count not moved on): the kept answer.
    c.settings.liftAvail = [3];
    expect(EP.weekFrom(c, '2027-01-27', p)).toBe(3);
    v = 2;
    expect(EP.weekFrom(c, '2027-01-20', p)).toBe(1);
    EP.keepWeekFromBy((await import('../../src/app/lib/events.ts')).getVersion);
  });
});

describe('the other legs readers read the week’s own legs (re-check follow-up)', () => {
  it('upper/lower 4 from Wednesday, intervals set on Saturday: week 2’s Move… offer keeps clear of Monday’s and Thursday’s legs', async () => {
    await setUp('2027-01-13T09:00:00', { ...weightsOnly, lifts: 4 });
    const A = await import('../../src/app/lib/actions.ts'),
      { defaultCardio } = await import('../../src/shared/model/cardio.ts'),
      { moveOffer } = await import('../../src/app/lib/exercise.ts');
    expect(
      A.saveCardioPlan(
        {
          ...defaultCardio('2027-01-13'),
          own: true,
          acts: ['run'],
          perWeek: 1,
          fixed: [{ id: 'c1', act: 'run', day: 6, type: 'intervals', mins: 40 }],
        },
        'Saved',
      ),
    ).toBe(true);
    // The first week keeps Wednesday, Thursday and Saturday, so week 2's legs are Monday and Thursday.
    expect(rows('2027-01-13', 5).map((r) => /Upper|Lower/.test(r))).toEqual([true, true, false, true, false]);
    expect(legsInWeek(cfg(), '2027-01-18').map((l) => l.day)).toEqual([1, 4]);
    vi.setSystemTime(new Date('2027-01-18T08:00:00'));
    const offer = moveOffer('2027-01-23', 'c1', '2027-01-18');
    const same = (offer?.days ?? []).filter((x) => x.note === 'legs-same-day').map((x) => x.date);
    expect(same).toEqual(['2027-01-18', '2027-01-21']);
    // The cards read the same legs: Saturday's intervals aren't next to legs that week, so no card names Friday.
    const { cardioCardsNow } = await import('../../src/app/lib/exercise.ts');
    expect(JSON.stringify(cardioCardsNow('2027-01-18'))).not.toContain('Friday');
  });
});

describe('a programme changed in the first week (review S1)', () => {
  it('Wed 13 start, full body 3; upper/lower 4 on Tue, Thu, Sat and Sun from Sat 16: Wed and Fri as placed, then the new usual days; the target agrees', async () => {
    await setUp('2027-01-13T09:00:00', weightsOnly);
    vi.setSystemTime(new Date('2027-01-16T09:00:00'));
    F.editExercise('ex-lift-week');
    expect(
      F.saveArea('exercise', both({ ...weightsOnly, lifts: 4, liftAvail: [2, 4, 6, 0], cardioAvail: [2, 4, 6, 0] })),
    ).toBeNull();
    const wk = rows('2027-01-13', 5);
    // Before the change, the old plan's first-week days (Wednesday and Friday; names follow the workouts as they are
    // now, as names aren't dated); from it, the new usual week (Saturday and Sunday).
    expect(wk.map((r) => r !== '')).toEqual([true, false, true, true, true]);
    const placed = wk.filter((r) => /Full body|Upper|Lower/.test(r)).length;
    // The week's target is the lower of the two plans' (3: a target raised mid-week never makes the week fall short).
    expect(firstWeekStats(weekStats('2027-01-16')).liftTarget).toBe(Math.min(placed, 3));
    const parts = weekScore('2027-01-17', '2027-01-17')?.parts ?? [];
    expect(parts.find((x) => x.k === 'lifts')?.of).toBe(firstWeekStats(weekStats('2027-01-16')).liftTarget);
  });
});

describe('Start tapped the day after set-up (re-check nit): the plan keeps the start and the time set-up ended', () => {
  it('set up Thursday 21:15, Start on Friday 08:00: Thursday still has nothing; Friday keeps Full body A', async () => {
    await setUp(`${THU}T21:15:00`, tom, '2027-01-01T08:00:00');
    expect(cfg().settings.startedAt).toBe(`${THU}T21:15`);
    expect(rows(THU, 2)).toEqual(['', '21:00 Full body A · about 45 min']);
  });
});

describe('set-up run again later (Reset plan, the start kept as something was logged): the same rule that day (review S3)', () => {
  it('re-planned on Monday 4 Jan at 21:15: that day’s 18:00 workout had gone, so it isn’t planned or counted; the next Monday’s is', async () => {
    vi.setSystemTime(new Date('2027-01-04T21:15:00'));
    // The fixture's plan: a gym block on Mondays at 18:00, started on 16 Nov, with a workout logged (so the start is
    // kept), and set-up run again (its flow ends: endFlow stamps the time).
    loadDocs({ '2026-11-16': { gym: { choice: 'A', s: '18:00', done: true } as never } }, (c) => {
      c.settings.setup = { todo: [], flow: true } as never;
    });
    const plan = await import('../../src/app/lib/changes/plan.ts');
    plan.endFlow();
    expect(cfg().settings.start).toBe('2026-11-16');
    expect(cfg().settings.startedAt).toBe('2027-01-04T21:15');
    const gymOn = (d: string): boolean => blocksFor(d).base.some((b) => b.kind === 'gym');
    expect(gymOn('2027-01-04')).toBe(false);
    expect(gymOn('2027-01-11')).toBe(true);
    expect(gymOn('2026-12-28')).toBe(true);
  });
});

describe('the first week’s copied workouts are separate blocks (review nit)', () => {
  it('Tuesday 09:00, full body 3: Tuesday, Thursday and Saturday take copies with their own ids; skipping one leaves the others', async () => {
    await setUp('2027-01-12T09:00:00', weightsOnly);
    const gym = (d: string) => blocksFor(d).base.find((b) => b.kind === 'gym');
    const wed = gym('2027-01-14'),
      sat = gym('2027-01-16');
    expect(wed && sat).toBeTruthy();
    expect(wed?.id).not.toBe(sat?.id);
    putDay('2027-01-14', { skip: { [wed?.id ?? '']: { to: '' } } });
    expect(blocksFor('2027-01-16').skip[sat?.id ?? '']).toBeUndefined();
    expect(gym('2027-01-16')).toBeTruthy();
  });
});

describe('a day to come with no workout says so on its Exercise page (persona round 2, item 1)', () => {
  it('Thursday set-up: Tuesday 5 Jan (a rest day), Saturday 2 and Sunday 3 Jan (runs only) plan no workout; Friday 1 Jan does', async () => {
    await setUp(`${THU}T21:15:00`, tom);
    const page = async (d: string): Promise<string> => {
      setUi({ date: d, tab: 'gym', sheet: null });
      return words('views/train/Home.tsx', 'ExerciseDayPage');
    };
    for (const d of ['2027-01-05', '2027-01-02', '2027-01-03']) {
      const w = await page(d);
      expect(w, d).not.toMatch(/Planned Full body/);
      expect(w, d).toContain('No workout planned');
    }
    expect(await page('2027-01-01')).toMatch(/Planned Full body A/);
  });
  it('a day with a run planned says "No weights", not "Rest day"; a day with nothing says "Rest day" (re-check nit)', async () => {
    await setUp(`${THU}T21:15:00`, tom);
    setUi({ date: '2027-01-02', tab: 'gym', sheet: null });
    const sat = await words('views/train/Home.tsx', 'ExerciseDayPage');
    expect(sat).toContain('No weights No workout planned');
    expect(sat).not.toContain('Rest day');
    setUi({ date: '2027-01-05', tab: 'gym', sheet: null });
    expect(await words('views/train/Home.tsx', 'ExerciseDayPage')).toContain('Rest day No workout planned');
  });
});

describe('a first week with fewer workouts than usual says why (persona round 2, item 2)', () => {
  // Since Tom's 1 Jan change to his 19 Dec rule, Sunday (the day after the long run) can take a workout.
  const LINE =
    '1 workout this first week: Thursday’s workout time had gone, and Friday is next to your long run on Saturday.';
  it('Tom, long run on Saturday, set up Thursday 21:15: Sunday’s workout only, and Your first week, Exercise and Plan week say why', async () => {
    await setUp(`${THU}T21:15:00`, { ...tom, cardioLong: 6 });
    expect(rows(THU, 4)).toEqual([
      '',
      '07:00 Easy run · 30 min',
      'Long run · 45 min',
      '21:00 Full body A · about 45 min',
    ]);
    expect(firstWeekLine(THU)).toBe(LINE);
    expect(firstWeekLine('2027-01-04')).toBeNull();
    setUi({ date: THU, tab: 'gym', week: THU, sheet: null });
    expect(await words('views/train/Home.tsx', 'Train')).toContain(LINE);
    expect(await words('views/PlanWeek.tsx', 'PlanWeekPage')).toContain(LINE);
  });
  it('as many as a usual week: no line', async () => {
    await setUp('2027-01-04T09:00:00', weightsOnly);
    expect(firstWeekLine('2027-01-04')).toBeNull();
  });
});

describe('weights only at 18:00', () => {
  it('Wednesday 09:00, full body 3 on any day: Wednesday A and Friday B; Today names A; 2 lifts', async () => {
    await setUp('2027-01-13T09:00:00', weightsOnly);
    expect(rows('2027-01-13', 5)).toEqual([
      '18:00 Full body A · about 45 min',
      '',
      '18:00 Full body B · about 45 min',
      '',
      '',
    ]);
    expect(rows('2027-01-11', 2)).toEqual(['', '']);
    expect(firstWeekStats(weekStats('2027-01-13')).liftTarget).toBe(2);
    setUi({ date: '2027-01-13', tab: 'gym', week: '2027-01-13', sheet: null });
    expect(await words('views/train/Home.tsx', 'Train')).toMatch(/Full body A/);
  });
  it('Saturday 10:00, full body 3 on any day: Saturday A at 18:00 (none before); 1 lift, as Exercise says', async () => {
    await setUp('2027-01-02T10:00:00', weightsOnly);
    expect(rows('2027-01-02', 2)).toEqual(['18:00 Full body A · about 45 min', '']);
    expect(firstWeekStats(weekStats('2027-01-02')).liftTarget).toBe(1);
    setUi({ date: '2027-01-02', tab: 'gym', week: '2027-01-02', sheet: null });
    expect(await words('views/train/Home.tsx', 'Train')).toMatch(/Lifts .*0 of 1/);
  });
  it('Thursday 21:15, upper/lower 4 on any day: Friday Upper A, Saturday Lower A; not the 18:00 Thursday one', async () => {
    await setUp(`${THU}T21:15:00`, { ...weightsOnly, lifts: 4 });
    expect(rows(THU, 4)).toEqual(['', '18:00 Upper A · about 45 min', '18:00 Lower A · about 45 min', '']);
    expect(firstWeekStats(weekStats(THU)).liftTarget).toBe(2);
    const parts = weekScore('2027-01-03', '2027-01-03')?.parts ?? [];
    expect(parts.find((x) => x.k === 'lifts')?.of).toBe(2);
  });
  it('a Monday start at 21:15 with the 18:00 workout gone: no Monday session, the target is what is placed, week 2 carries on (review M1)', async () => {
    await setUp('2027-01-04T21:15:00', weightsOnly);
    const wk = rows('2027-01-04', 7);
    expect(wk[0]).toBe('');
    const placed = wk.filter((r) => r.includes('Full body')).length;
    expect(placed).toBeGreaterThan(0);
    expect(firstWeekStats(weekStats('2027-01-04')).liftTarget).toBe(placed);
    // Week 2's first workout follows the first week's last (the rotation carries on, never repeats).
    const names = [...wk, ...rows('2027-01-11', 7)].flatMap((r) => /Full body ([AB])/.exec(r)?.[1] ?? []);
    expect(names.every((x, i) => i === 0 || x !== names[i - 1])).toBe(true);
  });
  it('a Monday start at 21:15: its 07:00 run had gone, so the week’s runs go on the days left, and the target counts them', async () => {
    // Cardio on Monday, Friday or Sunday: weights take Monday, Wednesday and Friday (Monday after the long run is only a
    // soft note since 1 Jan; back to back would break a default), so the easy run's usual day is Friday.
    await setUp('2027-01-04T21:15:00', { ...tom, cardioAvail: [1, 5, 0] });
    expect(rows('2027-01-11', 7)[4]).toContain('Easy run');
    const wk = rows('2027-01-04', 7);
    expect(wk[0]).not.toMatch(/run/);
    expect(wk[4]).toContain('Easy run');
    const runs = wk.filter((r) => / run /.test(` ${r} `)).length;
    expect(runs).toBe(2);
    expect(firstWeekStats(weekStats('2027-01-04')).cardioTarget).toBe(runs);
  });
  it('a Monday start keeps the usual week', async () => {
    await setUp('2027-01-04T09:00:00', weightsOnly);
    const gym = rows('2027-01-04', 7)
      .map((r, i) => (r ? i : -1))
      .filter((i) => i >= 0);
    expect(gym.map((i) => dow(addD('2027-01-04', i)))).toEqual(
      [...(exerciseOf(cfg()).plan?.split?.weekdays ?? [])].sort(),
    );
    expect(rows('2027-01-04', 1)[0]).toBe('18:00 Full body A · about 45 min');
  });
});

describe('the first workout is A, and Your week agrees with Today', () => {
  for (const [name, at] of [
    ['Thursday 21:15', `${THU}T21:15:00`],
    ['Wednesday 09:00', '2027-01-13T09:00:00'],
    ['Saturday 10:00', '2027-01-02T10:00:00'],
  ] as const)
    it(`${name}: Your week’s coming week names each workout as Today will`, async () => {
      await setUp(at, weightsOnly);
      const mon = lookMonday(),
        days = F.previewWeek(F.draftOf('exercise') as F.ExDraft).days;
      for (const x of days) {
        const date = addD(mon, (x.day + 6) % 7),
          shown = x.items.find((i) => i.cls === 'g')?.line.replace(/ · about 45 min.*$/, '');
        if (shown) expect(shown).toBe(cfg().workouts[suggestion(date).choice]?.name);
      }
    });
});

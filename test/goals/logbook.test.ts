// Logbook: good weeks, momentum, stamps, the study shelf, Sunday surprises and fresh-start labels. These tests use a
// made-up source (no real person's data); test/goals/logbook-app.test.ts runs the same functions on the app's own rules.
import { describe, expect, it } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import type { Day, GymLog, Off, Track } from '../../src/shared/model/types.ts';
import {
  BOOK_MIN,
  cleanWeeks,
  dayMark,
  freshStart,
  goodWeeks,
  heavyAs,
  loadWeeks,
  momentum,
  saveWeeks,
  shelf,
  stamps,
  surprise,
  surpriseTexts,
  weekResult,
  type LogSource,
} from '../../src/app/lib/logbook.ts';

/** One made-up day. `plan` is what the app's onPlan would say (false when left out on a day after the start). */
interface F {
  plan?: boolean | null;
  off?: Off;
  frac?: number;
  lift?: boolean;
  cls?: boolean;
  rest?: boolean;
  kg?: number;
  study?: number;
  sub?: string;
  bests?: string[];
  p?: number;
}
interface Opts {
  today: string;
  start?: string;
  exam?: string;
  examName?: string;
  protein?: number;
  track?: Partial<Track>;
  /** The areas tracked on a day, over `track` (the plan as it was that day). */
  trackOn?: (d: string) => Partial<Track>;
  /** The protein target on a day, over `protein`. */
  proteinOn?: (d: string) => number | undefined;
  phase?: (d: string) => string;
  bankTotal?: number;
  /** The week's score, over the old rule's answer. */
  score?: (ws: string, upTo: string) => number | null;
}
const TRACK: Track = { train: true, study: true, habits: true, food: 'meals', weight: false, body: false, kcal: true };

function fake(days: Record<string, F>, o: Opts): LogSource {
  const start = o.start ?? '2026-11-02';
  const f = (d: string): F | undefined => days[d];
  const gym = (x: F | undefined): GymLog | undefined => {
    if (!x) return undefined;
    if (x.rest) return { choice: 'none' };
    if (!x.lift && !x.cls && !x.kg) return undefined;
    return {
      choice: x.cls ? 'pilates' : 'a',
      done: !!(x.lift || x.cls),
      ...(x.kg ? { sets: { sq: [{ w: x.kg, r: 1 }] } } : {}),
    };
  };
  const src: LogSource = {
    today: o.today,
    settings: { start, examName: o.examName ?? '' },
    trackingOn: (d) => ({ ...TRACK, ...o.track, ...o.trackOn?.(d) }),
    proteinOn: (d) => o.proteinOn?.(d) ?? o.protein ?? 100,
    examOn: () => o.exam ?? '',
    allDays: () => Object.keys(days).sort(),
    readDay: (d) => {
      const x = f(d),
        out: Day = {};
      if (x?.off) out.off = x.off;
      const g = gym(x);
      if (g) out.gym = g;
      return out;
    },
    onPlan: (d) => {
      const x = f(d);
      if (x?.off) return true; // the app's rule: a day off counts as on plan
      if (d < start) return null;
      return x?.plan === undefined ? false : x.plan;
    },
    dayCounts: (d) => {
      const x = f(d);
      if (x?.plan === null) return { done: 0, total: 0 };
      const fr = x?.frac ?? (x?.plan ? 1 : 0);
      return { done: Math.round(fr * 10), total: 10 };
    },
    liftDone: (d) => !!f(d)?.lift,
    studyOn: (d) => f(d)?.study ?? 0,
    sessionTotals: (g) => ({
      kg: Object.values(g?.sets ?? {})
        .flat()
        .reduce((a, s) => a + (s.w ?? 0) * (s.r ?? 0), 0),
    }),
    newBests: (d) => (f(d)?.bests ?? []).map((name) => ({ id: name, name })),
    foodTotals: (d) => {
      const p = f(d)?.p;
      return { p: p ?? 0, any: p != null };
    },
    proteinOk: 0.9,
    bySubject: (from, to) => {
      const m = new Map<string, number>();
      for (const [d, x] of Object.entries(days))
        if (d >= from && d <= to && x.study) m.set(x.sub ?? '', (m.get(x.sub ?? '') ?? 0) + x.study);
      return [...m].map(([sub, v]) => ({ sub, m: v })).sort((a, b) => b.m - a.m);
    },
    banked: (d) => ({
      done: Object.entries(days)
        .filter(([x]) => x <= d)
        .reduce((a, [, x]) => a + (x.study ?? 0), 0),
      total: o.bankTotal ?? 0,
      to: o.exam ?? '',
    }),
    phaseName: o.phase ?? (() => 'Block 1'),
    // The week's score: o.score if given, or (so these tests keep testing banking, runs and stamps) the old rule's
    // answer as 1 or 0: four days on plan or off, one really on plan (null with nothing planned).
    weekScore:
      o.score ??
      ((ws, upTo) => {
        const marks = Array.from({ length: 7 }, (_, i) => addD(ws, i))
          .filter((d) => d <= upTo)
          .map((d) => dayMark(src, d));
        const planned = Array.from({ length: 7 }, (_, i) => dayMark(src, addD(ws, i))).filter((m) => m !== 'none');
        if (!planned.length) return null;
        const on = marks.filter((m) => m === 'on').length,
          off = marks.filter((m) => m === 'off').length;
        return on >= 1 && on + off >= Math.min(4, planned.length) ? 1 : 0;
      }),
    // The first day the week's score, counting days up to it, reached a good week (as dated.goodFrom).
    goodFrom: (ws, upTo) => {
      for (let x = ws; x <= upTo; x = addD(x, 1)) if ((src.weekScore(ws, x) ?? 0) >= 0.75) return x;
      return null;
    },
  };
  return src;
}
/** Days `from` onwards, one per entry, `null` for a day left out. */
function run(from: string, list: (F | null)[]): Record<string, F> {
  const out: Record<string, F> = {};
  list.forEach((x, i) => {
    if (x) out[addD(from, i)] = x;
  });
  return out;
}
const ON: F = { plan: true };
const MISS: F = { plan: false };

describe('day marks', () => {
  it('reuses onPlan: on, missed, still open today, nothing planned, and days off apart', () => {
    const s = fake(
      { '2026-12-01': ON, '2026-12-02': MISS, '2026-12-03': { plan: null }, '2026-12-04': { off: 'Sick day' } },
      { today: '2026-12-05' },
    );
    expect(dayMark(s, '2026-12-01')).toBe('on');
    expect(dayMark(s, '2026-12-02')).toBe('missed');
    expect(dayMark(s, '2026-12-03')).toBe('none');
    expect(dayMark(s, '2026-12-04')).toBe('off');
    expect(dayMark(s, '2026-12-05')).toBe('open');
    expect(dayMark(s, '2026-12-06')).toBe('open');
    expect(dayMark(s, '2026-10-30')).toBe('none'); // before the plan started
  });
  it('counts a day off booked in advance as off', () => {
    const s = fake({ '2026-12-10': { off: 'Holiday' } }, { today: '2026-12-05' });
    expect(dayMark(s, '2026-12-10')).toBe('off');
  });
});

describe('good weeks', () => {
  const W1 = '2026-11-02';
  it('a week is good with 4 of its 7 days on plan, and not with 3', () => {
    const s = fake(run(W1, [ON, ON, ON, ON, MISS, MISS, MISS]), { today: '2026-11-20' });
    expect(weekResult(s, W1).good).toBe(true);
    // Good as of the day its score got there (its fourth day), not its Sunday (score review #2).
    expect(weekResult(s, W1).earned).toBe('2026-11-05');
    const t = fake(run(W1, [ON, ON, ON, MISS, MISS, MISS, MISS]), { today: '2026-11-20' });
    expect(weekResult(t, W1).good).toBe(false);
  });
  it('sick days, holidays and days off never count against a week', () => {
    // 3 on plan and a sick day: as good as 4 on plan.
    const s = fake(run(W1, [ON, ON, { off: 'Sick day' }, ON, MISS, MISS, MISS]), { today: '2026-11-20' });
    expect(weekResult(s, W1).good).toBe(true);
    // A chosen rest day settles the workout, so onPlan already counts it; nothing else to do here.
    const r = fake(run(W1, [ON, ON, { plan: true, rest: true }, ON, MISS, MISS, MISS]), { today: '2026-11-20' });
    expect(weekResult(r, W1).good).toBe(true);
  });
  it('a week spent entirely off is paused: no credit, and it does not break a run', () => {
    const days = {
      ...run('2026-11-02', [ON, ON, ON, ON, ON, null, null]),
      ...run('2026-11-09', Array(7).fill({ off: 'Holiday' })),
      ...run('2026-11-16', [ON, ON, ON, ON, null, null, null]),
    };
    const s = fake(days, { today: '2026-11-30' });
    expect(weekResult(s, '2026-11-09')).toMatchObject({ good: false, paused: true });
    const g = goodWeeks(s);
    expect(g.total).toBe(2);
    // The week of 23 Nov is over and was not good, so the run ended there.
    expect(g.inRow).toBeNull();
    const t = fake(days, { today: '2026-11-22' });
    expect(goodWeeks(t)).toMatchObject({ total: 2, inRow: 2 });
  });
  it('a week with fewer planned days needs all of them, up to 4', () => {
    const s = fake(run(W1, [ON, ON, ON, { plan: null }, { plan: null }, { plan: null }, { plan: null }]), {
      today: '2026-11-20',
    });
    expect(weekResult(s, W1)).toMatchObject({ good: true });
  });
  it('needs at least one day really on plan: days off alone never make a good week', () => {
    const s = fake(run(W1, [...Array(4).fill({ off: 'Holiday' }), MISS, MISS, MISS]), { today: '2026-11-20' });
    expect(weekResult(s, W1).good).toBe(false);
  });
  it('this week counts as soon as it is good, never for days still to come', () => {
    const days = run('2026-11-30', [ON, ON, ON, null, { off: 'Holiday' }, { off: 'Holiday' }, null]);
    expect(weekResult(fake(days, { today: '2026-12-02' }), '2026-11-30').good).toBe(false);
    days['2026-12-03'] = ON;
    const w = weekResult(fake(days, { today: '2026-12-03' }), '2026-11-30');
    expect(w).toMatchObject({ good: true, earned: '2026-12-03' });
  });
  it('an unfinished week never breaks the run', () => {
    const days = { ...run('2026-11-16', [ON, ON, ON, ON]), ...run('2026-11-23', [ON, ON, ON, ON]) };
    const g = goodWeeks(fake(days, { today: '2026-12-01' }));
    expect(g).toMatchObject({ total: 2, inRow: 2 });
  });
  it('"in a row" is only given from 2', () => {
    const g = goodWeeks(fake(run('2026-11-23', [ON, ON, ON, ON]), { today: '2026-12-01' }));
    expect(g.total).toBe(1);
    expect(g.inRow).toBeNull();
  });
  it('the total never drops: weeks banked earlier still count after a day is un-ticked', () => {
    const before = goodWeeks(fake(run(W1, [ON, ON, ON, ON]), { today: '2026-11-20' }));
    expect(before.weeks).toEqual([W1]);
    // A tick taken off later makes the week fall short, but the banked week stays.
    const after = goodWeeks(fake(run(W1, [ON, ON, ON, MISS]), { today: '2026-11-20' }), before.weeks);
    expect(after.total).toBe(1);
    expect(after.weeks).toEqual([W1]);
  });
  it('is fast enough for a year of days', () => {
    const days = run('2026-01-05', Array(360).fill(ON));
    const t = Date.now();
    const g = goodWeeks(fake(days, { start: '2026-01-05', today: '2026-12-29' }));
    expect(g.total).toBe(51);
    expect(g.inRow).toBe(51);
    expect(Date.now() - t).toBeLessThan(500);
  });
});

describe('momentum', () => {
  it('is 14 daily points between 0 and 1, ending today', () => {
    const m = momentum(fake(run('2026-11-02', Array(35).fill(ON)), { today: '2026-12-06' }));
    expect(m.line).toHaveLength(14);
    expect(m.line[13]?.d).toBe('2026-12-06');
    for (const p of m.line) expect(p.v).toBeGreaterThanOrEqual(0);
    for (const p of m.line) expect(p.v).toBeLessThanOrEqual(1);
    expect(m.now).toBeGreaterThan(0.9);
  });
  it('rises with activity', () => {
    const m = momentum(fake(run('2026-11-23', Array(14).fill(ON)), { today: '2026-12-06' }));
    for (let i = 1; i < 14; i++) expect(m.line[i]?.v ?? 0).toBeGreaterThan(m.line[i - 1]?.v ?? 0);
  });
  it('one missed day lowers it only a little, and never to 0', () => {
    const days = run('2026-11-02', Array(35).fill(ON));
    days['2026-12-05'] = MISS;
    const m = momentum(fake(days, { today: '2026-12-06' }));
    const drop = (m.line[11]?.v ?? 0) - (m.line[12]?.v ?? 0);
    expect(drop).toBeGreaterThan(0);
    expect(drop).toBeLessThanOrEqual(0.13);
    // Two weeks with nothing done still leaves something on the line.
    const gap = run('2026-11-02', [...Array(21).fill(ON), ...Array(14).fill(MISS)]);
    expect(momentum(fake(gap, { today: '2026-12-06' })).now).toBeGreaterThan(0.05);
  });
  it('holds still on days off and days with nothing planned', () => {
    const days = run('2026-11-16', [...Array(14).fill(ON), { off: 'Holiday' }, { plan: null }]);
    const m = momentum(fake(days, { today: '2026-12-01' }));
    expect(m.line[13]?.v).toBe(m.line[12]?.v);
    expect(m.line[12]?.v).toBe(m.line[11]?.v);
  });
  it('today only counts once it helps, so an unfinished day never pulls it down', () => {
    const days = run('2026-11-16', Array(14).fill(ON));
    days['2026-11-30'] = { plan: false, frac: 0.2 };
    const m = momentum(fake(days, { today: '2026-11-30' }));
    expect(m.now).toBe(m.line[12]?.v);
  });
  it('counts a partly done missed day in part', () => {
    const a = momentum(fake({ '2026-12-05': { plan: false, frac: 0.5 } }, { today: '2026-12-06' }));
    const b = momentum(fake({ '2026-12-05': { plan: false, frac: 0 } }, { today: '2026-12-06' }));
    expect(a.now).toBeGreaterThan(b.now);
  });
});

describe('stamps', () => {
  it('gives one stamp per thing done, with the date it was earned', () => {
    const s = fake(
      {
        '2026-11-03': { lift: true, kg: 200 },
        '2026-11-04': { study: 90, sub: 'Subject A' },
        '2026-11-05': { p: 95 },
        '2026-11-06': { lift: true, bests: ['Squat'] },
        '2026-11-07': { cls: true },
      },
      { today: '2026-11-20' },
    );
    const st = stamps(s);
    expect(st.map((x) => [x.kind, x.d, x.label])).toEqual([
      ['workout', '2026-11-03', 'Workout finished'],
      ['study', '2026-11-04', 'Study: 1 h 30 min'],
      ['protein', '2026-11-05', 'Protein target'],
      ['workout', '2026-11-06', 'Workout finished'],
      ['best', '2026-11-06', 'New best: Squat'],
      ['workout', '2026-11-07', 'Class finished'],
    ]);
    expect(new Set(st.map((x) => x.id)).size).toBe(st.length);
  });
  it('names several new bests together', () => {
    const s = fake({ '2026-11-06': { lift: true, bests: ['Squat', 'Row'] } }, { today: '2026-11-20' });
    expect(stamps(s).find((x) => x.kind === 'best')?.label).toBe('New bests: Squat and Row');
    const t = fake({ '2026-11-06': { lift: true, bests: ['Squat', 'Row', 'Press'] } }, { today: '2026-11-20' });
    expect(stamps(t).find((x) => x.kind === 'best')?.label).toBe('3 new bests');
  });
  it('protein counts at 90% of the target, and never without a target', () => {
    expect(stamps(fake({ '2026-11-05': { p: 90 } }, { today: '2026-11-20' })).length).toBe(1);
    expect(stamps(fake({ '2026-11-05': { p: 89 } }, { today: '2026-11-20' })).length).toBe(0);
    expect(stamps(fake({ '2026-11-05': { p: 200 } }, { today: '2026-11-20', protein: 0 })).length).toBe(0);
  });
  it('leaves out areas that are switched off, and anything after today', () => {
    const days = { '2026-11-03': { lift: true }, '2026-11-04': { study: 30 }, '2026-11-05': { p: 120 } };
    const off = stamps(fake(days, { today: '2026-11-20', track: { train: false, study: false, food: 'off' } }));
    expect(off).toEqual([]);
    expect(stamps(fake(days, { today: '2026-11-04' })).map((x) => x.kind)).toEqual(['workout', 'study']);
  });
  it('reads each day by the plan it had: an area switched off or a target raised later takes no stamp away (J-int r1b #1)', () => {
    const days = {
      '2026-11-03': { lift: true },
      '2026-11-04': { study: 30 },
      '2026-11-05': { p: 95 },
      '2026-11-17': { lift: true },
      '2026-11-18': { study: 30 },
      '2026-11-19': { p: 95 },
    };
    // From 16 November training, study and food are off, and the protein target is higher: the earlier days keep
    // their stamps, the later ones get none.
    const later = (d: string): boolean => d >= '2026-11-16';
    const st = stamps(
      fake(days, {
        today: '2026-11-20',
        trackOn: (d) => (later(d) ? { train: false, study: false, food: 'off' } : {}),
        proteinOn: (d) => (later(d) ? 150 : undefined),
      }),
    );
    expect(st.map((x) => x.id)).toEqual(['workout:2026-11-03', 'study:2026-11-04', 'protein:2026-11-05']);
    // And the other way round: switched on later, nothing is stamped for the days it was off.
    const on = stamps(
      fake(days, {
        today: '2026-11-20',
        trackOn: (d) => (later(d) ? {} : { train: false, study: false, food: 'off' }),
      }),
    );
    expect(on.map((x) => x.id)).toEqual(['workout:2026-11-17', 'study:2026-11-18', 'protein:2026-11-19']);
  });
  it('a week gone by keeps its Sunday surprise when protein or the areas change later (J-int r1b #1)', () => {
    const days = run('2026-11-02', Array(7).fill({ p: 95 }));
    const was = surpriseTexts(fake(days, { today: '2026-11-20' }), '2026-11-02').map((x) => x.text);
    expect(was).toContain('Protein on target 7 days this week');
    const now = surpriseTexts(
      fake(days, {
        today: '2026-11-20',
        trackOn: (d) => (d >= '2026-11-16' ? { food: 'off' } : {}),
        proteinOn: (d) => (d >= '2026-11-16' ? 200 : undefined),
      }),
      '2026-11-02',
    ).map((x) => x.text);
    expect(now).toEqual(was);
  });
  it('stamps each good week gone by on the day it became good', () => {
    const st = stamps(fake(run('2026-11-02', [ON, ON, ON, ON]), { today: '2026-11-20' }));
    expect(st.filter((x) => x.kind === 'week')).toEqual([
      { id: 'week:2026-11-02', kind: 'week', d: '2026-11-05', label: 'Good week' },
    ]);
  });
  it('adds milestones for the 10th, 25th, 50th and 100th workout', () => {
    const days = run('2026-01-05', Array(100).fill({ lift: true }));
    const ms = stamps(fake(days, { start: '2026-01-05', today: '2026-12-01' })).filter((x) => x.kind === 'milestone');
    expect(ms.filter((x) => x.id.startsWith('milestone:workouts')).map((x) => [x.label, x.d])).toEqual([
      ['10th workout', '2026-01-14'],
      ['25th workout', '2026-01-29'],
      ['50th workout', '2026-02-23'],
      ['100th workout', '2026-04-14'],
    ]);
  });
  it('adds milestones for 10, 25, 50 and 100 study hours', () => {
    const days = run('2026-01-05', Array(100).fill({ study: 60 }));
    const ms = stamps(fake(days, { start: '2026-01-05', today: '2026-12-01' })).filter((x) =>
      x.id.startsWith('milestone:study'),
    );
    expect(ms.map((x) => [x.label, x.d])).toEqual([
      ['10 study hours', '2026-01-14'],
      ['25 study hours', '2026-01-29'],
      ['50 study hours', '2026-02-23'],
      ['100 study hours', '2026-04-14'],
    ]);
  });
  it('adds one milestone for the first week with 1,000 kg lifted', () => {
    const days = {
      ...run('2026-11-02', [{ lift: true, kg: 600 }, null, { lift: true, kg: 300 }]),
      ...run('2026-11-09', [{ lift: true, kg: 500 }, null, { lift: true, kg: 500 }, null, { lift: true, kg: 900 }]),
      ...run('2026-11-16', [{ lift: true, kg: 1200 }]),
    };
    const ms = stamps(fake(days, { today: '2026-11-30' })).filter((x) => x.id.startsWith('milestone:volume'));
    expect(ms).toEqual([
      { id: 'milestone:volume-1000', kind: 'milestone', d: '2026-11-11', label: 'First 1,000 kg week' },
    ]);
  });
});

describe('study shelf', () => {
  it('turns study hours into books, one row per subject, with a part-read book last', () => {
    const days = {
      ...run('2026-11-02', Array(12).fill({ study: 60, sub: 'Subject A' })),
      ...run('2026-11-20', Array(5).fill({ study: 60, sub: 'Subject B' })),
    };
    const sh = shelf(fake(days, { today: '2026-12-06' }));
    expect(BOOK_MIN).toBe(600);
    expect(sh?.minutes).toBe(17 * 60);
    expect(sh?.books).toEqual([
      { sub: 'Subject A', fill: 1 },
      { sub: 'Subject A', fill: 0.2 },
      { sub: 'Subject B', fill: 0.5 },
    ]);
    expect(sh?.exam).toBeNull();
  });
  it('shows progress towards the exam date when there is one', () => {
    const days = run('2026-11-02', Array(10).fill({ study: 60 }));
    const sh = shelf(
      fake(days, { today: '2026-12-06', exam: '2027-03-15', examName: 'Practice Exam', bankTotal: 6000 }),
    );
    expect(sh?.exam).toEqual({
      name: 'Practice Exam',
      date: '2027-03-15',
      daysLeft: 99,
      done: 600,
      total: 6000,
      fraction: 0.1,
    });
  });
  it('is hidden with study switched off', () => {
    expect(shelf(fake({}, { today: '2026-12-06', track: { study: false } }))).toBeNull();
  });
  it('keeps the books studied when study is switched off later, without the exam line (J-int r1b #1)', () => {
    const days = { '2026-11-03': { study: 90, sub: 'Subject A' } };
    const sh = shelf(
      fake(days, {
        today: '2026-12-06',
        exam: '2027-03-15',
        trackOn: (d) => (d >= '2026-12-01' ? { study: false } : {}),
      }),
    );
    expect(sh?.books).toEqual([{ sub: 'Subject A', fill: 0.15 }]);
    expect(sh?.exam).toBeNull();
  });
  it('has no countdown once the exam has passed', () => {
    const sh = shelf(fake({}, { today: '2026-12-06', exam: '2026-11-01' }));
    expect(sh?.exam?.daysLeft).toBeNull();
  });
});

describe('Sunday surprise', () => {
  const heavy = (): Record<string, F> => ({
    ...run('2026-11-02', [{ study: 60 }]),
    ...run('2026-11-09', [{ study: 60 }]),
    ...run('2026-11-16', [{ study: 60 }]),
    ...run('2026-11-30', [
      { lift: true, kg: 1500, study: 120 },
      { p: 120 },
      { lift: true, kg: 1500, p: 120 },
      { p: 120 },
      { lift: true, kg: 1200, p: 120 },
      { p: 120 },
      { p: 120 },
    ]),
  });
  it('is the same for any day of a week', () => {
    const s = fake(heavy(), { today: '2026-12-06' });
    const a = surprise(s, '2026-11-30');
    for (let i = 1; i < 7; i++) expect(surprise(s, addD('2026-11-30', i))).toEqual(a);
  });
  it('never names a best study week (study audit, 17 Dec): a record sets up the next week to fall short', () => {
    const s = fake(heavy(), { today: '2026-12-06' });
    expect(
      surpriseTexts(s, '2026-12-06')
        .map((x) => x.text)
        .join(' '),
    ).not.toMatch(/best study week/i);
  });
  it('compares the kg lifted with something familiar', () => {
    const s = fake(heavy(), { today: '2026-12-06' });
    const texts = surpriseTexts(s, '2026-12-06').map((x) => x.text);
    expect(texts).toContain('4,200 kg lifted this week: about as heavy as 2 black cabs');
  });
  it('gives at most one, and sometimes none', () => {
    let none = 0;
    for (let w = 0; w < 20; w++) {
      const ws = addD('2026-01-05', w * 7);
      const days = run(ws, [{ lift: true, kg: 800 }, { p: 120 }, { p: 120 }, { p: 120 }, { p: 120 }, { p: 120 }]);
      const r = surprise(fake(days, { start: '2026-01-05', today: '2026-12-06' }), ws);
      if (r === null) none++;
      else expect(typeof r.text).toBe('string');
    }
    expect(none).toBeGreaterThan(0);
    expect(none).toBeLessThan(20);
  });
  it('never mentions weight loss, calories, burning or eating less', () => {
    const banned = /calor|kcal|burn|weigh|lose|lost|loss|slim|diet|less|fat/i;
    for (let w = 0; w < 30; w++) {
      const ws = addD('2026-01-05', w * 7);
      const days = run(ws, [
        { lift: true, kg: 300 * (w + 1), study: 30 * w, bests: w % 3 ? ['Squat', 'Row'] : [] },
        { p: 120 },
        { p: 120 },
        { p: 120 },
        { p: 120 },
        { p: 120, study: 600 },
      ]);
      for (const t of surpriseTexts(fake(days, { start: '2026-01-05', today: '2026-12-06' }), ws))
        expect(t.text).not.toMatch(banned);
    }
  });
});

describe('fresh start', () => {
  it('says "New week, fresh page" on a Monday', () => {
    expect(freshStart(fake({ '2026-12-06': ON }, { today: '2026-12-07' }))?.text).toBe('New week, fresh page');
  });
  it('says "New month, fresh page" on the 1st', () => {
    expect(freshStart(fake({ '2026-11-30': ON }, { today: '2026-12-01' }))?.text).toBe('New month, fresh page');
  });
  it('names a new plan phase on the Monday it starts', () => {
    const phase = (d: string): string => (d >= '2026-12-07' ? 'Block 2' : 'Block 1');
    const s = fake({ '2026-12-06': ON }, { today: '2026-12-07', phase });
    expect(freshStart(s)).toEqual({ kind: 'phase', text: 'New block, fresh page' });
    const l = fake(
      { '2026-12-06': ON },
      { today: '2026-12-07', phase: (d) => (d >= '2026-12-07' ? 'Lighter week' : 'Block 1') },
    );
    expect(freshStart(l)?.text).toBe('Lighter week, fresh page');
  });
  it('says "Welcome back" after 3 or more days with nothing done, before anything else', () => {
    expect(freshStart(fake({ '2026-12-03': ON }, { today: '2026-12-07' }))).toEqual({
      kind: 'back',
      text: 'Welcome back',
    });
    // Only two days missed: an ordinary Monday.
    expect(freshStart(fake({ '2026-12-04': ON }, { today: '2026-12-07' }))?.kind).toBe('week');
  });
  it('says nothing on an ordinary day, or before anything was ever done', () => {
    expect(freshStart(fake({ '2026-12-08': ON }, { today: '2026-12-09' }))).toBeNull();
    expect(freshStart(fake({}, { today: '2026-12-09' }))).toBeNull();
  });
});

describe('round 1 review fixes', () => {
  it('a week with only three planned days is good once they are done, before Sunday (r1b 1)', () => {
    const days = run('2026-11-30', [ON, ON, ON, { plan: null }, { plan: null }, { plan: null }, { plan: null }]);
    const w = weekResult(fake(days, { today: '2026-12-02' }), '2026-11-30');
    expect(w).toMatchObject({ good: true, earned: '2026-12-02' });
    expect(dayMark(fake(days, { today: '2026-12-02' }), '2026-12-03')).toBe('none');
  });
  it('cleans the saved weeks before trusting them (r1b 2)', () => {
    const s = fake(run('2026-11-02', [MISS]), { today: '2026-11-20' });
    const junk = ['2026-11-04', 'junk', '2019-12-30', '2026-02-30', 42, '2026-11-02', null, '2026-11-02T00:00'];
    const g = goodWeeks(s, junk as unknown as string[]);
    expect(g.weeks).toEqual(['2026-11-02']);
    expect(g.total).toBe(1);
    expect(cleanWeeks(junk, '2026-12-08')).toEqual(['2026-11-02']);
    expect(cleanWeeks('2026-11-02', '2026-12-08')).toEqual([]);
  });
  it('loads saved weeks safely: current, old, junk, missing and newer shapes (r1b 4)', () => {
    expect(loadWeeks({ v: 1, weeks: ['2026-11-09', '2026-11-02', 'x'] }, '2026-12-08')).toEqual([
      '2026-11-02',
      '2026-11-09',
    ]);
    // The bare list kept before the versioned shape.
    expect(loadWeeks(['2026-11-03'], '2026-12-08')).toEqual(['2026-11-02']);
    for (const bad of [undefined, null, 'x', 42, {}, { v: 1 }, { v: 1, weeks: 'x' }, { v: '1', weeks: ['2026-11-02'] }])
      expect(loadWeeks(bad, '2026-12-08')).toEqual([]);
    // A newer version can't be read: null, so the caller doesn't save over it.
    expect(loadWeeks({ v: 2, weeks: [] }, '2026-12-08')).toBeNull();
    expect(saveWeeks(['2026-11-10', '2026-11-02', 'x'], '2026-12-08')).toEqual({
      v: 1,
      weeks: ['2026-11-02', '2026-11-09'],
    });
    expect(loadWeeks(JSON.parse(JSON.stringify(saveWeeks(['2026-11-02'], '2026-12-08'))), '2026-12-08')).toEqual([
      '2026-11-02',
    ]);
  });
  it('stamps a saved week that is no longer good on its Sunday, or today if sooner (r1b 6)', () => {
    const days = run('2026-11-02', [ON, ON, ON, MISS]);
    const late = stamps(fake(days, { today: '2026-11-20' }), ['2026-11-02']).filter((x) => x.kind === 'week');
    expect(late).toEqual([{ id: 'week:2026-11-02', kind: 'week', d: '2026-11-08', label: 'Good week' }]);
    const soon = stamps(fake(days, { today: '2026-11-05' }), ['2026-11-02']).filter((x) => x.kind === 'week');
    expect(soon.map((x) => x.d)).toEqual(['2026-11-05']);
  });
  it('"Welcome back" comes before a new phase or a new month (r1b 6)', () => {
    const phase = (d: string): string => (d >= '2026-12-07' ? 'Block 2' : 'Block 1');
    expect(freshStart(fake({ '2026-12-02': ON }, { today: '2026-12-07', phase }))?.kind).toBe('back');
    // Not a Monday, but the 1st of a month, after a gap.
    expect(freshStart(fake({ '2026-09-25': ON }, { today: '2026-10-01' }))?.kind).toBe('back');
    // The same day without a gap: the new month.
    expect(freshStart(fake({ '2026-09-30': ON }, { today: '2026-10-01' }))?.kind).toBe('month');
  });
  it('gives a brand-new plan no label, even on a Monday or the 1st (r1b 7)', () => {
    expect(freshStart(fake({}, { today: '2026-12-07' }))).toBeNull();
    expect(freshStart(fake({}, { today: '2026-12-01' }))).toBeNull();
  });
  it('compares with a phone box at 700 kg and a concert grand piano at 500 kg (r1a 4, 5)', () => {
    expect(heavyAs(700)).toBe('about as heavy as a red phone box');
    expect(heavyAs(1400)).toBe('about as heavy as 1.5 small cars');
    expect(heavyAs(500)).toBe('about as heavy as a concert grand piano');
    expect(heavyAs(499)).toBeNull();
  });
  it('says a week of study was a whole book’s worth (r1a 9)', () => {
    const s = fake(run('2026-11-30', [{ study: 600 }]), { today: '2026-12-06' });
    expect(surpriseTexts(s, '2026-12-06').map((x) => x.text)).toContain('This week’s study was a whole book’s worth');
  });
});

describe('round 2 review fixes', () => {
  it('drops saved weeks after next year, as a broken clock or damage (r2b 3)', () => {
    const raw = ['2026-11-02', '2027-12-27', '2028-01-03', '2099-06-01'];
    expect(cleanWeeks(raw, '2026-12-08')).toEqual(['2026-11-02', '2027-12-27']);
    expect(loadWeeks({ v: 1, weeks: raw }, '2026-12-08')).toEqual(['2026-11-02', '2027-12-27']);
    expect(saveWeeks(raw, '2026-12-08').weeks).toEqual(['2026-11-02', '2027-12-27']);
    // goodWeeks uses its own today.
    const g = goodWeeks(fake({}, { today: '2026-12-08' }), raw);
    expect(g.weeks).toEqual(['2026-11-02']);
  });
  it('names a new plan on its first Monday, before anything has been done (r2b 2)', () => {
    const phase = (d: string): string => (d >= '2026-12-07' ? 'Settle in' : 'Starts 7 Dec');
    expect(freshStart(fake({}, { today: '2026-12-07', phase }))).toEqual({
      kind: 'phase',
      text: 'New plan, fresh page',
    });
    // Still no label on an ordinary first day.
    expect(freshStart(fake({}, { today: '2026-12-08', phase }))).toBeNull();
  });
});

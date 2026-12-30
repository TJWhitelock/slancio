// The ledger's study plans at their edges (review, 30 Dec), in one sequence: a plan renamed, the Monday block's plan
// changed, the plan removed, then added again under a new name, compaction, the plan's start moved two weeks earlier
// with one more change, a second compaction (history.ts joinAt), and a save and load. After each step, every day it
// can't move reads the same: its study by plan and its titles on History. Made-up names only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activityOn } from '../../src/app/lib/activity.ts';
import { dated } from '../../src/app/lib/changes/dated.ts';
import { ledgerJudge } from '../../src/app/lib/dated.ts';
import { allDocs, cfg, putDay, save } from '../../src/app/lib/docs.ts';
import { cleanHistory, compactHistory, type DatedCfg, historyOf, ledgerOf } from '../../src/app/lib/history.ts';
import { studyByPlan } from '../../src/app/lib/studyplans.ts';
import { addD, dow } from '../../src/shared/model/dates.ts';
import { type StudyPlan, withStudyPlans } from '../../src/shared/model/studyplans.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

const D = (n: number): string => addD(MON, n);
const END = D(70);
const plan = (id: string, name: string, shade: number): StudyPlan => ({
  id,
  name,
  shade,
  target: 'weekly',
  week: 120,
  days: [0, 20, 20, 20, 20, 20, 0],
  exams: [],
});
const B = plan('sp', 'Plan B', 1);

/** Study on days `a` to `b`: the Monday block ticked by hand (its block's plan), moved to the Tuesday (the plan of
 *  the block it came from), and timer sessions for each plan on Wednesdays and Fridays. */
function days(a: number, b: number): Record<string, Day> {
  const out: Record<string, Day> = {};
  for (let i = a; i <= b; i++) {
    const d = D(i),
      w = dow(d);
    if (w === 1) out[d] = { t: { s: { m: 40, k: 'study', l: 'Study' } } };
    if (w === 2)
      out[d] = {
        extra: [
          { id: `mv${i}`, label: 'Study', kind: 'study', mins: 30, s: '', e: '', done: true, from: D(i - 1), src: 's' },
        ],
      };
    if (w === 3 || w === 5)
      out[d] = {
        extra: [
          {
            id: `tm${i}`,
            label: 'Study',
            kind: 'study',
            mins: 25,
            s: '19:00',
            e: '19:25',
            done: true,
            p: w === 3 ? 'p1' : 'sp',
          },
        ],
      };
  }
  return out;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});
const at = (d: string): void => void vi.setSystemTime(new Date(`${d}T10:00:00`));
/** Each day's study by plan and its study titles on History. */
function read(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (let i = -14; i <= 70; i++) {
    const d = D(i);
    out[d] = [
      studyByPlan(d),
      activityOn(d, END)
        .filter((x) => x.kind === 'study')
        .map((x) => x.title),
    ];
  }
  return out;
}
/** The days before `d`. */
const daysBefore = (r: Record<string, unknown>, d: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(r).filter(([k]) => k < d));
/** A change made on day `d`, dated from it. */
function change(d: string, f: (c: Cfg) => void): void {
  at(d);
  dated(() => f(cfg()));
  save('cfg');
}
const plans = (c: Cfg, list: StudyPlan[], d: string): void => {
  c.settings = withStudyPlans(c.settings, list, d);
};
const mondayBlock = (c: Cfg, p: string): void => {
  c.schedule[1] = (c.schedule[1] ?? []).map((b) => (b.id === 's' ? { ...b, p } : b));
};
function compact(from: string, today: string): void {
  at(today);
  allDocs().cfg = { t: 1, data: compactHistory(cfg(), ledgerJudge(today), { from, today, target: 0 }) };
}

describe('the ledger’s study plans at their edges (review, 30 Dec)', () => {
  it('renamed, the block moved to it, removed, back under a new name, compacted twice around an earlier start', () => {
    useDocs(days(0, 70), (c) => {
      c.settings.track = { ...c.settings.track, study: true };
      plans(c, [plan('p1', 'Plan A', 0), B], MON);
      mondayBlock(c, 'sp');
    });
    const steps: [string, string, (c: Cfg) => void][] = [
      ['renamed', D(10), (c) => plans(c, [plan('p1', 'A2', 0), B], D(10))],
      ['the Monday block now for p1', D(17), (c) => mondayBlock(c, 'p1')],
      ['p1 removed', D(24), (c) => plans(c, [B], D(24))],
      ['p1 back as C', D(31), (c) => plans(c, [B, plan('p1', 'C', 0)], D(31))],
    ];
    let was = read();
    for (const [name, d, f] of steps) {
      change(d, f);
      const now = read();
      expect(daysBefore(now, d), name).toEqual(daysBefore(was, d));
      was = now;
    }
    // Compacted up to the Monday after the last change: nothing moves.
    compact(MON, D(45));
    expect(ledgerOf(cfg())?.until).toBe(D(35));
    expect(read()).toEqual(was);
    // One more change (p1 removed again), then the start two weeks earlier and study logged on those days: they are
    // judged by the change still kept.
    change(D(46), (c) => plans(c, [B], D(46)));
    expect(daysBefore(read(), D(46))).toEqual(daysBefore(was, D(46)));
    cfg().settings.start = D(-14);
    save('cfg');
    for (const [d, rec] of Object.entries(days(-14, -1))) putDay(d, rec);
    was = read();
    compact(D(-14), END);
    expect(historyOf(cfg())?.changes ?? []).toEqual([]);
    expect(ledgerOf(cfg())?.from).toBe(D(-14));
    expect(read()).toEqual(was);
    const saved = JSON.parse(JSON.stringify(cfg())) as DatedCfg;
    allDocs().cfg = { t: 1, data: { ...cleanCfg(saved), history: cleanHistory(saved.history) } as Cfg };
    expect(read()).toEqual(was);
    // p1's names: Plan A, A2, gone, C, gone (the days before the plan's start, joined later, by the plan they were
    // judged by then: C).
    expect(ledgerOf(cfg())?.study?.names.p1).toEqual([
      [D(-14), 'C'],
      [MON, 'Plan A'],
      [D(10), 'A2'],
      [D(24), ''],
      [D(31), 'C'],
      [D(46), ''],
    ]);
    // History names the study by the plan's name that day.
    expect((was[D(9)] as unknown[])[1]).toContain('Study · Plan A');
    expect((was[D(16)] as unknown[])[1]).toContain('Study · A2');
    expect((was[D(37)] as unknown[])[1]).toContain('Study · C');
  });
});

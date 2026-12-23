// Phase K integration review, round 2 (K-int r2): sync keeps the other device's move to goals and any newer version
// of the goals or the coach's store; the coach's store reads the old plan's lighter weeks before the move is stored;
// the coach reads the exam as it was on each day; undos survive a merge; and the review's small fixes.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { acceptCard } from '../../src/app/lib/changes/goals.ts';
import * as plan from '../../src/app/lib/changes/plan.ts';
import { coachCards, coachLighter, coachState } from '../../src/app/lib/coaching.ts';
import { examOn } from '../../src/app/lib/dated.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import * as ui from '../../src/app/lib/ui.ts';
import {
  type CoachInput,
  type CoachStore,
  emptyStore,
  lighterWeek,
  loadCoach,
  mergeCoach,
  stall,
  stamp,
  undoAccept,
} from '../../src/shared/model/coach.ts';
import { addD, wkStart } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { fromLegacy, type Goals, trainingPhase } from '../../src/shared/model/goals.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import type { Cfg, Day, Exercise, SetLog } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const D = (n: number): string => addD(MON, n);
afterEach(() => {
  vi.useRealTimers();
});
const at = (d: string): void => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${d}T10:00:00`));
};

/* ---------- #1: the other device's move to goals is kept ---------- */
describe('sync keeps the other device’s move to goals (r2 #1)', () => {
  /** A 12-week plan from MON, moved to goals on `day`. */
  const moved = (day: string): Goals => {
    const c = defaultCfg();
    c.settings.start = MON;
    c.settings.weeks = 12;
    return fromLegacy(c, day);
  };
  const withGoals = (g: Goals): Cfg => {
    const c = defaultCfg();
    c.goals = g;
    return c;
  };
  it('days between the two moves keep the phases the other device showed, whichever moved first', () => {
    const early = moved(D(1)),
      late = moved(D(8));
    // This phone moved first; the other device (later) showed week 2 as the old plan's "Settle in".
    expect(trainingPhase(late, D(8 - 1)).name).toBe('Settle in');
    const out = mergePlan(withGoals(early), withGoals(late), D(10)).goals as Goals;
    expect(out.migrated).toBe(D(8));
    expect(out.legacy).toEqual(late.legacy);
    for (let d = D(0); d < D(10); d = addD(d, 1)) expect(trainingPhase(out, d)).toEqual(trainingPhase(late, d));
    // And the other way round: the other device moved first, so its day is kept.
    const back = mergePlan(withGoals(late), withGoals(early), D(10)).goals as Goals;
    expect(back.migrated).toBe(D(1));
  });
  it('this phone’s move is kept when the other device has none stored in its goals', () => {
    const mine = moved(D(1)),
      theirs: Goals = { ...moved(D(8)) };
    delete theirs.migrated;
    delete theirs.legacy;
    const out = mergePlan(withGoals(mine), withGoals(theirs), D(10)).goals as Goals;
    expect(out.migrated).toBe(D(1));
    expect(out.legacy).toEqual(mine.legacy);
  });
});

/* ---------- #2: a newer version on the server is kept ---------- */
describe('sync keeps another version’s goals and coach store from the other device (r2 #2)', () => {
  it('this phone’s version 1 never overwrites them', () => {
    const mine = defaultCfg(),
      theirs = defaultCfg();
    mine.goals = { v: 1, training: { kind: 'ongoing' }, study: { kind: 'ongoing' }, eating: { kind: 'ongoing' } };
    mine.coach = { ...emptyStore(), lighter: [MON] };
    theirs.goals = { v: 2, areas: ['x'] } as unknown as Goals;
    theirs.coach = { v: 2, notes: [1] } as unknown as CoachStore;
    const out = mergePlan(mine, theirs, D(3));
    expect(out.goals).toEqual({ v: 2, areas: ['x'] });
    expect(out.coach).toEqual({ v: 2, notes: [1] });
  });
});

/* ---------- #3: the old plan's lighter week reads before the move is stored ---------- */
describe('the coach reads the old plan’s lighter weeks before the move to goals is stored (r2 #3)', () => {
  it('in the old plan’s lighter week, unconfirmed: the week reads lighter, and nothing is stored', () => {
    // An 8-week plan's lighter week is its fourth (as goals-and-coach-fixes.test.ts's TODAY).
    const today = D(23);
    at(today);
    useDocs({}, (c) => {
      c.settings.weeks = 8;
      c.coach = emptyStore();
    });
    const before = JSON.stringify(cfg());
    expect(coachLighter(today)).toBe(true);
    expect(coachState().store.lighter).toContain(wkStart(today));
    expect(JSON.stringify(cfg())).toBe(before);
  });
});

/* ---------- #4: the coach reads the exam as it was on each day ---------- */
const ex = (id: string, n: string, step: number): Exercise => ({ id, n, sets: 3, lo: 6, hi: 10, w: null, step });
function liftPlan(exam: string): Cfg {
  const c = defaultCfg();
  c.settings.start = MON;
  c.workouts = { a: { name: 'Day A', lower: true, mins: 45, items: [ex('squat', 'Back squat', 2.5)] } };
  c.order = ['a'];
  c.retired = {};
  c.settings.track = { ...c.settings.track, train: true };
  c.settings.taper = true;
  c.settings.exam = exam;
  c.goals = { v: 1, training: { kind: 'ongoing' }, study: { kind: 'ongoing' }, eating: { kind: 'ongoing' } };
  return c;
}
const sets = (w: number, ...reps: number[]): SetLog[] => reps.map((r) => ({ w, r }));
const log = (entries: [string, Record<string, SetLog[]>][]): Record<string, Day> =>
  Object.fromEntries(entries.map(([d, s]) => [d, { gym: { choice: 'a', done: true, sets: s } }]));
const input = (c: Cfg, days: Record<string, Day>, today: string, o: Partial<CoachInput> = {}): CoachInput => ({
  cfg: c,
  days: Object.keys(days),
  dayOf: (d) => days[d],
  today,
  store: emptyStore(),
  ...o,
});
describe('the coach judges past sessions by the exam they had (r2 #4)', () => {
  // Part A on D(20); moved on D(25) to Part B on D(60). Sessions at 80 kg, flat: four of them in A's fortnight.
  const A_EXAM = D(20),
    B_EXAM = D(60),
    moved = D(25);
  const flat = log(
    [1, 4, 8, 11, 15, 18, 22, 25].map((n): [string, Record<string, SetLog[]>] => [D(n), { squat: sets(80, 8, 8, 8) }]),
  );
  const dated = (d: string) => ({ exam: d < moved ? A_EXAM : B_EXAM, taper: true, train: true });
  it('sessions eased for an exam since moved stay out of a stall, and the exam taken is a break', () => {
    const c = liftPlan(B_EXAM);
    // Read live (no reader), Part A's eased sessions count again and the exam is no break: a false stall.
    expect(stall(input(c, flat, D(26))).map((x) => x.id)).toEqual(['stall:squat']);
    expect(stall(input(c, flat, D(26), { examOn: dated }))).toEqual([]);
  });
  it('the taper before an exam since moved still counts as a lighter week', () => {
    const e: [string, Record<string, SetLog[]>][] = [];
    for (let w = 0; w < 8; w++) for (const k of [0, 3]) e.push([D(w * 7 + k), { squat: sets(60 + w * 2.5, 8, 8, 8) }]);
    // Part A on D(34): the weeks of D(21) and D(28) were eased. Moved on D(40) to D(90).
    const read = (d: string) => ({ exam: d < D(40) ? D(34) : D(90), taper: true, train: true });
    const c = liftPlan(D(90));
    expect(lighterWeek(input(c, log(e), D(50)))).toHaveLength(1);
    expect(lighterWeek(input(c, log(e), D(50), { examOn: read }))).toEqual([]);
  });
  it('in the app: moving the exam later never brings a stall card from the old fortnight', () => {
    at(D(24));
    useDocs(flat, (c) => {
      Object.assign(c, liftPlan(A_EXAM), { schedule: c.schedule });
    });
    at(moved);
    A.saveExam('Part B', B_EXAM);
    expect(examOn(D(18)).exam).toBe(A_EXAM);
    at(D(26));
    expect(coachCards(D(26)).filter((x) => x.kind === 'stall')).toEqual([]);
  });
});

/* ---------- #5: an undo is never brought back by a merge ---------- */
describe('an undo survives a merge with the other device’s older copy (r2 #5)', () => {
  const T = D(30),
    L = wkStart(D(35));
  /** What the app does: an accept or an undo stores the new store with the changed keys stamped. */
  const accepted = (s: CoachStore, f: (x: CoachStore) => void, day = T): CoachStore => {
    const next = structuredClone(s);
    f(next);
    return stamp(s, next, day);
  };
  it('a lighter week accepted, synced, then undone stays undone, whichever way the merge goes', () => {
    const a1 = accepted(emptyStore(), (x) => x.lighter.push(L)),
      b = structuredClone(a1),
      a2 = stamp(a1, undoAccept({ cfg: defaultCfg(), store: a1 }, { store: emptyStore() }).store, T);
    expect(a2.lighter).toEqual([]);
    expect(mergeCoach(b, a2).lighter).toEqual([]);
    expect(mergeCoach(a2, b).lighter).toEqual([]);
  });
  it('a weight accepted over another, synced, then undone: the one before comes back, not the undone one', () => {
    const s0: CoachStore = { ...emptyStore(), next: { squat: { w: 80, on: D(20) } } },
      a1 = accepted(s0, (x) => {
        x.next.squat = { w: 72.5, on: T };
      }),
      b = structuredClone(a1),
      a2 = stamp(a1, structuredClone(s0), T);
    for (const out of [mergeCoach(b, a2), mergeCoach(a2, b)]) expect(out.next.squat).toEqual({ w: 80, on: D(20) });
  });
  it('accepted again after an undo, the same day: kept over the other device’s copy of the undo', () => {
    const a1 = accepted(emptyStore(), (x) => x.lighter.push(L)),
      a2 = stamp(a1, emptyStore(), T),
      b = structuredClone(a2),
      a3 = accepted(a2, (x) => x.lighter.push(L));
    expect(mergeCoach(b, a3).lighter).toEqual([L]);
    expect(mergeCoach(a3, b).lighter).toEqual([L]);
  });
  it('stores from before the stamps merge as they did: every lighter week, the latest weight', () => {
    const mine: CoachStore = { ...emptyStore(), lighter: [MON], next: { squat: { w: 60, on: D(1) } } },
      theirs: CoachStore = { ...emptyStore(), lighter: [L], next: { squat: { w: 62.5, on: D(8) } } };
    for (const out of [mergeCoach(mine, theirs), mergeCoach(theirs, mine)]) {
      expect(out.lighter).toEqual([MON, L]);
      expect(out.next.squat).toEqual({ w: 62.5, on: D(8) });
    }
  });
  it('the stamps are cleaned: junk goes, good ones stay', () => {
    const s = loadCoach({
      ...emptyStore(),
      lighter: [L],
      at: { [`lighter:${L}`]: `${T}#0`, 'next:squat': `${T}#3`, 'next:__proto__': `${T}#0`, x: 1, 'next:a': 'no' },
    });
    expect(s?.at).toEqual({ [`lighter:${L}`]: `${T}#0`, 'next:squat': `${T}#3` });
  });
  it('in the app: Accept then Undo records the undo', () => {
    at(D(50));
    const e: [string, Record<string, SetLog[]>][] = [];
    for (let w = 0; w < 7; w++) for (const k of [0, 3]) e.push([D(w * 7 + k), { squat: sets(60 + w * 2.5, 8, 8, 8) }]);
    useDocs(log(e), (c) => {
      Object.assign(c, liftPlan(''), { schedule: c.schedule });
      c.coach = emptyStore();
    });
    const card = coachCards(D(50)).find((x) => x.kind === 'lighter');
    if (!card) throw new Error('no lighter card');
    const r = acceptCard(card, D(50));
    if (!r.ok) throw new Error(r.problem);
    const synced = structuredClone(cfg().coach) as CoachStore;
    expect(r.undo()).toBeUndefined();
    const now = cfg().coach as CoachStore;
    expect(now.lighter).toEqual([]);
    expect(mergeCoach(synced, now).lighter).toEqual([]);
    expect(mergeCoach(now, synced).lighter).toEqual([]);
  });
});

/* ---------- nits ---------- */
describe('the review’s nits (r2 #6, #8)', () => {
  beforeEach(() => at(D(10)));
  it('the exam date set through setDateSetting is dated: days gone by keep theirs', () => {
    useDocs({}, (c) => {
      c.settings.exam = D(40);
    });
    plan.setDateSetting('exam', D(50));
    expect(cfg().settings.exam).toBe(D(50));
    expect(examOn(D(9)).exam).toBe(D(40));
    expect(examOn(D(10)).exam).toBe(D(50));
  });
  it('"Got it" on a note card says it was noted, not hidden', () => {
    const e = log([
      [D(0), { pull: sets(20, 12, 12, 12) }],
      [D(3), { pull: sets(20, 12, 12, 12) }],
    ]);
    useDocs(e, (c) => {
      Object.assign(c, liftPlan(''), { schedule: c.schedule });
      c.workouts = {
        a: { name: 'Day A', lower: false, mins: 45, items: [{ ...ex('pull', 'Cable row', 10), lo: 8, hi: 12 }] },
      };
    });
    const note = coachCards(D(10)).find((x) => x.note);
    if (!note) throw new Error('no note card');
    expect(A.gotItCard(note)).toBe(true);
    expect(ui.toastMsg).toBe('OK, noted');
  });
});

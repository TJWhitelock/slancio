// Dated plan history (owner's decision 8 Dec): the stored shape, the readers, and what they prove. Old data (no history)
// must load and count exactly as before, so every drop-in reader in dated.ts is checked against the app's own on the
// fixtures, day by day. Then a change made today must leave past days and weeks exactly as they were, and change
// today and later. Made-up data only.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { allDocs, cfg, readDay } from '../../src/app/lib/docs.ts';
// The app's readers as they were before Phase I (the app now uses the dated ones), to check old data against.
import * as app from '../legacy.ts';
import * as appToday from '../legacy.ts';
import * as appWeek from '../legacy.ts';
import * as appEat from '../legacy.ts';
import { monthStudy } from '../../src/app/lib/study.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import * as dated from '../../src/app/lib/dated.ts';
import {
  cleanHistory,
  compactHistory,
  type DatedCfg,
  historyOf,
  MAX_CHANGES,
  record,
  targetsOn,
  templateOn,
  versionOn,
  withHistory,
} from '../../src/app/lib/history.ts';
import { applyPatch, combine, type Done, patchDays } from '../../src/app/lib/planchange.ts';
import { addWorkoutDay, copyWeekday, moveWorkout, setWeekday, setWeeklyTarget } from '../../src/app/lib/weekplan.ts';
import { MON, useDocs } from '../fixtures.ts';

const DAYS = Array.from({ length: 28 }, (_, i) => addD(MON, i - 7));
const TODAY = addD(MON, 9); // the Wednesday of the plan's second week
const LAST_WEEK = MON,
  THIS_WEEK = addD(MON, 7);
const dayOf = (d: string): Day => structuredClone(readDay(d));
function commit(r: { cfg: Cfg; days: Record<string, Day | null> }): void {
  const docs = allDocs();
  docs.cfg = { t: 1, data: structuredClone(r.cfg) };
  for (const [d, v] of Object.entries(r.days)) {
    const m = (docs[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} });
    if (v) m.data[d] = structuredClone(v);
    else delete m.data[d];
  }
}
const undo = (r: Done) => commit({ cfg: applyPatch(cfg(), r.undo), days: patchDays(r.undo) });
/** Two weeks of varied days: ticks, workouts done, meals, a day off, habits, a weigh-in, study, MyFitnessPal-free. */
function lived(): Record<string, Day> {
  const meal = (p: number) => ({ id: 'own', n: 'Bean chilli', kcal: 500, p, done: true, own: true });
  return {
    [MON]: {
      t: { a: { m: 0, k: 'routine', l: 'Wake up' }, s: { m: 90, k: 'study', l: 'Study' } },
      gym: { choice: 'upper', done: true },
      meals: { lunch: meal(40), dinner: meal(60) },
      w: 70,
    },
    [addD(MON, 1)]: { off: 'Holiday' },
    [addD(MON, 2)]: { gym: { choice: 'lowerA', done: true }, hab: { steps: true }, brisk: 20 },
    [addD(MON, 4)]: { gym: { choice: 'none' }, meals: { breakfast: meal(20) } },
    [addD(MON, 7)]: { t: { s: { m: 60, k: 'study', l: 'Study' } }, skip: { g: { to: addD(MON, 8) } } },
    [addD(MON, 8)]: {
      extra: [
        { id: 'c', label: 'Gym session', kind: 'gym', mins: 60, s: '18:00', e: '19:00', from: addD(MON, 7), src: 'g' },
      ],
    },
  };
}

describe('old data: no history counts exactly as before', () => {
  it('has no history, and the plan in effect is the plan as it is, on every day', () => {
    useDocs(lived());
    expect(historyOf(cfg())).toBeNull();
    expect(cleanHistory((cleanCfg(cfg()) as DatedCfg).history)).toBeUndefined();
    for (const d of DAYS) {
      expect(versionOn(cfg(), d).schedule).toBe(cfg().schedule);
      expect(dated.planOn(d)).toBe(cfg());
    }
  });
  it('every date-aware reader gives what the app’s own gives, day by day', () => {
    useDocs(lived());
    for (const d of DAYS) {
      expect(dated.blocksFor(d)).toEqual(app.blocksFor(d));
      // The one intended difference (the integration gate): a workout moved to a day is that day's workout, settled by
      // the day's gym log. The old readers counted it as a plain tick in the schedule only.
      const want = app.dayCounts(d);
      for (const x of readDay(d).extra ?? []) if (x.kind === 'gym') want.train.total++;
      expect(dated.dayCounts(d)).toEqual(want);
      expect(dated.onPlan(d)).toEqual(app.onPlan(d));
      expect(dated.weekOnPlan(d, TODAY)).toEqual(app.weekOnPlan(d, TODAY));
      expect(dated.weekStats(d)).toEqual(app.weekStats(d));
      expect(dated.freedStudy(d)).toEqual(app.freedStudy(d));
      // Phase L3, on purpose: meals have no clock time now, they sit by part of the day (mealtimes.ts placeMeals), so
      // only where they sit differs; every other row, and which meals show and whether done, are as before.
      const noMeals = (xs: ReturnType<typeof dated.timeline>) => xs.filter((x) => x.k !== 'meal');
      const meals = (xs: ReturnType<typeof dated.timeline>) =>
        xs.flatMap((x) => (x.k === 'meal' ? [`${x.slot}:${x.done}`] : [])).sort();
      expect(noMeals(dated.timeline(d))).toEqual(noMeals(appToday.timeline(d)));
      expect(meals(dated.timeline(d))).toEqual(meals(appToday.timeline(d)));
      // Days on plan left the week's targets on 14 Dec (the weekly score replaced it), and protein counts only with
      // Track macros (18 Dec: "Tick it's done" weighs nothing); the rest is as before.
      const macros = dated.trackingOn(d).food === 'mfp';
      expect(dated.weekTargets(d, TODAY)).toEqual(
        appWeek.weekTargets(d, TODAY).filter((x: { k: string }) => x.k !== 'plan' && (macros || x.k !== 'protein')),
      );
      expect(dated.proteinWeek(d, TODAY)).toEqual(appEat.proteinWeek(d, TODAY));
      expect(dated.macroRows(d)).toEqual(appEat.macroRows(d));
      expect(dated.weekDays(d).parts).toEqual(appWeek.weekDays(d).parts);
      for (const t of ['07:10', '18:30', '21:15']) expect(dated.nowItem(d, t)).toEqual(app.nowItem(d, t));
    }
    expect(dated.sessionMinutes(MON)).toBe(app.sessionMinutes());
    // Study due over a month: the same total as the app's month target.
    const due = Array.from({ length: 30 }, (_, i) => addD('2026-11-01', i))
      .filter((d) => d >= MON && !readDay(d).off)
      .reduce((a, d) => a + dated.studyDueOn(d), 0);
    expect(Math.round(due)).toBe(monthStudy('2026-11-30').target);
  });
  it('a block past midnight is "now" until the day ends (the app’s nowItem misses it: integration to-do)', () => {
    useDocs({}, (c) => {
      c.schedule[2] = [{ id: 'n', s: '23:30', e: '00:30', label: 'Night study', kind: 'study', m: 60 }];
    });
    const tue = addD(MON, 1);
    expect(dated.nowItem(tue, '23:45')).toMatchObject({ id: 'n', current: true });
    expect(app.nowItem(tue, '23:45')).toBeNull();
  });
});

describe('the stored history', () => {
  const plain = (): Cfg => {
    useDocs();
    return structuredClone(cfg());
  };
  it('records what a change altered, as it was, from the day it was made; past dates see it as it was', () => {
    const c = plain(),
      next = structuredClone(c);
    next.schedule[1] = [];
    next.settings.lifts = 4;
    const h = record(c, next, TODAY);
    expect(h?.changes).toEqual([{ on: TODAY, before: { schedule: { 1: c.schedule[1] }, settings: { lifts: 3 } } }]);
    const after = withHistory(c, next, TODAY);
    expect(templateOn(after, addD(TODAY, -2))).toEqual(c.schedule[1]);
    expect(templateOn(after, addD(TODAY, 5))).toEqual([]);
    expect(targetsOn(after, addD(TODAY, -1)).lifts).toBe(3);
    expect(targetsOn(after, TODAY).lifts).toBe(4);
  });
  it('merges the same day’s changes into one, keeping the earliest "before"; a change undone the same day drops out', () => {
    const c = plain(),
      a = structuredClone(c);
    a.settings.lifts = 4;
    const one = withHistory(c, a, TODAY),
      b = structuredClone(one);
    b.settings.lifts = 5;
    b.settings.protein = 120;
    const two = withHistory(one, b, TODAY);
    expect(historyOf(two)?.changes).toEqual([{ on: TODAY, before: { settings: { lifts: 3, protein: 100 } } }]);
    const back = structuredClone(two);
    back.settings.lifts = 3;
    back.settings.protein = 100;
    expect(historyOf(withHistory(two, back, TODAY))).toBeNull();
  });
  it('keeps the plan as it was on each date through several days of changes', () => {
    let c = plain();
    const was: Record<string, number> = {};
    for (let i = 0; i < 5; i++) {
      const d = addD(TODAY, i * 2),
        n = structuredClone(c);
      was[addD(d, -1)] = c.settings.lifts;
      n.settings.lifts = 4 + i;
      c = withHistory(c, n, d);
    }
    for (const [d, lifts] of Object.entries(was)) expect(targetsOn(c, d).lifts).toBe(lifts);
    expect(targetsOn(c, addD(TODAY, 30)).lifts).toBe(8);
  });
  it('never drops a change by itself: not for the plan’s start, not for how many there are (r4a #7, #8)', () => {
    let c = plain();
    const n = structuredClone(c);
    n.settings.lifts = 4;
    expect(historyOf(withHistory(c, n, c.settings.start))?.changes).toHaveLength(1);
    for (let i = 1; i <= 150; i++) {
      const x = structuredClone(c);
      x.settings.lifts = i % 7;
      x.settings.protein = 100 + i;
      c = withHistory(c, x, addD(MON, i));
    }
    expect(historyOf(c)?.changes.length).toBe(150);
    expect(targetsOn(c, MON).protein).toBe(100);
    // Moving the plan's start later keeps every change.
    const moved = structuredClone(c);
    moved.settings.start = addD(MON, 200);
    moved.settings.kcal = 1800;
    const after = withHistory(c, moved, addD(MON, 160));
    expect(historyOf(after)?.changes.length).toBe(151);
    expect(targetsOn(after, MON).protein).toBe(100);
  });
  it('loads junk as no history, keeps a newer version untouched, and cleans what it keeps', () => {
    for (const junk of [null, 3, 'x', [], { v: 1 }, { v: 1, changes: 'no' }, { v: 0, changes: [] }])
      expect(cleanHistory(junk)).toBeUndefined();
    expect(cleanHistory({ v: 2, anything: true })).toEqual({ v: 2, anything: true });
    const h = cleanHistory({
      v: 1,
      changes: [
        { on: '2026-02-30', before: { settings: { lifts: 2 } } },
        {
          on: '2026-11-20',
          before: {
            settings: { lifts: 2, look: 'night', nope: 1 },
            schedule: { 9: [], 2: [{ label: 'x', s: '25:00' }] },
          },
        },
        { on: '2026-11-19', before: { settings: { lifts: 1 } } },
      ],
    });
    expect(h).toEqual({
      v: 1,
      changes: [
        {
          on: '2026-11-20',
          before: {
            settings: { lifts: 2 },
            schedule: { 2: [{ id: expect.any(String), label: 'x', s: '', e: '', kind: 'routine' }] },
          },
        },
      ],
    });
  });
});

describe('every Phase I change is dated today, and Undo puts the history back exactly', () => {
  const opts = () => ({ today: TODAY, dayOf });
  const runs: [string, () => Done | { ok: false; problem: string }][] = [
    ['setWeekday', () => setWeekday(cfg(), 1, [], opts())],
    ['copyWeekday', () => copyWeekday(cfg(), 2, [1], opts())],
    ['addWorkoutDay', () => addWorkoutDay(cfg(), { weekday: 2, s: '07:00' }, opts())],
    ['setWeeklyTarget', () => setWeeklyTarget(cfg(), 'lifts', 5, { today: TODAY })],
    [
      'every-week move',
      () =>
        moveWorkout(cfg(), dayOf, {
          from: addD(TODAY, 2),
          id: 'fri-gym',
          to: addD(TODAY, 6),
          mode: 'every',
          today: TODAY,
        }),
    ],
  ];
  it.each(runs)('%s', (_, run) => {
    useDocs(lived());
    const before = structuredClone(cfg()),
      r = run();
    if (!r.ok) throw new Error(r.problem);
    expect(historyOf(r.cfg)?.changes.map((c) => c.on)).toEqual([TODAY]);
    commit(r);
    undo(r);
    expect(cfg()).toEqual(before);
    expect('history' in cfg()).toBe(false);
  });
  it('two changes the same day are one version, and combined they undo in one', () => {
    useDocs();
    const before = structuredClone(cfg()),
      a = setWeeklyTarget(cfg(), 'lifts', 5, { today: TODAY });
    if (!a.ok) throw new Error(a.problem);
    const b = setWeeklyTarget(a.cfg, 'pilates', 2, { today: TODAY });
    if (!b.ok) throw new Error(b.problem);
    expect(historyOf(b.cfg)?.changes).toEqual([{ on: TODAY, before: { settings: { lifts: 3, pilates: 1 } } }]);
    const both = combine(a, b);
    commit(both);
    undo(both);
    expect(cfg()).toEqual(before);
  });
});

describe('past weeks no longer change; today and later do', () => {
  /** What the readers say about a set of days, as text. */
  const snapshot = (days: string[]) =>
    JSON.stringify(
      days.map((d) => ({
        c: dated.dayCounts(d),
        p: dated.onPlan(d),
        s: dated.weekStats(d),
        t: dated.weekTargets(d, TODAY),
        tl: dated.timeline(d).map((x) => x.k),
        pr: dated.proteinWeek(d, TODAY).on,
        due: Math.round(dated.studyDueOn(d)),
      })),
    );
  const past = Array.from({ length: 7 }, (_, i) => addD(LAST_WEEK, i)),
    thisWeekPast = [THIS_WEEK, addD(THIS_WEEK, 1)],
    ahead = Array.from({ length: 7 }, (_, i) => addD(THIS_WEEK, 7 + i));
  it('editing the template: Monday’s gym and study taken off from today', () => {
    useDocs(lived());
    const was = snapshot([...past, ...thisWeekPast]),
      wasAhead = snapshot(ahead),
      wasNextMon = dated.dayCounts(addD(THIS_WEEK, 7));
    const r = setWeekday(cfg(), 1, [], { today: TODAY, dayOf });
    if (!r.ok) throw new Error(r.problem);
    commit(r);
    // The app's own reader (the plan as it is now) changes last Monday; the dated one doesn't.
    expect(app.dayCounts(LAST_WEEK).sched.total).toBe(0);
    expect(snapshot([...past, ...thisWeekPast])).toBe(was);
    expect(dated.dayCounts(addD(THIS_WEEK, 7))).not.toEqual(wasNextMon);
    expect(dated.dayCounts(addD(THIS_WEEK, 7)).sched.total).toBe(0);
    expect(snapshot(ahead)).not.toBe(wasAhead);
  });
  it('raising the workouts a week: last week and this week keep 3, next week takes 4', () => {
    useDocs(lived(), (c) => {
      c.settings.lifts = 3;
    });
    const was = snapshot(past),
      before = [dated.weekStats(LAST_WEEK).liftTarget, dated.weekStats(THIS_WEEK).liftTarget];
    expect(before).toEqual([3, 3]);
    const r = setWeeklyTarget(cfg(), 'lifts', 4, { today: TODAY });
    if (!r.ok) throw new Error(r.problem);
    commit(r);
    expect(app.weekStats(LAST_WEEK).liftTarget).toBe(4); // the app's reader rewrites the past
    expect(snapshot(past)).toBe(was);
    // This week takes the lower of its first and last day's targets (r4a #9): 3 until next week.
    expect([dated.weekStats(THIS_WEEK).liftTarget, dated.weekStats(addD(THIS_WEEK, 7)).liftTarget]).toEqual([3, 4]);
  });
  it('raising the protein target: past days keep the target they had', () => {
    useDocs(lived());
    const r = (() => {
      const c = structuredClone(cfg());
      c.settings.protein = 150;
      return withHistory(cfg(), c, TODAY);
    })();
    commit({ cfg: r, days: {} });
    expect(dated.proteinWeek(LAST_WEEK, TODAY).days[0]?.ok).toBe(true);
    expect(appEat.proteinWeek(LAST_WEEK, TODAY).days[0]?.ok).toBe(false);
    expect(dated.macroRows(LAST_WEEK)[0]?.t).toBe(100);
    // This week: the week's target is the lower of its first and last day's (100), and Monday (gone) is judged by
    // its own day's target.
    commit({ cfg: cfg(), days: { [THIS_WEEK]: { food: [{ n: 'Lunch', kcal: 500, p: 95 }] } } });
    const pw = dated.proteinWeek(THIS_WEEK, TODAY);
    expect([pw.target, pw.days[0]?.ok]).toEqual([100, true]);
    expect(dated.proteinWeek(addD(THIS_WEEK, 7), TODAY).target).toBe(150);
    expect(dated.macroRows(TODAY)[0]?.t).toBe(150);
  });
});

describe('round 4 fixes', () => {
  it('a later, unrelated change never prunes an older day’s change, even when its "before" matches the plan now (r4b #5)', () => {
    useDocs();
    let c = structuredClone(cfg());
    const a = structuredClone(c);
    a.settings.protein = 150;
    c = withHistory(c, a, addD(MON, 1));
    // An edit the history never saw (the app's own, before integration) puts protein back to 100.
    c.settings.protein = 100;
    const stored = structuredClone(historyOf(c)?.changes);
    const look = structuredClone(c);
    look.settings.look = 'night';
    c = withHistory(c, look, addD(MON, 9));
    expect(historyOf(c)?.changes).toEqual(stored);
    // Today's own change, put back the same day, still drops out.
    const b = structuredClone(c);
    b.settings.lifts = 5;
    const back = structuredClone(withHistory(c, b, addD(MON, 9)));
    back.settings.lifts = 3;
    expect(historyOf(withHistory(withHistory(c, b, addD(MON, 9)), back, addD(MON, 9)))?.changes).toEqual(stored);
  });
  for (const k of ['lifts', 'pilates', 'studyMin', 'brisk', 'protein'] as const)
    for (const [from, to] of [
      [2, 4],
      [4, 2],
    ] as const)
      it(`${k} ${from} → ${to} mid-week: the week takes the lower of its first and last day’s (r4a #9)`, () => {
        useDocs(lived(), (c) => {
          c.settings[k] = from;
        });
        const next = structuredClone(cfg());
        next.settings[k] = to;
        commit({ cfg: withHistory(cfg(), next, addD(THIS_WEEK, 3)), days: {} });
        expect(dated.weekPlan(THIS_WEEK).settings[k]).toBe(Math.min(from, to));
        expect(dated.weekPlan(addD(THIS_WEEK, 7)).settings[k]).toBe(to);
        expect(dated.weekPlan(LAST_WEEK).settings[k]).toBe(from);
      });
  it('protein raised mid-week: the week’s target is the lower, but each day is judged by its own day’s target', () => {
    useDocs(lived());
    const next = structuredClone(cfg());
    next.settings.protein = 150;
    commit({ cfg: withHistory(cfg(), next, addD(THIS_WEEK, 1)), days: {} });
    // 120 g on the Wednesday: under that day's 150 (90% is 135), over the week's 100.
    commit({ cfg: cfg(), days: { [TODAY]: { food: [{ n: 'Lunch', kcal: 500, p: 120 }] } } });
    const pw = dated.proteinWeek(THIS_WEEK, TODAY);
    expect([pw.target, pw.days[2]?.d, pw.days[2]?.ok]).toEqual([100, TODAY, false]);
    expect(dated.proteinDay(TODAY)).toBe(false);
  });
  it('a target raised on a Sunday: that week keeps the old one, so it never falls short on its last day', () => {
    useDocs(lived(), (c) => {
      c.settings.lifts = 2;
    });
    const n = structuredClone(cfg());
    n.settings.lifts = 4;
    commit({ cfg: withHistory(cfg(), n, addD(THIS_WEEK, 6)), days: {} });
    expect(dated.weekStats(THIS_WEEK).liftTarget).toBe(2);
  });
});

describe('round 5 fixes', () => {
  it('a week takes the lowest target on any of its days: a dip mid-week counts (r5a #7)', () => {
    useDocs(lived(), (c) => {
      c.settings.lifts = 3;
    });
    const set = (n: number, on: string) => {
      const r = setWeeklyTarget(cfg(), 'lifts', n, { today: on });
      if (!r.ok) throw new Error(r.problem);
      commit(r);
      return r;
    };
    set(1, addD(THIS_WEEK, 2));
    set(3, addD(THIS_WEEK, 5));
    expect([0, 2, 5].map((i) => targetsOn(cfg(), addD(THIS_WEEK, i)).lifts)).toEqual([3, 1, 3]);
    expect(dated.weekPlan(THIS_WEEK).settings.lifts).toBe(1);
    expect(dated.weekPlan(addD(THIS_WEEK, 7)).settings.lifts).toBe(3);
  });
  it('setWeeklyTarget says when a new target counts from next week, for the toast (r5a #7)', () => {
    useDocs(lived(), (c) => {
      c.settings.lifts = 3;
    });
    const go = (n: number, on: string) => {
      const r = setWeeklyTarget(cfg(), 'lifts', n, { today: on });
      if (!r.ok) throw new Error(r.problem);
      return r;
    };
    expect(go(4, addD(THIS_WEEK, 2)).fromNextWeek).toBe(true); // raised mid-week: "From next week: 4 a week."
    expect(go(2, addD(THIS_WEEK, 2)).fromNextWeek).toBe(false); // lowered: counts this week
    expect(go(4, THIS_WEEK).fromNextWeek).toBe(false); // raised on a Monday: the whole week has it
    expect(go(3, addD(THIS_WEEK, 4)).fromNextWeek).toBe(false); // unchanged
  });
  it('isFrozen and the rows of a frozen day, from its record (r5a #8)', () => {
    const old = addD(MON, -14);
    useDocs({
      [old]: {
        t: { a: { m: 0, k: 'routine', l: 'Wake up' }, s: { m: 90, k: 'study', l: 'Study' } },
        gym: { choice: 'upper', done: true },
        meals: { lunch: { id: 'own', n: 'Bean chilli', kcal: 500, p: 30, done: true, own: true } },
        hab: { steps: true },
        brisk: 20,
        w: 70,
        extra: [{ id: 'x', label: 'Swim', kind: 'routine', mins: 30, s: '07:00', e: '07:30', done: true }],
      },
    });
    const c = structuredClone(cfg()),
      n = structuredClone(c);
    c.settings.start = addD(MON, -21);
    n.settings.start = c.settings.start;
    n.settings.lifts = 5;
    commit({ cfg: withHistory(c, n, addD(MON, -10)), days: {} });
    expect(dated.isFrozen(old)).toBe(false);
    commit({
      cfg: compactHistory(cfg(), dated.ledgerJudge(TODAY), { from: addD(MON, -21), today: TODAY, target: 0 }),
      days: {},
    });
    expect(dated.isFrozen(old)).toBe(true);
    expect(dated.isFrozen(addD(TODAY, -1))).toBe(false);
    const rows = dated.recordTimeline(old);
    expect(
      rows.map((x) =>
        x.k === 'block'
          ? x.b.label
          : x.k === 'extra'
            ? x.x.label
            : x.k === 'meal'
              ? x.slot
              : x.k === 'habit'
                ? x.key
                : x.k,
      ),
    ).toEqual(['Swim', 'lunch', 'Wake up', 'Study', 'Workout', 'weigh', 'steps', 'brisk']);
    expect(rows.every((x) => x.k !== 'marker' && x.done)).toBe(true);
    expect(dated.recordTimeline(addD(old, 1))).toEqual([]);
  });
  it('a person’s own "Wake up" tick in the history survives saving and loading (r5b #1)', () => {
    useDocs({ [MON]: { t: { a: { m: 0, k: 'routine', l: 'Wake up' } } } });
    commit({ cfg: cleanCfg(JSON.parse(JSON.stringify(cfg()))), days: {} });
    const next = structuredClone(cfg());
    next.schedule[1] = (next.schedule[1] ?? []).filter((b) => b.id !== 'w');
    commit({ cfg: withHistory(structuredClone(cfg()), next, addD(MON, 7)), days: {} });
    const before = JSON.stringify(dated.dayCounts(MON));
    expect(dated.dayCounts(MON).sched.done).toBe(1);
    const saved = JSON.parse(JSON.stringify(cfg())) as DatedCfg;
    commit({ cfg: { ...cleanCfg(saved), history: cleanHistory(saved.history, saved.v) } as Cfg, days: {} });
    expect(JSON.stringify(dated.dayCounts(MON))).toBe(before);
    // An old plan's history (before version 4) still has the change made once.
    const h = cleanHistory(saved.history, 3) as {
      changes: { before: { schedule?: Record<number, { kind: string }[]> } }[];
    };
    expect(h.changes[0]?.before.schedule?.[1]?.[0]?.kind).toBe('note');
  });
  it('loading never cuts a long history by count (r5b #6)', () => {
    let c = defaultCfg();
    const n = MAX_CHANGES + 50;
    const changes = Array.from({ length: n }, (_, i) => ({
      on: addD('2020-01-06', i),
      before: { settings: { lifts: i % 5 } },
    }));
    (c as DatedCfg).history = { v: 1, changes };
    c = { ...c, history: cleanHistory(JSON.parse(JSON.stringify((c as DatedCfg).history))) } as Cfg;
    expect(historyOf(c)?.changes).toHaveLength(n);
    expect(targetsOn(c, '2020-01-05').lifts).toBe(0);
  });
  it('a stored history from anywhere: never throws, cleans to the same thing twice, newer never written over', () => {
    const dateArb = fc.constantFrom(
      '2026-11-16',
      '2026-11-23',
      '2026-11-17',
      '2026-02-30',
      'x',
      '2027-01-04',
      '2026-12-28',
    );
    const rowArb = (k: number) =>
      fc.array(fc.oneof(fc.integer({ min: -2, max: 100002 }), fc.double(), fc.constant(null), fc.string()), {
        minLength: k - 1,
        maxLength: k + 1,
      });
    fc.assert(
      fc.property(fc.anything(), (x) => {
        cleanHistory(x);
        cleanHistory({ v: 1, changes: x });
        cleanHistory({ v: 1, changes: [], ledger: x });
      }),
      { numRuns: 1000 },
    );
    fc.assert(
      fc.property(
        fc.record({
          v: fc.constantFrom(1, 1, 2, 0, '1'),
          changes: fc.array(
            fc.record({
              on: dateArb,
              before: fc.oneof(
                fc.anything(),
                fc.record({
                  schedule: fc.dictionary(fc.constantFrom('0', '1', '7', 'x'), fc.anything()),
                  habits: fc.anything(),
                  settings: fc.anything(),
                }),
              ),
            }),
          ),
          ledger: fc.record({
            from: dateArb,
            until: dateArb,
            days: fc.dictionary(dateArb, rowArb(10)),
            targets: fc.dictionary(dateArb, rowArb(6)),
            weeks: fc.dictionary(dateArb, rowArb(7)),
          }),
        }),
        (x) => {
          const a = cleanHistory(JSON.parse(JSON.stringify(x)));
          expect(cleanHistory(JSON.parse(JSON.stringify(a ?? null)))).toEqual(a);
        },
      ),
      { numRuns: 1000 },
    );
    const c = { ...defaultCfg(), history: { v: 2, foo: [1] } } as DatedCfg,
      n = structuredClone(c);
    n.settings.lifts = 9;
    expect((withHistory(c, n, '2026-12-08') as DatedCfg).history).toEqual({ v: 2, foo: [1] });
    expect(record(c, n, '2026-12-08')).toEqual({ v: 2, foo: [1] });
    expect(
      compactHistory(c, { day: () => [], week: () => [] }, { from: '2026-01-05', today: '2026-12-08', target: 0 }),
    ).toBe(c);
    expect(cleanHistory({ v: 2, foo: [1] })).toEqual({ v: 2, foo: [1] });
  });
});

describe('round 6', () => {
  it('a past day’s study due doesn’t move when a later day of its week loses its study (r6 #2)', () => {
    useDocs({}, (c) => {
      c.settings.studyMin = 6;
      c.schedule[4] = [{ id: 'st4', s: '19:00', e: '21:00', label: 'Study', kind: 'study' }];
    });
    const thu = addD(MON, 3),
      before = dated.studyDueOn(MON);
    const r = setWeekday(structuredClone(cfg()), 4, [], { today: thu, dayOf, newId: () => 'n1' });
    if (!r.ok) throw new Error(r.problem);
    commit(r);
    expect(dated.studyDueOn(MON)).toBe(before);
  });
  it('in a taper week, a later day losing its workout doesn’t move a past day’s study due either (r6 #2)', () => {
    useDocs({}, (c) => {
      c.settings.studyMin = 6;
      c.settings.lifts = 2;
      c.settings.taper = true;
      c.settings.exam = addD(MON, 10);
      for (const w of [0, 3, 6]) c.schedule[w] = (c.schedule[w] ?? []).filter((b) => b.kind !== 'gym');
    });
    // Gym on Monday and Friday only: two workouts, one fewer in the taper week, its time freed for study.
    const before = dated.studyDueOn(MON);
    expect(dated.freedStudy(MON)).toBeGreaterThan(0);
    const r = setWeekday(
      structuredClone(cfg()),
      5,
      (cfg().schedule[5] ?? []).filter((b) => b.kind !== 'gym'),
      { today: addD(MON, 3), dayOf, newId: () => 'n1' },
    );
    if (!r.ok) throw new Error(r.problem);
    commit(r);
    expect(dated.freedStudy(MON)).toBe(0); // the week as it is now has no time to free
    expect(dated.studyDueOn(MON)).toBe(before);
  });
  it('a target lowered on a Sunday counts for that whole week; raised mid-week, from the next (r6 #6)', () => {
    useDocs(lived(), (c) => {
      c.settings.lifts = 3;
    });
    const set = (n: number, on: string) => {
      const r = setWeeklyTarget(cfg(), 'lifts', n, { today: on });
      if (!r.ok) throw new Error(r.problem);
      commit(r);
      return r;
    };
    expect(set(2, addD(THIS_WEEK, 6)).fromNextWeek).toBe(false);
    expect(dated.weekStats(THIS_WEEK).liftTarget).toBe(2);
    expect(dated.weekStats(LAST_WEEK).liftTarget).toBe(3);
    // Raised on the Tuesday after, lowered on the Thursday, raised again on Friday: that week counts the lowest.
    const nw = addD(THIS_WEEK, 7);
    expect(set(4, addD(nw, 1)).fromNextWeek).toBe(true);
    set(1, addD(nw, 3));
    expect(set(5, addD(nw, 4)).fromNextWeek).toBe(true);
    expect(dated.weekStats(nw).liftTarget).toBe(1);
    expect(dated.weekPlan(addD(nw, 7)).settings.lifts).toBe(5);
  });
});

describe('round 7', () => {
  it('study added later in a week never makes the week’s study due add up to more than its target (r7 #1)', () => {
    useDocs({}, (c) => {
      c.settings.studyMin = 6;
      for (const w of [0, 2, 3, 4, 5, 6]) c.schedule[w] = [];
      c.schedule[1] = [{ id: 'st1', s: '19:00', e: '21:00', label: 'Study', kind: 'study' }];
    });
    const mon = dated.studyDueOn(MON);
    expect(mon).toBe(360);
    // On Tuesday, Thursdays get study too.
    const r = setWeekday(
      structuredClone(cfg()),
      4,
      [{ id: 'st4', s: '19:00', e: '21:00', label: 'Study', kind: 'study' }],
      { today: addD(MON, 1), dayOf, newId: () => 'n1' },
    );
    if (!r.ok) throw new Error(r.problem);
    commit(r);
    const week = Array.from({ length: 7 }, (_, i) => dated.studyDueOn(addD(MON, i)));
    expect(week[0]).toBe(mon); // Monday keeps its share
    expect(week.reduce((a, b) => a + b, 0)).toBeCloseTo(360, 6);
    // And the next week shares by the new plan: half each.
    expect([dated.studyDueOn(addD(MON, 7)), dated.studyDueOn(addD(MON, 10))]).toEqual([180, 180]);
  });
  it('with one plan all week, each day’s share is the planned share of the target, adding up to it', () => {
    useDocs({}, (c) => {
      c.settings.studyMin = 5;
    });
    const plan = cfg(),
      study = (w: number) =>
        (plan.schedule[w] ?? []).filter((b) => b.kind === 'study').reduce((m, b) => m + app.blockMinutes(b), 0),
      total = [0, 1, 2, 3, 4, 5, 6].reduce((a, w) => a + study(w), 0);
    for (let i = 0; i < 7; i++) {
      const d = addD(MON, i);
      expect(dated.studyDueOn(d)).toBeCloseTo((300 * study((i + 1) % 7)) / total, 9);
    }
  });
});

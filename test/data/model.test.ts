// A model-based test (fast-check commands) for the root cause the reviews kept finding: a week is put together from
// three sources (the template in effect each day, skips, and copies), so a change could double up or lose a workout.
// Random sequences of one-off moves (back home and across weeks included), swaps, every-week moves and swaps,
// setWeekday, copyWeekday, addWorkoutDay, weekly targets, choosing rest, ticking or starting a workout, putting a move
// back (unmove), compacting the history, moving on a day (so dated plan versions become the past) and Undo. After every
// step, over today-6 to today+6:
//   1. no day has more than one workout;
//   2. every workout the plan expects (in the plan in effect that day) appears exactly once: at home, or as exactly
//      one copy where its skip points; unless skipped by the person (skip to '');
//   3. a workout done or started is never moved or removed;
//   4. Undo puts back exactly what the change changed;
// and no change, compaction, meal shuffle or log, preference save, start edit or save and load alters how a past day or
// week was judged (round 6: the review's extended model); shuffles and logs never change another day's meal idea. The checks count for themselves, reading the store.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { allDocs, cfg, editDay, readDay, saveDay } from '../../src/app/lib/docs.ts';
import { train } from '../../src/app/lib/changes/gym.ts';
import { addD, dow, earlier } from '../../src/shared/model/dates.ts';
import type { Cfg, Day, Extra } from '../../src/shared/model/types.ts';
import * as dated from '../../src/app/lib/dated.ts';
import {
  cleanHistory,
  compactHistory,
  historyOf,
  ledgerOf,
  stable,
  versionOn,
  withHistory,
  type DatedCfg,
} from '../../src/app/lib/history.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { libMeal, MEAL_LIBRARY } from '../../src/shared/model/meals.ts';
import { SLOTS } from '../../src/shared/model/defaults.ts';
import type { Allergen } from '../../src/shared/model/prefs.ts';
import type { Slot } from '../../src/shared/model/types.ts';
import {
  type Choices,
  chooseIdeas,
  cleanIdeas,
  type IdeaPrefs,
  ideaWeek,
  loadChoices,
  loadIdeaPrefs,
  logIdea,
  mealRow,
  nextShuffle,
  pinFavourite,
  resetChoices,
  saveIdeaPrefs,
  shoppingIdeas,
} from '../../src/app/lib/mealweek.ts';
import { applyPatch, type Done, patchDays, stateKey } from '../../src/app/lib/planchange.ts';
import {
  addWorkoutDay,
  copyWeekday,
  moveWorkout,
  setWeekday,
  setWeeklyTarget,
  unmove,
} from '../../src/app/lib/weekplan.ts';
import { MON, useDocs } from '../fixtures.ts';

interface Model {
  today: string;
  /** Changes made, newest last, with their Undo key and the plan and days as they were before. */
  stack: { r: Done; key: string; cfg: Cfg; days: Record<string, Day> }[];
  /** Days with a workout done or started, and which workout (its id, or its label for a one-off). */
  settled: Map<string, { id: string; label: string }>;
  newId: () => string;
  st: Choices;
  allergens: Allergen[];
}
type Real = Record<string, never>;
/** How much the random sequences really did, so the test can't pass by doing nothing. */
const tally = { applied: 0, undone: 0, settled: 0, unmoved: 0, compacted: 0 };

const dayOf = (d: string): Day => structuredClone(readDay(d));
const window = (today: string): string[] => Array.from({ length: 13 }, (_, i) => addD(today, i - 6));
function commit(r: { cfg: Cfg; days: Record<string, Day | null> }): void {
  const docs = allDocs();
  docs.cfg = { t: 1, data: structuredClone(r.cfg) };
  for (const [d, v] of Object.entries(r.days)) {
    const m = (docs[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} });
    if (v) m.data[d] = structuredClone(v);
    else delete m.data[d];
  }
}
/** Every day a change could reach: three weeks either side of the start. */
const ALL = Array.from({ length: 42 }, (_, i) => addD(MON, i - 7));
const snapDays = (): Record<string, Day> => Object.fromEntries(ALL.map((d) => [d, structuredClone(readDay(d))]));

/** The workouts on a day, counted here from the store: the gym block in the plan in effect that day unless skipped,
 *  and every gym extra. */
function count(d: string): { block: string | null; extras: Extra[] } {
  const day = readDay(d),
    b = (versionOn(cfg(), d).schedule[dow(d)] ?? []).find((x) => x.kind === 'gym');
  return {
    block: b && !day.skip?.[b.id] ? b.id : null,
    extras: (day.extra ?? []).filter((x) => x.kind === 'gym'),
  };
}
const isSettled = (day: Day): boolean =>
  !!day.gym &&
  day.gym.choice !== 'none' &&
  (!!day.gym.done || Object.values(day.gym.sets ?? {}).some((a) => a.some((s) => (s?.r ?? 0) > 0)));

function invariants(m: Model): void {
  const days = window(m.today);
  for (const d of days) {
    const c = count(d);
    // 1. One workout a day at most.
    expect(Number(!!c.block) + c.extras.length, `${d} has more than one workout`).toBeLessThanOrEqual(1);
    // 2. Each planned workout once: at home, or one copy where its skip points, or skipped by the person.
    const b = (versionOn(cfg(), d).schedule[dow(d)] ?? []).find((x) => x.kind === 'gym');
    if (b) {
      const sk = readDay(d).skip?.[b.id],
        copies = ALL.flatMap((x) =>
          (readDay(x).extra ?? []).filter((e) => e.src === b.id && e.from === d).map(() => x),
        );
      if (!sk) expect(copies, `${d}'s workout is at home and copied too`).toEqual([]);
      else if (sk.to) expect(copies, `${d}'s workout moved to ${sk.to}`).toEqual([sk.to]);
      else expect(copies, `${d}'s workout was skipped but is copied`).toEqual([]);
    }
    // A copy whose own day still plans its block: that day's skip points here.
    for (const x of c.extras)
      if (x.src && x.from) {
        const home = (versionOn(cfg(), x.from).schedule[dow(x.from)] ?? []).some(
          (y) => y.id === x.src && y.kind === 'gym',
        );
        if (home) expect(readDay(x.from).skip?.[x.src]?.to, `copy on ${d} from ${x.from}`).toBe(d);
      }
  }
  // 3. Done or started: still settled, and the same workout is still there (a one-off keeps its label). On a day
  // compacted into the ledger only the record and the frozen counts are kept (compactCmd checks those), not the template.
  const until = ledgerOf(cfg())?.until ?? '';
  for (const [d, w] of m.settled) {
    expect(isSettled(readDay(d)), `${d} is no longer settled`).toBe(true);
    if (d < until) continue;
    const c = count(d);
    const here = c.block === w.id || c.extras.some((x) => x.id === w.id || (!x.src && x.label === w.label));
    expect(here, `${d}'s settled workout went`).toBe(true);
  }
}

/** Runs a change: stores it and keeps it for Undo; checks it left every day before today as it was. */
function apply(m: Model, run: () => Done | { ok: false }, exempt: string[] = []): void {
  const snapP = pastSnap(m);
  const before = { cfg: structuredClone(cfg()), days: snapDays() },
    pastPlans = window(m.today)
      .filter((d) => d < m.today)
      .map((d) => stable(versionOn(cfg(), d))),
    r = run();
  if (!r.ok) return;
  const done = r;
  commit(done);
  expect(
    window(m.today)
      .filter((d) => d < m.today)
      .map((d) => stable(versionOn(cfg(), d))),
    'a change altered the plan of a day already gone',
  ).toEqual(pastPlans);
  m.stack.push({ r: done, key: stateKey(cfg(), readDay, done.undo), ...before });
  tally.applied++;
  samePast(m, snapP, exempt, false, 'change');
  tally2.strict++;
}

type Cmd = fc.Command<Model, Real>;
/** A command: what it does, when it may run, and how it prints in a failing sequence. */
const cmd = (name: string, run: (m: Model) => void, check: (m: Readonly<Model>) => boolean = () => true): Cmd => ({
  check,
  run: (m: Model) => {
    run(m);
    invariants(m);
    mealsClean(m);
  },
  toString: () => name,
});

function moveCmd(
  fromOff: number,
  pick: number,
  toOff: number,
  mode: 'week' | 'every',
  swap: boolean,
  keep: boolean,
  now: string | null,
): Cmd {
  return cmd(
    `move(${fromOff},${pick}→${toOff},${mode}${swap ? ',swap' : ''}${keep ? ',keep' : ''}${now ? `,${now}` : ''})`,
    (m) => {
      const from = addD(m.today, fromOff),
        day = readDay(from),
        b = (versionOn(cfg(), from).schedule[dow(from)] ?? []).find((x) => x.kind === 'gym'),
        ids = [...(b ? [b.id] : []), ...(day.extra ?? []).filter((x) => x.kind === 'gym').map((x) => x.id)],
        id = ids[pick % Math.max(1, ids.length)];
      if (!id) return;
      apply(
        m,
        () =>
          moveWorkout(
            structuredClone(cfg()),
            dayOf,
            {
              from,
              id,
              to: addD(m.today, toOff),
              mode,
              today: m.today,
              swap,
              keepThisWeek: keep,
              ...(now ? { now } : {}),
            },
            { newId: m.newId },
          ),
        // A missed workout moved from a day gone changes that day, and the day its copy was on (r6 #4 keeps that
        // within the last six days); nothing else in the past may change.
        mode === 'week'
          ? [from, ...(b && id === b.id ? [day.skip?.[b.id]?.to ?? ''] : [])].filter((d) => d && d < m.today)
          : [],
      );
    },
  );
}
function setDayCmd(w: number, how: 'drop-gym' | 'gym-from' | 'same', src: number): Cmd {
  return cmd(`setWeekday(${w},${how},${src})`, (m) => {
    const now = cfg().schedule[w] ?? [],
      other = (cfg().schedule[src] ?? []).find((x) => x.kind === 'gym');
    const blocks =
      how === 'drop-gym'
        ? now.filter((x) => x.kind !== 'gym')
        : how === 'gym-from' && other
          ? [...now.filter((x) => x.kind !== 'gym'), { ...other, id: `${other.id}-c${w}` }]
          : now;
    apply(m, () => setWeekday(structuredClone(cfg()), w, blocks, { today: m.today, dayOf, newId: m.newId }));
  });
}
const copyCmd = (from: number, to: number[]): Cmd =>
  cmd(`copyWeekday(${from}→${to.join('+')})`, (m) =>
    apply(m, () => copyWeekday(structuredClone(cfg()), from, to, { today: m.today, dayOf, newId: m.newId })),
  );
const addDayCmd = (w: number): Cmd =>
  cmd(`addWorkoutDay(${w})`, (m) =>
    apply(m, () =>
      addWorkoutDay(structuredClone(cfg()), { weekday: w, s: '07:00' }, { today: m.today, dayOf, newId: m.newId }),
    ),
  );
const targetCmd = (n: number): Cmd =>
  cmd(`target(${n})`, (m) => apply(m, () => setWeeklyTarget(structuredClone(cfg()), 'lifts', n, { today: m.today })));
const restCmd = (o: number): Cmd =>
  cmd(`rest(${o})`, (m) => {
    const d = addD(m.today, o);
    if (!m.settled.has(d) && !isSettled(readDay(d))) train(d, 'none');
  });
const tickCmd = (o: number, done: boolean): Cmd =>
  cmd(`${done ? 'done' : 'start'}(${o})`, (m) => {
    const d = addD(m.today, o),
      c = count(d),
      x = c.extras[0];
    if (m.settled.has(d) || isSettled(readDay(d))) return;
    const bl = c.block ? (versionOn(cfg(), d).schedule[dow(d)] ?? []).find((y) => y.id === c.block) : undefined;
    const w = bl ? { id: bl.id, label: bl.label } : x ? { id: x.id, label: x.label } : null;
    if (!w) return;
    const r = editDay(d);
    r.gym = done ? { choice: 'upper', done: true } : { choice: 'upper', sets: { latpull: [{ w: 20, r: 8 }] } };
    saveDay(d);
    m.settled.set(d, w);
    tally.settled++;
  });
const undoCmd = cmd(
  'undo',
  (m) => {
    const top = m.stack.pop();
    if (!top) return;
    if (stateKey(cfg(), readDay, top.r.undo) !== top.key) return; // changed since: refused, as the app would
    const snapU = pastSnap(m);
    commit({ cfg: applyPatch(cfg(), top.r.undo), days: patchDays(top.r.undo) });
    tally.undone++;
    // 4. Exactly what the change changed is as it was before.
    const was = (d: string): Day => top.days[d] ?? {};
    expect(stateKey(cfg(), readDay, top.r.undo)).toBe(stateKey(top.cfg, was, top.r.undo));
    void snapU;
  },
  (m) => m.stack.length > 0,
);
const nextDayCmd = cmd(
  'next day',
  (m) => {
    m.today = addD(m.today, 1);
    m.stack = []; // Undo is offered just after a change, not days later.
  },
  (m) => m.today < LAST_TODAY,
);
const weekCmd = cmd(
  'a week passes',
  (m) => {
    m.today = addD(m.today, 7);
    m.stack = [];
  },
  (m) => addD(m.today, 7) <= LAST_TODAY,
);
/** Today's Undo on a moved or skipped weekly workout, through unmove(). */
const unmoveCmd = (pick: number): Cmd =>
  cmd(`unmove(${pick})`, (m) => {
    // One of the days in reach whose weekly workout is moved or skipped (plan-made skips included: they are refused).
    const skipped = window(m.today).flatMap((d) => {
      const b = (versionOn(cfg(), d).schedule[dow(d)] ?? []).find((x) => x.kind === 'gym');
      return b && readDay(d).skip?.[b.id] ? [{ d, b }] : [];
    });
    const it = skipped[pick % Math.max(1, skipped.length)];
    if (!it) return;
    const { d, b } = it,
      before = tally.applied;
    const to = readDay(d).skip?.[b.id]?.to ?? '';
    apply(m, () => unmove(structuredClone(cfg()), dayOf, { day: d, id: b.id, today: m.today }), to ? [to] : []);
    if (tally.applied > before) tally.unmoved++;
  });
/** How every past day and week in reach was judged. */
function judged(m: Readonly<Model>): string {
  const past = ALL.filter((d) => d < m.today);
  return stable([
    past.map((d) => [dated.dayCounts(d), dated.onPlan(d), dated.studyDueOn(d)]),
    [...new Set(past.map((d) => addD(d, -((dow(d) + 6) % 7))))].map((ws) => [
      dated.weekStats(ws),
      dated.weekOnPlan(ws, m.today),
      dated.weekScore(ws, m.today)?.good ?? false,
    ]),
  ]);
}
/** The app compacting the history (as it will before a change, when over budget): to nothing, so as much as can go,
 *  goes. Past days and weeks must be judged as before. */
const compactCmd = cmd('compact', (m) => {
  const snapC = pastSnap(m);
  const was = judged(m),
    n = historyOf(cfg())?.changes.length ?? 0,
    next = compactHistory(cfg(), dated.ledgerJudge(m.today), {
      from: earlier(cfg().settings.start, ALL[0] as string),
      today: m.today,
      target: 0,
    });
  commit({ cfg: next, days: {} });
  if ((historyOf(cfg())?.changes.length ?? 0) < n) tally.compacted++;
  expect(judged(m), 'compaction changed how a past day or week was judged').toBe(was);
  samePast(m, snapC, [], false, 'compact');
});

const wkS = (d: string) => addD(d, -((dow(d) + 6) % 7));
/** Every past day's and past week's reading, and every past day's record. */
function pastSnap(m: Readonly<Model>): { days: Map<string, string>; weeks: Map<string, string> } {
  const days = new Map<string, string>(),
    weeks = new Map<string, string>();
  for (const d of ALL.filter((x) => x < m.today))
    days.set(d, stable([dated.dayCounts(d), dated.onPlan(d), dated.studyDueOn(d)]));
  for (const ws of new Set(ALL.map(wkS)))
    if (addD(ws, 6) < m.today)
      weeks.set(
        ws,
        stable([dated.weekStats(ws), dated.weekOnPlan(ws, m.today), dated.weekScore(ws, m.today)?.good ?? false]),
      );
  return { days, weeks };
}
function samePast(
  m: Readonly<Model>,
  was: ReturnType<typeof pastSnap>,
  exempt: string[],
  onlyFrozen: boolean,
  what: string,
): void {
  const now = pastSnap(m);
  const until = ledgerOf(cfg())?.until ?? '',
    from = ledgerOf(cfg())?.from ?? '';
  const fz = (d: string) => d >= from && d < until;
  for (const [d, v] of was.days) {
    if (exempt.includes(d)) {
      const a = JSON.parse(v)[0],
        b = JSON.parse(now.days.get(d) as string)[0];
      expect(b.meals, `${what}: exempt ${d} meals`).toEqual(a.meals);
      expect(b.habits, `${what}: exempt ${d} habits`).toEqual(a.habits);
      for (const k of ['sched', 'train']) {
        expect(b[k].total, `${what}: exempt ${d} ${k} gained`).toBeLessThanOrEqual(a[k].total);
        expect(a[k].total - b[k].total, `${what}: exempt ${d} ${k} lost >1`).toBeLessThanOrEqual(1);
      }
      for (const k of ['sched', 'train']) {
        expect(b[k].done, `${what}: exempt ${d} ${k} done rose`).toBeLessThanOrEqual(a[k].done);
        expect(b[k].total - b[k].done, `${what}: exempt ${d} ${k} more missed`).toBeLessThanOrEqual(
          a[k].total - a[k].done,
        );
      }
      tally3.lostDone += a.sched.done + a.train.done - b.sched.done - b.train.done > 0 ? 1 : 0;
      tally3.ex++;
      continue;
    }
    if (onlyFrozen && !fz(d)) continue;
    expect(now.days.get(d), `${what}: past day ${d} changed`).toBe(v);
  }
  for (const [ws, v] of was.weeks) {
    if (exempt.some((d) => wkS(d) === ws)) {
      const a = JSON.parse(v)[0],
        b = JSON.parse(now.weeks.get(ws) as string)[0];
      if (JSON.parse(v)[2] === true)
        expect(JSON.parse(now.weeks.get(ws) as string)[2], `${what}: exempt week ${ws} no longer good`).toBe(true);
      for (const k of [
        'studyTarget',
        'liftTarget',
        'classTarget',
        'briskTarget',
        'lifts',
        'classes',
        'study',
        'off',
        'prot',
        'brisk',
      ])
        expect(b[k], `${what}: exempt week ${ws} ${k}`).toBe(a[k]);
      continue;
    }
    if (onlyFrozen && !fz(ws)) continue;
    expect(now.weeks.get(ws), `${what}: past week ${ws} changed`).toBe(v);
  }
}
const tally3 = { ex: 0, lostDone: 0 };
const MEATY = new Set(MEAL_LIBRARY.filter((x) => x.diet === 'meat' || x.diet === 'fish').map((x) => x.id));
const OWN_ALLERGEN: Record<string, Allergen[]> = {
  'Peanut noodles': ['peanuts', 'gluten'],
  'Tofu scramble': ['soya'],
  'Cheese omelette': ['milk', 'eggs'],
};
function prefsNow(m: Readonly<Model>): IdeaPrefs {
  return { ...loadIdeaPrefs(cfg()).prefs, allergens: m.allergens };
}
function mealsClean(m: Readonly<Model>): void {
  const p = prefsNow(m);
  for (const ws of [wkS(m.today), addD(wkS(m.today), 7)]) {
    for (const row of ideaWeek(cfg(), p, ws, dayOf, m.st).rows)
      for (const s of SLOTS) {
        const i = row.cells[s].idea;
        if (!i || i.out) continue;
        expect(MEATY.has(i.id), `meat idea ${i.id}`).toBe(false);
        expect(i.n, 'starter meat').not.toBe('Chicken or tofu salad wrap');
        const lib = libMeal(i.id);
        if (lib)
          expect(
            lib.allergens.filter((a) => m.allergens.includes(a)),
            `${i.id} allergen`,
          ).toEqual([]);
        for (const a of OWN_ALLERGEN[i.n] ?? []) expect(m.allergens.includes(a), `${i.n} has ${a}`).toBe(false);
      }
  }
  for (const x of shoppingIdeas(cfg(), p, m.today, addD(m.today, 6), dayOf, m.st))
    expect(MEATY.has(x.idea.id)).toBe(false);
}
const rowsSnap = (m: Readonly<Model>) =>
  Array.from({ length: 7 }, (_, k) => addD(m.today, k)).flatMap((d) =>
    SLOTS.map((s) => [d, s, stable(mealRow(cfg(), prefsNow(m), dayOf, d, s, m.st))] as const),
  );
const shuffleCmd = (o: number, si: number): Cmd =>
  cmd(`shuffle(${o},${si})`, (m) => {
    const d = addD(m.today, o),
      s = SLOTS[si % 4] as Slot,
      p = prefsNow(m);
    m.st = chooseIdeas(cfg(), p, dayOf, m.st, m.today);
    const was = rowsSnap(m),
      past = pastSnap(m);
    m.st = loadChoices(
      JSON.parse(
        JSON.stringify(chooseIdeas(cfg(), p, dayOf, nextShuffle(cfg(), p, dayOf, m.st, m.today, d, s), m.today)),
      ),
      m.today,
    ) as Choices;
    for (const [dd, ss, v] of was)
      if (!(dd === d && ss === s))
        expect(stable(mealRow(cfg(), p, dayOf, dd, ss, m.st)), `shuffle ${d} ${s} changed ${dd} ${ss}`).toBe(v);
    samePast(m, past, [], false, 'shuffle');
    tally2.shuffles++;
  });
const logCmd = (si: number): Cmd =>
  cmd(`logIdea(${si})`, (m) => {
    const d = m.today,
      s = SLOTS[si % 4] as Slot,
      p = prefsNow(m);
    m.st = chooseIdeas(cfg(), p, dayOf, m.st, m.today);
    const r = mealRow(cfg(), p, dayOf, d, s, m.st);
    if (!r.idea || cfg().settings.track.food !== 'meals') return;
    const was = rowsSnap(m),
      past = pastSnap(m);
    const res = logIdea(cfg(), dayOf, d, s, r.idea);
    if (!res.ok) return;
    commit(res);
    m.stack = [];
    m.st = chooseIdeas(cfg(), p, dayOf, m.st, m.today);
    for (const [dd, ss, v] of was)
      if (!(dd === d && ss === s))
        expect(stable(mealRow(cfg(), p, dayOf, dd, ss, m.st)), `log ${d} ${s} changed ${dd} ${ss}`).toBe(v);
    samePast(m, past, [], false, 'log');
    tally2.logs++;
  });
const prefsCmd = (allergens: Allergen[], pins: { slot: Slot; id: string; days: number[] }[]): Cmd =>
  cmd(`prefs(${allergens.join('+')};${pins.map((x) => x.id).join('+')})`, (m) => {
    let p: IdeaPrefs = { ...loadIdeaPrefs(cfg()).prefs, allergens };
    for (const pin of pins) p = pinFavourite(p, pin, cfg());
    const past = pastSnap(m);
    const r = saveIdeaPrefs(cfg(), p);
    commit(r);
    m.stack = [];
    m.allergens = allergens;
    m.st = chooseIdeas(cfg(), prefsNow(m), dayOf, resetChoices(m.st, m.today), m.today);
    samePast(m, past, [], false, 'prefs');
  });
const startCmd = (delta: number): Cmd =>
  cmd(`start(${delta})`, (m) => {
    const past = pastSnap(m);
    const c = structuredClone(cfg()) as DatedCfg;
    c.settings.start = addD(MON, delta);
    commit({ cfg: c, days: {} });
    m.stack = [];
    samePast(m, past, [], true, 'start edit');
    tally2.starts++;
  });
const saveLoadCmd = cmd('save/load', (m) => {
  const past = pastSnap(m);
  const saved = JSON.parse(JSON.stringify(cfg())) as DatedCfg & { settings: { mealPrefs: { ideas?: unknown } } };
  const loaded = cleanCfg(saved) as DatedCfg;
  const h = cleanHistory(saved.history, (saved as { v?: number }).v);
  if (h) loaded.history = h;
  const ideas = cleanIdeas(saved.settings.mealPrefs?.ideas);
  if (ideas) (loaded.settings.mealPrefs as { ideas?: unknown }).ideas = ideas;
  expect(stable(loaded.history ?? null)).toBe(stable(saved.history ?? null));
  commit({ cfg: loaded, days: {} });
  m.st = loadChoices(JSON.parse(JSON.stringify(m.st)), m.today) as Choices;
  m.stack = [];
  samePast(m, past, [], false, 'save/load');
});
const tally2 = { shuffles: 0, logs: 0, starts: 0, strict: 0 };

const off = (a: number, b: number) => fc.integer({ min: a, max: b });
/** The latest "today" a sequence reaches: four weeks on, so dated versions and compaction get old enough to matter. */
const LAST_TODAY = addD(MON, 27);
/** Each command with how often it is picked (r4b #1: moving on a day and settling workouts often enough that a move,
 *  a started copy and a later weekday change meet in one sequence). */
const commands: [number, fc.Arbitrary<Cmd>][] = [
  [
    3,
    fc
      .tuple(off(-6, -1), off(0, 2), off(0, 3), fc.constantFrom('week' as const, 'every' as const), fc.boolean())
      .map(([f, p, t, mo, sw]) => moveCmd(f, p, t, mo, sw, false, null)),
  ],
  [
    3,
    fc
      .tuple(
        off(-6, 6),
        off(0, 2),
        off(0, 6),
        fc.constantFrom('week' as const, 'every' as const),
        fc.boolean(),
        fc.boolean(),
        fc.option(fc.constantFrom('06:00', '18:30', '23:00')),
      )
      .map(([f, p, t, mo, sw, k, n]) => moveCmd(f, p, t, mo, sw, k, n)),
  ],
  [
    2,
    fc
      .tuple(off(0, 6), fc.constantFrom('drop-gym' as const, 'gym-from' as const, 'same' as const), off(0, 6))
      .map(([w, h, src]) => setDayCmd(w, h, src)),
  ],
  [1, fc.tuple(off(0, 6), fc.array(off(0, 6), { minLength: 1, maxLength: 3 })).map(([f, t]) => copyCmd(f, t))],
  [2, off(0, 6).map(addDayCmd)],
  [1, off(0, 5).map(targetCmd)],
  [1, off(0, 6).map(restCmd)],
  [3, fc.tuple(off(-6, 0), fc.boolean()).map(([o, d]) => tickCmd(o, d))],
  [2, fc.constant(undoCmd)],
  [3, fc.constant(nextDayCmd)],
  [1, fc.constant(weekCmd)],
  [3, off(0, 12).map(unmoveCmd)],
  [1, fc.constant(compactCmd)],
  [3, fc.tuple(off(0, 6), off(0, 3)).map(([o, s]) => shuffleCmd(o, s))],
  [2, off(0, 3).map(logCmd)],
  [
    1,
    fc
      .tuple(
        fc.subarray(['milk', 'eggs', 'gluten', 'nuts', 'peanuts', 'soya', 'sesame'] as Allergen[]),
        fc.array(
          fc.record({
            slot: fc.constantFrom(...SLOTS),
            id: fc.constantFrom(
              'chicken-wrap',
              'tuna-pasta',
              'l1',
              'b3',
              'o1',
              'o2',
              'o3',
              'out',
              ...MEAL_LIBRARY.map((x) => x.id).slice(0, 12),
            ),
            days: fc.subarray([0, 1, 2, 3, 4, 5, 6], { minLength: 1 }),
          }),
          { maxLength: 3 },
        ),
      )
      .map(([a, p]) => prefsCmd(a, p)),
  ],
  [1, off(-21, 14).map(startCmd)],
  [1, fc.constant(saveLoadCmd)],
];
const weighted = commands.flatMap(([w, c]) => Array.from({ length: w }, () => c));

/** The plan for every sequence: started a week before MON, with two dated changes already in its history (so a
 *  sequence has older versions to judge by, and something old enough to compact). */
function useStart(): void {
  useDocs({}, (c) => {
    c.settings.start = addD(MON, -7);
  });
  let c = structuredClone(cfg());
  c.meals.lunch = [...c.meals.lunch, { id: 'o1', n: 'Peanut noodles', kcal: 500, p: 20 }];
  c.meals.breakfast = [
    ...c.meals.breakfast,
    { id: 'o2', n: 'Tofu scramble', kcal: 300, p: 20 },
    { id: 'o3', n: 'Cheese omelette', kcal: 300, p: 20 },
  ];
  c.picks[2] = { ...c.picks[2], lunch: 'l1', dinner: 'chicken-wrap' } as never;
  for (const [i, k, v] of [
    [-6, 'lifts', 2],
    [-2, 'protein', 120],
  ] as const) {
    const next = structuredClone(c);
    next.settings[k] = v;
    c = withHistory(c, next, addD(MON, i));
  }
  commit({ cfg: c, days: {} });
}
/** 100 in the everyday suite; MODEL_RUNS=300 (and several SEEDs) for a deep run. */
const RUNS = Number(process.env.MODEL_RUNS ?? 100);
describe('the week stays whole under any sequence of changes', () => {
  it(`holds the four rules over ${RUNS} random sequences`, () => {
    fc.assert(
      fc.property(fc.commands(weighted, { maxCommands: 60, size: 'large' }), (cmds) => {
        useStart();
        let n = 0;
        const model: Model = {
          today: addD(MON, 3),
          stack: [],
          settled: new Map(),
          newId: () => `m${++n}`,
          st: { v: 4, days: {} },
          allergens: [],
        };
        invariants(model);
        fc.modelRun(() => ({ model, real: {} }), cmds);
      }),
      { numRuns: RUNS, seed: Number(process.env.SEED ?? 17) },
    );
    if (process.env.TALLY)
      console.log('model tally', JSON.stringify(tally), JSON.stringify(tally2), JSON.stringify(tally3));
    expect(tally3.ex).toBeGreaterThan(0);
    expect(tally.applied).toBeGreaterThan(RUNS * 4);
    expect(tally.undone).toBeGreaterThan(RUNS / 4);
    expect(tally2.shuffles).toBeGreaterThan(RUNS);
    expect(tally2.logs).toBeGreaterThan(RUNS / 2);
    expect(tally2.starts).toBeGreaterThan(RUNS / 10);
    expect(tally.settled).toBeGreaterThan(RUNS / 2);
    expect(tally.compacted).toBeGreaterThan(RUNS / 10);
  }, 300_000);
  it('keeps one workout on a day after a swap, a started copy and a weekday change (r4b #1’s sequence)', () => {
    // Found by the round 4 review: a weekly workout swapped onto Sunday and started there, then Wednesday's template
    // given Sunday's workout. Reconcile used to skip the new-workout check for Wednesday, so it held two.
    useDocs({}, (c) => {
      c.settings.start = addD(MON, -7);
    });
    let n = 0;
    const model: Model = {
      today: addD(MON, 3),
      stack: [],
      settled: new Map(),
      newId: () => `m${++n}`,
      st: { v: 4, days: {} },
      allergens: [],
    };
    const seq = [
      nextDayCmd,
      nextDayCmd,
      moveCmd(1, 0, 4, 'week', true, false, null), // Sunday's workout to next Wednesday, swapping
      nextDayCmd,
      nextDayCmd,
      tickCmd(-1, false), // start the workout now on Sunday
      setDayCmd(3, 'gym-from', 0), // Wednesdays get Sunday's workout
    ];
    fc.modelRun(() => ({ model, real: {} }), seq);
    const wed = addD(MON, 9),
      sun = addD(MON, 6);
    expect(readDay(sun).extra?.some((x) => x.kind === 'gym' && x.from === wed)).toBe(true);
    const wedGyms =
      (readDay(wed).extra ?? []).filter((x) => x.kind === 'gym').length +
      (versionOn(cfg(), wed).schedule[3] ?? []).filter((b) => b.kind === 'gym' && !readDay(wed).skip?.[b.id]).length;
    expect(wedGyms).toBe(1);
  });
});

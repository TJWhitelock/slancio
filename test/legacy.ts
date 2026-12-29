// The app's readers as they were before Phase I (commit ad4a540), kept only for tests: they read the plan as it is now
// for every date. test/data/dated.test.ts checks the dated readers (which the app now uses) against these, so old data with
// no plan history still counts exactly as it did, and shows where these rewrote the past.
import { addD, dow, today, wkStart } from '../src/shared/model/dates.ts';
import { CLASS_ID, MAC, type MacKey, SLOTS } from '../src/shared/model/defaults.ts';
import type { Block, DaySlot, Extra } from '../src/shared/model/types.ts';
import { cfg, readDay } from '../src/app/lib/docs.ts';
import { habitDone } from '../src/app/lib/habits.ts';
import {
  activeParts,
  blockMinutes,
  busyWeek,
  cap,
  classesNoun,
  type Count,
  type DayCounts,
  foodTotals,
  gymSettled,
  hiddenKind,
  isReminder,
  isTask,
  later30,
  liftDone,
  type NowItem,
  PROTEIN_OK,
  type PartKey,
  ringParts,
  taperWeek,
  totalsIn,
  tracking,
  type WeekDayState,
  type WeekStats,
} from '../src/app/lib/plan.ts';
import { studyOn } from '../src/app/lib/study.ts';
import type { Item } from '../src/app/lib/today.ts';
import type { Target, WeekDay } from '../src/app/lib/week.ts';
import type { ProteinDay, ProteinWeek } from '../src/app/lib/eat.ts';

export { blockMinutes };

/** When each meal sat on the old timeline. */
const SLOT_TIME: Record<DaySlot, string> = {
  breakfast: '08:00',
  amsnack: '10:30',
  lunch: '12:30',
  snack: '16:00',
  dinner: '19:00',
  evesnack: '21:00',
};

export function blocksFor(d: string): { base: Block[]; extra: Extra[]; skip: Record<string, { to: string }> } {
  const rec = readDay(d),
    t = tracking();
  const base = (cfg().schedule[dow(d)] ?? [])
    .filter((b) => !hiddenKind(b.kind, t))
    .sort((a, b) => (a.s || '').localeCompare(b.s || ''));
  return { base, extra: (rec.extra ?? []).filter((x) => !hiddenKind(x.kind, t)), skip: rec.skip ?? {} };
}
export function sessionMinutes(): number {
  const ms = Object.values(cfg().schedule)
    .flat()
    .filter((b) => b.kind === 'gym')
    .map(blockMinutes)
    .filter((m) => m > 0);
  return ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : 60;
}
export function freedStudy(d: string): number {
  if (!taperWeek(d)) return 0;
  const ws = wkStart(d);
  let avail = 0;
  for (let i = 0; i < 7; i++) {
    const x = addD(ws, i);
    if (!readDay(x).off && (cfg().schedule[dow(x)] ?? []).some((b) => b.kind === 'gym')) avail++;
  }
  return liftPlan(d, avail, true).freed;
}
export function liftPlan(
  d: string,
  avail: number,
  eased = taperWeek(d),
  busy = busyWeek(d),
): { lifts: number; freed: number } {
  const base = Math.min(cfg().settings.lifts, avail);
  if (!(eased || busy) || base <= 1) return { lifts: base, freed: 0 };
  return { lifts: base - 1, freed: eased ? sessionMinutes() : 0 };
}
export function weekStats(d: string, busy = busyWeek(d)): WeekStats {
  const ws = wkStart(d),
    s = cfg().settings;
  let study = 0,
    off = 0,
    lifts = 0,
    classes = 0,
    prot = 0,
    avail = 0,
    brisk = 0,
    openToExam = 0;
  for (let i = 0; i < 7; i++) {
    const x = addD(ws, i),
      rec = readDay(x);
    if (rec.off) off++;
    else {
      if (!s.exam || x <= s.exam) openToExam++;
      if ((cfg().schedule[dow(x)] ?? []).some((b) => b.kind === 'gym')) avail++;
    }
    for (const t of Object.values(rec.t ?? {})) if (t.k === 'study') study += t.m || 0;
    for (const e of rec.extra ?? []) if (e.done && e.kind === 'study') study += e.mins || 0;
    if (liftDone(x)) lifts++;
    if (rec.gym?.done && rec.gym.choice === CLASS_ID) classes++;
    if (s.protein > 0 && foodTotals(x).p >= s.protein * PROTEIN_OK) prot++;
    brisk += rec.brisk || 0;
  }
  const lp = liftPlan(d, avail, taperWeek(d), busy),
    liftTarget = lp.lifts,
    classTarget = Math.min(s.pilates, Math.max(0, avail - Math.min(s.lifts, avail))),
    freedHours = s.studyMin > 0 && openToExam > 0 ? lp.freed / 60 : 0;
  const studyTarget = Math.round((((busy ? 0.5 : 1) * s.studyMin * (7 - off)) / 7 + freedHours) * 2) / 2;
  const briskTarget = Math.round((s.brisk * (7 - off)) / 7 / 5) * 5;
  return { ws, study, studyTarget, off, lifts, liftTarget, classes, classTarget, prot, brisk, briskTarget };
}
export function dayCounts(d: string): DayCounts {
  const rec = readDay(d),
    b = blocksFor(d),
    s = cfg().settings,
    sh = s.show,
    tr = s.track;
  const sched = { done: 0, total: 0 },
    train = { done: 0, total: 0 },
    meals = { done: 0, total: 0 },
    habits = { done: 0, total: 0 };
  if (!rec.off) {
    for (const x of b.base) {
      if (b.skip[x.id]) continue;
      if (x.kind === 'gym') {
        sched.total++;
        train.total++;
        if (gymSettled(rec.gym)) {
          sched.done++;
          train.done++;
        }
      } else if (isTask(x.kind)) {
        sched.total++;
        if (rec.t?.[x.id]) sched.done++;
      } else if (x.kind === 'optional' && rec.t?.[x.id]) {
        sched.total++;
        sched.done++;
      }
    }
    for (const x of b.extra) {
      if (x.kind === 'optional') {
        if (x.done) {
          sched.total++;
          sched.done++;
        }
        continue;
      }
      if (isReminder(x.kind)) continue;
      sched.total++;
      if (x.done) sched.done++;
    }
    for (const h of tr.habits ? cfg().habits : []) {
      if (sh[h.k] === false) continue;
      habits.total++;
      if (habitDone(h, rec)) habits.done++;
    }
    if (tr.habits && sh.brisk !== false) {
      habits.total++;
      if (rec.brisk) habits.done++;
    }
    if (tr.weight && sh.weigh !== false && s.weighDays.includes(dow(d))) {
      habits.total++;
      if (rec.w) habits.done++;
    }
  }
  if (tr.food === 'mfp') {
    const inn = totalsIn(rec.mfp);
    if (!rec.off || inn) meals.total++;
    if (inn) meals.done++;
  } else if (tr.food === 'meals')
    for (const sl of SLOTS) {
      if (!rec.off) meals.total++;
      if (rec.meals?.[sl]?.done) {
        meals.done++;
        if (rec.off) meals.total++;
      }
    }
  return {
    sched,
    train,
    meals,
    habits,
    done: sched.done + meals.done + habits.done,
    total: sched.total + meals.total + habits.total,
  };
}
export function onPlan(d: string): boolean | null {
  if (readDay(d).off) return true;
  const c = dayCounts(d);
  return c.total ? c.done / c.total >= 0.8 : null;
}
export function weekOnPlan(
  d: string,
  now = d,
): { on: number; of: number; days: { d: string; f: number; state: WeekDayState }[] } {
  const start = cfg().settings.start || '';
  let on = 0,
    of = 0;
  const days = Array.from({ length: 7 }, (_, i) => {
    const x = addD(wkStart(d), i),
      c = dayCounts(x),
      f = readDay(x).off ? 1 : c.total ? c.done / c.total : 0;
    let state: WeekDayState;
    if (x > now) state = 'future';
    else if (start && x < start) state = 'before';
    else {
      const p = onPlan(x);
      if (x === now) state = p ? 'on' : 'today';
      else state = p ? 'on' : 'missed';
      if (p !== null && (x < now || p)) of++;
      if (p) on++;
    }
    return { d: x, f: Math.min(1, f), state };
  });
  return { on, of, days };
}
export function nowItem(d: string, hhmm: string): NowItem | null {
  const rec = readDay(d),
    b = blocksFor(d);
  if (rec.off) return null;
  const items: NowItem[] = [];
  for (const x of b.base) {
    if (b.skip[x.id] || !x.s || isReminder(x.kind)) continue;
    const done = x.kind === 'gym' ? gymSettled(rec.gym) : !!rec.t?.[x.id];
    if (!done)
      items.push({ kind: 'base', id: x.id, label: x.label, s: x.s, e: x.e, blockKind: x.kind, current: false });
  }
  for (const x of b.extra)
    if (!x.done && x.s && !isReminder(x.kind))
      items.push({ kind: 'extra', id: x.id, label: x.label, s: x.s, e: x.e, blockKind: x.kind, current: false });
  items.sort((p, q) => p.s.localeCompare(q.s));
  const cur = items.find((x) => x.s <= hhmm && hhmm < (x.e || later30(x.s)));
  if (cur) return { ...cur, current: true };
  return items.find((x) => x.s >= hhmm) ?? null;
}
export function timeline(d: string): Item[] {
  const rec = readDay(d),
    b = blocksFor(d),
    s = cfg().settings,
    sh = s.show,
    tr = s.track;
  const timed: Item[] = [],
    untimed: Item[] = [];
  const put = (x: Item): void => {
    (x.t ? timed : untimed).push(x);
  };
  if (!rec.off) {
    for (const x of b.base) {
      const skip = b.skip[x.id];
      if (skip) put({ k: 'block', b: x, t: x.s, done: false, skip });
      else if (isReminder(x.kind)) put({ k: 'marker', b: x, label: x.label, t: x.s });
      else if (x.kind === 'gym') put({ k: 'block', b: x, t: x.s, done: gymSettled(rec.gym) });
      else if (isTask(x.kind)) put({ k: 'block', b: x, t: x.s, done: !!rec.t?.[x.id] });
      else if (x.kind === 'optional') put({ k: 'block', b: x, t: x.s, done: !!rec.t?.[x.id], opt: true });
    }
    for (const x of b.extra) {
      if (isReminder(x.kind)) put({ k: 'marker', b: x, label: x.label, t: x.s, extra: true });
      else put({ k: 'extra', x, t: x.s, done: !!x.done, ...(x.kind === 'optional' ? { opt: true } : {}) });
    }
  }
  if (tr.food === 'meals')
    for (const sl of SLOTS) {
      const had = !!rec.meals?.[sl]?.done;
      if (!rec.off || had) put({ k: 'meal', slot: sl, t: SLOT_TIME[sl], done: had });
    }
  else if (tr.food === 'mfp') {
    const inn = totalsIn(rec.mfp);
    if (!rec.off || inn) put({ k: 'mfp', t: '', done: inn });
  }
  timed.sort((p, q) => p.t.localeCompare(q.t));
  if (!rec.off && tr.weight && sh.weigh !== false && s.weighDays.includes(dow(d))) {
    const wake = timed.findIndex((x) => x.k === 'marker' && /^wake/i.test(x.label)),
      w: Item = { k: 'habit', key: 'weigh', t: wake >= 0 ? (timed[wake]?.t ?? '') : '', done: !!rec.w };
    if (wake >= 0) timed.splice(wake + 1, 0, w);
    else untimed.unshift(w);
  }
  if (!rec.off && tr.habits) {
    for (const h of cfg().habits)
      if (sh[h.k] !== false) untimed.push({ k: 'habit', key: h.k, t: '', done: habitDone(h, rec) });
    if (sh.brisk !== false) untimed.push({ k: 'habit', key: 'brisk', t: '', done: !!rec.brisk });
  }
  untimed.sort((p, q) => (p.k === 'mfp' ? 1 : 0) - (q.k === 'mfp' ? 1 : 0));
  return [...timed, ...untimed];
}
export function weekDays(d: string): { parts: PartKey[]; days: WeekDay[] } {
  const ws = wkStart(d),
    t = today(),
    start = cfg().settings.start || '',
    parts = activeParts();
  const days = Array.from({ length: 7 }, (_, i): WeekDay => {
    const x = addD(ws, i),
      rp = ringParts(dayCounts(x)),
      out: Partial<Record<PartKey, Count>> = {};
    for (const p of parts) out[p] = rp[p];
    return {
      d: x,
      off: !!readDay(x).off,
      before: !!start && x < start,
      future: x > t,
      parts: out,
      study: studyOn(x),
      on: x > t ? null : onPlan(x),
    };
  });
  return { parts, days };
}
export function weekTargets(d: string, now = today()): Target[] {
  const s = cfg().settings,
    tr = s.track,
    w = weekStats(d),
    wp = weekOnPlan(d, now),
    out: Target[] = [{ k: 'plan', label: 'Days on plan', done: wp.on, of: wp.of, unit: 'n' }];
  if (tr.train && w.liftTarget > 0)
    out.push({ k: 'lifts', label: 'Workouts', done: w.lifts, of: w.liftTarget, unit: 'n' });
  if (tr.train && w.classTarget > 0)
    out.push({ k: 'class', label: cap(classesNoun()), done: w.classes, of: w.classTarget, unit: 'n' });
  if (tr.study && w.studyTarget > 0)
    out.push({ k: 'study', label: 'Study', done: w.study, of: Math.round(w.studyTarget * 60), unit: 'min' });
  if (tr.food !== 'off' && s.protein > 0)
    out.push({ k: 'protein', label: 'Days at the protein target', done: w.prot, of: 7 - w.off, unit: 'n' });
  if (tr.habits && w.briskTarget > 0)
    out.push({ k: 'brisk', label: 'Brisk minutes', done: w.brisk, of: w.briskTarget, unit: 'n' });
  return out;
}
const r1 = (v: number): number => Math.round(v * 10) / 10;
function proteinOn(d: string): number | null {
  const m = readDay(d).mfp;
  if (m) return m.p == null ? null : r1(m.p);
  const f = foodTotals(d);
  return f.any ? r1(f.p) : null;
}
export function proteinWeek(d: string, now: string = today()): ProteinWeek {
  const target = cfg().settings.protein;
  let on = 0,
    of = 0;
  const days = Array.from({ length: 7 }, (_, i): ProteinDay => {
    const x = addD(wkStart(d), i),
      state = x < now ? 'past' : x === now ? 'today' : 'future';
    const v = state === 'future' ? null : proteinOn(x),
      ok = v != null && target > 0 && v >= target * PROTEIN_OK;
    if (target > 0 && v != null && (state === 'past' || ok)) of++;
    if (ok) on++;
    return { d: x, v, ok, state };
  });
  return { target, on, of, days };
}
const TARGET: Record<MacKey, 'protein' | 'kcal' | 'carbs' | 'fat' | 'fibre'> = {
  p: 'protein',
  kcal: 'kcal',
  c: 'carbs',
  f: 'fat',
  fi: 'fibre',
};
export function macroRows(d: string): { k: MacKey; label: string; v: number | null; t: number | null; unit: string }[] {
  const m = readDay(d).mfp,
    f = foodTotals(d),
    s = cfg().settings;
  return (['p', 'kcal', 'c', 'f', 'fi'] as const).map((k) => {
    const raw = m ? m[k] : !f.any ? null : k === 'p' ? f.p : k === 'kcal' ? f.kcal : f[k],
      t = s[TARGET[k]];
    return { k, label: MAC[k][0], v: raw == null ? null : r1(raw), t: t > 0 ? t : null, unit: MAC[k][2] };
  });
}

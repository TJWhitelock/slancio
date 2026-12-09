// Everything loaded from the server, this phone's storage, a backup or a setup file passes through here.
// Each field is checked for type, length and range, and anything unexpected is dropped,
// so a damaged or malicious file cannot put code or odd values into the app.
import { isMonthName } from '../limits.ts';
import { iso, pd, uid } from './dates.ts';
import { KINDS, LOOKS, MAX_EXTRA, OFFS, SLOTS, defaultCfg } from './defaults.ts';
import { PROGRAMMES } from './programmes.ts';
import { cleanPrefs } from './prefs.ts';
import {
  NUM_SETTINGS,
  type Look,
  type AnyStored,
  type Block,
  type Habit,
  type Body,
  type Card,
  type Cfg,
  type Day,
  type DocName,
  type Docs,
  type Exercise,
  type Kind,
  type MealLog,
  type Month,
  type MonthName,
  type Off,
  type Pair,
  type SetLog,
  type Slot,
  type Stored,
  type Workout,
} from './types.ts';

type Obj = Record<string, unknown>;
const BAD = new Set(['__proto__', 'constructor', 'prototype']);
const own = (o: object, k: string): boolean => Object.hasOwn(o, k);
const OLD_COLOURS: Record<string, Look> = { plum: 'berry', rust: 'berry', teal: 'sage', indigo: 'ocean' };

/** A study subject: text only, trimmed, at most 40 characters ('' if none). */
const cleanSub = (v: unknown): string => (typeof v === 'string' ? cleanText(v, 40).trim() : '');
export const cleanText = (v: unknown, n = 120): string =>
  (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
    // biome-ignore lint/suspicious/noControlCharactersInRegex: removing control characters is the point of this line
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .slice(0, n);
export const cleanNum = (v: unknown, lo: number, hi: number): number | null => {
  if (typeof v === 'string' && v.trim() !== '') v = Number(v);
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null;
};
export const cleanId = (v: unknown): string | null =>
  typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v) && !BAD.has(v) ? v : null;
export const cleanTime = (v: unknown): string =>
  typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : '';
export const cleanDate = (v: unknown): string | null =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && iso(pd(v)) === v ? v : null;
export const asObject = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
/** The highest goal a counted or timed habit can have, and the most a day can log for one. */
export const MAX_HABIT_GOAL = 10_000;
export const MAX_HABIT_NUM = 100_000;
/** Keys the built-in daily items use on Today, so a habit can't take one. */
const RESERVED_HABIT = new Set(['brisk', 'weigh', 'period']);
export const asList = (v: unknown, n: number): unknown[] => (Array.isArray(v) ? v.slice(0, n) : []);
const cleanKind = (v: unknown): Kind => (typeof v === 'string' && own(KINDS, v) ? (v as Kind) : 'routine');

/** The most each number setting can be: anything larger is not kept. Settings' sheets say so before saving. */
export const SETTING_MAX: Record<(typeof NUM_SETTINGS)[number], number> = {
  kcal: 20000,
  protein: 1000,
  studyMin: 168,
  steps: 200000,
  lifts: 14,
  pilates: 14,
  carbs: 2000,
  fat: 1000,
  fibre: 500,
  brisk: 10080,
};

export function cleanCfg(raw: unknown): Cfg {
  const c = asObject(raw),
    d = defaultCfg(),
    s = asObject(c.settings);
  const st = { ...d.settings };
  for (const k of NUM_SETTINGS) {
    const v = cleanNum(s[k], 0, SETTING_MAX[k]);
    st[k] = v ?? d.settings[k];
  }
  st.start = cleanDate(s.start) ?? d.settings.start;
  st.exam = cleanDate(s.exam) ?? '';
  st.examName = cleanText(s.examName, 60);
  // Plans from before plan length was a choice are 26 weeks.
  const wk = cleanNum(s.weeks, 0, 1000);
  st.weeks = wk == null ? 26 : Math.min(52, Math.max(4, Math.round(wk)));
  st.weighDays = asList(s.weighDays, 7)
    .map((x) => cleanNum(x, 0, 6))
    .filter((x): x is number => x != null)
    .map(Math.round);
  // The old four colours (before palettes) still load, so older plans, backups and profile files keep their look.
  st.look =
    typeof s.look === 'string' && own(LOOKS, s.look)
      ? (s.look as Look)
      : typeof s.accent === 'string' && own(OLD_COLOURS, s.accent)
        ? (OLD_COLOURS[s.accent] as Look)
        : 'berry';
  st.matchPhone = s.matchPhone !== false;
  st.taper = s.taper !== false;
  st.prog = typeof s.prog === 'string' && own(PROGRAMMES, s.prog) ? s.prog : '';
  st.progLen = s.progLen === 30 || s.progLen === 60 ? s.progLen : 45;
  st.progPlace = s.progPlace === 'home' ? 'home' : 'gym';
  st.goal = cleanText(s.goal, 200);
  st.className = cleanText(s.className, 30) || 'Class';
  // Each subject once, whatever its case (the first spelling wins).
  st.subjects = asList(s.subjects, 30)
    .map(cleanSub)
    .filter((x, i, a) => x && a.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i)
    .slice(0, 12);
  st.mealPrefs = cleanPrefs(s.mealPrefs);
  st.show = {};
  const sh = asObject(s.show);
  for (const k of Object.keys(sh).slice(0, 30)) if (cleanId(k)) st.show[k] = sh[k] !== false;
  // Missing or strange: everything on, food as meals, so plans from before this setting are unchanged.
  const tr = asObject(s.track);
  const habitsOn = tr.habits !== false;
  st.track = {
    train: tr.train !== false,
    study: tr.study !== false,
    habits: habitsOn,
    food: tr.food === 'mfp' || tr.food === 'off' ? tr.food : 'meals',
    // Added later: a plan from before keeps what it had (weigh-ins came with the habits; measurements were always on).
    weight: typeof tr.weight === 'boolean' ? tr.weight : habitsOn,
    body: tr.body !== false,
    kcal: tr.kcal !== false,
  };

  const schedule: Record<number, Block[]> = {};
  const sc = asObject(c.schedule);
  for (let i = 0; i < 7; i++) {
    schedule[i] = asList(sc[i], 60).map((x) => {
      const b = asObject(x);
      const r: Block = {
        id: cleanId(b.id) ?? uid(),
        s: cleanTime(b.s),
        e: cleanTime(b.e),
        label: cleanText(b.label, 80) || 'Untitled',
        kind: cleanKind(b.kind),
      };
      const tx = cleanText(b.txt, 20);
      if (tx) r.txt = tx;
      const m = cleanNum(b.m, 0, 1440);
      if (m) r.m = m;
      return r;
    });
  }

  let workouts: Record<string, Workout> = {};
  const w = asObject(c.workouts);
  for (const k of Object.keys(w).slice(0, 12)) {
    if (!cleanId(k) || k === 'none' || k === 'pilates') continue;
    const x = asObject(w[k]);
    workouts[k] = {
      name: cleanText(x.name, 60) || 'Workout',
      lower: x.lower === true,
      mins: cleanNum(x.mins, 0, 600) ?? 0,
      items: asList(x.items, 40).map((y) => {
        const e = asObject(y);
        const lo = Math.round(cleanNum(e.lo, 1, 3600) ?? 8);
        const r: Exercise = {
          id: cleanId(e.id) ?? uid(),
          n: cleanText(e.n, 80) || 'Exercise',
          sets: Math.round(cleanNum(e.sets, 1, 20) ?? 3),
          lo,
          hi: Math.max(lo, Math.round(cleanNum(e.hi, 1, 3600) ?? lo)),
          w: cleanNum(e.w, 0, 2000),
          step: cleanNum(e.step, 0, 200) ?? 0,
        };
        const bl = asList(e.blk, 3)
          .map((q) => cleanNum(q, 1, 3))
          .filter((q): q is number => q != null)
          .map(Math.round);
        if (bl.length) r.blk = bl;
        if (e.u === 'sec') r.u = 'sec';
        if (typeof e.cue === 'string') r.cue = cleanText(e.cue, 240);
        return r;
      }),
    };
  }
  if (!Object.keys(workouts).length) workouts = d.workouts;
  const order = asList(c.order, 12).filter((k): k is string => !!cleanId(k) && own(workouts, k as string));
  for (const k of Object.keys(workouts)) if (!order.includes(k)) order.push(k);

  const ml = asObject(c.meals);
  const meals = {} as Cfg['meals'];
  for (const sl of SLOTS) {
    meals[sl] = asList(ml[sl], 40).map((x) => {
      const m = asObject(x);
      return {
        id: cleanId(m.id) ?? uid(),
        n: cleanText(m.n, 120) || 'Meal',
        kcal: cleanNum(m.kcal, 0, 20000) ?? 0,
        p: cleanNum(m.p, 0, 2000) ?? 0,
      };
    });
  }
  const picks: Cfg['picks'] = {};
  const pk = asObject(c.picks);
  for (let i = 0; i < 7; i++) {
    const q = asObject(pk[i]),
      row: Partial<Record<Slot, string>> = {};
    for (const sl of SLOTS) {
      const v = q[sl] === 'out' ? 'out' : cleanId(q[sl]);
      if (v) row[sl] = v;
    }
    picks[i] = row;
  }
  const habits = asList(c.habits, 12)
    .map((x) => {
      const h = asObject(x);
      const out: Habit = { k: cleanId(h.k) ?? '', label: cleanText(h.label, 60), sub: cleanText(h.sub, 160) };
      // A count or minutes habit keeps a whole-number goal of 1 to 10,000; anything else is a tick.
      if (h.t === 'count' || h.t === 'mins') {
        out.t = h.t;
        out.goal = Math.round(cleanNum(h.goal, 1, MAX_HABIT_GOAL) ?? 1);
      }
      return out;
    })
    // Never one of the built-in daily items' keys; then each key once (the first valid one wins).
    .filter((h) => h.k && h.label && !RESERVED_HABIT.has(h.k))
    .filter((h, i, a) => a.findIndex((x) => x.k === h.k) === i);
  const cp = asObject(c.copy);
  const pair = (a: unknown): Pair[] =>
    asList(a, 12)
      .map((x) => {
        const o = asObject(x);
        return { t: cleanText(o.t, 40), b: cleanText(o.b, 400) };
      })
      .filter((x) => x.b);
  const cards: Card[] = asList(c.cards, 20)
    .map((y) => {
      const x = asObject(y);
      return {
        k: cleanId(x.k) ?? '',
        from: Math.round(cleanNum(x.from, 1, 99) ?? 1),
        to: Math.round(cleanNum(x.to, 1, 99) ?? 99),
        title: cleanText(x.title, 80),
        text: cleanText(x.text, 500),
        list: asList(x.list, 8)
          .map((q) => cleanText(q, 300))
          .filter(Boolean),
        go: x.go === 'progress' || x.go === 'body' ? x.go : '',
      } satisfies Card;
    })
    .filter((x) => x.k && x.title);

  // Version 4: waking up and going to bed are time markers, not ticks. Older plans are changed once; after that a
  // person's own choice for those blocks is kept.
  if (!(Number(c.v) >= 4))
    for (const list of Object.values(schedule))
      for (const b of list)
        if ((b.label === 'Wake up' || b.label === 'Go to bed') && !b.e && b.kind === 'routine') b.kind = 'note';
  // Names of exercises no longer in a workout, for their history: up to 120, short names only.
  const retired: Cfg['retired'] = {},
    rt = asObject(c.retired);
  for (const k of Object.keys(rt).slice(0, 120)) {
    const id = cleanId(k),
      x = asObject(rt[k]),
      n = cleanText(x.n, 80).trim();
    if (id && n) retired[id] = x.u === 'sec' ? { n, u: 'sec' } : { n };
  }
  return {
    v: 4,
    settings: st,
    schedule,
    order,
    workouts,
    meals,
    picks,
    habits,
    flags: { bloods: asObject(c.flags).bloods === true },
    copy: {
      rules: pair(cp.rules),
      guide: pair(cp.guide),
      foodTips: asList(cp.foodTips, 12)
        .map((x) => cleanText(x, 300))
        .filter(Boolean),
      tipsTitle: cleanText(cp.tipsTitle, 40),
      kcalNote: cleanText(cp.kcalNote, 200),
      classNote: cleanText(cp.classNote, 200),
    },
    cards,
    retired,
    // Busy weeks: Mondays only, each once, the latest 60.
    busy: [
      ...new Set(
        asList(c.busy, 200)
          .map(cleanDate)
          .filter((x): x is string => !!x && new Date(`${x}T12:00:00`).getDay() === 1),
      ),
    ]
      .sort()
      .slice(-60),
  };
}

export function cleanBody(raw: unknown): Body {
  const b = asObject(raw),
    n = (v: unknown, hi = 100000) => cleanNum(v, 0, hi);
  const checks: Record<string, string> = {};
  const ck = asObject(b.checks);
  for (const k of Object.keys(ck).slice(0, 100)) {
    const d = cleanDate(ck[k]);
    if (cleanId(k) && d) checks[k] = d;
  }
  return {
    meas: asList(b.meas, 600)
      .map((y) => {
        const x = asObject(y);
        return { d: cleanDate(x.d) ?? '', waist: n(x.waist, 500), hips: n(x.hips, 500) };
      })
      .filter((x) => x.d),
    photos: asList(b.photos, 600)
      .map(cleanDate)
      .filter((x): x is string => !!x),
    bloods: asList(b.bloods, 300)
      .map((y) => {
        const x = asObject(y);
        return { d: cleanDate(x.d) ?? '', f: n(x.f), h: n(x.h), b: n(x.b), v: n(x.v), n: cleanText(x.n, 300) };
      })
      .filter((x) => x.d),
    checks,
  };
}

export function cleanDay(raw: unknown): Day {
  const r = asObject(raw),
    o: Day = {};
  const t = asObject(r.t),
    tk = Object.keys(t).slice(0, 80);
  if (tk.length) {
    o.t = {};
    for (const k of tk) {
      const x = asObject(t[k]);
      if (!cleanId(k)) continue;
      o.t[k] = { m: cleanNum(x.m, 0, 1440) ?? 0, k: cleanKind(x.k), l: cleanText(x.l, 80) };
      const sub = cleanSub(x.sub);
      if (sub) o.t[k].sub = sub;
    }
  }
  const ml = asObject(r.meals);
  for (const sl of SLOTS) {
    if (!own(ml, sl)) continue;
    const m = asObject(ml[sl]);
    const q: MealLog = {
      id: cleanId(m.id) ?? 'own',
      n: cleanText(m.n, 120) || 'Meal',
      kcal: cleanNum(m.kcal, 0, 20000) ?? 0,
      p: cleanNum(m.p, 0, 2000) ?? 0,
      done: m.done === true,
    };
    for (const k of ['c', 'f', 'fi'] as const) {
      const v = cleanNum(m[k], 0, 5000);
      if (v != null) q[k] = v;
    }
    for (const k of ['out', 'own', 'nomac'] as const) if (m[k] === true) q[k] = true;
    (o.meals ??= {})[sl] = q;
  }
  const pk = asObject(r.pick);
  for (const sl of SLOTS) {
    const v = pk[sl] === 'out' ? 'out' : cleanId(pk[sl]);
    if (v) (o.pick ??= {})[sl] = v;
  }
  const ex = asList(r.extra, MAX_EXTRA);
  if (ex.length) {
    o.extra = ex.map((y) => {
      const x = asObject(y);
      const q: NonNullable<Day['extra']>[number] = {
        id: cleanId(x.id) ?? uid(),
        label: cleanText(x.label, 80) || 'Untitled',
        kind: cleanKind(x.kind),
        mins: cleanNum(x.mins, 0, 1440) ?? 0,
        s: cleanTime(x.s),
        e: cleanTime(x.e),
      };
      if (x.done === true) q.done = true;
      const f = cleanDate(x.from);
      if (f) q.from = f;
      const sr = cleanId(x.src);
      if (sr) q.src = sr;
      const sub = cleanSub(x.sub);
      if (sub) q.sub = sub;
      return q;
    });
  }
  const sk = asObject(r.skip),
    skk = Object.keys(sk).slice(0, 80);
  if (skk.length) {
    o.skip = {};
    for (const k of skk) if (cleanId(k)) o.skip[k] = { to: cleanDate(asObject(sk[k]).to) ?? '' };
  }
  if (typeof r.off === 'string' && (OFFS as readonly string[]).includes(r.off)) o.off = r.off as Off;
  if (r.period === true) o.period = true;
  if (r.rv === true) o.rv = true;
  // A running study timer: a start time between 2020 and 2100.
  const run = asObject(r.run),
    at = run.at;
  if (typeof at === 'number' && at >= 1577836800000 && at <= 4102444800000) {
    o.run = { at: Math.round(at) };
    const id = cleanId(run.id),
      sub = cleanSub(run.sub);
    if (id) o.run.id = id;
    if (sub) o.run.sub = sub;
  }
  const w = cleanNum(r.w, 20, 300);
  if (w) o.w = w;
  const br = cleanNum(r.brisk, 0, 1440);
  if (br) o.brisk = Math.round(br);
  const hb = asObject(r.hab),
    hk = Object.keys(hb).slice(0, 30);
  if (hk.length) {
    o.hab = {};
    for (const k of hk) if (cleanId(k) && hb[k] === true) o.hab[k] = true;
  }
  const hn = asObject(r.habn),
    nk = Object.keys(hn).slice(0, 30);
  for (const k of nk) {
    const v = Math.round(cleanNum(hn[k], 0, MAX_HABIT_NUM) ?? 0);
    if (cleanId(k) && v > 0) (o.habn ??= {})[k] = v;
  }
  if (r.gym && typeof r.gym === 'object') {
    const g = asObject(r.gym),
      c = cleanId(g.choice);
    if (c) {
      o.gym = { choice: c };
      if (g.done === true) o.gym.done = true;
      if (g.feel === 'easy' || g.feel === 'right' || g.feel === 'hard') o.gym.feel = g.feel;
      const st = asObject(g.sets),
        ks = Object.keys(st).slice(0, 60);
      if (ks.length) {
        const sets: Record<string, SetLog[]> = {};
        for (const k of ks) {
          if (!cleanId(k)) continue;
          sets[k] = asList(st[k], 20).map((y) => {
            const x = asObject(y),
              q: SetLog = {};
            const ww = cleanNum(x.w, 0, 2000);
            if (ww != null) q.w = ww;
            const rr = cleanNum(x.r, 0, 3600);
            if (rr) q.r = Math.round(rr);
            const pr = cleanNum(x.pr, 0, 3600);
            if (pr != null) q.pr = pr;
            if (x.t === 1) q.t = 1;
            return q;
          });
        }
        o.gym.sets = sets;
      }
    }
  }
  const fd = asList(r.food, 30);
  if (fd.length)
    o.food = fd.map((y) => {
      const x = asObject(y);
      return {
        n: cleanText(x.n, 120) || 'Other food',
        kcal: cleanNum(x.kcal, 0, 20000) ?? 0,
        p: cleanNum(x.p, 0, 2000) ?? 0,
      };
    });
  if (r.mfp && typeof r.mfp === 'object') {
    const m = asObject(r.mfp);
    o.mfp = {
      kcal: cleanNum(m.kcal, 0, 20000),
      p: cleanNum(m.p, 0, 20000),
      c: cleanNum(m.c, 0, 20000),
      f: cleanNum(m.f, 0, 20000),
      fi: cleanNum(m.fi, 0, 20000),
    };
  }
  return o;
}

/** A month of days. Only real dates inside that month are kept, at most 40 of them. */
export function cleanMonth(name: MonthName, input: unknown): Month {
  const src = asObject(input),
    data: Month = {};
  for (const d of Object.keys(src).slice(0, 40))
    if (cleanDate(d) && d.slice(0, 7) === name.slice(2)) data[d] = cleanDay(src[d]);
  return data;
}

const stampOf = (x: unknown): number => cleanNum(asObject(x).t, 0, 1e16) ?? 0;
/** One saved document ({ t, data }), cleaned by the rules for its name. */
export function cleanDoc(name: 'cfg', input: unknown): Stored<Cfg>;
export function cleanDoc(name: 'body', input: unknown): Stored<Body>;
export function cleanDoc(name: MonthName, input: unknown): Stored<Month>;
export function cleanDoc(name: DocName, input: unknown): AnyStored;
export function cleanDoc(name: DocName, input: unknown): AnyStored {
  const t = stampOf(input),
    data = asObject(input).data;
  if (name === 'cfg') return { t, data: cleanCfg(data) };
  if (name === 'body') return { t, data: cleanBody(data) };
  return { t, data: cleanMonth(name, data) };
}

/** A set of documents, from the server, this phone, or a backup file. Unknown names are dropped. */
export function cleanDocs(input: unknown): Docs {
  const raw = asObject(input),
    o: Docs = {};
  if (asObject(raw.cfg).data) o.cfg = cleanDoc('cfg', raw.cfg);
  if (asObject(raw.body).data) o.body = cleanDoc('body', raw.body);
  for (const n of Object.keys(raw).slice(0, 240)) if (isMonthName(n)) o[n] = cleanDoc(n, raw[n]);
  return o;
}

// Combining the plan field by field when two devices changed it (review item 29). The sync keeps the plan as the account
// last had it (the base: app/lib/base.ts); when another device saved first, this phone's plan (mine) and the other
// device's (theirs) are compared with it in groups of fields that go together:
//   - a group changed on one side only takes that side;
//   - a group changed on both sides takes its own rule: lists used as sets are combined (an allergy added on either
//     phone is never lost), lists kept by id are combined item by item (an edit beats a delete), the goals, the coach's
//     notes, the physio's list and saved recipes keep their own merges; any other group keeps this phone's, and is
//     named, so the person can be told.
// Groups are the fields one tap writes together (the coupling audit: a split chosen writes its workouts, their order and
// how many a week; a Recipes switch can set the protein target; a weigh-in day shows the weigh-in row; how food is
// tracked comes with the set-up). Any field not named below is a group of its own, so a field added later is never
// lost. The dated history stays the other device's, with the combined plan recorded as a change from today, so no day
// gone by is judged again (history.ts).
import { loadCoach, mergeCoach } from './coach.ts';
import { clone } from './dates.ts';
import { cleanGoals, defaultGoals, type Goals, mergeGoals } from './goals.ts';
import { stable, withHistory } from './history.ts';
import { cleanPhysio, mergePhysio } from './physio.ts';
import { cleanMarks, mergeMarks } from './recipemarks.ts';
import { MAX_PLANS, studyMirrors, type StudyPlan } from './studyplans.ts';
import type { Block, Cfg, Habit } from './types.ts';
import { cleanCfg } from './validate.ts';
import { MAX_HABITS } from '../limits.ts';

export interface PlanMerge extends Told {
  cfg: Cfg;
  /** The groups changed on both devices where this phone's were kept, in plain words, each once. */
  clashes: Clash[];
}
/** How many habits and study plans were removed here but kept, changed on the other device (an edit beats a delete:
 *  D6), and how many from the other device didn't fit. */
export interface Told {
  revived: { habits: number; plans: number };
  dropped: { habits: number; plans: number };
  /** Gym times changed here and not kept, because the other device moved those workouts to another day. */
  movedHere: number;
  /** Workouts moved to another day here and not kept, because the other device changed the training days. */
  daysLost: number;
  /** Gym times changed here and not kept, because the other device changed the training days. */
  timeDays: number;
}
export interface Clash {
  /** Changed only on the other device, and not kept because it goes with a part kept from this phone ("Your programme
   *  from your other device wasn't kept"); otherwise changed on both. */
  coupled?: true;
  /** "targets", "programme". */
  label: string;
  /** Whether it reads "were" (targets) or "was" (training plan). */
  plural: boolean;
}

/** A group's fields, by path ("settings.kcal"), as one side has them. */
type Val = Record<string, unknown>;
/** How a group was settled: unchanged on both sides, one side's, or combined from both. */
type Side = 'none' | 'mine' | 'theirs' | 'both';
interface Ctx {
  today: string;
  /** How each group already settled was settled, by its label. */
  side: Record<string, Side>;
  /** The groups already settled where both phones changed the same thing and this phone's was kept, by label. */
  clashed: Set<string>;
  /** Which phones' programmes changed the training days (the split's weekdays) from the base. */
  daysChanged: { mine: boolean; theirs: boolean };
  /** The cardio plan was changed on both phones (this phone's is kept, and its programme with it). */
  cardioBoth?: boolean;
  /** The study plans changed on both phones (this phone's kept), by id. */
  studyClash: Set<string>;
  told: Told;
}
/** The groups other groups follow, by label. */
const TRAINING = 'programme';
/** The clashes named first, in this order (the rest in the groups' order). */
const FIRST = ['programme', 'targets', 'Recipes switches', 'diet', 'study plans and exams', 'habits'];
const CARDIO = 'cardio plan';
interface Group {
  label: string;
  plural: boolean;
  paths: readonly string[];
  /** Both devices changed it: the combined fields (with `clash` when part of it kept this phone's), or undefined to
   *  keep this phone's whole group, named. */
  both?: (b: Val, m: Val, t: Val, x: Ctx) => Settled | undefined;
  /** `both` decides whenever either phone changed it: it follows a group settled before it. */
  always?: true;
  /** The words for a clash, when they depend on which of its fields the phones changed differently. */
  name?: (b: Val, m: Val, t: Val) => string;
}

const same = (a: unknown, b: unknown): boolean => stable(a) === stable(b);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/* ---------- lists ---------- */
/**
 * A list kept by id, combined item by item against the base: an item changed on one side takes that side, changed on
 * both keeps this phone's (a clash); added on either side is kept; removed on one side and unchanged on the other is
 * removed, but an edit beats a delete. The order is the side that reordered (else this phone's), and an item added on
 * the other side goes after the one it followed there. Over `cap`, this phone's items come first, then the other
 * device's additions; those that don't fit are left out and reported (`dropped`). `revived`: items removed here and kept
 * because the other device changed them.
 */
export function byId<T>(
  b: readonly T[],
  m: readonly T[],
  t: readonly T[],
  key: (x: T) => string,
  cap = Infinity,
): { list: T[]; clash: boolean; clashed: string[]; revived: string[]; dropped: string[] } {
  const mapOf = (l: readonly T[]) => new Map(l.map((x) => [key(x), x])),
    B = mapOf(b),
    M = mapOf(m),
    T = mapOf(t),
    out = new Map<string, T>(),
    revived: string[] = [],
    dropped: string[] = [],
    clashed: string[] = [];
  let clash = false;
  for (const id of new Set([...M.keys(), ...T.keys()])) {
    const vb = B.get(id),
      vm = M.get(id),
      vt = T.get(id);
    if (vm !== undefined && vt !== undefined) {
      if (same(vm, vb)) out.set(id, vt);
      else if (same(vt, vb) || same(vm, vt)) out.set(id, vm);
      else {
        out.set(id, vm);
        clash = true;
        clashed.push(id);
      }
    } else if (vm !== undefined) {
      // Not on the other device: added here, or removed there (kept only if changed here since).
      if (vb === undefined || !same(vm, vb)) out.set(id, vm);
    } else if (vt !== undefined) {
      if (vb === undefined || !same(vt, vb)) out.set(id, vt);
      if (vb !== undefined && !same(vt, vb)) revived.push(id);
    }
  }
  // The order: the side that moved items about (the items both had, as the base had them), else this phone's.
  const ids = (l: readonly T[]) => l.map(key),
    common = (l: string[]) => l.filter((id) => B.has(id) && M.has(id) && T.has(id)),
    bo = common(ids(b)),
    tMoved = !same(common(ids(t)), bo) && same(common(ids(m)), bo),
    first = tMoved ? ids(t) : ids(m),
    other = tMoved ? ids(m) : ids(t),
    order = first.filter((id) => out.has(id));
  other.forEach((id, i) => {
    if (!out.has(id) || order.includes(id)) return;
    const after = other
      .slice(0, i)
      .reverse()
      .find((x) => order.includes(x));
    order.splice(after === undefined ? 0 : order.indexOf(after) + 1, 0, id);
  });
  let list = order.map((id) => out.get(id) as T);
  if (list.length > cap) {
    // This phone's items first, then the other device's, until there is room.
    const mineFirst = [...list.filter((x) => M.has(key(x))), ...list.filter((x) => !M.has(key(x)))].slice(0, cap),
      keep = new Set(mineFirst.map(key));
    for (const x of list) if (!keep.has(key(x))) dropped.push(key(x));
    list = list.filter((x) => keep.has(key(x)));
  }
  return { list, clash, clashed, revived: revived.filter((id) => !dropped.includes(id)), dropped };
}
/** A list used as a set, combined against the base: anything added on either side is kept, anything removed on one side
 *  is removed (byId with each item its own id). */
export const set3 = <T>(b: readonly T[], m: readonly T[], t: readonly T[], key: (x: T) => string = String): T[] =>
  byId(b, m, t, key).list;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
/** A record kept by key (settings.show, the study extras), combined key by key as byId does. */
function byKey(b: unknown, m: unknown, t: unknown): { v: Record<string, unknown> | undefined; clash: boolean } {
  const pairs = (o: unknown) => Object.entries(isObj(o) ? o : {}).map(([k, v]) => ({ k, v }));
  const r = byId(pairs(b), pairs(m), pairs(t), (x) => x.k);
  return { v: r.list.length ? Object.fromEntries(r.list.map((x) => [x.k, x.v])) : undefined, clash: r.clash };
}

/* ---------- the groups ---------- */
/** Each list in the group combined as a set; an item kept by a key (a route by its name) and changed on both keeps this
 *  phone's, a clash. */
const sets =
  (key?: (x: unknown) => string) =>
  (b: Val, m: Val, t: Val): { v: Val; clash: boolean } => {
    let clash = false;
    const v = Object.fromEntries(
      Object.keys(m).map((p) => {
        const r = byId(list(b[p]), list(m[p]), list(t[p]), key ?? String);
        clash ||= r.clash;
        return [p, r.list.length ? r.list : undefined];
      }),
    );
    return { v, clash };
  };
const lower = (x: unknown): string => String(x).toLowerCase();

/** The study plans by id (an edit beats a delete; up to MAX_PLANS), their paused list as a set, and the extras kept by
 *  plan for plans that are still there, with the old single target and exam kept in step (studyplans.ts). A phone that
 *  hasn't stored the plans yet takes the other device's (its single target is what they were made from). */
function study(b: Val, m: Val, t: Val, x: Ctx): { v: Val; clash?: boolean } | undefined {
  const P = 'settings.studyPlans',
    pm = m[P] as StudyPlan[] | undefined,
    pt = t[P] as StudyPlan[] | undefined;
  if (!pm && pt) return { v: t };
  if (!pm || !pt) return undefined;
  const plans = byId((b[P] as StudyPlan[] | undefined) ?? [], pm, pt, (p) => p.id, MAX_PLANS),
    ids = new Set(plans.list.map((p) => p.id)),
    paused = set3(list(b['settings.pausedPlans']), list(m['settings.pausedPlans']), list(t['settings.pausedPlans']))
      .map(String)
      .filter((id) => ids.has(id));
  let clash = plans.clash;
  x.studyClash = new Set(plans.clashed);
  x.told.revived.plans = plans.revived.length;
  x.told.dropped.plans = plans.dropped.length;
  const v: Val = { [P]: plans.list, 'settings.pausedPlans': paused.length ? paused : undefined };
  for (const k of ['settings.studyMonth', 'settings.topics', 'settings.examPace']) {
    const r = byKey(b[k], m[k], t[k]),
      kept = Object.entries(r.v ?? {}).filter(([id]) => ids.has(id));
    clash ||= r.clash;
    v[k] = kept.length ? Object.fromEntries(kept) : undefined;
  }
  const names = [b, m, t].map((s) => (s['settings.examName'] as string | undefined) ?? ''),
    name = names[1] === names[0] ? names[2] : names[1];
  clash ||= names[1] !== names[0] && names[2] !== names[0] && names[1] !== names[2];
  Object.assign(
    v,
    Object.fromEntries(
      Object.entries(studyMirrors(plans.list, x.today, name, paused)).map(([k, y]) => [`settings.${k}`, y]),
    ),
  );
  return { v, clash };
}

/** The week. Gym blocks are combined one by one, by id, wherever they are in the week: a block keeps one day.
 *  - This phone's programme kept over the other phone's: this phone's gym blocks, all of them.
 *  - Otherwise a block changed on one phone takes that phone's day and time. Changed on both: when the programme's phone
 *    changed the training days and moved this block, its day; when one phone moved it to another day (Move workout ›
 *    Every week) and the other only changed its time, the move; otherwise this phone's (named).
 *  What is lost is said: this phone's move or time ("A gym time you moved here wasn't kept…"), or the other phone's.
 *  Every other block is combined weekday by weekday, by id; when the same study plan was changed on both, the study
 *  blocks set-up placed for it come from this phone. */
const isGym = (y: Block): boolean => y.kind === 'gym';
/** The training days of a plan's split, as text to compare. */
const weekdaysOf = (c: Cfg): string =>
  stable((c.exercise as { split?: { weekdays?: unknown } } | undefined)?.split?.weekdays ?? null);
type Placed = { w: number; y: Block };
function week(b: Val, m: Val, t: Val, x: Ctx): Settled {
  const days = (s: Val) => (s.schedule ?? {}) as Record<number, Block[]>,
    B = days(b),
    M = days(m),
    T = days(t),
    out: Record<number, Block[]> = {},
    trained = x.clashed.has(TRAINING),
    prog = trained || x.side[TRAINING] === 'mine' ? 'mine' : x.side[TRAINING] === 'theirs' ? 'theirs' : null,
    daysBy = prog && x.daysChanged[prog] ? prog : null;
  let clash = false,
    lost = false;
  // Each side's gym blocks by id, with their day; an id on two days of one side is left to the day-by-day merge.
  const gyms = (D: Record<number, Block[]>) => {
    const at = new Map<string, Placed>(),
      twice = new Set<string>();
    for (let w = 0; w < 7; w++)
      for (const y of (D[w] ?? []).filter(isGym)) {
        if (at.has(y.id)) twice.add(y.id);
        at.set(y.id, { w, y });
      }
    return { at, twice };
  };
  const gb = gyms(B),
    gm = gyms(M),
    gt = gyms(T),
    odd = new Set([...gb.twice, ...gm.twice, ...gt.twice]),
    ids = new Set([...gb.at.keys(), ...gm.at.keys(), ...gt.at.keys()].filter((id) => !odd.has(id))),
    eq = (p?: Placed, q?: Placed) => same(p ?? null, q ?? null),
    kept: Placed[] = [];
  for (const id of ids) {
    const pb = gb.at.get(id),
      pm = gm.at.get(id),
      pt = gt.at.get(id);
    let r: Placed | undefined;
    if (trained) {
      r = pm;
      if (!eq(pt, pb) && !eq(pt, pm)) {
        if (eq(pm, pb)) lost = true;
        else clash = true;
      }
    } else if (eq(pm, pb)) {
      r = pt;
      // This phone's programme changed the training days: a workout moved to another day on the other phone stays.
      if (daysBy === 'mine' && pt && pb && pt.w !== pb.w) {
        r = pm;
        lost = true;
      }
    } else if (eq(pt, pb) || eq(pm, pt)) {
      r = pm;
      // The other phone's programme changed the training days: a workout moved to another day here goes back.
      if (daysBy === 'theirs' && pm && pb && pm.w !== pb.w && !eq(pm, pt)) {
        r = pt;
        x.told.daysLost++;
      }
    } else {
      const movedM = !!pm && !!pb && pm.w !== pb.w,
        movedT = !!pt && !!pb && pt.w !== pb.w;
      if (daysBy === 'theirs') {
        // Said by what this phone did: a workout moved to another day, or its time changed (a deletion, as any edit
        // beating a delete, says nothing).
        r = pt;
        if (movedM) x.told.daysLost++;
        else if (pm) x.told.timeDays++;
      } else if (daysBy === 'mine') {
        r = pm;
        lost = true;
      } else if (!pt)
        r = pm; // removed there, changed here: an edit beats a delete
      else if (!pm) r = pt;
      else if (movedT && !movedM) {
        r = pt;
        x.told.movedHere++;
      } else {
        r = pm;
        clash = true;
      }
    }
    if (r) kept.push(r);
  }
  // Everything else, day by day: the gym blocks combined above are left out here.
  const placed = (y: Block) => isGym(y) && ids.has(y.id),
    study = (y: Block) => y.kind === 'study' && y.by === 'setup' && x.studyClash.has(y.p ?? ''),
    byTime = (l: Block[]) => l.sort((p, q) => (p.s < q.s ? -1 : p.s > q.s ? 1 : 0)),
    byKey = (p: Block, q: Block) => (p.id < q.id ? -1 : p.id > q.id ? 1 : 0);
  for (let w = 0; w < 7; w++) {
    const vb = (B[w] ?? []).filter((y) => !placed(y)),
      vm = (M[w] ?? []).filter((y) => !placed(y)),
      vt = (T[w] ?? []).filter((y) => !placed(y));
    let day: Block[];
    if (same(vm, vb)) day = vt;
    else if (same(vt, vb) || same(vm, vt)) day = vm;
    else {
      const r = byId(vb, vm, vt, (y) => y.id);
      clash ||= r.clash;
      day = r.list;
    }
    // A study plan changed on both: its set-up blocks from this phone, on every day.
    if (x.studyClash.size) day = [...day.filter((y) => !study(y)), ...vm.filter(study)];
    // In the order one phone has them, when it has just these; otherwise by time.
    const all = [...day, ...kept.filter((p) => p.w === w).map((p) => p.y)],
      sorted = (l: Block[]) => stable([...l].sort(byKey));
    out[w] = [M[w] ?? [], T[w] ?? []].find((l) => sorted(l) === sorted(all)) ?? byTime(all);
  }
  return { v: { schedule: out }, clash, lost: lost && !clash };
}

/** One part merged by its own rule (goals, the coach's notes, the physio's list, saved recipes), never a clash. */
const own =
  (p: string, merge: (m: unknown, t: unknown, x: Ctx) => unknown) =>
  (_b: Val, m: Val, t: Val, x: Ctx): { v: Val } | undefined => {
    const v = m[p] === undefined ? t[p] : t[p] === undefined ? m[p] : merge(m[p], t[p], x);
    return v === undefined ? undefined : { v: { [p]: v } };
  };

/** A goal as compared between phones: without the day it was set or its card was shown, which change without the
 *  goal changing (Today showing the finished card, or the same goal set on another day). */
const goalOf = (g: unknown): string =>
  stable(JSON.parse(JSON.stringify(g ?? null, (k, v: unknown) => (k === 'set' || k === 'shown' ? undefined : v))));
/** The goals, area by area against the base (a new plan's goals when none were stored): an area changed on one phone
 *  only takes that phone's (so the other phone's goals are never put back over it), changed on both keeps this phone's
 *  (a clash, unless both set the same goal); then mergeGoals keeps the other device's past goals, makes this choice
 *  from today, and keeps the first day either phone showed a finished card (goals.ts). Following training's dates goes
 *  the same way. */
function goals(b: Val, m: Val, t: Val, x: Ctx): { v: Val; clash: boolean } | undefined {
  const gb = cleanGoals(b.goals),
    gm = cleanGoals(m.goals),
    gt = cleanGoals(t.goals);
  if (gm?.v !== 1) return gt === undefined ? undefined : { v: { goals: t.goals }, clash: false };
  if (gt?.v !== 1) return { v: { goals: m.goals }, clash: false };
  const mine = gm as Goals,
    theirs = gt as Goals,
    base = gb?.v === 1 ? (gb as Goals) : defaultGoals(),
    m2 = clone(mine);
  let clash = false;
  for (const k of ['training', 'study', 'follow'] as const) {
    const changed = (g: Goals): boolean => goalOf(g[k]) !== goalOf(base[k]);
    if (!changed(mine) && changed(theirs)) {
      if (theirs[k] === undefined) delete m2[k];
      else (m2 as unknown as Record<string, unknown>)[k] = clone(theirs[k]);
    } else if (changed(mine) && changed(theirs) && goalOf(mine[k]) !== goalOf(theirs[k])) clash = true;
  }
  return { v: { goals: mergeGoals(m2, theirs, x.today) }, clash };
}

/** A group settled by its own rule: `clash` when both phones changed it and this phone's was kept; `lost` when only the
 *  other phone changed it and it wasn't kept, because it goes with a part kept from this phone. */
interface Settled {
  v: Val;
  clash?: boolean;
  lost?: boolean;
}
/** One group's fields settled the usual way: the phone that changed them, or, changed on both, this phone's (a clash). */
function usual(b: Val, m: Val, t: Val): { v: Val; clash?: boolean } {
  if (same(m, b)) return { v: t };
  if (same(t, b) || same(m, t)) return { v: m };
  return { v: m, clash: true };
}
/** The programme: as usual, except that when the cardio plan was changed on both (this phone's is kept), this phone's
 *  programme is kept too, over a change on the other phone: a goal plan started there switches the split and keeps the
 *  old one in its cardio plan (gymdays.ts startGoal), so the two must come from the same phone. */
function programme(b: Val, m: Val, t: Val, x: Ctx): Settled {
  return x.cardioBoth && !same(t, b) && !same(m, t)
    ? { v: m, ...(same(m, b) ? { lost: true } : { clash: true }) }
    : usual(b, m, t);
}
/** The cardio plan goes with the programme when that was changed on both and this phone's was kept: a goal plan's race
 *  and the split it eased travel together. Named when the other phone had changed it. */
function cardio(b: Val, m: Val, t: Val, x: Ctx): Settled {
  if (!x.clashed.has(TRAINING)) return usual(b, m, t);
  const lost = !same(t, b) && !same(t, m);
  return { v: m, ...(lost && !same(m, b) ? { clash: true } : lost ? { lost: true } : {}) };
}
/** The trainer's notes: both phones' combined (coach.ts mergeCoach). When the programme was changed on both and this
 *  phone's kept, a weight accepted only on the other phone since the base goes, so its card can come back. */
function coach(b: Val, m: Val, t: Val, x: Ctx): { v: Val } {
  let v = usual(b, m, t).v.coach;
  if (!same(m, b) && !same(t, b) && !same(m, t)) {
    const cm = loadCoach(m.coach),
      ct = loadCoach(t.coach);
    if (cm && ct) v = mergeCoach(cm, ct);
  }
  const s = v === undefined || !x.clashed.has(TRAINING) ? null : loadCoach(v);
  if (s) {
    const had = new Set([
      ...Object.keys(loadCoach(b.coach)?.next ?? {}),
      ...Object.keys(loadCoach(m.coach)?.next ?? {}),
    ]);
    for (const k of Object.keys(s.next)) if (!had.has(k)) delete s.next[k];
    v = s;
  }
  return { v: { coach: v } };
}

const GROUPS: readonly Group[] = [
  {
    label: 'targets',
    plural: true,
    paths: [
      'settings.kcal',
      'settings.protein',
      'settings.carbs',
      'settings.fat',
      'settings.fibre',
      'settings.calc',
      'settings.worked',
      // A Recipes switch can set the protein target (setFoodSwitch), so they go together.
      'settings.foodPrefs',
    ],
    // Named for what the phones changed from the base: the targets, the Recipes switches (Settings › Nutrition ›
    // Recipes), or both.
    name: (b, m, t) => {
      const moved = (p: string) => !same(m[p], b[p]) || !same(t[p], b[p]),
        sw = moved('settings.foodPrefs'),
        tg = Object.keys(b).some((p) => p !== 'settings.foodPrefs' && moved(p));
      return sw && tg ? 'targets and Recipes switches' : sw ? 'Recipes switches' : 'targets';
    },
  },
  {
    label: 'allergies and foods left out',
    plural: true,
    paths: ['settings.mealPrefs.allergens', 'settings.foodLeaveOut', 'settings.leaveOut'],
    both: sets(),
  },
  { label: 'subjects', plural: true, paths: ['settings.subjects'], both: sets(lower) },
  {
    label: 'busy weeks',
    plural: true,
    paths: ['busy'],
    both: (b, m, t) => ({ v: { busy: set3(list(b.busy), list(m.busy), list(t.busy)).map(String).sort() } }),
  },
  {
    label: 'saved routes',
    plural: true,
    paths: ['settings.routes'],
    both: sets((r) => lower((r as { n?: unknown }).n)),
  },
  // A weigh-in day shows the weigh-in row (setWeighDays).
  { label: 'weigh-ins', plural: true, paths: ['settings.weighDays', 'settings.show.weigh'] },
  {
    label: 'choices in Show on Today',
    plural: true,
    paths: ['settings.show'],
    both: (b, m, t) => {
      const r = byKey(b['settings.show'], m['settings.show'], t['settings.show']);
      return { v: { 'settings.show': r.v ?? {} }, clash: r.clash };
    },
  },
  // The diet, and that the person chose it (setDietChosen, with the diet: Nutrition's set-up card brings it back).
  { label: 'diet', plural: false, paths: ['settings.diet', 'settings.mealPrefs.diet', 'settings.setup.dietChosen'] },
  { label: 'Appearance settings', plural: true, paths: ['settings.look', 'settings.tint', 'settings.matchPhone'] },
  { label: 'name', plural: false, paths: ['settings.name', 'settings.lastName'] },
  { label: 'sex and month of birth', plural: true, paths: ['settings.sex', 'settings.born'] },
  { label: 'plan start and length', plural: true, paths: ['settings.start', 'settings.startedAt', 'settings.weeks'] },
  // An area switched on brings back its set-up, and how food is tracked comes with macros by meal (setTrack, setFood).
  { label: 'choices in What you track', plural: true, paths: ['settings.track', 'settings.setup', 'settings.macroBy'] },
  {
    label: 'study plans and exams',
    plural: true,
    paths: [
      'settings.studyPlans',
      'settings.pausedPlans',
      'settings.studyMonth',
      'settings.topics',
      'settings.examPace',
      'settings.studyMin',
      'settings.exam',
      'settings.examName',
    ],
    both: study,
  },
  {
    label: 'habits',
    plural: true,
    paths: ['habits'],
    both: (b, m, t, x) => {
      const r = byId(
        list(b.habits) as Habit[],
        list(m.habits) as Habit[],
        list(t.habits) as Habit[],
        (h) => h.k,
        MAX_HABITS,
      );
      x.told.revived.habits = r.revived.length;
      x.told.dropped.habits = r.dropped.length;
      return { v: { habits: r.list }, clash: r.clash };
    },
  },
  // A split chosen writes its workouts, their order, how many a week and where (exerciseplan.ts chooseSplit).
  {
    label: TRAINING,
    plural: false,
    paths: [
      'exercise.split',
      'exercise.own',
      'workouts',
      'order',
      'settings.lifts',
      'settings.progPlace',
      'settings.homeKit',
      'settings.homeDbMax',
      'settings.liftAvail',
      'settings.setup.splitPick',
      'trainer',
    ],
    both: programme,
    always: true,
  },
  {
    label: 'exercise names kept',
    plural: true,
    paths: ['retired'],
    both: (b, m, t) => {
      const r = byKey(b.retired, m.retired, t.retired);
      return { v: { retired: r.v ?? {} } };
    },
  },
  // The days you could do cardio travel with the cardio plan (G5), as the days you could lift do with the programme.
  { label: CARDIO, plural: false, paths: ['exercise.cardio', 'settings.cardioAvail'], both: cardio, always: true },
  { label: 'times in Your day', plural: true, paths: ['schedule'], both: week, always: true },
  { label: 'work hours', plural: true, paths: ['settings.work'] },
  { label: 'training and study goals', plural: true, paths: ['goals'], both: goals },
  { label: "trainer's notes", plural: true, paths: ['coach'], both: coach, always: true },
  {
    // Never named: its own merge never keeps one side over the other.
    label: 'physio',
    plural: true,
    paths: ['physio'],
    both: own('physio', (m, t) => {
      const pm = cleanPhysio(m),
        pt = cleanPhysio(t);
      return pm?.v === 1 && pt?.v === 1 ? mergePhysio(pm, pt) : m;
    }),
  },
  {
    label: 'saved recipes',
    plural: true,
    paths: ['recipes'],
    both: own('recipes', (m, t) => {
      const rm = cleanMarks(m),
        rt = cleanMarks(t);
      return rm?.v === 1 && rt?.v === 1 ? mergeMarks(rm, rt) : m;
    }),
  },
];
/** Plain words for a setting that is a group of its own; anything else is "other settings". */
const ALONE: Record<string, [string, boolean]> = {
  'settings.units': ['units', true],
  'settings.goal': ['goal', false],
  'settings.eats': ['eating times', true],
  'settings.brisk': ['activity minutes target', false],
  'settings.pilates': ['classes target', false],
  'settings.className': ['class name', false],
  'settings.taper': ['Ease training before the exam choice', false],
};
/** Never combined: the plan's version, and its history (the other device's, with today's change: withHistory). */
const NOT_MERGED = new Set(['v', 'history']);

/* ---------- reading and writing a group's fields ---------- */
const named = GROUPS.flatMap((g) => g.paths);
/** The fields under a path that another group takes (settings.setup without splitPick and dietChosen). */
const takenUnder = (p: string): string[] =>
  named.filter((q) => q.startsWith(`${p}.`)).map((q) => q.slice(p.length + 1).split('.')[0] ?? '');
function get(c: Record<string, unknown>, p: string): unknown {
  let v: unknown = c;
  for (const k of p.split('.')) v = isObj(v) ? v[k] : undefined;
  if (!isObj(v)) return v;
  const taken = takenUnder(p);
  return taken.length ? Object.fromEntries(Object.entries(v).filter(([k]) => !taken.includes(k))) : v;
}
function put(c: Record<string, unknown>, p: string, v: unknown): void {
  const ks = p.split('.'),
    last = ks.pop() as string;
  let o = c;
  for (const k of ks) {
    if (!isObj(o[k])) o[k] = k === 'exercise' ? { v: 1 } : {};
    o = o[k] as Record<string, unknown>;
  }
  // What other groups take under it stays as it is here.
  const keep = isObj(o[last]) ? Object.entries(o[last]).filter(([k]) => takenUnder(p).includes(k)) : [];
  if (v === undefined && !keep.length) delete o[last];
  else o[last] = keep.length ? { ...(isObj(v) ? v : {}), ...Object.fromEntries(keep) } : clone(v);
}
const read = (c: Cfg, g: Group): Val =>
  Object.fromEntries(g.paths.map((p) => [p, get(c as unknown as Record<string, unknown>, p)]));

/** The groups for these plans: the named ones, then every other setting, part of the plan and part of the exercise
 *  plan, each its own. */
function groupsFor(cs: readonly Cfg[]): Group[] {
  const tops = new Set(named.map((p) => p.split('.')[0])),
    sets = new Set(named.filter((p) => p.startsWith('settings.')).map((p) => p.split('.')[1]));
  const extra: Group[] = [];
  const add = (p: string) => {
    const [label, plural] = ALONE[p] ?? ['other settings', true];
    if (!extra.some((g) => g.paths[0] === p)) extra.push({ label, plural, paths: [p] });
  };
  for (const c of cs) {
    for (const k of Object.keys(c)) if (!NOT_MERGED.has(k) && !tops.has(k)) add(k);
    for (const k of Object.keys(c.settings)) if (!sets.has(k)) add(`settings.${k}`);
    const ex = c.exercise && typeof c.exercise === 'object' ? Object.keys(c.exercise) : [];
    for (const k of ex) if (k !== 'v' && !named.includes(`exercise.${k}`)) add(`exercise.${k}`);
  }
  return [...GROUPS, ...extra];
}

/**
 * This phone's plan (`mine`) and the other device's newer one (`theirs`) combined against the plan both started from
 * (`base`), group by group (above). Every plan is cleaned first, so anything from anywhere gives a sound plan. The
 * result keeps the other device's dated history, with the combined plan recorded as a change from `today`.
 */
export function mergePlan3(base: unknown, mine: unknown, theirs: unknown, today: string): PlanMerge {
  const [b, m, t] = [base, mine, theirs].map((c) => cleanCfg(c)) as [Cfg, Cfg, Cfg];
  const out = clone(t) as unknown as Record<string, unknown>;
  delete out.history;
  const x: Ctx = {
      today,
      side: {},
      clashed: new Set(),
      studyClash: new Set(),
      daysChanged: { mine: weekdaysOf(m) !== weekdaysOf(b), theirs: weekdaysOf(t) !== weekdaysOf(b) },
      told: {
        revived: { habits: 0, plans: 0 },
        dropped: { habits: 0, plans: 0 },
        movedHere: 0,
        daysLost: 0,
        timeDays: 0,
      },
    },
    clashes: Clash[] = [];
  const all = groupsFor([b, m, t]),
    cardioGroup = all.find((g) => g.label === CARDIO);
  if (cardioGroup) {
    const [cb, cm, ct] = [b, m, t].map((c) => read(c, cardioGroup));
    x.cardioBoth = !same(cm, cb) && !same(ct, cb) && !same(cm, ct);
  }
  /** A group kept from this phone over the other's change, named: changed on both, or `coupled` (only the other phone
   *  changed it; it goes with a part kept from this phone). Groups that follow it read `x.clashed`. */
  const name = (g: Group, vb: Val, vm: Val, vt: Val, coupled: boolean): void => {
    if (x.clashed.has(g.label)) return;
    clashes.push({
      label: g.name?.(vb, vm, vt) ?? g.label,
      plural: g.plural,
      ...(coupled ? { coupled: true as const } : {}),
    });
    x.clashed.add(g.label);
  };
  for (const g of all) {
    const vb = read(b, g),
      vm = read(m, g),
      vt = read(t, g);
    let v = vt,
      side: Side = same(vt, vb) ? 'none' : 'theirs';
    if (g.always && g.both && !(side === 'none' && same(vm, vb))) {
      const r = g.both(vb, vm, vt, x);
      if (r) {
        v = r.v;
        side = same(v, vt) && !same(vt, vb) ? 'theirs' : same(v, vm) ? 'mine' : 'both';
        if (r.clash || r.lost) name(g, vb, vm, vt, !r.clash);
      }
    } else if (same(vm, vb)) {
      /* theirs */
    } else if (same(vt, vb) || same(vm, vt)) {
      v = vm;
      side = 'mine';
    } else {
      const r = g.both?.(vb, vm, vt, x);
      v = r?.v ?? vm;
      side = r ? 'both' : 'mine';
      if (!r || r.clash || r.lost) name(g, vb, vm, vt, !!r && !r.clash);
    }
    x.side[g.label] = side;
    if (side === 'mine' || side === 'both') for (const p of g.paths) put(out, p, v[p]);
  }
  const merged = cleanCfg(out);
  // Exercise names kept only for exercises no longer in a workout (as Pick a programme keeps them).
  for (const w of Object.values(merged.workouts)) for (const e of w.items) delete merged.retired[e.id];
  // The most important first, so a long list never hides them in "other settings".
  const rank = (c: Clash): number => {
    const i = FIRST.findIndex((f) => c.label.startsWith(f));
    return i < 0 ? FIRST.length : i;
  };
  clashes.sort((p, q) => rank(p) - rank(q));
  return { cfg: withHistory(t, merged, today), clashes, ...x.told };
}

/** The groups that differ between two plans, by label: what one change touches (the coupling test). */
export function changedGroups(a: unknown, b: unknown): string[] {
  const [x, y] = [a, b].map((c) => cleanCfg(c)) as [Cfg, Cfg];
  return groupsFor([x, y])
    .filter((g) => !same(read(x, g), read(y, g)))
    .map((g) => g.label);
}

/** What the person is told: that the plans were combined; which of this phone's were kept where both changed; a habit
 *  or study plan removed here and kept because the other device changed it (D6); and the other device's new ones that
 *  didn't fit. */
export function mergeWords(clashes: readonly Clash[], told?: Told): string {
  const out = ['Combined with changes from your other device.'];
  /** "targets", "targets and diet", "programme, targets and other settings" (never more than three), and its verb. */
  const named = (cs: readonly Clash[]): { list: string; plural: boolean } => {
    const labels = cs.map((c) => c.label),
      shown = labels.length > 3 ? [...new Set([...labels.slice(0, 2), 'other settings'])] : labels;
    return {
      list: shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : (shown[0] ?? ''),
      plural: shown.length > 1 || (cs[0]?.plural ?? true),
    };
  };
  const both = clashes.filter((c) => !c.coupled),
    coupled = clashes.filter((c) => c.coupled);
  if (both.length) {
    const { list, plural } = named(both);
    out.push(`Your ${list} ${plural ? 'were' : 'was'} changed on both; this phone's ${plural ? 'were' : 'was'} kept.`);
  }
  if (coupled.length) {
    const { list, plural } = named(coupled);
    out.push(`Your ${list} from your other device ${plural ? "weren't" : "wasn't"} kept.`);
  }
  const movedHere = told?.movedHere ?? 0;
  if (movedHere === 1)
    out.push("A gym time you moved here wasn't kept: your other device moved that workout to another day.");
  else if (movedHere > 1)
    out.push("Gym times you moved here weren't kept: your other device moved those workouts to another day.");
  const timeDays = told?.timeDays ?? 0;
  if (timeDays === 1) out.push("A gym time you moved here wasn't kept: your other device changed the training days.");
  else if (timeDays > 1)
    out.push("Gym times you moved here weren't kept: your other device changed the training days.");
  const daysLost = told?.daysLost ?? 0;
  if (daysLost === 1)
    out.push("A workout you moved to another day here wasn't kept: your other device changed the training days.");
  else if (daysLost > 1)
    out.push("Workouts you moved to another day here weren't kept: your other device changed the training days.");
  const removed = (n: number, one: string, many: string): void => {
    if (n === 1) out.push(`${one} you removed was kept because it was changed on your other device.`);
    else if (n > 1) out.push(`${many} you removed were kept because they were changed on your other device.`);
  };
  removed(told?.revived.habits ?? 0, 'A habit', 'Habits');
  removed(told?.revived.plans ?? 0, 'A study plan', 'Study plans');
  const noRoom = (n: number, what: string, room: number): void => {
    if (n)
      out.push(
        `${n > 1 ? `${what}s` : `A ${what.toLowerCase()}`} from your other device didn't fit: there's room for ${room}.`,
      );
  };
  noRoom(told?.dropped.habits ?? 0, 'Habit', MAX_HABITS);
  noRoom(told?.dropped.plans ?? 0, 'Study plan', MAX_PLANS);
  return out.join(' ');
}

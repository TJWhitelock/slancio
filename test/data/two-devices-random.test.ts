// Phase K sync, property-tested (K-int r2): random histories on two devices (goal changes, the move to goals, the
// coach's accepts, undos and "Not now"s, days passing) with merges both ways at random. After every merge: the days
// gone by read exactly as on the other device's copy; for each lighter week and weight, the merge holds what the
// latest change known to either device left (so nothing accepted is lost and nothing undone comes back); the coach's
// merge is the same whichever device is "mine"; and both devices end with the same coach's store. Junk never throws.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  type CoachStore,
  emptyStore,
  loadCoach,
  mergeCoach,
  seedLighter,
  stable,
  stamp,
} from '../../src/shared/model/coach.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import * as G from '../../src/shared/model/goals.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON } from '../fixtures.ts';

const D = (n: number): string => addD(MON, n);
const SEED = 20261210;
/** Mondays the coach's lighter-week card can be accepted for: clear of the old plan's own lighter week (week 4), which
 *  the move to goals seeds without a stamp. */
const MONDAYS = [D(35), D(42), D(49)];
const LIFTS = ['squat', 'bench'];
const WEIGHTS = [60, 62.5, 65];
const CARDS = ['stall:squat', 'lighter', 'swap:bench'];

type Op =
  | { t: 'day'; n: number }
  | { t: 'move'; dev: number }
  | { t: 'goal'; dev: number; kind: number; area: number; a: number; b: number }
  | { t: 'lighter'; dev: number; m: number }
  | { t: 'weight'; dev: number; id: number; w: number }
  | { t: 'undo'; dev: number }
  | { t: 'notNow'; dev: number; card: number; sig: number }
  | { t: 'merge'; dev: number };
const dev = fc.integer({ min: 0, max: 1 });
const op: fc.Arbitrary<Op> = fc.oneof(
  fc.record({ t: fc.constant('day' as const), n: fc.integer({ min: 1, max: 3 }) }),
  fc.record({ t: fc.constant('move' as const), dev }),
  fc.record({
    t: fc.constant('goal' as const),
    dev,
    kind: fc.integer({ min: 0, max: 7 }),
    area: fc.integer({ min: 0, max: 1 }),
    a: fc.integer({ min: -14, max: 14 }),
    b: fc.integer({ min: 1, max: 12 }),
  }),
  fc.record({ t: fc.constant('lighter' as const), dev, m: fc.integer({ min: 0, max: MONDAYS.length - 1 }) }),
  fc.record({
    t: fc.constant('weight' as const),
    dev,
    id: fc.integer({ min: 0, max: LIFTS.length - 1 }),
    w: fc.integer({ min: 0, max: WEIGHTS.length - 1 }),
  }),
  fc.record({ t: fc.constant('undo' as const), dev }),
  fc.record({
    t: fc.constant('notNow' as const),
    dev,
    card: fc.integer({ min: 0, max: CARDS.length - 1 }),
    sig: fc.integer({ min: 0, max: 2 }),
  }),
  fc.record({ t: fc.constant('merge' as const), dev }),
);

/** A coach's Accept or Undo, as the device knew it: what it left for one lighter week or weight, and the changes to the
 *  same thing the device knew of when it was made. */
interface Event {
  key: string;
  value: string;
  knew: Set<number>;
}
interface Device {
  cfg: Cfg;
  /** The coach's changes this device knows of (its own and those merged in). */
  knows: Set<number>;
  /** The last Accept's Undo, while nothing else has changed the store. */
  undo: { before: CoachStore; after: string; key: string } | null;
}
/** An 8-week plan from MON, from before goals. */
function base(): Cfg {
  const c = defaultCfg();
  c.settings.start = MON;
  c.settings.weeks = 8;
  c.settings.exam = D(60);
  return c;
}
const storeOf = (c: Cfg): CoachStore => loadCoach(c.coach) ?? emptyStore();
const heldAs = (s: CoachStore, key: string): string => {
  const [kind, x = ''] = key.split('|');
  if (kind === 'lighter') return s.lighter.includes(x) ? 'held' : 'none';
  return stable(s.next[x] ?? 'none');
};
/** The move to goals, as the app makes it (changes/goals.ts migrateGoals): once, with the coach seeded. */
function move(c: Cfg, today: string): void {
  if (c.goals !== undefined) return;
  const g = G.fromLegacy(c, today);
  c.goals = G.saveGoals(g);
  if (c.coach !== undefined) c.coach = seedLighter(storeOf(c), g);
}
function goalChange(c: Cfg, o: Extract<Op, { t: 'goal' }>, today: string): void {
  move(c, today);
  const g = c.goals as G.Goals,
    area = o.area ? 'study' : 'training',
    start = addD(today, o.a);
  const r = [
    () => G.setDated(g, area, { start, end: addD(start, o.b * 7 - 1) }, today),
    () => G.setDated(g, area, { start, end: addD(start, o.b * 7 - 1), phases: 'none' }, today),
    () => G.setOngoing(g, area, today),
    () => G.setDated(g, area, undefined, today),
    () => G.finishWith(g, area, o.b % 2 ? 'again' : 'ongoing', today),
    () => G.keepEndDate(g, today),
    () => G.noThanks(g),
    () => (o.b % 2 ? G.markNoteShown(g, today) : G.markShown(g, area, today)),
  ][o.kind]?.();
  if (r?.ok) c.goals = G.saveGoals(r.goals);
}
/** What the days before `today` show: training's phase, study's label and the logbook's phase name. */
function past(g: G.Goals, today: string): string[] {
  const out: string[] = [];
  for (let d = D(-7); d < today; d = addD(d, 1))
    out.push(
      `${d} ${stable(G.trainingPhase(g, d))} ${G.areaLabel(g, 'study', d)} ${G.areaLabel(g, 'training', d)} ${G.logPhaseName(g, d)}`,
    );
  return out;
}

function run(ops: Op[], firstMove: [boolean, boolean]): void {
  let day = 7;
  const today = (): string => D(day);
  const events: Event[] = [];
  const devs: Device[] = [0, 1].map((i) => {
    const c = base();
    if (i === 1) c.coach = emptyStore();
    if (firstMove[i]) move(c, today());
    return { cfg: c, knows: new Set<number>(), undo: null };
  });
  /** Stores a coach change on a device, as the app does (stamped), and records it. */
  const coachChange = (x: Device, key: string, f: (s: CoachStore) => void): void => {
    const before = storeOf(x.cfg),
      next = structuredClone(before);
    f(next);
    if (heldAs(next, key) === heldAs(before, key)) return;
    const after = stamp(before, next, today());
    x.cfg.coach = after;
    events.push({ key, value: heldAs(after, key), knew: new Set([...x.knows].filter((e) => events[e]?.key === key)) });
    x.knows.add(events.length - 1);
    x.undo = { before, after: stable(after), key };
  };
  /** Each lighter week's or weight's value in `s` is what one of the latest changes to it known to `knows` left. */
  const holdsLatest = (s: CoachStore, knows: Set<number>): void => {
    for (const key of new Set(events.map((e) => e.key))) {
      const mine = [...knows].filter((e) => events[e]?.key === key);
      if (!mine.length) continue;
      const latest = mine.filter((e) => !mine.some((o) => o !== e && events[o]?.knew.has(e)));
      expect(latest.map((e) => events[e]?.value)).toContain(heldAs(s, key));
    }
  };
  const merge = (x: Device, y: Device): void => {
    // The coach's merge is the same whichever device is "mine".
    const cx = loadCoach(x.cfg.coach),
      cy = loadCoach(y.cfg.coach);
    if (cx && cy) expect(stable(mergeCoach(cx, cy))).toBe(stable(mergeCoach(cy, cx)));
    const out = mergePlan(x.cfg, y.cfg, today());
    // The days gone by read as on the other device's copy, when it has goals stored.
    if (y.cfg.goals !== undefined)
      expect(past(out.goals as G.Goals, today())).toEqual(past(y.cfg.goals as G.Goals, today()));
    x.cfg = out;
    for (const e of y.knows) x.knows.add(e);
    holdsLatest(storeOf(x.cfg), x.knows);
    // A merge that changed the store leaves the Undo nothing to put back (as undoKey does in the app).
    if (x.undo && x.undo.after !== stable(storeOf(x.cfg))) x.undo = null;
  };
  for (const o of ops) {
    if (o.t === 'day') {
      day += o.n;
      continue;
    }
    const x = devs[o.dev] as Device,
      y = devs[1 - o.dev] as Device;
    if (o.t === 'move') move(x.cfg, today());
    else if (o.t === 'goal') goalChange(x.cfg, o, today());
    else if (o.t === 'lighter') {
      const m = MONDAYS[o.m] as string;
      coachChange(x, `lighter|${m}`, (s) => {
        if (!s.lighter.includes(m)) s.lighter = [...s.lighter, m].sort();
      });
    } else if (o.t === 'weight') {
      const id = LIFTS[o.id] as string;
      coachChange(x, `next|${id}`, (s) => {
        s.next[id] = { w: WEIGHTS[o.w] as number, on: today() };
      });
    } else if (o.t === 'undo') {
      const u = x.undo,
        now = storeOf(x.cfg);
      if (!u || stable(now) !== u.after) continue;
      const back = stamp(now, structuredClone(u.before), today());
      x.cfg.coach = back;
      events.push({
        key: u.key,
        value: heldAs(back, u.key),
        knew: new Set([...x.knows].filter((e) => events[e]?.key === u.key)),
      });
      x.knows.add(events.length - 1);
      x.undo = null;
    } else if (o.t === 'notNow') {
      const s = storeOf(x.cfg);
      s.dismissed[CARDS[o.card] as string] = `${D(o.sig)}:x`;
      x.cfg.coach = s;
      x.undo = null;
    } else merge(x, y);
  }
  // Both ways at the end: both devices hold the same coach's store, with the latest of every change.
  const [a, b] = devs as [Device, Device];
  merge(a, b);
  merge(b, a);
  expect(stable(storeOf(a.cfg))).toBe(stable(storeOf(b.cfg)));
}

describe('two devices, random histories, merged both ways (K-int r2)', () => {
  it('the past is the other device’s, nothing accepted is lost, nothing undone comes back, order never matters', () => {
    fc.assert(
      fc.property(fc.array(op, { minLength: 1, maxLength: 60 }), fc.tuple(fc.boolean(), fc.boolean()), (ops, m) =>
        run(ops, m),
      ),
      { numRuns: 400, seed: SEED },
    );
    // 400 histories of up to 60 steps, merged both ways: about 1s of work, which a busy machine stretched past the 5s
    // default. Long interleavings on two devices are what find a merge that loses or brings back a change, and the
    // seed already makes the runs the same each time, so they stay; a full minute is allowed.
  }, 60_000);
  it('junk goals and coach stores on either side never throw', () => {
    const junk = fc.oneof(
      fc.anything(),
      fc.record({ v: fc.constant(1), at: fc.anything(), lighter: fc.anything(), next: fc.anything() }),
      fc.record({ v: fc.constant(1), training: fc.anything(), migrated: fc.anything(), legacy: fc.anything() }),
    );
    fc.assert(
      fc.property(junk, junk, junk, junk, (g1, c1, g2, c2) => {
        const a = base(),
          b = base();
        Object.assign(a, { goals: g1, coach: c1 });
        Object.assign(b, { goals: g2, coach: c2 });
        mergePlan(a, b, D(20));
        mergePlan(b, a, D(20));
        mergeCoach(loadCoach(c1) ?? emptyStore(), loadCoach(c2) ?? emptyStore());
      }),
      { numRuns: 400, seed: SEED },
    );
  });
});

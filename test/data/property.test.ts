// Adopted from review rounds 1 and 2 (lens B). Property test, with pairs of changes combined into one Undo and the
// Undo guard checked both ways: random fixtures and random changes; apply, then undo, then deep-equal; inputs never mutated.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { allDocs, cfg, readDay } from '../../src/app/lib/docs.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { SLOTS } from '../../src/shared/model/defaults.ts';
import { cleanDay } from '../../src/shared/model/validate.ts';
import type { Cfg, Day, Slot } from '../../src/shared/model/types.ts';
import { applyPatch, combine, type Done, patchDays, stateKey } from '../../src/app/lib/planchange.ts';
import { addWorkoutDay, copyWeekday, moveWorkout, setWeekday, setWeeklyTarget } from '../../src/app/lib/weekplan.ts';
import { ideaFor, loadIdeaPrefs, logAte, logIdea, pinFavourite, saveIdeaPrefs } from '../../src/app/lib/mealweek.ts';
import { MON, useDocs } from '../fixtures.ts';

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}
const DATES = Array.from({ length: 21 }, (_, i) => addD(MON, i));
/** The day plan changes are made on (they apply from it). */
const TODAY = addD(MON, 8);
const norm = (d: Day | undefined): Day => (d && Object.keys(d).length ? d : {});
function commit(r: { cfg: Cfg; days: Record<string, Day | null> }): void {
  const docs = allDocs();
  docs.cfg = { t: 1, data: structuredClone(r.cfg) };
  for (const [d, v] of Object.entries(r.days)) {
    const m = (docs[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} });
    if (v) m.data[d] = structuredClone(v);
    else delete m.data[d];
  }
}
const date = fc.constantFrom(...DATES);
const slot = fc.constantFrom<Slot>(...SLOTS);
const gymIds = ['g', 'wed-gym', 'fri-gym', 'sat-gym', 'sun-gym'];
const dayArb: fc.Arbitrary<Day> = fc.record(
  {
    off: fc.constantFrom('Holiday' as const),
    skip: fc.dictionary(fc.constantFrom(...gymIds, 's'), fc.record({ to: fc.constantFrom('', ...DATES) })),
    extra: fc.uniqueArray(
      fc.record({
        id: fc.constantFrom('x1', 'x2', 'x3'),
        label: fc.constantFrom('Swim', 'Gym session'),
        kind: fc.constantFrom('gym' as const, 'study' as const),
        mins: fc.constant(30),
        s: fc.constant('07:00'),
        e: fc.constant('07:30'),
      }),
      { maxLength: 2, selector: (x) => x.id },
    ),
    gym: fc.record({ choice: fc.constantFrom('upper', 'none'), done: fc.boolean() }),
    pick: fc.dictionary(slot, fc.constantFrom('b1', 'l2', 'd3', 'out', 'gone')),
    meals: fc.dictionary(
      slot,
      fc.record({
        id: fc.constantFrom('b1', 'own'),
        n: fc.constant('X'),
        kcal: fc.nat(500),
        p: fc.nat(50),
        done: fc.boolean(),
        own: fc.boolean(),
      }),
    ),
    hab: fc.constant({ steps: true }),
  },
  { requiredKeys: [] },
);
const opArb = fc.oneof(
  fc.record({
    k: fc.constant('copy'),
    from: fc.integer({ min: 0, max: 6 }),
    to: fc.array(fc.integer({ min: 0, max: 6 }), { maxLength: 4 }),
  }),
  fc.record({ k: fc.constant('set'), w: fc.integer({ min: 0, max: 6 }), src: fc.integer({ min: 0, max: 6 }) }),
  fc.record({
    k: fc.constant('add'),
    w: fc.integer({ min: 0, max: 6 }),
    wk: fc.constantFrom('upper', 'lowerA', 'pilates'),
  }),
  fc.record({
    k: fc.constant('target'),
    key: fc.constantFrom('lifts' as const, 'pilates' as const),
    n: fc.integer({ min: 0, max: 14 }),
  }),
  fc.record({
    k: fc.constant('move'),
    from: date,
    to: date,
    today: date,
    id: fc.constantFrom(...gymIds, 'x1', 'x2', 'x3'),
    mode: fc.constantFrom('week' as const, 'every' as const),
    swap: fc.boolean(),
    at: fc.option(fc.constantFrom({ s: '23:00', e: '00:30' }, { s: '06:00', e: '07:00' }, { s: '09:00', e: '' })),
    now: fc.option(fc.constantFrom('00:00', '12:00', '23:59')),
  }),
  fc.record({ k: fc.constant('idea'), d: date, s: slot, n: fc.nat(3) }),
  fc.record({
    k: fc.constant('pin'),
    s: slot,
    v: fc.constantFrom('b1', 'l2', 'd3', 'out', 'lib-lentil-soup'),
    days: fc.uniqueArray(fc.integer({ min: 0, max: 6 }), { minLength: 1, maxLength: 3 }),
  }),
  fc.record({ k: fc.constant('ate'), d: date, s: fc.option(slot), keep: fc.boolean(), p: fc.option(fc.nat(100)) }),
);

describe('r2 reviewer property: apply then undo restores exactly', () => {
  it('holds for random fixtures and changes', () => {
    let applied = 0,
      combos = 0,
      keyChecks = 0;
    fc.assert(
      fc.property(
        fc.array(fc.tuple(date, dayArb), { maxLength: 8 }),
        fc.array(fc.tuple(opArb, fc.option(opArb)), { minLength: 1, maxLength: 4 }),
        (dayList, ops) => {
          useDocs(Object.fromEntries(dayList.map(([d, v]) => [d, cleanDay(v)])));
          for (const [op1, op2] of ops) {
            const before = deepFreeze(structuredClone(cfg()));
            const beforeDays = Object.fromEntries(DATES.map((d) => [d, norm(structuredClone(readDay(d)))]));
            const dayOf = (d: string): Day => deepFreeze(structuredClone(readDay(d)));
            const run = (op: typeof op1, c: Cfg, dayOf: (d: string) => Day): ({ ok: true } & Done) | { ok: false } => {
              switch (op.k) {
                case 'copy':
                  return copyWeekday(c, op.from, op.to, { today: TODAY, dayOf });
                case 'set':
                  return setWeekday(c, op.w, c.schedule[op.src] ?? [], { today: TODAY, dayOf });
                case 'add':
                  return addWorkoutDay(
                    c,
                    { weekday: op.w, s: '06:00', ...(op.wk ? { workout: op.wk } : {}) },
                    { today: TODAY, dayOf },
                  );
                case 'target':
                  return setWeeklyTarget(c, op.key, op.n, { today: TODAY });
                case 'move':
                  return moveWorkout(c, dayOf, {
                    from: op.from,
                    to: op.to,
                    today: op.today,
                    id: op.id,
                    mode: op.mode,
                    swap: op.swap,
                    ...(op.at ? { at: op.at } : {}),
                    ...(op.now ? { now: op.now } : {}),
                  });
                case 'idea': {
                  const prefs = loadIdeaPrefs(c).prefs,
                    idea = ideaFor(c, prefs, op.d, op.s, op.n);
                  return idea ? logIdea(c, dayOf, op.d, op.s, idea) : { ok: false };
                }
                case 'pin':
                  return saveIdeaPrefs(
                    c,
                    pinFavourite(loadIdeaPrefs(c).prefs, { slot: op.s, id: op.v, days: op.days }),
                  );
                default:
                  return logAte(c, dayOf, op.d, { n: 'Soup', p: op.p, slot: op.s ?? undefined, keep: op.keep });
              }
            };
            let r = run(op1, before, dayOf);
            if (r.ok && op2) {
              const first = r;
              const over = (d: string): Day =>
                deepFreeze(structuredClone(d in first.days ? (first.days[d] ?? {}) : readDay(d)));
              const second = run(op2, deepFreeze(structuredClone(first.cfg)), over);
              if (second.ok) {
                r = combine(first, second);
                combos++;
              }
            }
            if (!r.ok) continue;
            applied++;
            // Days written are a subset of the undo's days, and match touches.
            expect(Object.keys(r.days).sort()).toEqual(r.touches.days);
            for (const d of Object.keys(r.days)) expect(r.undo.days ?? {}).toHaveProperty([d]);
            // No duplicate block ids within any weekday; no duplicate extra ids within any day.
            for (let w = 0; w < 7; w++) {
              const ids = (r.cfg.schedule[w] ?? []).map((b) => b.id);
              expect(new Set(ids).size).toBe(ids.length);
            }
            for (const v of Object.values(r.days)) {
              const ids = (v?.extra ?? []).map((x) => x.id);
              expect(new Set(ids).size).toBe(ids.length);
            }
            commit(r);
            const k = stateKey(cfg(), readDay, r.undo);
            // no false refusal: an untouched day changing keeps the key
            const free = DATES.find((d) => !(d in (r.undo.days ?? {})) && !(r.undo.guard ?? []).includes(d));
            if (free) {
              const docs = allDocs();
              const m = (docs[`m-${free.slice(0, 7)}`] ??= { t: 1, data: {} });
              const keep = m.data[free];
              m.data[free] = { ...(keep ?? {}), rv: true };
              expect(stateKey(cfg(), readDay, r.undo)).toBe(k);
              if (keep) m.data[free] = keep;
              else delete m.data[free];
              keyChecks++;
            }
            // no false pass: a touched day changing changes the key
            const hit = Object.keys(r.undo.days ?? {})[0];
            if (hit) {
              const docs = allDocs();
              const m = (docs[`m-${hit.slice(0, 7)}`] ??= { t: 1, data: {} });
              const keep = m.data[hit];
              m.data[hit] = { ...(keep ?? {}), brisk: 7 };
              expect(stateKey(cfg(), readDay, r.undo)).not.toBe(k);
              if (keep) m.data[hit] = keep;
              else delete m.data[hit];
            }
            const mid = structuredClone(cfg());
            commit({ cfg: applyPatch(cfg(), r.undo), days: patchDays(r.undo) });
            expect(cfg()).toEqual(before);
            for (const d of DATES) expect(norm(readDay(d))).toEqual(beforeDays[d]);
            // re-apply so the next op runs on changed state
            commit({ cfg: mid, days: r.days });
          }
        },
      ),
      { numRuns: 3000, seed: Number(process.env.SEED ?? 42) },
    );
    // Enough changes, combined pairs and guard checks went through for the property to mean something.
    expect(applied).toBeGreaterThan(1000);
    expect(combos).toBeGreaterThan(100);
    expect(keyChecks).toBeGreaterThan(1000);
    // An explicit, generous limit: about 9 seconds on a laptop, and CI's shared machines run two to three times
    // slower with other random tests alongside (it timed out at 20 seconds once, on 12 Dec 2026).
  }, 120_000);
});

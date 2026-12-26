// "My physio's exercises" kept in its own part of the plan (owner, 21 Dec; ranked list item 8): the plan's `physio`
// and each day's ticks (`px`) survive cleaning, a change of split, "Suggest a week" (the cardio plan), a second phone
// and an older copy of the app (format 25: an app before it drops what it doesn't know, so it is carried). Never in a
// profile file; a profile loaded over a plan keeps the person's own list. Made-up data only.
import { describe, expect, it } from 'vitest';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import {
  carryForward,
  FMT,
  needsStored,
  unknownTo,
  FMT_WORKOUT,
  FMT_STUDY2,
  FMT_PLANBY,
} from '../../src/shared/model/carry.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { chooseSplit, clearSplit, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import { PX_GONE, PX_MAX, type PhysioStore } from '../../src/shared/model/physio.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { cleanCfg, cleanDay } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

// biome-ignore lint/suspicious/noExplicitAny: a saved plan's JSON, read loosely
type Loose = Record<string, any>;
const STORE: PhysioStore = {
  v: 1,
  items: [
    { id: 'p1', n: 'Single-leg stand', sets: 3, u: 'sec', hold: 30, side: true, often: { day: 2 }, note: 'Eyes open.' },
    { id: 'p2', n: 'Calf raise', lib: 'calf', sets: 3, u: 'reps', reps: 15, often: 'gym' },
  ],
};
const withPhysio = (): Cfg => {
  const c = cleanCfg(defaultCfg());
  c.settings.start = MON;
  c.physio = structuredClone(STORE);
  return cleanCfg(c);
};
const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};

describe('cleaning keeps it', () => {
  it('the plan’s list, and a day’s ticks', () => {
    expect(withPhysio().physio).toEqual(STORE);
    expect(cleanCfg({ ...defaultCfg(), physio: 'junk' })).not.toHaveProperty('physio');
    expect(cleanDay({ px: { p1: 2 } })).toEqual({ px: { p1: 2 } });
    expect(cleanDay({ px: { p1: 0 } })).toEqual({});
  });
});

describe('format 25', () => {
  it('a format 24 save can’t know the list or the ticks', () => {
    expect(FMT).toBe(FMT_PLANBY);
    expect(unknownTo('cfg', 24)).toEqual([
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // Format 26 is Meal preferences', 27 the stretch step's (yoga batch C), 28 race plans 6a's and 29 6b's, after this one: a
    // format 25 save knows the list, not the food switches, the stretch step's size and tick answer or the goal parts.
    expect(unknownTo('cfg', 25)).toEqual([
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // A month's format 30 key (a day's swap to a Team or Racket sport exercise) comes after the ticks.
    expect(unknownTo('m-2026-12', 24)).toEqual([
      'px',
      'gym.swap.sport',
      'meals.more',
      'cardio.work',
      'gym.lite',
      'gym.eff',
      'study.more',
    ]);
    expect(unknownTo('m-2026-12', 25)).toEqual([
      'gym.swap.sport',
      'meals.more',
      'cardio.work',
      'gym.lite',
      'gym.eff',
      'study.more',
    ]);
    expect(needsStored('cfg', 24)).toBe(true);
    expect(needsStored('m-2026-12', 30)).toBe(true);
    expect(needsStored('m-2026-12', 31)).toBe(true);
    expect(needsStored('m-2026-12', 32)).toBe(true);
    expect(needsStored('m-2026-12', FMT_WORKOUT)).toBe(true);
    expect(needsStored('m-2026-12', FMT_STUDY2)).toBe(false);
  });
  it('an older app’s save keeps the stored list; a save from this version is taken as it is', () => {
    const s = withPhysio() as unknown as Loose,
      older = structuredClone(s);
    delete older.physio;
    expect(cleanCfg(older)).not.toHaveProperty('physio');
    expect((cleanCfg(carryForward('cfg', older, s, unknownTo('cfg', 24))) as Cfg).physio).toEqual(STORE);
    // Removed on this version (the last entry taken off): it stays off.
    const now = { ...structuredClone(s), physio: { v: 1, items: [] } };
    expect((cleanCfg(carryForward('cfg', now, s, unknownTo('cfg', FMT))) as Cfg).physio).toEqual({ v: 1, items: [] });
    // A format 25 save (the physio list's own release) is taken as it is for the list, removals included.
    expect((cleanCfg(carryForward('cfg', now, s, unknownTo('cfg', 25))) as Cfg).physio).toEqual({ v: 1, items: [] });
  });
  it('a day saved by an older app keeps its ticks', () => {
    const stored = { '2026-12-20': { px: { p1: 2 }, hab: { read: true } } },
      older = { '2026-12-20': { hab: { read: true }, brisk: 20 } };
    expect(carryForward('m-2026-12', older, stored, unknownTo('m-2026-12', 24))).toEqual({
      '2026-12-20': { hab: { read: true }, brisk: 20, px: { p1: 2 } },
    });
    expect(carryForward('m-2026-12', older, stored, unknownTo('m-2026-12', FMT))).toEqual(older);
  });
});

describe('a change of split or of the cardio plan never touches it', () => {
  it('choosing a split, clearing it, and a suggested cardio week', () => {
    let c = ok(chooseSplit(withPhysio(), { id: 'fb3' }, MON));
    expect(c.physio).toEqual(STORE);
    c = ok(saveCardio(c, { ...defaultCardio(MON), perWeek: 3 }, MON));
    expect(c.physio).toEqual(STORE);
    c = ok(clearSplit(c, MON));
    expect(c.physio).toEqual(STORE);
  });
});

describe('two phones', () => {
  // Review (21 Dec): the other phone's list was taken only when this one had none, so entries added there were lost.
  // Now each entry is merged on its own: both phones' entries are kept, the one changed last wins where both have it,
  // and a removal (kept with its time in `gone`) isn't undone by the other phone's older copy.
  const item = (id: string, at: number, n = `Exercise ${id}`) =>
    ({ id, n, sets: 3, u: 'reps', reps: 10, often: { day: 1 }, at }) as PhysioStore['items'][number];
  const plan = (physio: unknown): Cfg => ({ ...withPhysio(), physio: physio as PhysioStore });
  const merged = (mine: unknown, theirs: unknown) => mergePlan(plan(mine), plan(theirs), MON).physio;
  it('a phone that never had a list takes the other one’s', () => {
    const theirs = withPhysio(),
      mine = cleanCfg(defaultCfg());
    expect(mergePlan(mine, theirs, MON).physio).toEqual(STORE);
  });
  it('entries added on either phone are all kept: this phone’s first, then the other’s new ones', () => {
    expect(
      merged({ v: 1, items: [item('a', 100), item('b', 200)] }, { v: 1, items: [item('c', 150), item('a', 100)] }),
    ).toEqual({ v: 1, items: [item('a', 100), item('b', 200), item('c', 150)] });
  });
  it('an entry on both: the one changed last wins, whichever phone it is on', () => {
    const mine = { v: 1, items: [item('a', 100, 'Old name'), item('b', 300, 'Mine, newer')] },
      theirs = { v: 1, items: [item('a', 200, 'New name'), item('b', 250, 'Theirs, older')] };
    expect(merged(mine, theirs)).toEqual({
      v: 1,
      items: [item('a', 200, 'New name'), item('b', 300, 'Mine, newer')],
    });
  });
  it('removed on one phone: the other phone’s older copy doesn’t bring it back, either way round', () => {
    const removed = { v: 1, items: [item('b', 100)], gone: { a: 500 } },
      older = { v: 1, items: [item('a', 400), item('b', 100)] };
    expect(merged(removed, older)).toEqual(removed);
    expect(merged(older, removed)).toEqual(removed);
  });
  it('the last entry removed stays removed', () => {
    expect(merged({ v: 1, items: [], gone: { a: 500 } }, { v: 1, items: [item('a', 400)] })).toEqual({
      v: 1,
      items: [],
      gone: { a: 500 },
    });
  });
  it('changed after it was removed elsewhere (Undo on the other phone): it stays, and the removal goes', () => {
    expect(merged({ v: 1, items: [], gone: { a: 500 } }, { v: 1, items: [item('a', 600)] })).toEqual({
      v: 1,
      items: [item('a', 600)],
    });
  });
  it('both phones’ removals are kept, the later time for each', () => {
    expect(
      merged({ v: 1, items: [], gone: { a: 500, b: 100 } }, { v: 1, items: [], gone: { b: 300, c: 200 } }),
    ).toEqual({ v: 1, items: [], gone: { a: 500, b: 300, c: 200 } });
  });
  it('an entry kept before edit times (none given) loses to any change', () => {
    const plain = { ...item('a', 1) } as Record<string, unknown>;
    delete plain.at;
    expect(merged({ v: 1, items: [plain] }, { v: 1, items: [item('a', 5, 'Changed')] })).toEqual({
      v: 1,
      items: [item('a', 5, 'Changed')],
    });
  });
  it('never more than PX_MAX entries or PX_GONE removals, this phone’s first and the latest removals', () => {
    const mine = { v: 1, items: Array.from({ length: 15 }, (_, i) => item(`m${i}`, 10)) },
      theirs = {
        v: 1,
        items: Array.from({ length: 15 }, (_, i) => item(`t${i}`, 10)),
        gone: Object.fromEntries(Array.from({ length: PX_GONE + 5 }, (_, i) => [`g${i}`, 1000 + i])),
      };
    const out = merged(mine, theirs) as PhysioStore;
    expect(out.items).toHaveLength(PX_MAX);
    expect(out.items.slice(0, 15)).toEqual(mine.items);
    expect(Object.keys(out.gone ?? {})).toHaveLength(PX_GONE);
    expect(out.gone).not.toHaveProperty('g0');
    expect(out.gone).toHaveProperty(`g${PX_GONE + 4}`);
  });
  it('another version on the other phone is kept as it is; on this phone only, this phone’s stays', () => {
    const v2 = { v: 2, items: [{ x: 1 }] };
    expect(merged(STORE, v2)).toEqual(v2);
    expect(merged(v2, STORE)).toEqual(v2);
  });
  it('the merged list is as cleaning keeps it', () => {
    const out = merged({ v: 1, items: [item('a', 100)], gone: { b: 9 } }, { v: 1, items: [item('c', 50)] });
    expect(cleanCfg(plan(out)).physio).toEqual(out);
  });
});

describe('cleaning keeps the edit times and removals', () => {
  it('an entry’s edit time and the removals, checked; junk goes', () => {
    const c = cleanCfg({
      ...withPhysio(),
      physio: {
        v: 1,
        items: [
          { ...STORE.items[0], at: 1766300000000 },
          { ...STORE.items[1], at: 'soon' },
        ],
        gone: {
          ...JSON.parse('{"__proto__": 4, "constructor": 4}'),
          q1: 1766300000000,
          'bad id!': 5,
          q2: -1,
          q3: 'x',
          q4: Number.NaN,
        },
      },
    } as unknown as Cfg);
    expect(c.physio?.items.map((x) => x.at)).toEqual([1766300000000, undefined]);
    expect(c.physio?.items[1]).not.toHaveProperty('at');
    expect(c.physio?.gone).toEqual({ q1: 1766300000000 });
    expect(cleanCfg({ ...withPhysio(), physio: { v: 1, items: [], gone: 'x' } } as unknown as Cfg).physio).toEqual({
      v: 1,
      items: [],
    });
  });
  it('at most PX_GONE removals, the latest kept', () => {
    const gone = Object.fromEntries(Array.from({ length: PX_GONE + 3 }, (_, i) => [`g${i}`, 1000 + i]));
    const out = cleanCfg({ ...withPhysio(), physio: { v: 1, items: [], gone } } as unknown as Cfg).physio;
    expect(Object.keys(out?.gone ?? {})).toHaveLength(PX_GONE);
    expect(out?.gone).not.toHaveProperty('g2');
    expect(out?.gone).toHaveProperty('g3');
  });
});

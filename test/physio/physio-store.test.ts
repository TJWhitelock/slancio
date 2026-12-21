// "My physio's exercises" kept in its own part of the plan (owner, 21 Dec; ranked list item 8): the plan's `physio`
// and each day's ticks (`px`) survive cleaning, a change of split, "Suggest a week" (the cardio plan), a second phone
// and an older copy of the app (format 25: an app before it drops what it doesn't know, so it is carried). Never in a
// profile file; a profile loaded over a plan keeps the person's own list. Made-up data only.
import { describe, expect, it } from 'vitest';
import { profileText, restoreFrom } from '../../src/app/lib/changes/files.ts';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import { carryForward, FMT, needsStored, unknownTo } from '../../src/shared/model/carry.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { chooseSplit, clearSplit, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import type { PhysioStore } from '../../src/shared/model/physio.ts';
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
    expect(FMT).toBe(25);
    expect(unknownTo('cfg', 24)).toEqual(['physio']);
    expect(unknownTo('cfg', 25)).toEqual([]);
    expect(unknownTo('m-2026-12', 24)).toEqual(['px']);
    expect(needsStored('cfg', 24)).toBe(true);
    expect(needsStored('m-2026-12', 25)).toBe(false);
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
  it('a phone that never had a list takes the other one’s', () => {
    const theirs = withPhysio(),
      mine = cleanCfg(defaultCfg());
    expect(mergePlan(mine, theirs, MON).physio).toEqual(STORE);
  });
  it('this phone’s list stays when it has one (the plan is kept whole from this phone)', () => {
    const theirs = withPhysio(),
      mine = { ...withPhysio(), physio: { v: 1 as const, items: [] } };
    expect(mergePlan(mine, theirs, MON).physio).toEqual({ v: 1, items: [] });
  });
  it('another version on the other phone is kept as it is', () => {
    const theirs = { ...withPhysio(), physio: { v: 2, items: [{ x: 1 }] } as unknown as PhysioStore };
    expect(mergePlan(withPhysio(), theirs, MON).physio).toEqual({ v: 2, items: [{ x: 1 }] });
  });
});

describe('profile files', () => {
  it('never carry the list', () => {
    useDocs();
    putPlan(withPhysio());
    const file = JSON.parse(profileText(MON)) as { docs: { cfg: { data: Loose } } };
    expect(file.docs.cfg.data).not.toHaveProperty('physio');
    expect(cfg().physio).toEqual(STORE);
  });
  it('one loaded over a plan keeps the person’s own list, never the file’s', () => {
    useDocs();
    putPlan(withPhysio());
    const file = JSON.parse(profileText(MON)) as { docs: { cfg: { data: Loose } } };
    file.docs.cfg.data.physio = {
      v: 1,
      items: [{ id: 'q9', n: 'Someone else’s', sets: 1, u: 'reps', reps: 5, often: 'gym' }],
    };
    expect(restoreFrom(JSON.stringify(file), MON)).toEqual({ ok: true, kind: 'setup' });
    expect(cfg().physio).toEqual(STORE);
  });
  it('a file loaded with no list of one’s own brings none', () => {
    useDocs();
    const file = JSON.parse(profileText(MON)) as { docs: { cfg: { data: Loose } } };
    file.docs.cfg.data.physio = STORE;
    expect(restoreFrom(JSON.stringify(file), MON)).toEqual({ ok: true, kind: 'setup' });
    expect(cfg()).not.toHaveProperty('physio');
  });
});

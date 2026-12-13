// Phase J integration: what the app keeps for the Logbook and the Advent calendar (cfg.rewards, cleaned by validate.ts,
// which the Worker shares), how two devices' copies are combined (every banked week, opened door and kept stamp
// survives), the app's store actions, the festive accent and the Logbook's phase names. Made-up data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appSource } from '../../src/app/lib/logsource.ts';
import { _setDocsForTest, cfg, getDoc } from '../../src/app/lib/docs.ts';
import { goals } from '../../src/app/lib/coaching.ts';
import {
  _dropHeldForTest,
  adventStamps,
  bankWeeks,
  festiveUnlocked,
  openAdventDoor,
  openedDoors,
  savedWeeks,
  seasonalOn,
} from '../../src/app/lib/rewards.ts';
import { _setConfirmedForTest } from '../../src/app/lib/sync.ts';
import { profileText, restoreFrom } from '../../src/app/lib/changes/files.ts';
import { LOG_NO_PHASE, logPhaseName } from '../../src/shared/model/goals.ts';
import { cleanRewards, mergeRewards, type Rewards } from '../../src/shared/model/rewards.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import { LOOKS, appearanceOf, lookFor } from '../../src/shared/model/defaults.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const DEC10 = '2026-12-10';
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${DEC10}T12:00:00Z`));
});
afterEach(() => {
  vi.useRealTimers();
  _setConfirmedForTest(false);
  _dropHeldForTest();
});

const withRewards = (r: unknown): Cfg => {
  const c = defaultCfg() as Omit<Cfg, 'rewards'> & { rewards?: unknown };
  c.rewards = r;
  return c as Cfg;
};

describe('cfg.rewards is cleaned where the plan is cleaned (validate.ts, shared with the Worker)', () => {
  it('keeps good weeks as Mondays, opened doors 1 to 25 and kept ids, and drops junk', () => {
    const out = cleanCfg(
      JSON.parse(
        JSON.stringify(
          withRewards({
            weeks: { v: 1, weeks: ['2026-11-18', '2026-11-16', 'nope', '1999-01-04', '2090-01-01', 7] },
            advent: { v: 1, year: 2026, doors: [3, 1, 3, 0, 26, 2.5, '4', 25] },
            kept: ['festive', 'advent-2026-robin', 'advent-2026-robin', 'Bad Id!', 42, 'x'.repeat(80)],
            junk: { a: 1 },
          }),
        ),
      ),
    );
    expect(out.rewards).toEqual({
      weeks: { v: 1, weeks: ['2026-11-16'] },
      advent: { v: 1, year: 2026, doors: [1, 3, 25] },
      kept: ['advent-2026-robin', 'festive'],
    });
  });
  it('drops a year that cannot be real and anything that is not an object', () => {
    expect(cleanRewards({ advent: { v: 1, year: 1900, doors: [1] } })).toBeUndefined();
    expect(cleanRewards({ advent: { v: 1, year: 2026.5, doors: [1] } })).toBeUndefined();
    expect(cleanRewards('x')).toBeUndefined();
    expect(cleanRewards([1, 2])).toBeUndefined();
    expect(cleanCfg(JSON.parse(JSON.stringify(withRewards(null)))).rewards).toBeUndefined();
  });
  it('reads the bare list of weeks kept before the versioned shape', () => {
    expect(cleanRewards({ weeks: ['2026-11-17'] })).toEqual({ weeks: { v: 1, weeks: ['2026-11-16'] } });
  });
  it('keeps a newer version untouched (never downgraded), within a size limit', () => {
    const newer = { v: 2, whatever: [1, 2, 3] };
    expect(cleanRewards({ weeks: newer, advent: newer })).toEqual({ weeks: newer, advent: newer });
    expect(cleanRewards({ weeks: { v: 2, big: 'x'.repeat(100_000) } })).toBeUndefined();
  });
  it('a plan from before Phase J has no rewards and loads as it was', () => {
    expect(cleanCfg(JSON.parse(JSON.stringify(defaultCfg()))).rewards).toBeUndefined();
  });
});

describe('two devices: nothing banked, opened or kept is ever lost', () => {
  const a: Rewards = {
    weeks: { v: 1, weeks: ['2026-11-16'] },
    advent: { v: 1, year: 2026, doors: [1, 2] },
    kept: ['advent-2026-robin'],
  };
  const b: Rewards = {
    weeks: { v: 1, weeks: ['2026-11-23'] },
    advent: { v: 1, year: 2026, doors: [2, 5] },
    kept: ['festive'],
  };
  it('combines weeks, this year’s doors and kept ids', () => {
    expect(mergeRewards(a, b)).toEqual({
      weeks: { v: 1, weeks: ['2026-11-16', '2026-11-23'] },
      advent: { v: 1, year: 2026, doors: [1, 2, 5] },
      kept: ['advent-2026-robin', 'festive'],
    });
  });
  it('takes the later December’s doors when the years differ', () => {
    const old: Rewards = { advent: { v: 1, year: 2025, doors: [1, 24] } };
    expect(mergeRewards(old, a).advent).toEqual(a.advent);
    expect(mergeRewards(a, old).advent).toEqual(a.advent);
  });
  it('keeps either side’s part when the other has none, and a newer version over an older one on either side', () => {
    expect(mergeRewards({}, a)).toEqual(a);
    expect(mergeRewards(a, undefined)).toEqual(a);
    const newer = { weeks: { v: 2 } } as unknown as Rewards;
    expect(mergeRewards(newer, a).weeks).toEqual({ v: 2 });
    // J-int r1b #3: this phone's older shape never replaces another device's newer one (it was kept before).
    expect(mergeRewards(a, newer).weeks).toEqual({ v: 2 });
  });
  it('mergePlan (this phone’s plan kept over a newer one) combines the rewards', () => {
    const mine = withRewards(a),
      theirs = withRewards(b);
    const out = mergePlan(mine, theirs, DEC10) as Cfg & { rewards?: Rewards };
    expect(out.rewards?.advent).toEqual({ v: 1, year: 2026, doors: [1, 2, 5] });
    expect(out.rewards?.weeks).toEqual({ v: 1, weeks: ['2026-11-16', '2026-11-23'] });
    expect(out.rewards?.kept).toEqual(['advent-2026-robin', 'festive']);
    // An older copy without rewards takes the other device's.
    expect((mergePlan(defaultCfg(), theirs, DEC10) as Cfg & { rewards?: Rewards }).rewards).toEqual(b);
  });
});

describe('the store: opening doors, banking weeks', () => {
  const at = new Date(`${DEC10}T12:00:00Z`);
  it('opens a door whose date has come, saves the plan, and never a future door', () => {
    useDocs();
    _setConfirmedForTest(true);
    const t0 = getDoc('cfg')?.t ?? 0;
    expect(openedDoors(at)).toEqual([]);
    expect(openAdventDoor(at, 3)).toBe(true);
    expect(openAdventDoor(at, 10)).toBe(true);
    expect(openAdventDoor(at, 11)).toBe(false);
    expect(openedDoors(at)).toEqual([3, 10]);
    expect(getDoc('cfg')?.t ?? 0).toBeGreaterThan(t0);
    // The saved shape is what validate.ts keeps.
    expect(cleanCfg(JSON.parse(JSON.stringify(cfg()))).rewards?.advent).toEqual({ v: 1, year: 2026, doors: [3, 10] });
  });
  it('a door opened again changes nothing', () => {
    useDocs();
    _setConfirmedForTest(true);
    openAdventDoor(at, 3);
    const t = getDoc('cfg')?.t;
    expect(openAdventDoor(at, 3)).toBe(true);
    expect(getDoc('cfg')?.t).toBe(t);
  });
  it('last December’s doors never show as opened, and a newer saved version is never written over', () => {
    useDocs({}, (c) => {
      (c as Cfg & { rewards?: unknown }).rewards = { advent: { v: 1, year: 2025, doors: [1, 2, 3] } };
    });
    expect(openedDoors(at)).toEqual([]);
    useDocs({}, (c) => {
      (c as Omit<Cfg, 'rewards'> & { rewards?: unknown }).rewards = { advent: { v: 2, other: true } };
    });
    expect(openedDoors(at)).toBeNull();
    expect(openAdventDoor(at, 3)).toBe(false);
    expect((cfg() as Cfg & { rewards?: unknown }).rewards).toEqual({ advent: { v: 2, other: true } });
  });
  it('door stamps and the festive accent are kept for good, even after the next December starts', () => {
    useDocs();
    _setConfirmedForTest(true);
    // 2026's doors: door 1 is a stamp, door 24 the accent, door 25 Christmas Day.
    vi.setSystemTime(new Date('2026-12-26T12:00:00Z'));
    const late = new Date('2026-12-26T12:00:00Z');
    expect(festiveUnlocked()).toBe(false);
    openAdventDoor(late, 1);
    openAdventDoor(late, 24);
    openAdventDoor(late, 25);
    expect(festiveUnlocked()).toBe(true);
    const kept = adventStamps().map((s) => s.id);
    expect(kept).toContain('advent-2026-25');
    expect(kept.some((id) => /^advent-2026-[a-z]+$/.test(id))).toBe(true);
    // The next December: door 1 again. Last year's stamps and the accent stay.
    const next = new Date('2027-12-01T12:00:00Z');
    vi.setSystemTime(next);
    openAdventDoor(next, 1);
    expect(openedDoors(next)).toEqual([1]);
    expect(festiveUnlocked()).toBe(true);
    const after = adventStamps().map((s) => s.id);
    for (const id of kept) expect(after).toContain(id);
    expect(after.some((id) => id.startsWith('advent-2027-'))).toBe(true);
    // Each stamp is dated by its door, oldest first.
    expect(adventStamps().find((s) => s.id === 'advent-2026-25')?.d).toBe('2026-12-25');
  });
  it('banks good weeks only once the account is confirmed, and only when the list grows', () => {
    useDocs();
    const t0 = getDoc('cfg')?.t;
    bankWeeks(['2026-11-16']);
    expect(savedWeeks()).toEqual([]);
    expect(getDoc('cfg')?.t).toBe(t0);
    _setConfirmedForTest(true);
    bankWeeks(['2026-11-16']);
    expect(savedWeeks()).toEqual(['2026-11-16']);
    const t1 = getDoc('cfg')?.t;
    bankWeeks(['2026-11-16']);
    expect(getDoc('cfg')?.t).toBe(t1);
    // A list that lost a week (a tick taken off) never lowers what is banked.
    bankWeeks([]);
    expect(savedWeeks()).toEqual(['2026-11-16']);
    bankWeeks(['2026-11-16', '2026-11-23']);
    expect(savedWeeks()).toEqual(['2026-11-16', '2026-11-23']);
  });
  it('never saves over a newer version of the saved weeks', () => {
    useDocs({}, (c) => {
      (c as Cfg & { rewards?: unknown }).rewards = { weeks: { v: 9 } };
    });
    _setConfirmedForTest(true);
    expect(savedWeeks()).toBeNull();
    bankWeeks(['2026-11-16']);
    expect((cfg() as Cfg & { rewards?: unknown }).rewards).toEqual({ weeks: { v: 9 } });
  });
  it('Seasonal fun is on unless switched off', () => {
    useDocs();
    expect(seasonalOn()).toBe(true);
    cfg().settings.show.seasonal = false;
    expect(seasonalOn()).toBe(false);
  });
});

describe('setup files are plans, not anyone’s rewards', () => {
  it('a profile carries no rewards, and loading one keeps this account’s', () => {
    useDocs();
    _setConfirmedForTest(true);
    const at = new Date(`${DEC10}T12:00:00Z`);
    openAdventDoor(at, 1);
    const mine = structuredClone(cfg().rewards);
    expect(mine?.advent).toBeTruthy();
    const txt = profileText(DEC10);
    expect(txt).not.toContain('rewards');
    // Someone else's file with rewards in it: they are dropped, and this account's stay.
    const other = JSON.parse(txt) as { docs: { cfg: { data: Cfg } } };
    other.docs.cfg.data.rewards = { advent: { v: 1, year: 2026, doors: [1, 2, 3, 4, 5] }, kept: ['festive'] };
    expect(restoreFrom(JSON.stringify(other), DEC10).ok).toBe(true);
    expect(cfg().rewards).toEqual(mine);
    // A new account (no plan yet) starts with none of the file's.
    _setDocsForTest({});
    expect(restoreFrom(JSON.stringify(other), DEC10).ok).toBe(true);
    expect(cfg().rewards).toBeUndefined();
  });
});

describe('the festive accent (door 24)', () => {
  it('is a light and a dark palette, partners of each other', () => {
    expect(LOOKS.festive.dark).toBe(false);
    expect(LOOKS.festiveDark.dark).toBe(true);
    expect(LOOKS.festive.partner).toBe('festiveDark');
    expect(LOOKS.festiveDark.partner).toBe('festive');
  });
  it('is stored in the same two fields as the other accents', () => {
    expect(lookFor('light', 'festive')).toEqual({ look: 'festive', matchPhone: false });
    expect(lookFor('dark', 'festive')).toEqual({ look: 'festiveDark', matchPhone: false });
    expect(lookFor('auto', 'festive')).toEqual({ look: 'festive', matchPhone: true });
    expect(appearanceOf('festiveDark', false)).toEqual({ theme: 'dark', accent: 'festive' });
    const c = defaultCfg();
    c.settings.look = 'festiveDark';
    expect(cleanCfg(JSON.parse(JSON.stringify(c))).settings.look).toBe('festiveDark');
  });
});

describe('the Logbook reads the app’s own rules', () => {
  it('names phases by the goals (logPhaseName), so an ongoing plan never gets a "fresh page" for a new block', () => {
    useDocs({}, (c) => {
      c.goals = { v: 1, training: { kind: 'ongoing' }, study: { kind: 'ongoing' }, eating: { kind: 'ongoing' } };
    });
    const t = addD(MON, 21),
      src = appSource(t);
    for (let d = MON; d <= t; d = addD(d, 1)) {
      expect(src.phaseName(d)).toBe(logPhaseName(goals(t), d));
      expect(src.phaseName(d)).toBe(LOG_NO_PHASE);
    }
  });
});

// Phase J review fixes (J-int r1b), at unit level: the rewards are saved apart from the rest of the plan, so another
// device's plan is never replaced by banking a week or opening a door (#2); doors opened before the account is
// confirmed show at once and are saved once it is (#2); and two devices' rewards combine to the same thing whichever
// device asks, a newer version of a part winning whole, with anything stored badly made safe first (#3, fuzzed).
// Sync with a fake server is in sync.test.ts; the Logbook's past figures in logbook.test.ts and past-figures.test.ts.
// Also the smaller fixes: the door's own address (r1a #1), Today's row after Christmas (owner's decision), what opened
// doors are called (r1a #12), You's good-weeks line before the first good week (r1a #11, now on the You tab), festive colours told apart (r1b
// #5) and setup files without the festive accent (r1b #8). The browser side is in e2e/advent.spec.ts.
// Made-up data only.
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { profileText, restoreFrom } from '../../src/app/lib/changes/files.ts';
import { _setDocsForTest, cfg, getDoc } from '../../src/app/lib/docs.ts';
import { hashOf, parseHash, setUi, ui } from '../../src/app/lib/ui.ts';
import { LOOKS } from '../../src/shared/model/defaults.ts';
import { emit } from '../../src/app/lib/events.ts';
import { dirtyDays, isPending, noteChange, resetJournal } from '../../src/app/lib/journal.ts';
import {
  _dropHeldForTest,
  bankWeeks,
  festiveUnlocked,
  kept,
  openAdventDoor,
  openedDoors,
} from '../../src/app/lib/rewards.ts';
import { _setConfirmedForTest } from '../../src/app/lib/sync.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { mergeDoc, REWARDS_PART, WHOLE } from '../../src/shared/model/merge.ts';
import { cleanRewards, mergeRewards, type Rewards } from '../../src/shared/model/rewards.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

const DEC10 = new Date('2026-12-10T12:00:00Z');
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(DEC10);
  resetJournal();
});
afterEach(() => {
  vi.useRealTimers();
  _setConfirmedForTest(false);
  _dropHeldForTest();
  resetJournal();
});

const planWith = (goal: string, rewards?: Rewards): Cfg => {
  const c = defaultCfg();
  c.settings.goal = goal;
  if (rewards) c.rewards = rewards;
  return c;
};

describe('the rewards are saved apart from the plan (J-int r1b #2)', () => {
  it('a rewards save marks only the rewards; any other change to the plan still marks the whole of it', () => {
    noteChange('cfg', REWARDS_PART);
    expect(dirtyDays('cfg')).toEqual([REWARDS_PART]);
    noteChange('cfg', REWARDS_PART);
    expect(dirtyDays('cfg')).toEqual([REWARDS_PART]);
    noteChange('cfg');
    expect(dirtyDays('cfg')).toEqual([WHOLE]);
    noteChange('cfg', REWARDS_PART);
    expect(dirtyDays('cfg')).toEqual([WHOLE]);
    // Only the plan has a rewards part: anything else named for it is a change to the whole document.
    resetJournal();
    noteChange('cfg', '2026-12-10');
    expect(dirtyDays('cfg')).toEqual([WHOLE]);
    noteChange('body', REWARDS_PART);
    expect(dirtyDays('body')).toEqual([WHOLE]);
  });
  it('merging: only the rewards changed here takes the other device’s plan, with both devices’ rewards', () => {
    const mine = planWith('old plan on this phone', { weeks: { v: 1, weeks: ['2026-11-16'] } }),
      theirs = planWith('edited on the other device', {
        weeks: { v: 1, weeks: ['2026-11-23'] },
        advent: { v: 1, year: 2026, doors: [2] },
      });
    const m = mergeDoc('cfg', mine, theirs, [REWARDS_PART]);
    expect(m.how).toBe('days');
    const out = m.data as Cfg;
    expect(out.settings.goal).toBe('edited on the other device');
    expect(out.rewards).toEqual({
      weeks: { v: 1, weeks: ['2026-11-16', '2026-11-23'] },
      advent: { v: 1, year: 2026, doors: [2] },
    });
    // The other device's copy itself is not changed.
    expect(theirs.rewards?.weeks).toEqual({ v: 1, weeks: ['2026-11-23'] });
    // With the whole plan changed here, this phone's plan is kept as before (and the person is told).
    expect(mergeDoc('cfg', mine, theirs, [WHOLE]).how).toBe('mine');
    expect(mergeDoc('cfg', mine, theirs, undefined).how).toBe('mine');
  });
  it('banking a week saves only the rewards', () => {
    useDocs();
    _setConfirmedForTest(true);
    bankWeeks(['2026-11-16']);
    expect(dirtyDays('cfg')).toEqual([REWARDS_PART]);
    expect(isPending('cfg')).toBe(true);
  });
  it('opening a door saves only the rewards', () => {
    useDocs();
    _setConfirmedForTest(true);
    expect(openAdventDoor(DEC10, 9)).toBe(true);
    expect(dirtyDays('cfg')).toEqual([REWARDS_PART]);
  });
});

describe('a door opened before the account is confirmed (J-int r1b #2)', () => {
  it('shows as opened at once, with what it keeps, and is saved only once the account is confirmed', () => {
    useDocs();
    const dec24 = new Date('2026-12-24T12:00:00Z');
    vi.setSystemTime(dec24);
    const t0 = getDoc('cfg')?.t;
    expect(openAdventDoor(dec24, 9)).toBe(true);
    expect(openAdventDoor(dec24, 24)).toBe(true);
    // Shown: the doors and the accent.
    expect(openedDoors(dec24)).toEqual([9, 24]);
    expect(festiveUnlocked()).toBe(true);
    expect(kept()).toContain('festive');
    // Not saved, not queued: nothing can be sent over the account's copy yet.
    expect(getDoc('cfg')?.t).toBe(t0);
    expect(cfg().rewards).toBeUndefined();
    expect(isPending('cfg')).toBe(false);
    // Any change after the account is confirmed saves them, as rewards only.
    _setConfirmedForTest(true);
    emit();
    expect(cfg().rewards?.advent).toEqual({ v: 1, year: 2026, doors: [9, 24] });
    expect(cfg().rewards?.kept).toContain('festive');
    expect(dirtyDays('cfg')).toEqual([REWARDS_PART]);
    expect(openedDoors(dec24)).toEqual([9, 24]);
  });
  it('held doors join the account’s copy as it is when saved (another device’s doors stay)', () => {
    useDocs();
    openAdventDoor(DEC10, 9);
    // The account's copy arrived meanwhile, with a door opened on another device.
    cfg().rewards = { advent: { v: 1, year: 2026, doors: [3] } };
    expect(openedDoors(DEC10)).toEqual([3, 9]);
    _setConfirmedForTest(true);
    emit();
    expect(cfg().rewards?.advent).toEqual({ v: 1, year: 2026, doors: [3, 9] });
  });
  it('never saves over a newer version’s doors', () => {
    useDocs();
    openAdventDoor(DEC10, 9);
    cfg().rewards = { advent: { v: 2 } } as unknown as Rewards;
    _setConfirmedForTest(true);
    emit();
    expect(cfg().rewards?.advent).toEqual({ v: 2 });
  });
});

/* ----- #3: merging, fuzzed ----- */
const week = fc
  .integer({ min: 0, max: 60 })
  .map((n) => new Date(Date.UTC(2026, 0, 5 + n * 7)).toISOString().slice(0, 10));
const v1Weeks = fc.uniqueArray(week, { maxLength: 6 }).map((weeks) => ({ v: 1 as const, weeks: [...weeks].sort() }));
const newer = fc.record({ v: fc.integer({ min: 2, max: 4 }), x: fc.integer({ min: 0, max: 3 }) });
const doors = fc
  .record({
    year: fc.integer({ min: 2024, max: 2027 }),
    doors: fc.uniqueArray(fc.integer({ min: 1, max: 25 }), { maxLength: 6 }),
  })
  .map((d) => ({ v: 1 as const, year: d.year, doors: [...d.doors].sort((a, b) => a - b) }));
const keptIds = fc.uniqueArray(
  fc.constantFrom('festive', 'advent-2026-robin', 'advent-2026-star', 'advent-2025-bell'),
  {
    maxLength: 3,
  },
);
/** Rewards as this app or a newer one would store them, cleaned. */
const cleanArb: fc.Arbitrary<Rewards> = fc
  .record({ weeks: fc.oneof(v1Weeks, newer), advent: fc.oneof(doors, newer), kept: keptIds }, { requiredKeys: [] })
  .map((r) => cleanRewards(r) ?? {});
/** Anything at all, or rewards with junk mixed in. */
const junkArb: fc.Arbitrary<unknown> = fc.oneof(
  fc.anything(),
  fc.record({ weeks: fc.anything(), advent: fc.anything(), kept: fc.anything() }, { requiredKeys: [] }),
  fc.record({ weeks: fc.oneof(v1Weeks, newer, fc.anything()), advent: fc.oneof(doors, newer, fc.anything()) }),
);
const vOf = (p: { v: number } | undefined): number => p?.v ?? 0;
const sorted = (r: Rewards): string => JSON.stringify(r, Object.keys(r).sort());

describe('two devices’ rewards combined (J-int r1b #3)', () => {
  it('a newer version of a part wins whole, whichever device has it', () => {
    const old: Rewards = { weeks: { v: 1, weeks: ['2026-11-16'] }, advent: { v: 1, year: 2026, doors: [1] } };
    const up = { weeks: { v: 2, more: 1 }, advent: { v: 3 } } as unknown as Rewards;
    expect(mergeRewards(old, up)).toEqual({ weeks: { v: 2, more: 1 }, advent: { v: 3 } });
    expect(mergeRewards(up, old)).toEqual({ weeks: { v: 2, more: 1 }, advent: { v: 3 } });
  });
  it('is safe on anything stored badly', () => {
    expect(mergeRewards({ weeks: 'x', advent: [1, 2], kept: 'festive' }, null)).toEqual({});
    expect(mergeRewards(42, { weeks: { v: 1, weeks: ['2026-11-18', 'nope'] } })).toEqual({
      weeks: { v: 1, weeks: ['2026-11-16'] },
    });
  });
  it('fuzzed: the same either way, nothing lost, never under a newer version, settled, grouped any way', () => {
    fc.assert(
      fc.property(cleanArb, cleanArb, cleanArb, (a, b, c) => {
        const ab = mergeRewards(a, b);
        // The same whichever device asks.
        expect(ab).toEqual(mergeRewards(b, a));
        // Per part: never below the higher version; nothing of this app's shape lost when both are it.
        expect(vOf(ab.weeks)).toBe(Math.max(vOf(a.weeks), vOf(b.weeks)));
        expect(vOf(ab.advent)).toBe(Math.max(vOf(a.advent), vOf(b.advent)));
        if (a.weeks?.v === 1 && b.weeks?.v === 1) {
          const all = (ab.weeks as { weeks: string[] }).weeks;
          for (const w of [...(a.weeks as { weeks: string[] }).weeks, ...(b.weeks as { weeks: string[] }).weeks])
            expect(all).toContain(w);
        }
        for (const id of [...(a.kept ?? []), ...(b.kept ?? [])]) expect(ab.kept).toContain(id);
        // Merging again changes nothing, nor does cleaning; three devices agree in any grouping.
        expect(mergeRewards(ab, ab)).toEqual(ab);
        expect(mergeRewards(ab, b)).toEqual(ab);
        expect(cleanRewards(ab) ?? {}).toEqual(ab);
        expect(sorted(mergeRewards(ab, c))).toBe(sorted(mergeRewards(a, mergeRewards(b, c))));
      }),
      { numRuns: 500, seed: 20261210 },
    );
  });
  it('fuzzed: junk never throws, and is the same either way', () => {
    fc.assert(
      fc.property(junkArb, junkArb, (a, b) => {
        const ab = mergeRewards(a, b);
        expect(ab).toEqual(mergeRewards(b, a));
        expect(cleanRewards(ab) ?? {}).toEqual(ab);
      }),
      { numRuns: 500, seed: 20261210 },
    );
  });
});

/* ----- the smaller fixes ----- */
type Screen = FunctionComponent;
const V: Record<'AdventCard' | 'AdventPage' | 'YouTab', Screen> = {} as never;
beforeAll(async () => {
  // Loaded by path: the test type-check has no JSX, and these are only rendered.
  const load = async (file: string) =>
    (await import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/views/${file}`, import.meta.url)))) as Record<
      string,
      Screen
    >;
  const advent = await load('Advent.tsx'),
    you = await load('You.tsx');
  V.AdventCard = advent.AdventCard as Screen;
  V.AdventPage = advent.AdventPage as Screen;
  V.YouTab = you.YouTab as Screen;
});
const html = (C: Screen): string => renderToStaticMarkup(createElement(C));
const at = (iso: string): void => {
  vi.setSystemTime(new Date(iso));
  setUi({ date: iso.slice(0, 10) });
};

describe('an Advent door has its own address (J-int r1a #1)', () => {
  it('#today/advent/9 is door 9 over the calendar, and back again', () => {
    expect(parseHash('#today/advent/9')).toEqual({ tab: 'today', settings: true, morePage: 'advent', door: 9 });
    expect(hashOf({ tab: 'today', settings: true, morePage: 'advent', door: 9 })).toBe('#today/advent/9');
    expect(hashOf({ tab: 'today', settings: true, morePage: 'advent', door: null })).toBe('#today/advent');
    for (const bad of ['#today/advent/0', '#today/advent/26', '#today/advent/09', '#today/advent/x'])
      expect(parseHash(bad)).toBeNull();
  });
});

describe('Today’s Advent row (the owner’s decision for 26 to 31 December)', () => {
  it('to the 25th: today’s door while it is shut; 26 to 31: doors still to open; none from 1 January', () => {
    useDocs();
    _setConfirmedForTest(true);
    at('2026-12-09T12:00:00Z');
    expect(html(V.AdventCard)).toContain('Advent · door 9 is ready');
    openAdventDoor(new Date('2026-12-09T12:00:00Z'), 9);
    expect(html(V.AdventCard)).toBe('');
    at('2026-12-26T12:00:00Z');
    expect(html(V.AdventCard)).toContain('24 Advent doors still to open');
    const late = new Date('2026-12-26T12:00:00Z');
    for (let n = 1; n <= 25; n++) if (n !== 3) openAdventDoor(late, n);
    expect(html(V.AdventCard)).toContain('1 Advent door still to open');
    at('2026-12-31T23:00:00Z');
    expect(html(V.AdventCard)).toContain('1 Advent door still to open');
    openAdventDoor(new Date('2026-12-31T23:00:00Z'), 3);
    expect(html(V.AdventCard)).toBe('');
    // A new year: nothing, opened or not.
    useDocs();
    at('2027-01-01T12:00:00Z');
    expect(html(V.AdventCard)).toBe('');
    // Seasonal fun off: nothing after Christmas either.
    at('2026-12-27T12:00:00Z');
    expect(html(V.AdventCard)).toContain('Advent doors still to open');
    cfg().settings.show.seasonal = false;
    expect(html(V.AdventCard)).toBe('');
  });
});

describe('opened doors say what is behind them (J-int r1a #12)', () => {
  it('Door 1, opened: Bird stamp; a door to come says when it opens', () => {
    useDocs();
    _setConfirmedForTest(true);
    at('2026-12-09T12:00:00Z');
    openAdventDoor(new Date('2026-12-09T12:00:00Z'), 1);
    openAdventDoor(new Date('2026-12-09T12:00:00Z'), 2);
    Object.assign(ui, { settings: true, morePage: 'advent', door: null });
    const page = html(V.AdventPage);
    expect(page).toContain('aria-label="Door 1, opened: Bird stamp"');
    expect(page).toContain('aria-label="Door 2, opened: a festive meal idea"');
    expect(page).toContain('aria-label="Door 3, ready"');
    expect(page).toContain('aria-label="Door 10, opens on 10 December"');
    Object.assign(ui, { settings: false, morePage: null });
  });
});

// The owner's navigation (11 Dec), deliberately: the Logbook row went (the Logbook is the You tab's second view, its
// tab named Logbook). Before the first good week, You's profile line says what is coming, never "0 good weeks".
describe('You before the first good week (J-int r1a #11)', () => {
  it('says what is on its way', () => {
    useDocs();
    at('2026-12-09T12:00:00Z');
    const h = html(V.YouTab);
    expect(h).toMatch(
      /<span class="gw num">(\d+% this week · a good week is 75%|Your first good week is on its way)<\/span>/,
    );
    expect(h).not.toMatch(/0 good weeks/);
  });
});

/** CIE76 colour difference, from sRGB. */
function deltaE(a: string, b: string): number {
  const lab = (hex: string): number[] => {
    const [r, g, b2] = [1, 3, 5].map((i) => {
      const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b2) / 0.95047),
      y = f(0.2126 * r + 0.7152 * g + 0.0722 * b2),
      z = f((0.0193 * r + 0.1192 * g + 0.9505 * b2) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  };
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(...p.map((v, i) => v - (q[i] ?? 0)));
}
describe('the festive palettes tell the accent’s soft colour from a warning’s (J-int r1b #5)', () => {
  it('accent-soft and warn-soft are clearly different, light and dark', () => {
    for (const look of ['festive', 'festiveDark'] as const) {
      const t = LOOKS[look].tokens as Record<string, string>;
      expect(deltaE(t['accent-soft'] ?? '', t['warn-soft'] ?? '')).toBeGreaterThan(5);
    }
  });
});

describe('setup files never hand over the festive accent (J-int r1b #8)', () => {
  it('a profile carries Berry in its place, and loading one with it set keeps it only for an account that has it', () => {
    useDocs({}, (c) => {
      c.settings.look = 'festiveDark';
      c.rewards = { kept: ['festive'] };
    });
    const txt = profileText('2026-12-10');
    expect(txt).not.toContain('festive');
    expect(cfg().settings.look).toBe('festiveDark');
    // A file with it set (made by hand, or before this fix).
    const file = JSON.parse(txt) as { docs: { cfg: { data: Cfg } } };
    file.docs.cfg.data.settings.look = 'festive';
    expect(restoreFrom(JSON.stringify(file), '2026-12-10').ok).toBe(true);
    expect(cfg().settings.look).toBe('festive');
    useDocs();
    expect(restoreFrom(JSON.stringify(file), '2026-12-10').ok).toBe(true);
    expect(cfg().settings.look).toBe('berry');
    _setDocsForTest({});
    expect(restoreFrom(JSON.stringify(file), '2026-12-10').ok).toBe(true);
    expect(cfg().settings.look).toBe('berry');
  });
});

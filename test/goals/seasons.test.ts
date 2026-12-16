// Seasons: which season a date is in (London time), the Advent calendar's doors, and what is behind each one.
import { describe, expect, it } from 'vitest';
import {
  CHALLENGES,
  FUN_FACTS,
  MEAL_IDEAS,
  SEASONS,
  adventDoors,
  adventYear,
  cleanDoors,
  loadDoors,
  saveDoors,
  doorContent,
  easterSunday,
  londonDate,
  openDoor,
  seasonOn,
  type SeasonId,
} from '../../src/app/lib/seasons.ts';

describe('London dates', () => {
  it('reads an instant as the date in London, in winter and in summer time', () => {
    expect(londonDate(new Date('2026-11-30T23:30:00Z'))).toBe('2026-11-30');
    expect(londonDate(new Date('2026-12-01T00:00:00Z'))).toBe('2026-12-01');
    // 23:30 UTC on 31 July is 00:30 on 1 August in British Summer Time.
    expect(londonDate(new Date('2026-07-31T23:30:00Z'))).toBe('2026-08-01');
  });
});

describe('Easter', () => {
  it('finds Easter Sunday for known years', () => {
    expect(easterSunday(2024)).toBe('2024-03-31');
    expect(easterSunday(2025)).toBe('2025-04-20');
    expect(easterSunday(2026)).toBe('2026-04-05');
    expect(easterSunday(2027)).toBe('2027-03-28');
    expect(easterSunday(2008)).toBe('2008-03-23');
    expect(easterSunday(2038)).toBe('2038-04-25');
    expect(easterSunday(2285)).toBe('2285-03-22');
  });
});

describe('seasons', () => {
  const cases: [string, SeasonId | null][] = [
    ['2026-12-31', null],
    ['2027-01-01', 'newYear'],
    ['2027-01-07', 'newYear'],
    ['2027-01-08', null],
    ['2027-02-09', null],
    ['2027-02-10', 'valentines'],
    ['2027-02-14', 'valentines'],
    ['2027-02-15', null],
    ['2026-04-02', null],
    ['2026-04-03', 'easter'], // Good Friday
    ['2026-04-06', 'easter'], // Easter Monday
    ['2026-04-07', null],
    ['2027-03-26', 'easter'],
    ['2026-07-31', null],
    ['2026-08-01', 'summer'],
    ['2026-08-31', 'summer'],
    ['2026-09-01', null],
    ['2026-10-24', null],
    ['2026-10-25', 'halloween'],
    ['2026-10-31', 'halloween'],
    ['2026-11-01', 'bonfire'],
    ['2026-11-05', 'bonfire'],
    ['2026-11-06', null],
    ['2026-11-30', null],
    ['2026-12-01', 'advent'],
    ['2026-12-25', 'advent'],
    ['2026-12-26', null],
  ];
  it.each(cases)('%s is %s', (d, s) => {
    expect(seasonOn(d)).toBe(s);
  });
  it('takes an instant in London time', () => {
    expect(seasonOn(new Date('2026-11-30T23:59:00Z'))).toBeNull();
    expect(seasonOn(new Date('2026-12-01T00:00:00Z'))).toBe('advent');
    expect(seasonOn(new Date('2026-07-31T23:30:00Z'))).toBe('summer');
  });
  it('gives each season a name and a skin of plain data: an id, a name, an emoji and item labels', () => {
    for (const [id, s] of Object.entries(SEASONS)) {
      expect(s.name).toBeTruthy();
      expect(Object.keys(s.skin).sort()).toEqual(['emoji', 'id', 'items', 'name']);
      expect(s.skin.id).toBe(id);
      expect(s.skin.items.length).toBeGreaterThanOrEqual(6);
      expect(new Set(s.skin.items.map((x) => x.label)).size).toBe(s.skin.items.length);
      for (const x of s.skin.items) expect(Object.keys(x).sort()).toEqual(['emoji', 'label']);
    }
  });
});

describe('Advent calendar', () => {
  const at = (iso: string): Date => new Date(iso);
  it('is only there in December', () => {
    expect(adventDoors(at('2026-11-30T23:59:00Z'), [])).toBeNull();
    expect(adventDoors(at('2027-01-01T00:00:00Z'), [1, 2, 3])).toBeNull();
    expect(adventDoors('2026-12-31', [])).toHaveLength(25);
  });
  it('opens door n on n December, at midnight London time', () => {
    const before = adventDoors(at('2026-12-04T23:59:00Z'), []);
    expect(before?.[4]).toEqual({ n: 5, state: 'locked' });
    const after = adventDoors(at('2026-12-05T00:00:00Z'), []);
    expect(after?.[4]).toEqual({ n: 5, state: 'open' });
  });
  it('keeps missed doors openable, and opened doors opened', () => {
    const d = adventDoors('2026-12-10', [1, 3]) ?? [];
    expect(d.filter((x) => x.state === 'opened').map((x) => x.n)).toEqual([1, 3]);
    expect(d.filter((x) => x.state === 'open').map((x) => x.n)).toEqual([2, 4, 5, 6, 7, 8, 9, 10]);
    expect(d.filter((x) => x.state === 'locked').map((x) => x.n)).toEqual(Array.from({ length: 15 }, (_, i) => i + 11));
    // Every door stays openable to the end of December.
    expect((adventDoors('2026-12-31', []) ?? []).every((x) => x.state === 'open')).toBe(true);
  });
  it('never shows a door from a later date as opened', () => {
    expect(adventDoors('2026-12-03', [20])?.[19]?.state).toBe('locked');
  });
  it('opens a door only once its date has come, and remembers it once', () => {
    expect(openDoor('2026-12-03', [1], 5)).toEqual([1]);
    expect(openDoor('2026-12-03', [1], 3)).toEqual([1, 3]);
    expect(openDoor('2026-12-03', [3, 1], 3)).toEqual([1, 3]);
    expect(openDoor('2026-12-28', [], 25)).toEqual([25]);
    expect(openDoor('2026-12-28', [], 26)).toEqual([]);
    expect(openDoor('2027-01-02', [], 1)).toEqual([]);
  });
  it('door 24 is a reindeer stamp of its own (festive is a mode now, 15 Dec)', () => {
    expect(doorContent(24, 2026).reward).toEqual({
      kind: 'stamp',
      id: 'advent-2026-eve',
      label: 'Reindeer',
      emoji: '🦌',
    });
  });
});

describe('what is behind each door', () => {
  const doors = Array.from({ length: 25 }, (_, i) => doorContent(i + 1, 2026));
  it('rotates the three games', () => {
    expect(doors.slice(0, 6).map((d) => d.game)).toEqual(['catch', 'pairs', 'hunt', 'catch', 'pairs', 'hunt']);
  });
  it('rotates stamp, meal idea, fun fact and mini challenge; 24 a stamp of its own and 25 a treat', () => {
    expect(doors.slice(0, 8).map((d) => d.reward.kind)).toEqual([
      'stamp',
      'meal',
      'fact',
      'challenge',
      'stamp',
      'meal',
      'fact',
      'challenge',
    ]);
    expect(doors[23]?.reward.kind).toBe('stamp');
    expect(doors[24]?.reward.kind).toBe('treat');
    expect(doors[24]?.treat).toBe(true);
    expect(doors.filter((d) => d.treat)).toHaveLength(1);
  });
  it('never repeats a reward', () => {
    const keys = doors.map((d) => JSON.stringify(d.reward));
    expect(new Set(keys).size).toBe(25);
  });
  it('uses the Advent skin', () => {
    for (const d of doors) expect(d.skin.id).toBe('advent');
  });
  it('is plain data', () => {
    expect(JSON.parse(JSON.stringify(doors))).toEqual(doors);
  });
  it('rejects a door that does not exist', () => {
    expect(() => doorContent(0, 2026)).toThrow();
    expect(() => doorContent(26, 2026)).toThrow();
  });
  it('mini challenges are optional and gentle', () => {
    for (const c of CHALLENGES) expect(c.length).toBeLessThanOrEqual(60);
    for (const d of doors) if (d.reward.kind === 'challenge') expect(d.reward.optional).toBe(true);
  });
});

describe('content', () => {
  it('meal ideas are vegetarian short titles', () => {
    const meat =
      /beef|pork|ham\b|bacon|chicken|turkey|duck|goose|lamb|venison|sausage|fish|salmon|cod|tuna|prawn|anchov|gelatin|lard|suet|parmesan|pigs/i;
    expect(MEAL_IDEAS.length).toBeGreaterThanOrEqual(6);
    for (const m of MEAL_IDEAS) {
      expect(m).not.toMatch(meat);
      expect(m.length).toBeLessThanOrEqual(45);
      expect(m).not.toMatch(/[.!]$/);
      expect(m.charAt(0)).toBe(m.charAt(0).toUpperCase());
    }
  });
  it('fun facts make no health claims', () => {
    const health = /health|calor|kcal|burn|weight|diet|boost|immun|vitamin|detox|cure|protein|fat\b|slim/i;
    expect(FUN_FACTS.length).toBeGreaterThanOrEqual(6);
    for (const f of FUN_FACTS) expect(f).not.toMatch(health);
  });
  it('has no currency, purchases, loot boxes or scratch cards anywhere', () => {
    const all = JSON.stringify({
      SEASONS,
      MEAL_IDEAS,
      FUN_FACTS,
      CHALLENGES,
      d: [1, 24, 25].map((n) => doorContent(n, 2026)),
    });
    expect(all).not.toMatch(/coin|gem\b|buy|purchase|price|£|\$|loot|scratch|points|unlock more|premium/i);
  });
  it('uses British spelling in its own words', () => {
    const all = JSON.stringify({ SEASONS, MEAL_IDEAS, FUN_FACTS, CHALLENGES });
    expect(all).not.toMatch(/\bcolor|favorite|center\b|candy\b|cookie|fall\b|vacation/i);
  });
});

describe('round 1 review fixes', () => {
  it('meal ideas name the vegetarian stock or ale, and drop the bourguignon (r1a 6)', () => {
    expect(MEAL_IDEAS).toContain('Leek and potato soup with vegetable stock');
    for (const m of MEAL_IDEAS) {
      expect(m).not.toMatch(/bourguignon/i);
      if (/soup|gravy|stew/i.test(m)) expect(m).toMatch(/vegetable stock/);
      if (/\b(ale|wine|beer|stout)\b/i.test(m)) expect(m).toMatch(/\(vegetarian (ale|wine|beer|stout)\)/);
    }
  });
  it('every meal idea and fun fact comes round over the years, and none repeats within a December (r1a 8)', () => {
    const meals = new Set<string>(),
      facts = new Set<string>();
    for (let y = 2026; y <= 2035; y++) {
      const rewards = Array.from({ length: 25 }, (_, i) => doorContent(i + 1, y).reward);
      expect(new Set(rewards.map((r) => JSON.stringify(r))).size).toBe(25);
      for (const r of rewards) {
        if (r.kind === 'meal') meals.add(r.title);
        if (r.kind === 'fact') facts.add(r.text);
      }
    }
    expect([...meals].sort()).toEqual([...MEAL_IDEAS].sort());
    expect([...facts].sort()).toEqual([...FUN_FACTS].sort());
  });
  it('Bonfire Night has hot chocolate, not a rocket (r1a 11)', () => {
    const items = SEASONS.bonfire.skin.items;
    expect(items).toContainEqual({ label: 'hot chocolate', emoji: '☕' });
    expect(items.map((x) => x.label)).not.toContain('rocket');
  });
  it('challenges spell numbers out (r1a 12)', () => {
    expect(CHALLENGES).toContain('A ten-minute walk to spot festive lights');
    for (const c of CHALLENGES) expect(c).not.toMatch(/\d/);
  });
  it('Advent stamp ids carry the year, so each December’s are new (r1b 8)', () => {
    const a = doorContent(1, 2026).reward,
      b = doorContent(1, 2027).reward;
    expect(a.kind === 'stamp' && a.id).toMatch(/^advent-2026-[a-z]+$/);
    expect(b.kind === 'stamp' && b.id).toMatch(/^advent-2027-[a-z]+$/);
    const t = doorContent(25, 2026).reward;
    expect(t.kind === 'treat' && t.id).toBe('advent-2026-25');
  });
  it('cleans saved doors: whole numbers 1 to 25, once each, in order (r1b 4)', () => {
    expect(cleanDoors([3, 1, 3, 0, 26, 2.5, '4', null, -1, 25, Number.NaN])).toEqual([1, 3, 25]);
    expect(cleanDoors('1,2')).toEqual([]);
    expect(cleanDoors(undefined)).toEqual([]);
  });
  it('loads this December’s doors safely: current, previous year, old, junk, missing and newer (r1b 4)', () => {
    expect(loadDoors({ v: 1, year: 2026, doors: [2, 1, 99] }, 2026)).toEqual([1, 2]);
    expect(loadDoors({ v: 1, year: 2025, doors: [1, 2, 3] }, 2026)).toEqual([]);
    // The unversioned list from before: it has no year, so it can't be trusted for this December.
    expect(loadDoors([1, 2, 3], 2026)).toEqual([]);
    for (const bad of [undefined, null, 'x', 7, {}, { v: 1 }, { v: 1, year: '2026', doors: [1] }])
      expect(loadDoors(bad, 2026)).toEqual([]);
    expect(loadDoors({ v: 2, year: 2026, doors: [1] }, 2026)).toBeNull();
    const saved = saveDoors(adventYear('2026-12-05'), openDoor('2026-12-05', [1], 5));
    expect(saved).toEqual({ v: 1, year: 2026, doors: [1, 5] });
    expect(loadDoors(JSON.parse(JSON.stringify(saved)), 2026)).toEqual([1, 5]);
    expect(saveDoors(2026, [7, 7, 40])).toEqual({ v: 1, year: 2026, doors: [7] });
    expect(adventYear(new Date('2026-12-31T23:30:00Z'))).toBe(2026);
  });
});

describe('round 2 review fixes', () => {
  it('swaps the ale pie and the stir-fry for ideas with no hidden non-vegetarian parts (r2a 2)', () => {
    expect(MEAL_IDEAS).toContain('Mushroom, chestnut and cranberry filo parcels');
    expect(MEAL_IDEAS).toContain('Sprouts with chestnuts and orange');
    for (const m of MEAL_IDEAS) expect(m).not.toMatch(/\bale\b|stir-fry/i);
  });
});

describe('Fable’s Advent fixes (16 Dec)', () => {
  it('door 25 says Merry Christmas and claims nothing more', () => {
    const r = doorContent(25, 2026).reward;
    expect(r.kind === 'treat' ? r.text : '').toBe('Merry Christmas');
  });
});

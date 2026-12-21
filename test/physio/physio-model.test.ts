// "My physio's exercises" (owner, 21 Dec, simplified): the item model, the store and its cleaning, the sentence read
// back before saving, and the row's short line. An entry is held exactly as given: reps, seconds or both, each side,
// times a day, days a week or with gym sessions, kit and a note. Made-up data only.
import { describe, expect, it } from 'vitest';
import {
  cleanPhysio,
  cleanPhysioTicks,
  goesOf,
  type PhysioItem,
  PX_MAX,
  PX_RANGE,
  physioOf,
  readBack,
  rowLine,
} from '../../src/shared/model/physio.ts';

const item = (o: Partial<PhysioItem> = {}): PhysioItem => ({
  id: 'p1',
  n: 'Single-leg stand',
  sets: 3,
  u: 'sec',
  hold: 30,
  side: true,
  often: { day: 2 },
  ...o,
});

describe('the sentence read back before saving', () => {
  it('reads the whole instruction as the mockups write it', () => {
    expect(readBack(item())).toBe('Single-leg stand: 3 × 30 seconds each side, twice a day.');
    expect(readBack(item({ n: 'Single-leg calf raise', u: 'reps', reps: 15, hold: undefined, often: 'gym' }))).toBe(
      'Single-leg calf raise: 3 × 15 each side, with gym sessions.',
    );
  });
  it('reps with a hold, no side, days a week, once and every day', () => {
    expect(readBack(item({ n: 'Bridge', u: 'both', reps: 10, hold: 5, side: undefined, often: { week: 3 } }))).toBe(
      'Bridge: 3 × 10 with a 5-second hold, 3 days a week.',
    );
    expect(readBack(item({ sets: 1, hold: 1, side: undefined, often: { day: 1 } }))).toBe(
      'Single-leg stand: 1 × 1 second, once a day.',
    );
    expect(readBack(item({ often: { week: 7 } }))).toBe('Single-leg stand: 3 × 30 seconds each side, every day.');
    expect(readBack(item({ often: { week: 1 } }))).toBe('Single-leg stand: 3 × 30 seconds each side, 1 day a week.');
    expect(readBack(item({ often: { day: 5 } }))).toBe('Single-leg stand: 3 × 30 seconds each side, 5 times a day.');
  });
});

describe('the row’s short line', () => {
  it('as mockup 1 has it', () => {
    expect(rowLine(item())).toBe('3 × 30 s each side · twice a day');
    expect(
      rowLine(item({ n: 'Band ankle turns', sets: 2, u: 'reps', reps: 15, hold: undefined, often: { day: 1 } })),
    ).toBe('2 × 15 each side · once a day');
    expect(rowLine(item({ u: 'reps', reps: 15, hold: undefined, often: 'gym' }))).toBe(
      '3 × 15 each side · with gym sessions',
    );
    expect(rowLine(item({ u: 'both', reps: 10, hold: 5, side: undefined, often: { week: 3 } }))).toBe(
      '3 × 10 · 5 s hold · 3 days a week',
    );
  });
});

describe('how many goes a day has a tick', () => {
  it('times a day gives that many; days a week and gym sessions one', () => {
    expect(goesOf(item({ often: { day: 3 } }))).toBe(3);
    expect(goesOf(item({ often: { week: 4 } }))).toBe(1);
    expect(goesOf(item({ often: 'gym' }))).toBe(1);
  });
});

describe('the store as kept', () => {
  it('wide ranges, so a sheet can be typed as given', () => {
    expect(PX_RANGE).toEqual({ sets: [1, 10], reps: [1, 50], hold: [1, 300], day: [1, 12], week: [1, 7] });
  });
  it('keeps a good entry exactly, and no store at all as none', () => {
    const s = { v: 1, items: [item(), item({ id: 'p2', n: 'Calf raise', u: 'reps', reps: 15, hold: undefined })] };
    expect(cleanPhysio(s)).toEqual(s);
    expect(cleanPhysio(undefined)).toBeUndefined();
    expect(cleanPhysio('junk')).toBeUndefined();
    expect(cleanPhysio({ v: 1 })).toEqual({ v: 1, items: [] });
  });
  it('kit and note are kept as text; a library pick keeps its id', () => {
    const s = {
      v: 1,
      items: [item({ lib: 'deadbug', kit: 'Resistance band', note: 'Eyes open, beside the worktop.' })],
    };
    expect(cleanPhysio(s)).toEqual(s);
  });
  it('numbers outside the ranges come back inside them, never dropped', () => {
    const c = cleanPhysio({
      v: 1,
      items: [
        { ...item(), sets: 40, hold: 900, often: { day: 30 } },
        { ...item({ id: 'p2' }), u: 'reps', reps: 0 },
      ],
    });
    expect(c?.items[0]).toMatchObject({ sets: 10, hold: 300, often: { day: 12 } });
    expect(c?.items[1]).toMatchObject({ u: 'reps', reps: 1 });
    expect(c?.items[1]).not.toHaveProperty('hold');
  });
  it('fields a kind doesn’t use go; an entry with no name or id goes', () => {
    const c = cleanPhysio({
      v: 1,
      items: [
        { ...item(), u: 'reps', reps: 12, hold: 30 },
        { ...item({ id: 'p2' }), u: 'sec', reps: 12 },
        { ...item({ id: 'p3' }), n: '   ' },
        { ...item({ id: '' }) },
        { ...item({ id: 'p4' }), u: 'both', reps: 8, hold: 3, side: false, often: { week: 9 } },
      ],
    });
    expect(c?.items.map((x) => x.id)).toEqual(['p1', 'p2', 'p4']);
    expect(c?.items[0]).not.toHaveProperty('hold');
    expect(c?.items[1]).not.toHaveProperty('reps');
    expect(c?.items[2]).toEqual({
      id: 'p4',
      n: 'Single-leg stand',
      sets: 3,
      u: 'both',
      reps: 8,
      hold: 3,
      often: { week: 7 },
    });
  });
  it('a missing number gets the usual one; a junk often is every day once', () => {
    const c = cleanPhysio({ v: 1, items: [{ id: 'p1', n: 'Clamshell', u: 'both', often: 'sometimes' }] });
    expect(c?.items[0]).toEqual({
      id: 'p1',
      n: 'Clamshell',
      sets: 3,
      u: 'both',
      reps: 10,
      hold: 30,
      often: { day: 1 },
    });
  });
  it('at most PX_MAX entries, each id once', () => {
    const many = Array.from({ length: PX_MAX + 5 }, (_, i) => item({ id: `p${i}` }));
    expect(cleanPhysio({ v: 1, items: many })?.items).toHaveLength(PX_MAX);
    expect(cleanPhysio({ v: 1, items: [item(), item()] })?.items).toHaveLength(1);
  });
  it('another version is kept as it is, never cut down', () => {
    const newer = { v: 2, items: [{ anything: true }], more: 1 };
    expect(cleanPhysio(newer)).toEqual(newer);
    expect(physioOf({ physio: newer })).toEqual([]);
  });
  it('physioOf: the entries of a plan, none for none', () => {
    expect(physioOf({})).toEqual([]);
    expect(physioOf({ physio: { v: 1, items: [item()] } })).toEqual([item()]);
  });
});

describe('a day’s ticks', () => {
  it('a count of goes per entry, 1 to 12, ids only', () => {
    expect(cleanPhysioTicks({ p1: 2, p2: 0, p3: 40, 'bad id!': 1, p4: 'x', p5: 1.6 })).toEqual({
      p1: 2,
      p3: 12,
      p5: 2,
    });
    expect(cleanPhysioTicks(undefined)).toBeUndefined();
    expect(cleanPhysioTicks({})).toBeUndefined();
  });
});

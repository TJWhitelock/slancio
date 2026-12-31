// Fine comb 31 Dec, M4 (Tom's decision): Plan week said a gym time the person chose was "Too close to a meal", from
// lunch at 12:00 and dinner at 18:00 that nobody asked them for. Meal proximity is checked only against a meal time the
// person gave: nothing stores one for lunch or dinner (meals have no clock time), and breakfast counts as eaten at
// waking only when the waking time is one they gave (a "Wake up" in their plan), never the 07:00 a day without one is
// framed by. Made-up data only; the clock is pinned.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { clashOf, frameOf, placeDay, spanOf } from '../../src/app/lib/planner.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Block } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const DAY = addD(MON, 42); // Mon 28 Dec 2026
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${DAY}T09:00:00`));
});
afterAll(() => vi.useRealTimers());

const B = (id: string, s: string, e: string, label: string, kind: Block['kind']): Block => ({ id, s, e, label, kind });
/** Monday's plan: the blocks given, and nothing else. */
const monday = (...blocks: Block[]): void =>
  useDocs({}, (c) => {
    c.schedule[1] = blocks;
  });
const gymClash = (): string | null | undefined => placeDay(DAY).find((x) => x.kind === 'gym')?.clash;

describe('M4: meal proximity only from meal times the person gave', () => {
  it('a gym time at 18:30, just after the 18:00 dinner nobody gave, is not "Too close to a meal"', () => {
    monday(
      B('a', '07:00', '', 'Wake up', 'note'),
      B('w', '09:00', '17:00', 'Work', 'note'),
      B('g', '18:30', '19:30', 'Gym session', 'gym'),
      B('b', '23:00', '', 'Go to bed', 'note'),
    );
    expect(gymClash()).toBeNull();
  });
  it('nor is one at 12:45, just after the 12:00 lunch nobody gave', () => {
    monday(
      B('a', '07:00', '', 'Wake up', 'note'),
      B('g', '12:45', '13:45', 'Gym session', 'gym'),
      B('b', '23:00', '', 'Go to bed', 'note'),
    );
    expect(gymClash()).toBeNull();
  });
  it('the day’s frame holds no lunch or dinner time, and breakfast only from a waking time the person gave', () => {
    monday(B('a', '06:30', '', 'Wake up', 'note'), B('b', '23:00', '', 'Go to bed', 'note'));
    expect(frameOf(DAY).meals).toEqual({ breakfast: { s: '06:30', e: '08:00' } });
    monday(B('g', '07:30', '08:30', 'Gym session', 'gym'));
    expect(frameOf(DAY).meals).toEqual({});
  });
  it('a lift within 90 minutes of a waking time the person gave still says so', () => {
    monday(
      B('a', '06:30', '', 'Wake up', 'note'),
      B('g', '07:00', '08:00', 'Gym session', 'gym'),
      B('b', '23:00', '', 'Go to bed', 'note'),
    );
    expect(gymClash()).toBe('meal');
  });
  it('with no waking time given, a lift at 07:30 is not "Too close to a meal"', () => {
    monday(B('g', '07:30', '08:30', 'Gym session', 'gym'));
    expect(gymClash()).toBeNull();
  });
  it('the free time offered for a clash no longer steers round a lunch or dinner nobody gave', () => {
    monday(
      B('a', '07:00', '', 'Wake up', 'note'),
      B('w', '09:00', '18:15', 'Work', 'note'),
      B('g', '17:00', '18:00', 'Gym session', 'gym'),
      B('b', '23:00', '', 'Go to bed', 'note'),
    );
    const p = placeDay(DAY).find((x) => x.kind === 'gym');
    expect(p?.clash).toBe('work');
    // The nearest free hour after work: 18:15, which dinner at 18:00 used to push back.
    expect(p?.fix).toEqual({ s: '18:15', e: '19:15' });
    expect(clashOf(spanOf('18:15', '19:15'), frameOf(DAY), [], { exercise: true, hard: true })).toBeNull();
  });
});

// The pre-fills found in G3b (31 Dec): "Outside your day" was checked against waking at 07:00 and bed at 23:00 on a day
// that has neither. Only a wake or bed time the person gave is checked; a day without them isn't.
describe('Outside your day only from the wake and bed times the person gave', () => {
  it('a day with neither holds none, and a gym time at 06:00 or 22:30 is not "Outside your day"', () => {
    monday(B('g', '06:00', '07:00', 'Gym session', 'gym'));
    expect([frameOf(DAY).wake, frameOf(DAY).bed]).toEqual([null, null]);
    expect(gymClash()).toBeNull();
    monday(B('g', '22:30', '23:30', 'Gym session', 'gym'));
    expect(gymClash()).toBeNull();
  });
  it('a wake time given is checked, with no bedtime assumed', () => {
    monday(B('a', '07:00', '', 'Wake up', 'note'), B('g', '06:00', '07:00', 'Gym session', 'gym'));
    expect(gymClash()).toBe('sleep');
    monday(B('a', '07:00', '', 'Wake up', 'note'), B('g', '23:00', '23:45', 'Gym session', 'gym'));
    expect(frameOf(DAY).bed).toBeNull();
    expect(gymClash()).toBeNull();
  });
  it('a bedtime given is checked, with its wind-down, and no waking assumed', () => {
    monday(B('b', '22:00', '', 'Go to bed', 'note'), B('g', '21:30', '22:30', 'Gym session', 'gym'));
    expect(gymClash()).toBe('sleep');
    monday(B('b', '22:00', '', 'Go to bed', 'note'), B('g', '20:30', '21:30', 'Gym session', 'gym'));
    expect(gymClash()).toBe('winddown');
    monday(B('b', '22:00', '', 'Go to bed', 'note'), B('g', '05:30', '06:30', 'Gym session', 'gym'));
    expect(frameOf(DAY).wake).toBeNull();
    expect(gymClash()).toBeNull();
  });
});

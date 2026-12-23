// Ranked list 3 (17 Dec): the wind-down is protected. From WIND_FROM, the 60 minutes before bed hold no study or
// session the Planner proposes; something already planned there says "In wind-down" with a free time to move to (never
// moved by itself); sessions the Planner places for you end 2 hours before bed where the day allows. Days before
// WIND_FROM keep the old rule (a hard session ends an hour before bed, anything else may run up to it).
import { describe, expect, it } from 'vitest';
import { DEFAULT_WINDOWS } from '../../src/app/lib/mealtimes.ts';
import {
  CLASH_TEXT,
  clashOf,
  type Frame,
  frameOf,
  freeSlot,
  spanOf,
  WIND_DOWN,
  WIND_FROM,
} from '../../src/app/lib/planner.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { useDocs } from '../fixtures.ts';

const frame = (o: Partial<Frame> = {}): Frame => ({
  wake: 7 * 60,
  bed: 23 * 60,
  work: [],
  meals: { ...DEFAULT_WINDOWS },
  wind: WIND_DOWN,
  ...o,
});
const study = { exercise: false, hard: false },
  hard = { exercise: true, hard: true };

describe('the wind-down', () => {
  it('is the hour before bed, and study planned in it says so', () => {
    expect(WIND_DOWN).toBe(60);
    expect(CLASH_TEXT.winddown).toBe('In wind-down');
    expect(clashOf(spanOf('22:30', '23:15'), frame(), [], study)).toBe('sleep');
    expect(clashOf(spanOf('21:30', '22:30'), frame(), [], study)).toBe('winddown');
    expect(clashOf(spanOf('21:00', '22:00'), frame(), [], study)).toBeNull();
    expect(clashOf(spanOf('21:15', '22:15'), frame(), [], hard)).toBe('winddown');
  });
  it('a hard session you planned yourself ending within 2 hours of bed gets no note, outside the wind-down', () => {
    expect(clashOf(spanOf('20:30', '21:30'), frame(), [], hard)).toBeNull();
  });
  it('a free time offered for study never sits in it', () => {
    const s = freeSlot(60, frame({ work: [spanOf('09:00', '21:00')] }), [], { ...study, near: 22 * 60 });
    expect(s).toEqual({ s: 21 * 60, e: 22 * 60 });
    expect(freeSlot(90, frame({ work: [spanOf('07:00', '21:00')] }), [], { ...study, near: 22 * 60 })).toBeNull();
  });
  it('a session the Planner places ends 2 hours before bed where the day allows, else outside the wind-down', () => {
    expect(freeSlot(60, frame({ work: [spanOf('09:00', '17:30')] }), [], { ...hard, near: 21 * 60 })).toEqual({
      s: 20 * 60,
      e: 21 * 60,
    });
    // Work from waking until 20:30: no hour ends by 21:00, so the nearest that keeps out of the wind-down.
    expect(freeSlot(60, frame({ work: [spanOf('07:00', '20:30')] }), [], { ...hard, near: 21 * 60 })).toEqual({
      s: 21 * 60,
      e: 22 * 60,
    });
  });
  it('days before WIND_FROM keep the old rule, so a week gone by reads as it did', () => {
    const old = frame({ wind: undefined });
    expect(clashOf(spanOf('21:30', '22:30'), old, [], study)).toBeNull();
    expect(clashOf(spanOf('21:30', '22:30'), old, [], hard)).toBe('sleep');
    useDocs();
    expect(frameOf(addD(WIND_FROM, -1)).wind).toBeUndefined();
    expect(frameOf(WIND_FROM).wind).toBe(WIND_DOWN);
  });
});

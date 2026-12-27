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
import * as A from '../../src/app/lib/actions.ts';
import { storedCoach } from '../../src/app/lib/coaching.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { INBED_KEY, inBedAsk, inBedSig, type Night, nightText, shortestNight } from '../../src/app/lib/inbed.ts';
import { runUndo } from '../../src/app/lib/ui.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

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

describe('a night under 7 hours in bed (asked once on Plan week)', () => {
  // The fixture's Monday wakes at 07:00; this plan goes to bed at 23:30 on Mondays and wakes at 06:00 on Tuesdays.
  const short = (c: Cfg) => {
    c.schedule[1] = [...(c.schedule[1] ?? []), { id: 'bed1', s: '23:30', e: '', label: 'Go to bed', kind: 'note' }];
    c.schedule[2] = [{ id: 'wake2', s: '06:00', e: '', label: 'Wake up', kind: 'note' }];
  };
  it('finds the shortest night from today on, in bed, never sleep', () => {
    useDocs({}, short);
    const n = shortestNight(MON, MON);
    expect(n).toMatchObject({ d: MON, len: 6 * 60 + 30 });
    expect(nightText(n as Night)).toBe('Mon 23:30–06:00');
    expect(inBedAsk(MON, MON)).toMatchObject({ d: MON });
    // From Tuesday on, the short night has gone by.
    expect(inBedAsk(MON, addD(MON, 1))).toBeNull();
  });
  it('asks nothing when every night is 7 hours or more', () => {
    useDocs();
    expect(inBedAsk(MON, MON)).toBeNull();
  });
  it('an answer is kept for 90 days, or until bed or wake moves by 30 minutes', () => {
    useDocs({}, short);
    const n = inBedAsk(MON, MON) as Night;
    cfg().coach = { v: 1, dismissed: { [INBED_KEY]: inBedSig(n, MON) }, next: {}, lighter: [] };
    expect(inBedAsk(MON, MON)).toBeNull();
    expect(inBedAsk(addD(MON, 84), addD(MON, 84))).toBeNull();
    expect(inBedAsk(addD(MON, 91), addD(MON, 91))).toMatchObject({ len: 390 });
    // A wake time moved by 30 minutes asks again; by 20 it doesn't.
    const w = cfg().schedule[2]?.find((x) => x.id === 'wake2');
    if (!w) throw new Error('no wake');
    w.s = '05:40';
    expect(inBedAsk(MON, MON)).toBeNull();
    w.s = '05:30';
    expect(inBedAsk(MON, MON)).toMatchObject({ len: 360 });
    w.s = '06:00';
    const b = cfg().schedule[1]?.find((x) => x.id === 'bed1');
    if (!b) throw new Error('no bed');
    b.s = '23:50';
    expect(inBedAsk(MON, MON)).toBeNull();
    b.s = '00:00';
    expect(inBedAsk(MON, MON)).toMatchObject({ len: 360 });
  });
  it('answering keeps it, with Undo, and changes nothing else', () => {
    useDocs({}, short);
    const n = inBedAsk(MON, MON) as Night,
      before = JSON.stringify({ ...cfg(), coach: undefined });
    A.answerInBed(n);
    expect(storedCoach().store.dismissed[INBED_KEY]).toMatch(/^1410-360@/);
    expect(JSON.stringify({ ...cfg(), coach: undefined })).toBe(before);
    runUndo();
    expect(storedCoach().store.dismissed[INBED_KEY]).toBeUndefined();
  });
  it('isn’t asked when the coach’s store was saved by a newer app (it couldn’t keep the answer)', () => {
    useDocs({}, (c) => {
      short(c);
      c.coach = { v: 2, dismissed: {} };
    });
    expect(inBedAsk(MON, MON)).toBeNull();
  });
  it('isn’t asked while the Planner is off', () => {
    useDocs({}, (c) => {
      short(c);
      c.settings.setup = { todo: [], planner: false, nudge: false, planBy: 'times', planChosen: 'times' };
    });
    expect(inBedAsk(MON, MON)).toBeNull();
  });
});

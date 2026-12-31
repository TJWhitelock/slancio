// M6 (owner, 30 Dec): on a working day whose shift covers waking or bedtime, that day's "Wake up" or "Go to bed" note
// is left off, so a 19:00–07:00 shift never shows "22:30 Go to bed" mid-shift, or "07:00 Wake up" the next morning
// while still at work. The week's own wake and bed stay as they are (one each, for every day), and so does the frame
// the Planner fits things into. Made-up data only.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import * as dated from '../../src/app/lib/dated.ts';
import { commit } from '../../src/app/lib/changes/dated.ts';
import { frameOf } from '../../src/app/lib/planner.ts';
import * as wk from '../../src/app/lib/workplan.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { sleepOffShift, type Shift, type WorkHours } from '../../src/shared/model/work.ts';
import type { Block, Cfg } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const TODAY = addD(MON, 21); // Mon 7 Dec 2026
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T18:30:00`));
});
afterAll(() => vi.useRealTimers());

const NIGHT: Shift = { s: '19:00', e: '07:00' },
  NINE: Shift = { s: '09:00', e: '17:30' };
const wake = (s: string): Block => ({ id: 'wk', s, e: '', label: 'Wake up', kind: 'note' });
const bed = (s: string): Block => ({ id: 'bd', s, e: '', label: 'Go to bed', kind: 'note' });
const lunch: Block = { id: 'l', s: '12:30', e: '13:00', label: 'Walk', kind: 'free' };
const labels = (bs: readonly Block[]): string[] => bs.map((b) => b.label);

describe('M6: which wake and bed notes a shift covers', () => {
  const day = [wake('07:00'), lunch, bed('22:30')];
  it('a night shift leaves bedtime off its own day, and waking off the morning it ends', () => {
    expect(labels(sleepOffShift(day, NIGHT, null))).toEqual(['Wake up', 'Walk']);
    expect(labels(sleepOffShift(day, null, NIGHT))).toEqual(['Walk', 'Go to bed']);
    expect(labels(sleepOffShift(day, NIGHT, NIGHT))).toEqual(['Walk']);
  });
  it('a day shift, or no work, leaves both', () => {
    expect(labels(sleepOffShift(day, NINE, null))).toEqual(['Wake up', 'Walk', 'Go to bed']);
    expect(labels(sleepOffShift(day, NINE, NINE))).toEqual(['Wake up', 'Walk', 'Go to bed']);
    expect(labels(sleepOffShift(day, null, null))).toEqual(['Wake up', 'Walk', 'Go to bed']);
  });
  it('the edges: waking as a shift ends is still at work; going to bed as one ends, or waking as one starts, is not', () => {
    expect(labels(sleepOffShift([wake('07:00')], null, { s: '23:00', e: '07:00' }))).toEqual([]);
    expect(labels(sleepOffShift([bed('22:30')], { s: '14:00', e: '22:30' }, null))).toEqual(['Go to bed']);
    expect(labels(sleepOffShift([wake('07:00')], { s: '07:00', e: '15:00' }, null))).toEqual(['Wake up']);
    expect(labels(sleepOffShift([bed('19:00')], NIGHT, null))).toEqual([]);
    // A shift ending before waking leaves waking alone.
    expect(labels(sleepOffShift([wake('08:00')], null, { s: '22:00', e: '06:00' }))).toEqual(['Wake up']);
  });
  it('a bedtime after midnight (before waking) counts as that night', () => {
    expect(labels(sleepOffShift([wake('09:00'), bed('00:30')], NIGHT, null))).toEqual(['Wake up']);
    expect(labels(sleepOffShift([wake('09:00'), bed('00:30')], { s: '16:00', e: '00:00' }, null))).toEqual([
      'Wake up',
      'Go to bed',
    ]);
  });
  it('a bedtime before noon with no waking that day is after midnight too', () => {
    expect(labels(sleepOffShift([bed('00:30')], NIGHT, null))).toEqual([]);
    expect(labels(sleepOffShift([bed('00:30')], NINE, null))).toEqual(['Go to bed']);
    expect(labels(sleepOffShift([bed('13:00')], { s: '12:00', e: '20:00' }, null))).toEqual([]);
  });
  it('only the plan’s own wake and bed notes: a note added for the day with another name stays', () => {
    const own: Block = { id: 'x', s: '22:30', e: '', label: 'Call home', kind: 'note' };
    expect(labels(sleepOffShift([own], NIGHT, null))).toEqual(['Call home']);
  });
});

describe('M6: the day as Today reads it', () => {
  const tweak = (c: Cfg): void => {
    for (let d = 0; d < 7; d++) c.schedule[d] = [wake('06:30'), bed('22:30')];
  };
  const save = (w: WorkHours): void => {
    const r = wk.saveWork(cfg(), w, TODAY);
    if (!r.ok) throw new Error(r.problem);
    commit(r);
  };
  const day = (d: string): string[] => labels(dated.blocksFor(d).base);
  it('two nights on, two off: no bedtime on a night, no waking the morning after one', () => {
    useDocs({}, tweak);
    save({
      v: 1,
      mode: 'rota',
      week: Array(7).fill(null),
      rota: { kind: 'onoff', from: TODAY, on: 2, off: 2, types: [{ name: 'Night', ...NIGHT }], days: [0, 0] },
    });
    expect(day(TODAY)).toEqual(['Wake up', 'Work']); // the first night: up as usual, then work
    expect(day(addD(TODAY, 1))).toEqual(['Work']); // the second: still at work at 07:00, at work at 22:30
    expect(day(addD(TODAY, 2))).toEqual(['Go to bed']); // the first day off: still at work at 07:00
    expect(day(addD(TODAY, 3))).toEqual(['Wake up', 'Go to bed']);
    // The Planner's frame still has the week's own waking and bedtime, and so does where breakfast sits.
    expect(frameOf(addD(TODAY, 1))).toMatchObject({ wake: 6 * 60 + 30, bed: 22 * 60 + 30 });
    expect(frameOf(addD(TODAY, 1)).meals.breakfast?.s).toBe('06:30');
    const breakfast = dated.timeline(addD(TODAY, 1)).find((x) => x.k === 'meal' && x.slot === 'breakfast');
    expect(breakfast?.t).toBe('06:30');
  });
  it('G2: two days, two nights, four off: each day’s own shift and the day before’s', () => {
    useDocs({}, (c) => {
      for (let d = 0; d < 7; d++) c.schedule[d] = [wake('06:00'), bed('22:30')];
    });
    save({
      v: 1,
      mode: 'rota',
      week: Array(7).fill(null),
      rota: {
        kind: 'onoff',
        from: TODAY,
        on: 4,
        off: 4,
        types: [
          { name: 'Day', s: '07:00', e: '19:00' },
          { name: 'Night', s: '19:00', e: '07:00' },
        ],
        days: [0, 0, 1, 1],
      },
    });
    expect(Array.from({ length: 8 }, (_, i) => day(addD(TODAY, i)))).toEqual([
      ['Wake up', 'Work', 'Go to bed'], // Day
      ['Wake up', 'Work', 'Go to bed'], // Day
      ['Wake up', 'Work'], // the 1st night: up as usual, no bedtime
      ['Work'], // the 2nd night: the night before runs to 07:00, past waking at 06:00
      ['Go to bed'], // the 1st day off: the night ends at 07:00
      ['Wake up', 'Go to bed'],
      ['Wake up', 'Go to bed'],
      ['Wake up', 'Go to bed'],
    ]);
    // The week's own waking and bedtime still frame the Planner on a night.
    expect(frameOf(addD(TODAY, 3))).toMatchObject({ wake: 6 * 60, bed: 22 * 60 + 30 });
  });
  it('a day shift changes nothing', () => {
    useDocs({}, tweak);
    save({ v: 1, mode: 'same', week: [null, NINE, NINE, NINE, NINE, NINE, null] });
    expect(day(TODAY)).toEqual(['Wake up', 'Work', 'Go to bed']);
    expect(day(addD(TODAY, 1))).toEqual(['Wake up', 'Work', 'Go to bed']);
  });
});

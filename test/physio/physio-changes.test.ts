// "My physio's exercises" (owner, 21 Dec): adding, changing and removing an entry (the form's ranges said beside it,
// never clamped), and ticking each go off for today. Past days never change: ticks are only ever today's, and changing
// or removing an entry leaves every day as it was. Made-up data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { type PxForm, pxGoes } from '../../src/app/lib/changes/physio.ts';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import { errMsg, runUndo, saidMsg, setUi, toastMsg } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { physioOf, PX_MAX } from '../../src/shared/model/physio.ts';
import { MON, useDocs } from '../fixtures.ts';

const TODAY = addD(MON, 30);
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  setUi({ date: TODAY });
});
afterEach(() => vi.useRealTimers());

const form = (o: Partial<PxForm> = {}): PxForm => ({
  n: 'Single-leg stand',
  sets: 3,
  u: 'sec',
  reps: null,
  hold: 30,
  side: true,
  often: { day: 2 },
  kit: '',
  note: 'Eyes open, beside the kitchen worktop.',
  ...o,
});
const entries = () => physioOf(cfg());

describe('adding and changing an entry', () => {
  it('adds it as given, with the note', () => {
    useDocs();
    expect(A.savePhysio(null, form())).toBe(true);
    // The new row is the confirmation: read out, no message (toast plan, 22 Dec).
    expect([toastMsg, saidMsg]).toEqual(['', 'Added']);
    expect(entries()).toHaveLength(1);
    expect(entries()[0]).toMatchObject({
      n: 'Single-leg stand',
      sets: 3,
      u: 'sec',
      hold: 30,
      side: true,
      often: { day: 2 },
      note: 'Eyes open, beside the kitchen worktop.',
    });
    expect(entries()[0]).not.toHaveProperty('reps');
    expect(entries()[0]).not.toHaveProperty('kit');
  });
  it('a library pick keeps its id; reps and a hold for both', () => {
    useDocs();
    A.savePhysio(null, form({ n: 'Dead bug (per side)', lib: 'deadbug', u: 'both', reps: 8, hold: 3, side: false }));
    expect(entries()[0]).toMatchObject({ lib: 'deadbug', u: 'both', reps: 8, hold: 3 });
    expect(entries()[0]).not.toHaveProperty('side');
  });
  it('changing it keeps its id and its place', () => {
    useDocs();
    A.savePhysio(null, form());
    A.savePhysio(null, form({ n: 'Calf raise', u: 'reps', reps: 15, hold: null, often: 'gym' }));
    const id = entries()[0]?.id ?? '';
    expect(A.savePhysio(id, form({ sets: 2, often: { week: 3 } }))).toBe(true);
    expect([toastMsg, saidMsg]).toEqual(['', 'Saved']);
    expect(entries().map((x) => [x.id === id, x.sets, x.often])).toEqual([
      [true, 2, { week: 3 }],
      [false, 3, 'gym'],
    ]);
  });
  it('says what is out of range and keeps nothing (the sheet stays open)', () => {
    useDocs();
    const cases: [Partial<PxForm>, string][] = [
      [{ n: '  ' }, 'Give it a name'],
      [{ sets: 11 }, 'Sets: 1 to 10'],
      // Nothing given (31 Dec): asked for.
      [{ sets: null }, 'Choose the sets'],
      [{ u: 'reps', reps: 51 }, 'Reps: 1 to 50'],
      [{ u: 'both', reps: 0, hold: 5 }, 'Reps: 1 to 50'],
      [{ hold: 301 }, 'Seconds: 1 to 300'],
      [{ hold: 2.5 }, 'Seconds: 1 to 300'],
      [{ often: { day: 13 } }, 'Times a day: 1 to 12'],
      [{ often: { week: 0 } }, 'Days a week: 1 to 7'],
    ];
    for (const [o, msg] of cases) {
      expect(A.savePhysio(null, form(o))).toBe(false);
      expect([o, errMsg]).toEqual([o, msg]);
    }
    expect(cfg()).not.toHaveProperty('physio');
  });
  it('at most PX_MAX entries', () => {
    useDocs();
    for (let i = 0; i < PX_MAX; i++) expect(A.savePhysio(null, form({ n: `Exercise ${i}` }))).toBe(true);
    expect(A.savePhysio(null, form())).toBe(false);
    expect(errMsg).toBe(`You can have up to ${PX_MAX}`);
  });
  it('removing it offers Undo, which brings it back', () => {
    useDocs();
    A.savePhysio(null, form());
    const id = entries()[0]?.id ?? '';
    A.removePhysio(id);
    expect(toastMsg).toBe('Removed');
    expect(entries()).toEqual([]);
    runUndo();
    expect(entries().map((x) => x.id)).toEqual([id]);
  });
  // Two phones (review, 21 Dec): each entry carries when it was last added or changed, and a removal its time, so the
  // other phone's older copy can't bring it back.
  it('adding and changing an entry say when; removing it keeps its time', () => {
    useDocs();
    const t0 = Date.now();
    A.savePhysio(null, form());
    A.savePhysio(null, form({ n: 'Calf raise' }));
    const [a, b] = entries();
    expect([a?.at, b?.at]).toEqual([t0, t0]);
    vi.advanceTimersByTime(60_000);
    A.savePhysio(a?.id ?? '', form({ sets: 2 }));
    expect(entries().map((x) => x.at)).toEqual([t0 + 60_000, t0]);
    vi.advanceTimersByTime(60_000);
    A.removePhysio(b?.id ?? '');
    expect(cfg().physio?.gone).toEqual({ [b?.id ?? '']: t0 + 120_000 });
  });
  it('Undo of a removal brings it back in its place as changed now, and its removal goes', () => {
    useDocs();
    A.savePhysio(null, form());
    A.savePhysio(null, form({ n: 'Calf raise' }));
    const ids = entries().map((x) => x.id),
      t0 = Date.now();
    vi.advanceTimersByTime(60_000);
    A.removePhysio(ids[0] ?? '');
    vi.advanceTimersByTime(5000);
    runUndo();
    expect(entries().map((x) => x.id)).toEqual(ids);
    expect(entries()[0]?.at).toBe(t0 + 65_000);
    expect(cfg().physio).not.toHaveProperty('gone');
  });
});

describe('ticking each go off', () => {
  it('one tick a go: twice a day takes two, then no more', () => {
    useDocs();
    A.savePhysio(null, form());
    const id = entries()[0]?.id ?? '';
    A.physioTick(id, true);
    expect(readDay(TODAY).px).toEqual({ [id]: 1 });
    A.physioTick(id, true);
    A.physioTick(id, true);
    expect(pxGoes(TODAY, id)).toBe(2);
    A.physioTick(id, false);
    expect(pxGoes(TODAY, id)).toBe(1);
    A.physioTick(id, false);
    expect(readDay(TODAY)).not.toHaveProperty('px');
  });
  it('the timer’s go counts one, never past the day’s goes', () => {
    useDocs();
    A.savePhysio(null, form({ often: { day: 1 } }));
    const id = entries()[0]?.id ?? '';
    expect(A.physioGo(id)).toBe(true);
    expect(A.physioGo(id)).toBe(false);
    expect(pxGoes(TODAY, id)).toBe(1);
  });
  it('always today, whatever day the screen shows; an entry gone ticks nothing', () => {
    useDocs();
    A.savePhysio(null, form());
    const id = entries()[0]?.id ?? '';
    setUi({ date: addD(TODAY, -2) });
    A.physioTick(id, true);
    expect(readDay(addD(TODAY, -2))).not.toHaveProperty('px');
    expect(pxGoes(TODAY, id)).toBe(1);
    A.physioTick('gone', true);
    expect(readDay(TODAY).px).toEqual({ [id]: 1 });
  });
});

describe('past days never change', () => {
  it('changing or removing an entry leaves every day’s ticks as they were', () => {
    const y = addD(TODAY, -1);
    useDocs({ [y]: { px: { p1: 2 }, brisk: 20 } }, (c) => {
      c.physio = {
        v: 1,
        items: [{ id: 'p1', n: 'Single-leg stand', sets: 3, u: 'sec', hold: 30, side: true, often: { day: 2 } }],
      };
    });
    const before = JSON.stringify(readDay(y));
    A.physioTick('p1', true);
    A.savePhysio('p1', form({ often: { day: 1 }, sets: 1 }));
    A.removePhysio('p1');
    expect(JSON.stringify(readDay(y))).toBe(before);
    expect(readDay(TODAY).px).toEqual({ p1: 1 });
  });
});

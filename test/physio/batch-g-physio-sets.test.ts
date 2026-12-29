// Physio entries count towards weekly sets (agreed Q2, 19 Dec; Tom's review, 28 Dec, item 20; batch G, the approved
// mockup's frame (c)): an entry picked from the library and done with gym sessions counts as sets for its muscles. If
// that takes a muscle past the weekly limit, the app takes sets off its own accessory lifts and says which, with Undo
// ("Calf raise from your physio counts towards calves. Taken off: 2 sets of standing calf raise (Lower A, Lower B).").
// The physio's numbers are never changed; a typed-in entry counts nothing. Workout rows say "+ 2 from your physio".
// Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import type { PxForm } from '../../src/app/lib/changes/physio.ts';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import { runUndo, setUi, toastMsg } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { chooseSplit, exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import type { PhysioItem } from '../../src/shared/model/physio.ts';
import { physioOf } from '../../src/shared/model/physio.ts';
import { fromSplit } from '../../src/shared/model/ownsplit.ts';
import { counts, physioWeekly, trimForPhysio, trimNote } from '../../src/shared/model/physiosets.ts';
import { buildSplit, MUSCLES, SET_BANDS, weeklySets } from '../../src/shared/model/splits.ts';
import type { Workout } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const TODAY = addD(MON, 30);
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  setUi({ date: TODAY });
});
afterEach(() => vi.useRealTimers());

const item = (o: Partial<PhysioItem> = {}): PhysioItem => ({
  id: 'px1',
  n: 'Calf raise',
  lib: 'calf',
  sets: 2,
  u: 'reps',
  reps: 15,
  often: 'gym',
  ...o,
});
const form = (o: Partial<PxForm> = {}): PxForm => ({
  n: 'Calf raise',
  lib: 'calf',
  sets: 2,
  u: 'reps',
  reps: 15,
  hold: null,
  side: false,
  often: 'gym',
  kit: '',
  note: '',
  ...o,
});
function ok<T>(r: { ok: true; cfg: T } | { ok: false; problem: string }): T {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
}
/** Upper/lower, four days, new to lifting (a limit of 10 sets a muscle): a standing calf raise in each lower day. */
const ul4 = () => buildSplit('ul4', { level: 'new' }) as NonNullable<ReturnType<typeof buildSplit>>;

describe('what counts', () => {
  it('a library lift done with gym sessions counts; a typed-in one, or one done on its own days, doesn’t', () => {
    expect(counts(item())).toBe(true);
    expect(counts(item({ lib: undefined }))).toBe(false);
    expect(counts(item({ often: { week: 3 } }))).toBe(false);
    expect(counts(item({ often: { day: 2 } }))).toBe(false);
    // Inner-thigh work, which no muscle in the list fits, counts nothing (as the workouts' own).
    expect(counts(item({ lib: 'adduction' }))).toBe(false);
  });
  it('its sets with every gym session: 2 sets and 4 workouts a week are 8 calf sets', () => {
    const w = physioWeekly([item()], 4);
    expect(w.calves).toBe(8);
    expect(MUSCLES.filter((m) => m !== 'calves' && w[m] > 0)).toEqual([]);
  });
});

describe('taking the app’s own accessory sets off', () => {
  it('past the limit: sets come off the calf raises until it is back at it, and the note says which', () => {
    const b = ul4(),
      before = weeklySets(b.workouts, b.order, b.lifts).calves;
    expect(before).toBe(4);
    const t = trimForPhysio(b.workouts, b.order, b.lifts, [item()], SET_BANDS.new.cap);
    expect(weeklySets(t.workouts, b.order, b.lifts).calves + 8).toBe(10);
    expect(t.taken).toEqual([
      { id: 'calf', n: 'Standing calf raise', sets: 2, workouts: ['Lower A', 'Lower B'], gone: false, out: [] },
    ]);
    expect(t.muscles).toEqual(['calves']);
    expect(trimNote(item(), t)).toBe(
      'Calf raise from your physio counts towards calves. Taken off: 2 sets of standing calf raise (Lower A, Lower B).',
    );
    // A plural name reads as one: "Calf raises … count".
    expect(trimNote(item({ n: 'Calf raises' }), t)).toMatch(/^Calf raises from your physio count towards calves\./);
  });
  it('within the limit: nothing is taken off and nothing is said', () => {
    const b = ul4(),
      t = trimForPhysio(b.workouts, b.order, b.lifts, [item({ sets: 1 })], SET_BANDS.new.cap);
    expect(t.taken).toEqual([]);
    expect(t.workouts).toEqual(b.workouts);
    expect(trimNote(item(), t)).toBeNull();
  });
  it('a typed-in entry counts nothing, however many sets', () => {
    const b = ul4(),
      t = trimForPhysio(b.workouts, b.order, b.lifts, [item({ lib: undefined, sets: 10 })], SET_BANDS.new.cap);
    expect(t.taken).toEqual([]);
  });
  it('only accessory lifts of that muscle change; a lift at one set comes out; a workout keeps three exercises', () => {
    const b = ul4(),
      t = trimForPhysio(b.workouts, b.order, b.lifts, [item({ sets: 5 })], SET_BANDS.new.cap);
    // 20 from the physio alone: every calf set of the app's goes, the lifts coming out where a workout has room.
    expect(t.taken[0]?.gone).toBe(true);
    expect(trimNote(item({ sets: 5 }), t)).toMatch(
      /standing calf raise \(Lower A, Lower B\), now out of Lower A and Lower B\.$/,
    );
    for (const k of b.order) {
      const was = b.workouts[k] as Workout,
        now = t.workouts[k] as Workout;
      expect(now.items.length).toBeGreaterThanOrEqual(3);
      for (const e of now.items) {
        const old = was.items.find((x) => x.id === e.id);
        if (e.id !== 'calf') expect(e).toEqual(old);
      }
    }
  });
  it('the entries themselves are never changed, nor the workouts given', () => {
    const b = ul4(),
      given = structuredClone(b.workouts),
      items = [item({ sets: 5 })],
      copy = structuredClone(items);
    trimForPhysio(b.workouts, b.order, b.lifts, items, SET_BANDS.new.cap);
    expect(items).toEqual(copy);
    expect(b.workouts).toEqual(given);
  });
});

describe('adding an entry from the library (agreed Q2)', () => {
  const setUp = (id: 'ul4' | 'own' = 'ul4') => {
    useDocs();
    putPlan(ok(chooseSplit(cfg(), { id: 'ul4', level: 'new' }, MON)));
    if (id === 'own') putPlan(ok(chooseSplit(cfg(), { id: 'own', own: fromSplit('ul4', { level: 'new' }) }, MON)));
  };
  it('takes the sets off, says so, and Undo puts the workouts back; the entry stays exactly as given', () => {
    setUp();
    const was = structuredClone(cfg().workouts);
    expect(A.savePhysio(null, form())).toBe(true);
    expect(toastMsg).toBe(
      'Calf raise from your physio counts towards calves. Taken off: 2 sets of standing calf raise (Lower A, Lower B).',
    );
    const calf = (k: string) => cfg().workouts[k]?.items.find((e) => e.id === 'calf')?.sets;
    expect(
      cfg()
        .order.map(calf)
        .filter((x) => x != null),
    ).toEqual([1, 1]);
    expect(physioOf(cfg())[0]).toMatchObject({ n: 'Calf raise', lib: 'calf', sets: 2, reps: 15, often: 'gym' });
    runUndo();
    expect(cfg().workouts).toEqual(was);
    expect(physioOf(cfg())).toHaveLength(1);
    expect(physioOf(cfg())[0]).toMatchObject({ sets: 2, reps: 15 });
  });
  it('changing an entry to gym sessions counts it then', () => {
    setUp();
    A.savePhysio(null, form({ often: { week: 3 } }));
    expect(toastMsg).toBe('');
    A.savePhysio(physioOf(cfg())[0]?.id ?? '', form());
    expect(toastMsg).toMatch(/^Calf raise from your physio counts towards calves\. Taken off: /);
  });
  it('a typed-in entry, or your own split: nothing is taken off', () => {
    setUp();
    const was = structuredClone(cfg().workouts);
    A.savePhysio(null, form({ lib: undefined, sets: 5 }));
    expect(toastMsg).toBe('');
    expect(cfg().workouts).toEqual(was);
    setUp('own');
    expect(exerciseOf(cfg()).plan?.split?.id).toBe('own');
    const own = structuredClone(cfg().workouts);
    A.savePhysio(null, form({ sets: 5 }));
    expect(toastMsg).toBe('');
    expect(cfg().workouts).toEqual(own);
  });
});

describe('workout rows say what the physio adds (item 20)', () => {
  it('“+ 2 from your physio” on each workout the entries join (those done with gym sessions)', async () => {
    useDocs();
    putPlan(ok(chooseSplit(cfg(), { id: 'ul4', level: 'some' }, MON)));
    const m = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/train/Programme.tsx', import.meta.url))
      )) as Record<string, FunctionComponent>,
      draw = () => renderToStaticMarkup(createElement(m.ProgrammePage as FunctionComponent));
    expect(draw()).not.toContain('from your physio');
    A.savePhysio(null, form({ sets: 1 }));
    A.savePhysio(null, form({ n: 'Clamshell (per side)', lib: undefined, sets: 2, reps: 12 }));
    A.savePhysio(null, form({ n: 'Single-leg stand', lib: undefined, often: { day: 2 } }));
    const h = draw();
    expect(h.match(/\+ 2 from your physio/g)).toHaveLength(cfg().order.length);
  });
});

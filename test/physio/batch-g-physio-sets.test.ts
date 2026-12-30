// Physio entries count towards weekly sets (agreed Q2, 19 Dec; Tom's review, 28 Dec, item 20; batch G and its review):
// an entry picked from the library and done with gym sessions counts as sets for the muscles its counting uses. If that
// takes a muscle past the weekly limit, the app takes sets off its own accessory lifts (never one added, swapped or
// changed by hand; never a lift out) and says which, on the page, with Undo. The sets go back when the entry stops
// counting, and a new set of workouts is counted again and said. The physio's numbers never change; a typed-in entry
// counts nothing; past days stay as they were. Workout rows say "+ 2 from your physio". Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import type { PxForm } from '../../src/app/lib/changes/physio.ts';
import * as exCh from '../../src/app/lib/changes/exercise.ts';
import { addExercise, type ExerciseEdit, saveExercise } from '../../src/app/lib/changes/plan.ts';
import { meta } from '../../src/shared/model/defaults.ts';
import { cfg, putPlan, readDay } from '../../src/app/lib/docs.ts';
import { pxNote, putAwayPxNote } from '../../src/app/lib/pxnote.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { chooseSplit, exerciseOf, exerciseOn } from '../../src/shared/model/exerciseplan.ts';
import { fromSplit } from '../../src/shared/model/ownsplit.ts';
import type { PhysioItem } from '../../src/shared/model/physio.ts';
import { cleanPhysio, physioOf } from '../../src/shared/model/physio.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import {
  counts,
  countsTowards,
  physioWeekly,
  setsTaken,
  trimForPhysio,
  trimNote,
  untrimmed,
} from '../../src/shared/model/physiosets.ts';
import { buildSplit, MUSCLES, SET_BANDS, weeklySets } from '../../src/shared/model/splits.ts';
import type { Day, Workout } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const TODAY = addD(MON, 30);
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  setUi({ date: TODAY });
  putAwayPxNote();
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
const NOTE =
  'Calf raise from your physio counts towards calves. Taken off: 2 sets of standing calf raise (Lower A, Lower B).';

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
  it('the muscles it counts towards are the ones the counting uses: a bench press, chest, triceps and shoulders', () => {
    expect(countsTowards(item({ n: 'Bench press', lib: 'bench' }))).toEqual(['chest', 'triceps', 'shoulders']);
  });
});

describe('taking the app’s own accessory sets off', () => {
  it('past the limit: sets come off the calf raises until it is back at it, each kept on its lift', () => {
    const b = ul4();
    expect(weeklySets(b.workouts, b.order, b.lifts).calves).toBe(4);
    const t = trimForPhysio(b.workouts, b.order, b.lifts, [item()], SET_BANDS.new.cap);
    expect(weeklySets(t.workouts, b.order, b.lifts).calves + 8).toBe(10);
    expect(t.taken).toEqual([{ id: 'calf', n: 'Standing calf raise', sets: 2, workouts: ['Lower A', 'Lower B'] }]);
    expect(t.muscles).toEqual(['calves']);
    expect(trimNote([item()], t.taken)).toBe(NOTE);
    // A plural name reads as one: "Calf raises … count".
    expect(trimNote([item({ n: 'Calf raises' })], t.taken)).toMatch(
      /^Calf raises from your physio count towards calves\./,
    );
    // Put back: exactly as built.
    expect(untrimmed(t.workouts)).toEqual(b.workouts);
  });
  it('the note names every muscle the entry is counted towards (review S5)', () => {
    const b = ul4(),
      bench = item({ n: 'Bench press', lib: 'bench', sets: 3 }),
      t = trimForPhysio(b.workouts, b.order, b.lifts, [bench], SET_BANDS.new.cap);
    expect(t.taken.length).toBeGreaterThan(0);
    expect(trimNote([bench], t.taken)).toMatch(
      /^Bench press from your physio counts towards chest, triceps and shoulders\. Taken off: /,
    );
  });
  it('within the limit, or a typed-in entry: nothing is taken off', () => {
    const b = ul4();
    expect(trimForPhysio(b.workouts, b.order, b.lifts, [item({ sets: 1 })], SET_BANDS.new.cap).taken).toEqual([]);
    expect(
      trimForPhysio(b.workouts, b.order, b.lifts, [item({ lib: undefined, sets: 10 })], SET_BANDS.new.cap).taken,
    ).toEqual([]);
  });
  it('never takes a lift out: a three-exercise workout keeps all three, each at one set at least', () => {
    // A workout of three lifts, its calf raise at 2 sets: however many the physio adds, it stays, at 1 set.
    const w: Record<string, Workout> = {
        a: {
          name: 'Short',
          lower: true,
          mins: 30,
          items: [
            { id: 'squat', n: 'Back squat', sets: 2, lo: 6, hi: 8, w: null, step: 2.5 },
            { id: 'rdl', n: 'Romanian deadlift', sets: 2, lo: 8, hi: 10, w: null, step: 2.5 },
            { id: 'calf', n: 'Standing calf raise', sets: 2, lo: 10, hi: 15, w: null, step: 2.5 },
          ],
        },
      },
      t = trimForPhysio(w, ['a'], 3, [item({ sets: 6 })], SET_BANDS.new.cap);
    expect(t.workouts.a?.items.map((e) => [e.id, e.sets])).toEqual([
      ['squat', 2],
      ['rdl', 2],
      ['calf', 1],
    ]);
  });
  it('only the app’s own lifts: one changed or added by hand is never taken from (review S7)', () => {
    const b = ul4(),
      t = trimForPhysio(b.workouts, b.order, b.lifts, [item()], SET_BANDS.new.cap, (k) => k !== 'lowa');
    // Lower A's calf raise counts as the person's: only Lower B's gives sets.
    expect(t.workouts.lowa?.items.find((e) => e.id === 'calf')?.px).toBeUndefined();
    expect(setsTaken(t.workouts, b.order)).toEqual([
      { id: 'calf', n: 'Standing calf raise', sets: 1, workouts: ['Lower B'] },
    ]);
  });
  it('the entries and the workouts given are never changed', () => {
    const b = ul4(),
      given = structuredClone(b.workouts),
      items = [item({ sets: 5 })],
      copy = structuredClone(items);
    trimForPhysio(b.workouts, b.order, b.lifts, items, SET_BANDS.new.cap);
    expect(items).toEqual(copy);
    expect(b.workouts).toEqual(given);
  });
});

describe('in the app (agreed Q2; review S4, S6)', () => {
  const setUp = (id: 'ul4' | 'own' = 'ul4', days: Record<string, Day> = {}) => {
    useDocs(days);
    putPlan(ok(chooseSplit(cfg(), { id: 'ul4', level: 'new' }, MON)));
    if (id === 'own') putPlan(ok(chooseSplit(cfg(), { id: 'own', own: fromSplit('ul4', { level: 'new' }) }, MON)));
  };
  const calfSets = (): number[] =>
    cfg()
      .order.map((k) => cfg().workouts[k]?.items.find((e) => e.id === 'calf')?.sets)
      .filter((x): x is number => x != null);
  it('takes the sets off and says so on the page until put away; Undo puts the workouts back; the entry stays', () => {
    setUp();
    const was = structuredClone(cfg().workouts);
    expect(A.savePhysio(null, form())).toBe(true);
    expect(pxNote()?.text).toBe(NOTE);
    expect(calfSets()).toEqual([1, 1]);
    expect(physioOf(cfg())[0]).toMatchObject({ n: 'Calf raise', lib: 'calf', sets: 2, reps: 15, often: 'gym' });
    expect(pxNote()?.undo?.()).toBeUndefined();
    expect(cfg().workouts).toEqual(was);
    expect(physioOf(cfg())).toHaveLength(1);
  });
  it('removing the entry puts the sets back, and says so', () => {
    setUp();
    A.savePhysio(null, form());
    A.removePhysio(physioOf(cfg())[0]?.id ?? '');
    expect(calfSets()).toEqual([2, 2]);
    expect(pxNote()?.text).toBe(
      'Calf raise is off the list. Back in your workouts: 2 sets of standing calf raise (Lower A, Lower B).',
    );
  });
  it('moving it off gym sessions puts the sets back too', () => {
    setUp();
    A.savePhysio(null, form());
    A.savePhysio(physioOf(cfg())[0]?.id ?? '', form({ often: { week: 3 } }));
    expect(calfSets()).toEqual([2, 2]);
    expect(pxNote()?.text).toMatch(/^Calf raise isn’t done with gym sessions now\. Back in your workouts: 2 sets/);
  });
  it('a programme rebuilt (Change programme) is counted again, and said with Undo', async () => {
    setUp();
    A.savePhysio(null, form());
    putAwayPxNote();
    // A new length rebuilds the workouts with every set back: they are counted again as the plan is saved.
    expect(exCh.chooseSplit({ id: 'ul4', level: 'new', length: 60 }).ok).toBe(true);
    await Promise.resolve();
    expect(calfSets()).toEqual([1, 1]);
    expect(pxNote()?.text).toBe(NOTE);
    expect(pxNote()?.undo).not.toBeNull();
  });
  it('an entry added before there is a split counts once the split is chosen', async () => {
    useDocs();
    A.savePhysio(null, form());
    expect(pxNote()).toBeNull();
    expect(exCh.chooseSplit({ id: 'ul4', level: 'new' }).ok).toBe(true);
    await Promise.resolve();
    expect(calfSets()).toEqual([1, 1]);
    expect(pxNote()?.text).toBe(NOTE);
  });
  it('sets changed by hand are the person’s: never taken off, and never put back over their numbers', () => {
    setUp();
    const k = 'lowa',
      i = cfg().workouts[k]?.items.findIndex((e) => e.id === 'calf') ?? -1,
      e = cfg().workouts[k]?.items[i];
    if (!e) throw new Error('no calf raise');
    saveExercise(k, i, { ...asSheet(k, i), sets: 3 });
    A.savePhysio(null, form({ sets: 3 }));
    // Lower A's 3 sets are the person's; only Lower B's (as built) gives.
    expect(calfSets()).toEqual([3, 1]);
  });
  it('a typed-in entry, or your own split: nothing is taken off', () => {
    setUp();
    const was = structuredClone(cfg().workouts);
    A.savePhysio(null, form({ lib: undefined, sets: 5 }));
    expect(pxNote()).toBeNull();
    expect(cfg().workouts).toEqual(was);
    setUp('own');
    expect(exerciseOf(cfg()).plan?.split?.id).toBe('own');
    const own = structuredClone(cfg().workouts);
    A.savePhysio(null, form({ sets: 5 }));
    expect(pxNote()).toBeNull();
    expect(cfg().workouts).toEqual(own);
  });
  it('past days stay as they were: their records, their plan and the dated history (review S8)', () => {
    const past = addD(TODAY, -3),
      day = { gym: { choice: 'lowa', done: true, sets: { calf: [{ w: 20, r: 12 }] } } } as unknown as Day;
    setUp('ul4', { [past]: day });
    const before = {
      rec: JSON.stringify(readDay(past)),
      plan: JSON.stringify(exerciseOn(cfg(), past)),
      history: JSON.stringify((cfg() as { history?: unknown }).history ?? null),
    };
    A.savePhysio(null, form());
    expect(calfSets()).toEqual([1, 1]);
    expect(JSON.stringify(readDay(past))).toBe(before.rec);
    expect(JSON.stringify(exerciseOn(cfg(), past))).toBe(before.plan);
    expect(JSON.stringify((cfg() as { history?: unknown }).history ?? null)).toBe(before.history);
  });
});

describe('workout rows and the note on the page (item 20; review S6)', () => {
  const draw = async (file: string, name: string): Promise<string> => {
    const m = (await import(/* @vite-ignore */ fileURLToPath(new URL(file, import.meta.url)))) as Record<
      string,
      FunctionComponent
    >;
    return renderToStaticMarkup(createElement(m[name] as FunctionComponent));
  };
  it('“+ 2 from your physio” on each workout the entries join, and the note under the workouts', async () => {
    useDocs();
    putPlan(ok(chooseSplit(cfg(), { id: 'ul4', level: 'new' }, MON)));
    const page = () => draw('../../src/app/views/train/Programme.tsx', 'ProgrammePage');
    expect(await page()).not.toContain('from your physio');
    A.savePhysio(null, form());
    A.savePhysio(null, form({ n: 'Clamshell (per side)', lib: undefined, sets: 2, reps: 12 }));
    A.savePhysio(null, form({ n: 'Single-leg stand', lib: undefined, often: { day: 2 } }));
    const h = await page();
    expect(h.match(/\+ 2 from your physio/g)).toHaveLength(cfg().order.length);
    expect(h).toContain('class="card coachcard pxnote"');
    expect(h).toContain('>Undo</button>');
    putAwayPxNote();
    expect(await page()).not.toContain('pxnote');
  });
});

/** What Edit exercise sends on Save for a lift, with nothing touched: every box as the sheet fills it (gym.tsx
 *  ExerciseSheet), the cue from the library when the lift has none of its own (third review, M1). */
function asSheet(k: string, i: number): ExerciseEdit {
  const e = cfg().workouts[k]?.items[i];
  if (!e) throw new Error(`no lift ${k} ${i}`);
  const str = (v: number | null | undefined) => (v == null ? '' : String(v)),
    num = (v: string): number | null => (v.trim() === '' ? null : Number(v)),
    hold = String(e.hold ?? 0),
    u = e.u === 'sec' ? 'sec' : 'reps';
  return {
    n: e.n,
    sets: num(str(e.sets)),
    lo: num(str(e.lo)),
    hi: num(str(e.hi)),
    w: num(str(e.w)),
    step: num(str(e.step)),
    blk: e.blk?.join(',') ?? '',
    cue: meta(e).cue,
    u,
    hold: u === 'sec' || hold === '0' ? null : num(hold),
    side: !!e.side,
  };
}
describe('third review: a Save in Edit exercise with nothing changed is no change (M1)', () => {
  it.each(['ul4', 'fb2'] as const)(
    'every lift of %s saved as the sheet sends it: none changed by hand; a trimmed one stays',
    (id) => {
      useDocs();
      putPlan(ok(chooseSplit(cfg(), { id, level: 'new' }, MON)));
      A.savePhysio(null, form());
      const before = structuredClone(cfg().workouts);
      for (const k of cfg().order)
        for (let i = 0; i < (cfg().workouts[k]?.items.length ?? 0); i++) saveExercise(k, i, asSheet(k, i));
      for (const k of cfg().order)
        for (const [i, e] of (cfg().workouts[k]?.items ?? []).entries()) {
          expect(e.hand, `${k} ${e.id}`).toBeUndefined();
          expect([e.sets, e.px], `${k} ${e.id}`).toEqual([before[k]?.items[i]?.sets, before[k]?.items[i]?.px]);
        }
      expect(before).toEqual(cfg().workouts);
      const trimmed = Object.values(cfg().workouts).flatMap((w) => w.items.filter((e) => e.px));
      if (id === 'ul4') expect(trimmed.length).toBeGreaterThan(0); // the calf raise, taken for the entry's calf work
    },
  );
});
describe('re-review: hand edits, other phones and loading (N2, S1, S2, S5)', () => {
  const setUp = () => {
    useDocs();
    putPlan(ok(chooseSplit(cfg(), { id: 'ul4', level: 'new' }, MON)));
    A.savePhysio(null, form());
  };
  const calf = (k: string) => cfg().workouts[k]?.items.find((e) => e.id === 'calf');
  const edit = (k: string, o: Partial<{ sets: number; lo: number; w: number | null }>, id = 'calf') => {
    const i = cfg().workouts[k]?.items.findIndex((e) => e.id === id) ?? -1;
    saveExercise(k, i, { ...asSheet(k, i), ...o });
  };
  it('saving a trimmed lift with nothing changed keeps what was taken, and it comes back when the entry goes (N2)', async () => {
    setUp();
    expect(calf('lowa')).toMatchObject({ sets: 1, px: 1 });
    edit('lowa', {});
    await Promise.resolve();
    expect(calf('lowa')).toMatchObject({ sets: 1, px: 1 });
    expect(calf('lowa')?.hand).toBeUndefined();
    A.removePhysio(physioOf(cfg())[0]?.id ?? '');
    expect(calf('lowa')?.sets).toBe(2);
    expect(calf('lowb')?.sets).toBe(2);
  });
  it('a lift whose sets or reps are changed by hand is the person’s: its sets come back and it is never trimmed again (S1; 29 Dec)', async () => {
    setUp();
    // The reps only: the lift is the person's now, its taken set back.
    edit('lowa', { lo: 12 });
    await Promise.resolve();
    expect(calf('lowa')).toMatchObject({ sets: 2, lo: 12, hand: true });
    expect(calf('lowa')?.px).toBeUndefined();
    // Set back to the number it was built with: still the person's, not trimmed again.
    edit('lowb', { sets: 2 });
    await Promise.resolve();
    expect(calf('lowb')).toMatchObject({ sets: 2, hand: true });
    A.savePhysio(physioOf(cfg())[0]?.id ?? '', form({ sets: 3 }));
    expect(calf('lowa')?.sets).toBe(2);
    expect(calf('lowb')?.sets).toBe(2);
  });
  it('the weight, the cue or the unit changed: still the app’s own lift, so what was taken stays (Tom, 29 Dec)', async () => {
    setUp();
    expect(calf('lowa')).toMatchObject({ sets: 1, px: 1 });
    edit('lowa', { w: 30 });
    await Promise.resolve();
    expect(calf('lowa')).toMatchObject({ sets: 1, px: 1, w: 30 });
    expect(calf('lowa')?.hand).toBeUndefined();
    const i = cfg().workouts.lowa?.items.findIndex((e) => e.id === 'calf') ?? -1;
    saveExercise('lowa', i, { ...asSheet('lowa', i), cue: 'Slow on the way down.' });
    await Promise.resolve();
    expect(calf('lowa')).toMatchObject({ sets: 1, px: 1, cue: 'Slow on the way down.' });
    expect(calf('lowa')?.hand).toBeUndefined();
    // The unit, on a lift of the person's own making (a library lift keeps the library's): counted in seconds now,
    // and still not marked as changed by hand.
    const j = addExercise('lowa');
    saveExercise('lowa', j, { ...asSheet('lowa', j), u: 'sec' });
    expect(cfg().workouts.lowa?.items[j]?.u).toBe('sec');
    expect(cfg().workouts.lowa?.items[j]?.hand).toBeUndefined();
    // The entry gone: the app's own set comes back, the person's weight and cue kept.
    A.removePhysio(physioOf(cfg())[0]?.id ?? '');
    expect(calf('lowa')).toMatchObject({ sets: 2, w: 30, cue: 'Slow on the way down.' });
  });
  it('a lift with its own rest, its weight changed: still the app’s own (Tom, 29 Dec)', () => {
    setUp();
    const k = cfg().order.find((x) => cfg().workouts[x]?.items.some((e) => e.rest != null)) ?? '',
      i = cfg().workouts[k]?.items.findIndex((e) => e.rest != null) ?? -1;
    expect(i).toBeGreaterThanOrEqual(0);
    saveExercise(k, i, { ...asSheet(k, i), w: 40 });
    expect(cfg().workouts[k]?.items[i]).toMatchObject({ w: 40 });
    expect(cfg().workouts[k]?.items[i]?.hand).toBeUndefined();
  });
  it('an entry gone on another phone (the merged list) is counted again at the next save: the sets come back (S2)', async () => {
    setUp();
    expect(calf('lowa')?.sets).toBe(1);
    // As a merge leaves it: the entry gone, the workouts and the fingerprint as they were.
    const c = cfg();
    c.physio = { ...(c.physio as NonNullable<typeof c.physio>), items: [] };
    putPlan(c);
    await Promise.resolve();
    expect(calf('lowa')?.sets).toBe(2);
    expect(calf('lowb')?.sets).toBe(2);
  });
  it('what was taken, a change by hand and the fingerprint all survive a load (S5)', () => {
    setUp();
    edit('lowb', { lo: 12 });
    const loaded = cleanCfg(JSON.parse(JSON.stringify(cfg())));
    expect(loaded.workouts.lowa?.items.find((e) => e.id === 'calf')).toMatchObject({ sets: 1, px: 1 });
    expect(loaded.workouts.lowb?.items.find((e) => e.id === 'calf')?.hand).toBe(true);
    expect(cleanPhysio(cfg().physio)?.seen).toBe(cfg().physio?.seen);
    expect(cfg().physio?.seen).toMatch(/^[a-z0-9]+$/);
  });
});

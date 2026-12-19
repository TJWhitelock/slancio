// Phase L4 screens: the split's easier weeks in the workouts (exFor), the split picker's weekdays, Pick a programme
// dropping the split (Undo brings it back), "Your own" split's draft and its checks, the cardio clash card's second
// way to accept ("Make it easy"), ticking cardio off with a time or distance, and the Exercise tab's and pages' screen
// reader names. Made-up data only.
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { acceptAltCard } from '../../src/app/lib/changes/goals.ts';
import { cfg, putPlan, readDay } from '../../src/app/lib/docs.ts';
import { cardioCardsNow, cardioPlannedOn, exercisePlan } from '../../src/app/lib/exercise.ts';
import { dropOwn, editOwn, ownDraft, ownProblem, setOwnDays, startOwn, usualDays } from '../../src/app/lib/ownedit.ts';
import { exFor } from '../../src/app/lib/plan.ts';
import { _setConfirmedForTest } from '../../src/app/lib/sync.ts';
import { runUndo, setUi, toastMsg } from '../../src/app/lib/ui.ts';
import { easierSets } from '../../src/shared/model/cadence.ts';
import { type CardioPlan, defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { chooseSplit, clearSplit, saveCardio, setGymCadence } from '../../src/shared/model/exerciseplan.ts';
import { addDay, moveExerciseTo, removeExercise } from '../../src/shared/model/ownsplit.ts';
import { cleanAnswers } from '../../src/shared/model/trainer.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const D = (n: number): string => addD(MON, n);
const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
let TODAY = D(30);
const at = (d: string): void => {
  TODAY = d;
  vi.setSystemTime(new Date(`${d}T10:00:00`));
  setUi({ date: d });
};
beforeEach(() => {
  vi.useFakeTimers();
  at(D(30));
  dropOwn();
});
afterEach(() => {
  vi.useRealTimers();
  _setConfirmedForTest(false);
});
const sets = (k: string, d: string): number[] => exFor(k, d).map((e) => e.sets);

describe('exFor follows the split’s easier weeks (L4 left this for the screens)', () => {
  it('fewer sets in the easier week at the same weights, none in a build week, and days gone by keep it', () => {
    useDocs();
    // Full body 3 from MON, 3 + 1: the fourth week (D(21) to D(27)) is the easier one.
    putPlan(ok(chooseSplit(cfg(), { id: 'fb3', cadence: 3 }, MON)));
    const k = cfg().order[0] ?? '',
      full = (cfg().workouts[k]?.items ?? []).map((e) => e.sets);
    expect(full.length).toBeGreaterThan(0);
    expect(sets(k, D(16))).toEqual(full);
    expect(sets(k, D(23))).toEqual(full.map(easierSets));
    expect(sets(k, D(23)).some((n, i) => n < (full[i] ?? 0))).toBe(true);
    expect(exFor(k, D(23)).map((e) => e.w)).toEqual(exFor(k, D(16)).map((e) => e.w));
    expect(sets(k, D(30))).toEqual(full);
    // Changes made later never alter a week gone by: the cadence from today, then the split dropped.
    putPlan(ok(setGymCadence(cfg(), 5, D(30))));
    expect(sets(k, D(23))).toEqual(full.map(easierSets));
    putPlan(ok(clearSplit(cfg(), D(30))));
    expect(sets(k, D(23))).toEqual(full.map(easierSets));
    expect(sets(k, D(30))).toEqual(full);
  });
  it('without a split nothing is easier', () => {
    useDocs();
    const k = cfg().order[0] ?? '',
      full = (cfg().workouts[k]?.items ?? []).map((e) => e.sets);
    expect(sets(k, D(23))).toEqual(full);
  });
});

describe('the split picker', () => {
  it('uses a split on the weekdays picked, with one Undo; the wrong number of days is refused', () => {
    _setConfirmedForTest(true);
    useDocs();
    expect(A.applySplit(cleanAnswers({ days: 3 }), 'ppl3', 0, [2, 4, 6])).toBe(true);
    expect(exercisePlan().plan?.split).toMatchObject({ id: 'ppl3', weekdays: [2, 4, 6] });
    expect(cfg().order).toHaveLength(3);
    expect(cfg().settings.lifts).toBe(3);
    expect(A.applySplit(cleanAnswers({ days: 6 }), 'ppl6', 0, [1, 2])).toBe(false);
    expect(toastMsg).toBe('Pick 6 different days.');
    expect(exercisePlan().plan?.split?.id).toBe('ppl3');
  });
});

describe('“Your own” split', () => {
  it('starts from the split in use, and a refused change keeps the draft with its reason', () => {
    useDocs();
    putPlan(ok(chooseSplit(cfg(), { id: 'ul4' }, MON)));
    const d = ownDraft();
    expect(d.own.base).toBe('ul4');
    expect(d.own.days).toHaveLength(4);
    expect(d.weekdays).toEqual([1, 2, 4, 5]);
    const first = d.own.days[0]?.items[0]?.id ?? '',
      before = ownDraft().own;
    // The first exercise of Upper A dragged into Upper B, which has it already: refused, nothing changes.
    const upB = d.own.days.find((x) => x.items.some((e) => e.id === first) && x.key !== d.own.days[0]?.key);
    if (upB) {
      expect(editOwn((o) => moveExerciseTo(o, d.own.days[0]?.key ?? '', 0, upB.key, 0))).toBe(false);
      expect(ownDraft().problem).toBe('That exercise is already in that day.');
      expect(ownDraft().own).toEqual(before);
    }
  });
  it('checks the days: an empty day and the weekdays must match the days', () => {
    useDocs();
    startOwn('ppl3');
    expect(ownDraft().weekdays).toEqual([1, 3, 5]);
    expect(ownProblem()).toBeNull();
    expect(editOwn((o) => addDay(o, 'Day 4'), 'Day added')).toBe(true);
    expect(ownProblem()).toBe('Day 4 has no exercises yet.');
    // A fourth day: the weekdays go to the usual four (Upper/lower 4's).
    expect(ownDraft().weekdays).toEqual(usualDays(4));
    expect(usualDays(4)).toEqual([1, 2, 4, 5]);
    const key = ownDraft().own.days[3]?.key ?? '';
    expect(editOwn((o) => moveExerciseTo(o, o.days[0]?.key ?? '', 0, key, 0))).toBe(true);
    expect(ownProblem()).toBeNull();
    setOwnDays([1, 3]);
    expect(ownProblem()).toBe('Pick 4 different days.');
    expect(A.applyOwnSplit()).toBe(false);
    expect(ownDraft().problem).toBe('Pick 4 different days.');
    expect(exercisePlan().plan?.split).toBeUndefined();
  });
  it('keeps the session order of the days already picked (C5)', () => {
    useDocs();
    putPlan(ok(chooseSplit(cfg(), { id: 'ppl3' }, MON)));
    setOwnDays([3, 5, 1]);
    expect(ownDraft().weekdays).toEqual([1, 3, 5]);
    dropOwn();
    putPlan(ok(chooseSplit(cfg(), { id: 'own', own: ownDraft().own, weekdays: [3, 5, 1] }, MON)));
    dropOwn();
    expect(ownDraft().weekdays).toEqual([3, 5, 1]);
    setOwnDays([5, 1, 3]);
    expect(ownDraft().weekdays).toEqual([3, 5, 1]);
    setOwnDays([1, 3, 4]);
    expect(ownDraft().weekdays).toEqual([3, 4, 1]);
  });
  it('“Use this split” stores it from today on its weekdays, with Undo', () => {
    useDocs();
    putPlan(ok(chooseSplit(cfg(), { id: 'fb2' }, MON)));
    const day = ownDraft().own.days[0]?.key ?? '';
    expect(editOwn((o) => removeExercise(o, day, 0))).toBe(true);
    setOwnDays([2, 6]);
    expect(A.applyOwnSplit()).toBe(true);
    const p = exercisePlan().plan;
    expect(p?.split).toMatchObject({ id: 'own', weekdays: [2, 6] });
    expect(cfg().order).toEqual(['own1', 'own2']);
    expect(cfg().workouts.own1?.items.length).toBe((p?.own?.days[0]?.items.length ?? 0) + 0);
    // The draft is gone: the next look starts from the plan.
    expect(ownDraft().dirty).toBe(false);
    runUndo();
    expect(exercisePlan().plan?.split?.id).toBe('fb2');
  });
});

describe('cardio: the clash card’s "Make it easy" and ticking sessions off', () => {
  const plan = (): CardioPlan => ({
    ...defaultCardio(MON),
    perWeek: 3,
    fixed: [
      { id: 'c1', day: 6, act: 'run', type: 'long', km: 10 },
      { id: 'c2', day: 0, act: 'run', type: 'intervals', fmt: 'i400' },
    ],
  });
  it('Saturday and Sunday both hard: Move to …, Make it easy (the accept twin) with its Undo', () => {
    useDocs();
    putPlan(ok(saveCardio(cfg(), plan(), D(30))));
    const card = cardioCardsNow(TODAY).find((c) => c.title === 'Saturday and Sunday are both hard sessions');
    expect(card?.label).toMatch(/^Move to /);
    expect(card?.alt?.label).toBe('Make it easy');
    if (!card) return;
    const r = acceptAltCard(card, TODAY);
    expect(r.ok).toBe(true);
    expect(exercisePlan().plan?.cardio?.fixed.find((s) => s.id === 'c2')?.type).toBe('easy');
    if (r.ok) expect(r.undo()).toBeUndefined();
    expect(exercisePlan().plan?.cardio?.fixed.find((s) => s.id === 'c2')?.type).toBe('intervals');
    // From the screen: the toast says what happened and offers Undo.
    expect(A.acceptAlt(card)).toBe(true);
    expect(toastMsg).toBe('Made it an easy session');
    expect(exercisePlan().plan?.cardio?.fixed.find((s) => s.id === 'c2')?.type).toBe('easy');
    // A card with no second way refuses it.
    expect(acceptAltCard({ ...card, alt: undefined }, TODAY).ok).toBe(false);
  });
  it('a session is ticked with one tap, its time and distance added, and unticked with Undo; never ahead', () => {
    useDocs();
    putPlan(ok(saveCardio(cfg(), plan(), D(30))));
    // D(33) is a Saturday: the fixed 10 km.
    at(D(33));
    const s = cardioPlannedOn(TODAY).find((x) => x.id === 'c1');
    expect(s).toBeDefined();
    if (!s) return;
    A.toggleCardio(TODAY, s);
    expect(readDay(TODAY).cardio).toEqual([{ id: 'c1', act: 'run', type: 'long' }]);
    expect(A.logCardio(TODAY, s, { mins: 62, km: 10.2 })).toBe(true);
    expect(readDay(TODAY).cardio).toEqual([{ id: 'c1', act: 'run', type: 'long', mins: 62, km: 10.2 }]);
    expect(A.logCardio(TODAY, s, { mins: 0, km: null })).toBe(false);
    // One sheet for Today, the Exercise tab and day pages: "When did you go?" too, kept when the minutes change.
    expect(A.logCardio(TODAY, s, { mins: 62, km: 10.2, at: '07:30' })).toBe(true);
    expect(A.logCardio(TODAY, s, { mins: 63, km: 10.2 })).toBe(true);
    expect(readDay(TODAY).cardio?.[0]).toMatchObject({ mins: 63, at: '07:30' });
    expect(A.logCardio(TODAY, s, { mins: 62, km: 10.2, at: '7.30pm' })).toBe(false);
    expect(A.logCardio(TODAY, s, { mins: 62, km: 10.2, at: null })).toBe(true);
    expect(readDay(TODAY).cardio).toEqual([{ id: 'c1', act: 'run', type: 'long', mins: 62, km: 10.2 }]);
    A.toggleCardio(TODAY, s);
    expect(readDay(TODAY).cardio).toBeUndefined();
    expect(toastMsg).toBe('Session unticked');
    runUndo();
    expect(readDay(TODAY).cardio?.[0]).toMatchObject({ id: 'c1', mins: 62 });
    // Tomorrow's session (Sunday's fixed intervals) can't be ticked yet.
    const later = cardioPlannedOn(D(34)).find((x) => x.id === 'c2');
    expect(later).toBeDefined();
    if (later) A.toggleCardio(D(34), later);
    expect(readDay(D(34)).cardio).toBeUndefined();
    // Nor through the sheet.
    if (later) expect(A.logCardio(D(34), later, { mins: 30, km: null })).toBe(false);
    expect(readDay(D(34)).cardio).toBeUndefined();
    // "Not done after all" in the sheet unticks with Undo too.
    A.toggleCardio(TODAY, s);
    A.untickCardio(TODAY, 'c1');
    expect(readDay(TODAY).cardio).toBeUndefined();
    expect(toastMsg).toBe('Session unticked');
    runUndo();
    expect(readDay(TODAY).cardio?.[0]).toMatchObject({ id: 'c1' });
  });
});

describe('screen-reader names on the Exercise tab and its pages', () => {
  const html = async (path: string, name: string, props: Record<string, unknown> = {}): Promise<string> => {
    const m = (await import(path)) as Record<string, FunctionComponent>;
    const C = m[name] as FunctionComponent;
    return renderToStaticMarkup(createElement(C, props));
  };
  it('the tab: This week, Your plan’s rows with their values, and the day’s cardio as ticks', async () => {
    useDocs();
    putPlan(ok(saveCardio(cfg(), { ...defaultCardio(MON), perWeek: 3 }, D(30))));
    putPlan(ok(chooseSplit(cfg(), { id: 'ul4' }, MON)));
    // A Wednesday with a suggested session.
    at(D(30));
    const h = await html('../../src/app/views/train/Home.tsx', 'Train');
    expect(h).toContain('id="tw-h"');
    expect(h).toContain('This week');
    // The tab's last row (combined review, 14 Dec): Your programme, the one way to the plan's settings.
    expect(h).toContain('aria-label="Your programme, Upper/lower, 4 days"');
    expect(h).not.toContain('Your lift days');
    // Cardio plan and History open from the top bar (13 Dec): only Programme is a row here.
    expect(h).not.toMatch(/aria-label="Cardio plan/);
    expect(h).not.toMatch(/aria-label="History/);
    expect(h).toMatch(/Lifts<\/span><\/span><span class="wkdots" aria-hidden="true">/);
  });
  it('the cardio plan page: the plan in a line, the week keyed by day, pinned fixed sessions, the set-up', async () => {
    useDocs();
    putPlan(
      ok(
        saveCardio(
          cfg(),
          {
            ...defaultCardio(MON),
            perWeek: 4,
            cadence: 3,
            fixed: [
              { id: 'c1', day: 6, act: 'run', type: 'long', km: 10 },
              { id: 'c2', day: 4, act: 'class', type: 'easy', cls: 'spin' },
            ],
          },
          D(30),
        ),
      ),
    );
    const h = await html('../../src/app/views/train/Cardio.tsx', 'CardioPlanPage');
    expect(h).toContain('3 runs a week, plus spin');
    expect(h).toContain('Ongoing · no end date');
    expect(h).toContain('<span class="sr">Saturday: </span><span class="what">10 km long run</span>');
    expect(h).toContain('role="img" aria-label="Fixed"');
    expect(h).toContain('aria-label="Fixed sessions, Thu spin class, Sat 10 km"');
    expect(h).toContain('role="switch" aria-checked="true"');
    expect(h).toContain('No hard run the day before legs');
  });
  it('“Your own”: each exercise’s buttons name it, and the handle is hidden from screen readers', async () => {
    useDocs();
    startOwn('fb2');
    const h = await html('../../src/app/views/train/OwnSplit.tsx', 'OwnSplitPage');
    const n = ownDraft().own.days[0]?.items[1]?.n ?? '';
    expect(h).toContain(`aria-label="Move ${n} up"`);
    expect(h).toContain(`aria-label="Move ${n} down"`);
    expect(h).toContain(`aria-label="More for ${n}: move to another day or take out"`);
    expect(h).toContain('class="grab" aria-hidden="true"');
    expect(h).toContain('aria-live="polite"');
    expect(h).toContain(`aria-label="Add exercise to ${ownDraft().own.days[0]?.name}"`);
    // The first can't go up, the last can't go down.
    expect(h).toContain(`aria-label="Move ${ownDraft().own.days[0]?.items[0]?.n} up" disabled=""`);
  });
});

describe('lifting near a race (running batch 3 #26)', () => {
  it('in the last three weeks, leg lifts at half the sets and the same weights; the rest unchanged', async () => {
    const { EXERCISES } = await import('../../src/shared/model/library.ts');
    const { LEG_PATTERNS } = await import('../../src/shared/model/goalplan.ts');
    useDocs();
    putPlan(ok(chooseSplit(cfg(), { id: 'fb3', cadence: 4 }, MON)));
    // A 10k on D(47), a Saturday: D(37) is in its last three weeks, D(15) is not (neither is in an easier week).
    putPlan(
      ok(
        saveCardio(
          cfg(),
          {
            ...defaultCardio(MON),
            own: true,
            fixed: [],
            goal: { dist: '10k', date: D(47), days: [2, 4, 6], longDay: 6, from: 50, start: MON },
          },
          MON,
        ),
      ),
    );
    const k = cfg().order[0] ?? '',
      items = cfg().workouts[k]?.items ?? [],
      isLeg = items.map((e) => LEG_PATTERNS.has(EXERCISES[e.id as keyof typeof EXERCISES]?.pattern ?? ''));
    expect(isLeg.some(Boolean)).toBe(true);
    const far = sets(k, D(15)),
      near = sets(k, D(37));
    items.forEach((e, i) => {
      expect(far[i]).toBe(e.sets);
      expect(near[i]).toBe(isLeg[i] ? easierSets(e.sets) : e.sets);
    });
    expect(exFor(k, D(37)).map((e) => e.w)).toEqual(exFor(k, D(15)).map((e) => e.w));
  });
});

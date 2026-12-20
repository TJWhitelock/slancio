// Set-up rework C7 (19 Dec; Fable's D3, owner's decisions): legs clash cards. A legs day next to, or on, a fixed long
// or hard session is answered on the gym side: swap which workout falls on which day, then move the legs day's workout
// to a free day that keeps every rule, then "Keep it", all equal. The fixed session is never moved or eased. Back-to-back
// cardio keeps moving or easing the hard session (its distance kept), never the long one.
import { describe, expect, it } from 'vitest';
import { type CardioPlan, type CardioSession, defaultCardio } from '../../src/shared/model/cardio.ts';
import { cardioCards } from '../../src/shared/model/cardiocards.ts';
import { type Accepted, emptyStore, undoAccept, undoKey } from '../../src/shared/model/coach.ts';
import { addD, clone } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { chooseSplit, exerciseOf, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import { withHistory } from '../../src/shared/model/history.ts';
import type { Level } from '../../src/shared/model/library.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON } from '../fixtures.ts';

const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
const LONG: CardioSession = { id: 'c1', day: 6, act: 'run', type: 'long', km: 10, keep: true };
function plan(weekdays: number[], fixed: CardioSession[], level: Level = 'some'): Cfg {
  const c = defaultCfg();
  c.settings.start = MON;
  c.goals = defaultGoals();
  const withSplit = ok(chooseSplit(c, { id: 'ppl3', weekdays, level }, MON));
  const cardio: CardioPlan = { ...defaultCardio(MON), own: true, fixed, perWeek: fixed.length };
  return ok(saveCardio(withSplit, cardio, MON));
}
const cards = (c: Cfg) =>
  cardioCards({ cfg: c, store: emptyStore(), today: addD(MON, 1), longest: null }).filter((x) =>
    /^cardio:(before-legs|after-legs|legs-same-day|too-close|back-to-back):/.test(x.id),
  );
const state = (c: Cfg) => ({ cfg: c, store: emptyStore(), today: addD(MON, 1), record: withHistory });
const gymDays = (c: Cfg): number[] =>
  [0, 1, 2, 3, 4, 5, 6].filter((d) => (c.schedule[d] ?? []).some((b) => b.kind === 'gym'));

describe('legs the day before the long run', () => {
  it('offers the swap first, then a free day, then Keep it; never moves or eases the run', () => {
    const c = plan([1, 3, 5], [LONG]);
    const [card, ...rest] = cards(c);
    expect(rest).toEqual([]);
    expect(card).toMatchObject({
      id: 'cardio:after-legs:c1',
      title: 'Legs the day before your long run',
      body: 'Friday is legs and Saturday is your 10 km long run.',
      label: 'Swap workouts: legs Monday, push Wednesday, pull Friday',
      alt: { label: 'Move Friday’s workout to Thursday' },
      keep: 'Keep it',
      done: 'Gym days changed',
    });
    expect(card?.note).toBeUndefined();
  });
  it('the swap changes the split’s days and the gym blocks together, with an Undo for both', () => {
    const c = plan([1, 3, 5], [LONG]);
    const card = cards(c)[0];
    if (!card) throw new Error('no card');
    const r = card.accept(state(c)) as Accepted;
    expect(r.ok).toBe(true);
    expect(exerciseOf(r.cfg).plan?.split?.weekdays).toEqual([3, 5, 1]);
    expect(exerciseOf(r.cfg).plan?.cardio?.fixed).toEqual([LONG]);
    expect(cards(r.cfg)).toEqual([]);
    const back = undoAccept({ cfg: clone(r.cfg), store: r.store }, r.undo);
    expect(exerciseOf(back.cfg).plan?.split?.weekdays).toEqual([1, 3, 5]);
    expect(back.cfg.schedule).toEqual(c.schedule);
    expect(undoKey(r.cfg, r.store, r.undo)).not.toBe(undoKey(back.cfg, back.store, r.undo));
  });
  it('moving Friday’s workout keeps the run where it is and the blocks follow', () => {
    const c = plan([1, 3, 5], [LONG]);
    const card = cards(c)[0];
    const r = card?.alt?.accept(state(c)) as Accepted;
    expect(r.ok).toBe(true);
    expect(exerciseOf(r.cfg).plan?.split?.weekdays).toEqual([1, 3, 4]);
    expect(exerciseOf(r.cfg).plan?.cardio?.fixed).toEqual([LONG]);
    expect(gymDays(r.cfg)).toEqual([1, 3, 4]);
  });
  it('refuses when the days changed since', () => {
    const c = plan([1, 3, 5], [LONG]);
    const card = cards(c)[0];
    const moved = plan([2, 3, 5], [LONG]);
    expect(card?.accept(state(moved)).ok).toBe(false);
  });
});

describe('legs on the day of the long run (the owner’s Mon, Fri, Sat)', () => {
  it('flags it whatever the times, with the swap the owner asked for', () => {
    const c = plan([1, 5, 6], [{ ...LONG, at: '07:00' }]);
    const [card] = cards(c);
    expect(card).toMatchObject({
      id: 'cardio:legs-same-day:c1',
      title: 'Legs on the same day as your long run',
      body: 'Saturday has legs and your 10 km long run. If you keep both: run first, lift later, 6 hours apart.',
      label: 'Swap workouts: legs Monday, push Friday, pull Saturday',
      keep: 'Keep it',
    });
    // Review of C5–C7: moving Saturday's workout to Thursday gives Mon, Fri, Thu, out of turn: the rotation floats by
    // the calendar (push Monday, pull Thursday, legs Friday: legs the day before the run), so it isn't offered.
    expect(card?.alt).toBeUndefined();
  });
  it('says not suggested to someone new to lifting', () => {
    const [card] = cards(plan([1, 5, 6], [LONG], 'new'));
    expect(card?.body).toBe(
      'Saturday has legs and your 10 km long run. Both on one day is not suggested while you’re new to lifting.',
    );
  });
});

describe('nothing to offer, and back-to-back cardio', () => {
  it('with no swap and no free day that keeps the rules it is only a note', () => {
    // Spin on Tuesday and Thursday, the long run on Saturday: every turn and every free day lands legs the day before
    // or on one of them (or Sunday, after the long run).
    const spin = (id: string, day: number): CardioSession => ({ id, day, act: 'class', type: 'easy', cls: 'spin' });
    const fixed: CardioSession[] = [spin('c2', 2), spin('c3', 4), LONG];
    const legsCards = cards(plan([1, 3, 5], fixed)).filter((x) => !x.id.includes('back-to-back'));
    expect(legsCards.length).toBeGreaterThan(0);
    for (const x of legsCards) expect(x).toMatchObject({ note: true });
  });
  it('a hard run the day before the long run may still move or be eased, keeping its distance', () => {
    const c = plan([1, 3, 4], [{ id: 'c2', day: 5, act: 'run', type: 'tempo', km: 8 }, LONG]);
    const card = cards(c).find((x) => x.id === 'cardio:back-to-back:c2');
    expect(card?.label).toMatch(/^Move to /);
    expect(card?.alt?.label).toBe('Make it easy');
    const r = card?.alt?.accept(state(c)) as Accepted;
    expect(exerciseOf(r.cfg).plan?.cardio?.fixed.find((x) => x.id === 'c2')).toMatchObject({ type: 'easy', km: 8 });
  });
  it('two long runs on days in a row: the long run is never moved or eased', () => {
    const c = plan([1, 3, 4], [LONG, { id: 'c2', day: 0, act: 'run', type: 'long', km: 12 }]);
    const card = cards(c).find((x) => x.id.startsWith('cardio:back-to-back:'));
    expect(card).toMatchObject({ note: true });
    expect(card?.label).toBeUndefined();
    expect(card?.alt).toBeUndefined();
  });
});

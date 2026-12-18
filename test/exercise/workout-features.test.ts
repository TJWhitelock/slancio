// Workout features (owner, 18 Dec 23:08, the recommended answers): an Equipment choice (free weights, machines or a
// mix), swaps in a session for that day only or from now on, "Equipment not free?", "Home workout today", and a
// freshen-up card at a new block. Made-up data only.
import { describe, expect, it } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { EXERCISES } from '../../src/shared/model/library.ts';
import { buildSplit, inKit, SPLITS, sessionWorkout } from '../../src/shared/model/splits.ts';
import { asDone, nextFree, plannedId, swapChoices } from '../../src/shared/model/swaps.ts';
import { cleanAnswers } from '../../src/shared/model/trainer.ts';
import { emptyStore, freshenUp, swapFromNow, type CoachInput } from '../../src/shared/model/coach.ts';
import { cleanDay } from '../../src/shared/model/validate.ts';
import type { Cfg, Exercise } from '../../src/shared/model/types.ts';
import { MON } from '../fixtures.ts';

const kitOf = (id: string) => EXERCISES[id]?.kit;
const lifts = (equip: 'free' | 'machine' | 'mix', level: 'new' | 'some' = 'some') => {
  const b = buildSplit('ul4', { level, aim: 'general', place: 'gym', equip });
  if (!b) throw new Error('no split');
  return b.order.map((k) => (b.workouts[k]?.items ?? []).map((e) => e.id));
};

describe('Equipment: free weights, machines or a mix', () => {
  it('a mix is the split as built', () => {
    expect(lifts('mix')).toEqual(
      (() => {
        const b = buildSplit('ul4', { level: 'some', aim: 'general', place: 'gym' });
        return b?.order.map((k) => (b.workouts[k]?.items ?? []).map((e) => e.id));
      })(),
    );
  });
  it('free weights swap machines for free-weight lifts of the same movement, where the movement has one', () => {
    for (const day of lifts('free'))
      for (const id of day) {
        const e = EXERCISES[id];
        if (e?.kit !== 'machine') continue;
        // Kept only where the movement has no free-weight lift in the library.
        expect(
          Object.values(EXERCISES).some((x) => x.pattern === e.pattern && x.kit === 'free'),
          id,
        ).toBe(false);
      }
  });
  it('machines swap free weights for machines of the same movement, where it has one', () => {
    for (const day of lifts('machine'))
      for (const id of day) {
        const e = EXERCISES[id];
        if (e?.kit !== 'free') continue;
        expect(
          Object.values(EXERCISES).some((x) => x.pattern === e.pattern && x.kit === 'machine'),
          id,
        ).toBe(false);
      }
  });
  it('the same movement always; body-weight lifts stay; a session never gets the same lift twice', () => {
    expect(EXERCISES[inKit('bench', 'machine')]?.pattern).toBe(EXERCISES.bench?.pattern);
    expect(kitOf(inKit('bench', 'machine'))).toBe('machine');
    expect(inKit('plank', 'machine')).toBe('plank');
    expect(inKit('bench', 'mix')).toBe('bench');
    for (const equip of ['free', 'machine'] as const)
      for (const day of lifts(equip)) expect(new Set(day).size).toBe(day.length);
  });
  it('a kit version the session already has keeps the lift as planned: nothing is dropped', () => {
    for (const sp of Object.values(SPLITS))
      for (const sess of sp.sessions)
        for (const equip of ['free', 'machine'] as const)
          expect(sessionWorkout(sess, { equip }).items.length, `${sp.id} ${equip} ${sess.name}`).toBe(
            sessionWorkout(sess, {}).items.length,
          );
  });
  it('new lifters on free weights get the dumbbell versions, not the barbell', () => {
    const all = lifts('free', 'new').flat();
    for (const b of ['squat', 'bench', 'deadlift', 'ohp', 'bbrow']) expect(all).not.toContain(b);
  });
  it('kept with the answers; anything else is a mix', () => {
    expect(cleanAnswers({ equip: 'machine' }).equip).toBe('machine');
    expect(cleanAnswers({ equip: 'mix' }).equip).toBeUndefined();
    expect(cleanAnswers({ equip: 'kettlebells' }).equip).toBeUndefined();
  });
});

const ex = (id: string, sets = 3): Exercise => ({
  id,
  n: EXERCISES[id]?.n ?? id,
  sets,
  lo: 8,
  hi: 12,
  w: null,
  step: EXERCISES[id]?.step ?? 2.5,
});

describe('swaps in a session', () => {
  const items = [ex('bench', 4), ex('latpull'), ex('curl', 2)];
  it('a day swap shows the other lift with the same sets and reps, and the plan is unchanged', () => {
    const done = asDone(items, { swap: { bench: 'dbbench' } });
    expect(done[0]).toMatchObject({ id: 'dbbench', n: EXERCISES.dbbench?.n, sets: 4, lo: 8, hi: 12, w: null });
    expect(items[0]?.id).toBe('bench');
    expect(plannedId({ swap: { bench: 'dbbench' } }, 'dbbench')).toBe('bench');
  });
  it('Home workout today: each lift in its home version, two that share one done once', () => {
    const done = asDone(items, { home: true });
    expect(done.map((e) => e.id)).toEqual([...new Set(items.map((e) => EXERCISES[e.id]?.home ?? e.id))]);
    expect(plannedId({ home: true }, EXERCISES.bench?.home ?? 'bench', items)).toBe('bench');
  });
  it('the choices are the same movement and never one the workout has; "Equipment not free?" is the first', () => {
    const c = swapChoices('bench', 'gym', ['latpull', 'dbbench']);
    expect(c.length).toBeGreaterThan(0);
    for (const x of c) {
      expect(EXERCISES[x.id]?.pattern).toBe(EXERCISES.bench?.pattern);
      expect(['latpull', 'dbbench']).not.toContain(x.id);
    }
    expect(nextFree('bench', 'gym', ['latpull', 'dbbench'])?.id).toBe(c[0]?.id);
  });
  it('a stored day keeps library swaps and the home switch, and drops anything else', () => {
    const d = cleanDay({ gym: { choice: 'a', swap: { bench: 'dbbench', x: 'not-a-lift', curl: 'curl' }, home: true } });
    expect(d.gym?.swap).toEqual({ bench: 'dbbench' });
    expect(d.gym?.home).toBe(true);
    expect(cleanDay({ gym: { choice: 'a', home: 'yes' } }).gym?.home).toBeUndefined();
  });
  it('From now on is the coach’s swap: every workout, sets kept, the old name kept for its history', () => {
    const c = defaultCfg();
    c.workouts = { a: { name: 'A', lower: false, mins: 45, items: [ex('bench', 4), ex('latpull')] } };
    c.order = ['a'];
    c.retired = {};
    const card = swapFromNow('bench', 'dbbench');
    if (!card) throw new Error('no card');
    const r = card.accept({ cfg: c, store: emptyStore(), today: MON, record: (_p, n) => n });
    if (!r.ok) throw new Error(r.problem);
    expect(r.cfg.workouts.a?.items[0]).toMatchObject({ id: 'dbbench', sets: 4 });
    expect(r.cfg.retired.bench?.n).toBe(EXERCISES.bench?.n);
    expect(swapFromNow('bench', 'nope')).toBeNull();
  });
});

describe('freshen up at a new block', () => {
  function plan(): Cfg {
    const c = defaultCfg(),
      b = buildSplit('ul4', { level: 'some', aim: 'general', place: 'gym' });
    if (!b) throw new Error('no split');
    c.workouts = structuredClone(b.workouts);
    c.order = [...b.order];
    c.retired = {};
    c.settings.progPlace = 'gym';
    return c;
  }
  const input = (c: Cfg, today: string, o: Partial<CoachInput> = {}): CoachInput => ({
    cfg: c,
    days: [],
    dayOf: () => undefined,
    today,
    store: emptyStore(),
    split: { id: 'ul4', from: MON, cadence: 4 },
    ...o,
  });
  // 4 + 1: the first week of block 2 is five weeks in.
  const block2 = addD(MON, 35);
  it('offered in the first week of a new block only', () => {
    const c = plan();
    expect(freshenUp(input(c, block2)).map((x) => x.id)).toEqual(['freshen']);
    expect(freshenUp(input(c, addD(block2, 7)))).toEqual([]);
    expect(freshenUp(input(c, MON))).toEqual([]);
    expect(freshenUp(input(c, block2, { split: undefined }))).toEqual([]);
  });
  it('swaps accessory lifts only, each for another of the same movement; the main lifts stay', () => {
    const c = plan(),
      [card] = freshenUp(input(c, block2));
    if (!card) throw new Error('no card');
    expect(card.label).toBe('Freshen up');
    const r = card.accept({ cfg: c, store: emptyStore(), today: block2, record: (_p, n) => n });
    if (!r.ok) throw new Error(r.problem);
    const MAIN = new Set(['squat', 'hinge', 'thrust', 'single', 'hpush', 'vpush', 'hpull', 'vpull']);
    for (const k of c.order) {
      const was = c.workouts[k]?.items ?? [],
        now = r.cfg.workouts[k]?.items ?? [];
      was.forEach((e, i) => {
        const n = now[i];
        if (MAIN.has(EXERCISES[e.id]?.pattern ?? '')) expect(n?.id).toBe(e.id);
        else if (n && n.id !== e.id) {
          expect(EXERCISES[n.id]?.pattern).toBe(EXERCISES[e.id]?.pattern);
          expect(n.sets).toBe(e.sets);
        }
      });
    }
    expect(JSON.stringify(r.cfg.workouts)).not.toBe(JSON.stringify(c.workouts));
  });
  it('taken: not offered again this block (it would offer the old lifts back)', () => {
    const c = plan(),
      [card] = freshenUp(input(c, block2));
    if (!card) throw new Error('no card');
    const r = card.accept({ cfg: c, store: emptyStore(), today: block2, record: (_p, n) => n });
    if (!r.ok) throw new Error(r.problem);
    expect(r.touches.store).toBe(true);
    expect(freshenUp(input(r.cfg, block2, { store: r.store }))).toEqual([]);
    expect(card.body.length).toBeLessThan(260);
  });
  it('not for "Your own" split: its lifts were picked by the person', () => {
    expect(freshenUp(input(plan(), block2, { split: { id: 'own', from: MON, cadence: 4 } }))).toEqual([]);
  });
  it('Not now puts it off until the next block', () => {
    const c = plan(),
      [card] = freshenUp(input(c, block2));
    if (!card) throw new Error('no card');
    const store = emptyStore();
    store.dismissed[card.id] = card.sig;
    expect(freshenUp(input(c, block2, { store }))).toEqual([]);
    expect(freshenUp(input(c, addD(block2, 35), { store })).map((x) => x.id)).toEqual(['freshen']);
  });
});

// "Move up" cards for a home plan from the kit (home-kit plan, 20 Dec, section 6; owner's answer 3; mockups 2, 3 and
// 7): every set at the top two sessions running with no weight logged; reset after 14 days; none with a pain flag or in
// an easier week; Stay here lifts the top by 5 to 30, then the card comes once more; Back a version; the top of a
// ladder; bands; the heaviest dumbbell; nothing changes without a tap, and Undo puts it back. Made-up data only.
import { describe, expect, it } from 'vitest';
import {
  type Card,
  type CoachInput,
  emptyStore,
  freshenUp,
  ladderCards,
  progression,
  type State,
  swaps,
  undoAccept,
} from '../../src/shared/model/coach.ts';
import { buildSplit, SPLIT_KEYS } from '../../src/shared/model/splits.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { EXERCISES, HOME_KITS, type HomeKit } from '../../src/shared/model/library.ts';
import type { Cfg, Day, Exercise } from '../../src/shared/model/types.ts';

const T = '2026-12-21';
const ex = (id: string, n: string, p: Partial<Exercise> = {}): Exercise => ({
  id,
  n,
  sets: 3,
  lo: 8,
  hi: 20,
  w: null,
  step: 0,
  rest: 120,
  ...p,
});
function plan(items: Exercise[]): Cfg {
  const c = defaultCfg();
  c.workouts = { fba: { name: 'Full body A', lower: false, mins: 45, items } };
  c.order = ['fba'];
  return c;
}
/** Sessions on days back from today, each with the reps of every set (and a weight, if given). */
function log(id: string, sessions: { ago: number; r: number[]; w?: number }[]): Record<string, Day> {
  const out: Record<string, Day> = {};
  for (const s of sessions)
    out[addD(T, -s.ago)] = {
      gym: { choice: 'fba', done: true, sets: { [id]: s.r.map((r) => ({ r, w: s.w ?? null })) } },
    } as Day;
  return out;
}
const input = (c: Cfg, days: Record<string, Day>, p: Partial<CoachInput> = {}): CoachInput => ({
  cfg: c,
  days: Object.keys(days),
  dayOf: (d) => days[d],
  today: T,
  store: emptyStore(),
  kit: [] as HomeKit[],
  ...p,
});
const st = (i: CoachInput): State => ({ cfg: i.cfg, store: i.store, today: T, record: (_p, n) => n });
const TOP = [
  { ago: 4, r: [20, 20, 20] },
  { ago: 1, r: [20, 20, 20] },
];

describe('Move up', () => {
  const knee = () => plan([ex('kneepush', 'Knee push-up')]);
  it('after two sessions at the top with no weight logged, naming the next version', () => {
    const [c] = ladderCards(input(knee(), log('kneepush', TOP)));
    expect([c?.title, c?.body, c?.label, c?.alt?.label, c?.two]).toEqual([
      'Ready for the next version of Knee push-up',
      'You did 20 reps on every set two sessions running. The next version is Push-up. Start it at 8 reps.',
      'Move up to Push-up',
      'Stay here',
      true,
    ]);
  });
  it('not after one session, not after 14 days apart or since, not with a pain flag, not in an easier week', () => {
    expect(ladderCards(input(knee(), log('kneepush', [{ ago: 1, r: [20, 20, 20] }])))).toEqual([]);
    expect(
      ladderCards(
        input(
          knee(),
          log('kneepush', [
            { ago: 20, r: [20, 20, 20] },
            { ago: 1, r: [20, 20, 20] },
          ]),
        ),
      ),
    ).toEqual([]);
    expect(
      ladderCards(
        input(
          knee(),
          log('kneepush', [
            { ago: 20, r: [20, 20, 20] },
            { ago: 16, r: [20, 20, 20] },
          ]),
        ),
      ),
    ).toEqual([]);
    expect(ladderCards(input(knee(), log('kneepush', TOP), { hurts: ['kneepush'] }))).toEqual([]);
    expect(ladderCards(input(knee(), log('kneepush', TOP), { easier: () => true }))).toEqual([]);
    expect(
      ladderCards(
        input(
          knee(),
          log('kneepush', [
            { ago: 4, r: [20, 20, 20] },
            { ago: 1, r: [20, 19, 20] },
          ]),
        ),
      ),
    ).toEqual([]);
  });
  it('skips the rungs the kit lacks: no chair, from the slow push-up to the archer', () => {
    const c = plan([ex('slowpush', 'Slow push-up')]);
    expect(ladderCards(input(c, log('slowpush', TOP)))[0]?.label).toBe('Move up to Archer push-up');
    expect(ladderCards(input(c, log('slowpush', TOP), { kit: ['chair'] }))[0]?.label).toBe(
      'Move up to Feet-raised push-up',
    );
  });
  it('nothing for a plan from before the kit, or at the gym', () => {
    expect(ladderCards(input(knee(), log('kneepush', TOP), { kit: undefined }))).toEqual([]);
  });
  it('accepting swaps the plan from now on, keeping sets and rest; Undo puts plan and store back', () => {
    const i = input(knee(), log('kneepush', TOP)),
      c = ladderCards(i)[0] as Card,
      r = c.accept(st(i));
    if (!r.ok) throw new Error('refused');
    expect(r.cfg.workouts.fba?.items.map((e) => [e.id, e.sets, e.lo, e.hi, e.rest])).toEqual([
      ['pushup', 3, 8, 20, 120],
    ]);
    expect(r.store.dismissed['up:pushup']).toBe(`${T} kneepush`);
    const back = undoAccept({ cfg: r.cfg, store: r.store }, r.undo);
    expect(back.cfg.workouts).toEqual(i.cfg.workouts);
    expect(back.store).toEqual(i.store);
  });
  it('Stay here lifts the top by 5 and says so; at 30 the card comes once more, then never again', () => {
    const i = input(knee(), log('kneepush', TOP)),
      c = ladderCards(i)[0] as Card,
      r = c.alt?.accept(st(i));
    if (!r?.ok) throw new Error('refused');
    expect(r.cfg.workouts.fba?.items[0]?.hi).toBe(25);
    expect(c.alt?.done).toBe('Knee push-up: build to 25 reps.');
    const at30 = plan([ex('kneepush', 'Knee push-up', { hi: 30 })]),
      j = input(
        at30,
        log('kneepush', [
          { ago: 4, r: [30, 30, 30] },
          { ago: 1, r: [30, 30, 30] },
        ]),
      ),
      c30 = ladderCards(j)[0] as Card,
      s = c30.alt?.accept(st(j));
    if (!s?.ok) throw new Error('refused');
    expect(s.cfg.workouts.fba?.items[0]?.hi).toBe(30);
    // Gone for good for that version, whatever is logged next.
    const later = log('kneepush', [
      { ago: 2, r: [30, 30, 30] },
      { ago: 0, r: [30, 30, 30] },
    ]);
    expect(ladderCards(input(at30, later, { store: s.store }))).toEqual([]);
  });
});

describe('Stay here on a hold', () => {
  it('keeps it as it is until the next two sessions at the top, not for good', () => {
    const c = plan([ex('hang', 'Hang', { lo: 30, hi: 45, u: 'sec', rest: 60 })]),
      kit: HomeKit[] = ['bar'],
      i = input(
        c,
        log('hang', [
          { ago: 6, r: [45, 45, 45] },
          { ago: 4, r: [45, 45, 45] },
        ]),
        { kit },
      ),
      card = ladderCards(i)[0] as Card,
      r = card.alt?.accept(st(i));
    expect(card.title).toBe('Ready for the next version of Hang');
    if (!r?.ok) throw new Error('refused');
    expect(r.cfg.workouts.fba?.items[0]?.hi).toBe(45);
    expect(
      ladderCards(
        input(
          c,
          log('hang', [
            { ago: 6, r: [45, 45, 45] },
            { ago: 4, r: [45, 45, 45] },
          ]),
          { kit, store: r.store },
        ),
      ),
    ).toEqual([]);
    const later = log('hang', [
      { ago: 6, r: [45, 45, 45] },
      { ago: 4, r: [45, 45, 45] },
      { ago: 2, r: [45, 45, 45] },
      { ago: 0, r: [45, 45, 45] },
    ]);
    expect(ladderCards(input(c, later, { kit, store: r.store }))).toHaveLength(1);
  });
});

describe('Back a version', () => {
  it('first set under the bottom of the range two sessions running after moving up', () => {
    const c = plan([ex('pushup', 'Push-up')]),
      store = { ...emptyStore(), dismissed: { 'up:pushup': `${addD(T, -10)} kneepush` } },
      days = log('pushup', [
        { ago: 6, r: [6, 8, 8] },
        { ago: 2, r: [7, 9, 9] },
      ]);
    const [card] = ladderCards(input(c, days, { store }));
    expect([card?.title, card?.body, card?.label, card?.keep]).toEqual([
      'Back to Knee push-up?',
      'Your first set of Push-up was under 8 reps two sessions running. That’s normal.',
      'Back to Knee push-up',
      'Stay here',
    ]);
    expect(ladderCards(input(c, log('pushup', [{ ago: 2, r: [7, 9, 9] }]), { store }))).toEqual([]);
  });
});

describe('the top of a ladder, bands and the heaviest dumbbell', () => {
  it('the archer push-up: a note; with weights, the weighted version', () => {
    const c = plan([ex('archerpush', 'Archer push-up (per side)', { hi: 15 })]),
      days = log('archerpush', [
        { ago: 4, r: [15, 15, 15] },
        { ago: 1, r: [15, 15, 15] },
      ]);
    const [n] = ladderCards(input(c, days));
    expect([n?.title, n?.body, n?.note]).toEqual([
      'Archer push-up',
      'This is the hardest version in the app. More reps, up to 30, or a slower lowering keeps it challenging.',
      true,
    ]);
    expect(ladderCards(input(c, days, { kit: ['dumbbells'] }))[0]?.label).toBe('Move to Dumbbell floor press');
  });
  it('bands: move to the next band', () => {
    const c = plan([ex('bandrow', 'Seated band row')]);
    expect(ladderCards(input(c, log('bandrow', TOP), { kit: ['bands'] }))[0]?.body).toBe(
      'Top of the range twice. Move to the next band, or shorten this one.',
    );
  });
  it('the heaviest dumbbell: the outgrown card in place of "go up"', () => {
    const c = plan([ex('gobletsquat', 'Goblet squat', { lo: 8, hi: 12, step: 2 })]),
      days = log('gobletsquat', [
        { ago: 4, r: [12, 12, 12], w: 22 },
        { ago: 1, r: [12, 12, 12], w: 22 },
      ]),
      kit: HomeKit[] = ['dumbbells', 'chair'];
    const [o] = ladderCards(input(c, days, { kit, dbMax: 22 }));
    expect([o?.title, o?.body, o?.label]).toEqual([
      'Heaviest dumbbell reached on Goblet squat',
      'You’ve outgrown these weights for Goblet squat. Dumbbell Bulgarian split squat will keep it challenging.',
      'Swap to Dumbbell Bulgarian split squat',
    ]);
    expect(progression(input(c, days, { kit, dbMax: 22 }))).toEqual([]);
    expect(progression(input(c, days, { kit, dbMax: 30 }))).toHaveLength(1);
    expect(ladderCards(input(c, days, { kit, dbMax: 30 }))).toEqual([]);
  });
});

describe('under question 3 or 4 Yes: no timed hold offered', () => {
  const held = (c: Cfg) =>
    Object.values(c.workouts).flatMap((w) =>
      w.items.filter((e) => e.u === 'sec' || EXERCISES[e.id]?.sec || e.lo < 8).map((e) => e.id),
    );
  it('no Back to the hang', () => {
    const c = plan([ex('negpull', 'Slow-lowering pull-up')]),
      store = { ...emptyStore(), dismissed: { 'up:negpull': `${addD(T, -10)} hang` } },
      days = log('negpull', [
        { ago: 6, r: [6, 8, 8] },
        { ago: 2, r: [7, 9, 9] },
      ]),
      kit: HomeKit[] = ['bar'];
    expect(ladderCards(input(c, days, { store, kit }))[0]?.title).toBe('Back to Hang?');
    expect(ladderCards(input(c, days, { store, kit, lift8: true }))).toEqual([]);
  });
  it('a swap for one that hurts is done for reps', () => {
    const c = plan([ex('bandrow', 'Seated band row')]);
    c.settings.progPlace = 'home';
    const body = (p: Partial<CoachInput>) => swaps(input(c, {}, { kit: ['bands'], hurts: ['bandrow'], ...p }))[0]?.body;
    expect(body({})).toMatch(/swap it for Towel row hold from now on/);
    expect(body({ lift8: true })).not.toMatch(/Towel row hold/);
  });
  it('freshen up never brings a plank in', () => {
    const c = plan([ex('deadbug', 'Dead bug (per side)', { lo: 10, hi: 15, step: 0 })]);
    c.settings.progPlace = 'gym';
    const p: Partial<CoachInput> = { split: { id: 'fb3', from: addD(T, -35) }, place: 'gym' };
    delete p.kit;
    const i = { ...input(c, {}, p), kit: undefined } as CoachInput;
    expect(freshenUp(i)[0]?.body).toMatch(/plank/);
    expect(freshenUp({ ...i, lift8: true })).toEqual([]);
  });
  it('every kit, split, aim and level: what a card does keeps sets of 8 or more and no timed hold', () => {
    const KITS: HomeKit[][] = Array.from({ length: 1 << HOME_KITS.length }, (_, m) =>
      HOME_KITS.filter((_, i) => m & (1 << i)),
    );
    for (const kit of KITS)
      for (const k of SPLIT_KEYS)
        for (const aim of ['strength', 'muscle', 'general', 'run'] as const)
          for (const level of ['new', 'some', 'experienced'] as const) {
            const b = buildSplit(k, { aim, level, place: 'home', kit, lift8: true });
            if (!b) throw new Error(k);
            const c = defaultCfg();
            c.workouts = b.workouts;
            c.order = b.order;
            c.settings.progPlace = 'home';
            const items = b.order.flatMap((key) => b.workouts[key]?.items ?? []),
              days: Record<string, Day> = {};
            for (const ago of [4, 1])
              days[addD(T, -ago)] = {
                gym: {
                  choice: b.order[0],
                  done: true,
                  sets: Object.fromEntries(items.map((e) => [e.id, Array(e.sets).fill({ r: e.hi, w: null })])),
                },
              } as Day;
            const i = input(c, days, {
                kit,
                lift8: true,
                hurts: items.map((e) => e.id),
                split: { id: k, from: addD(T, -35) },
                place: 'home',
              }),
              cards = [...swaps(i), ...ladderCards({ ...i, hurts: [] }), ...freshenUp(i)];
            for (const card of cards)
              for (const f of [card.accept, card.alt?.accept]) {
                const r = f?.(st(i));
                if (r?.ok) expect([kit.join(), k, card.id, held(r.cfg)]).toEqual([kit.join(), k, card.id, []]);
              }
          }
  }, 120_000);
});

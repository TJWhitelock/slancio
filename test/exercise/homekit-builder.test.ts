// A plan built from the home kit (home-kit plan, 20 Dec, sections 4 and 7 to 9; owner's answers all Recommended):
// every exercise the kit allows, loaded versions first, ladders started by level, the gap lines, the sport aim at home,
// 65 and over and New, legs days, session time, and the answers and plans keeping the kit.
import { describe, expect, it } from 'vitest';
import { cleanExercise, type ExercisePlan } from '../../src/shared/model/exercise.ts';
import { legsOfPlan } from '../../src/shared/model/exerciseplan.ts';
import { allowedAt, EXERCISES, HOME_KITS, type HomeKit, type Level } from '../../src/shared/model/library.ts';
import {
  atHome,
  buildSplit,
  heavyLegs,
  MUSCLES,
  SESSION_SET_CAP,
  SET_BANDS,
  SPLIT_KEYS,
  type SplitKey,
  sessionMins,
  weeklySets,
} from '../../src/shared/model/splits.ts';
import { alternatives, type Answers, cleanAnswers, recommend } from '../../src/shared/model/trainer.ts';

const LEVELS: Level[] = ['new', 'back', 'some', 'experienced'];
const AIMS = ['strength', 'muscle', 'general', 'run'] as const;
/** Every one of the 128 kit sets. */
const KITS: HomeKit[][] = Array.from({ length: 1 << HOME_KITS.length }, (_, m) =>
  HOME_KITS.filter((_, i) => m & (1 << i)),
);
const ids = (k: SplitKey, o: Parameters<typeof buildSplit>[1]) => {
  const b = buildSplit(k, o);
  return b ? b.order.flatMap((key) => (b.workouts[key]?.items ?? []).map((e) => e.id)) : [];
};
const ans = (kit: HomeKit[], p: Partial<Answers> = {}): Answers =>
  cleanAnswers({ days: 3, level: 'some', aim: 'general', place: 'home', kit, ...p });
const card = (kit: HomeKit[], p: Partial<Answers> = {}, age = 30) =>
  recommend(ans(kit, p), age).cards.find((c) => c.id === (p.days === 4 ? 'ul4' : 'fb3'));

describe('every kit, level, aim and split', () => {
  it('only what the kit allows; no repeats in a session; at most 20 sets; no muscle over its cap', () => {
    for (const kit of KITS)
      for (const level of LEVELS)
        for (const aim of AIMS)
          for (const k of SPLIT_KEYS)
            for (const older of level === 'back' ? [false, true] : [false]) {
              const b = buildSplit(k, { aim, level, place: 'home', kit, older });
              if (!b) throw new Error(k);
              for (const key of b.order) {
                const items = b.workouts[key]?.items ?? [];
                const bad = items.filter((e) => !allowedAt(e.id, kit)).map((e) => e.id);
                expect([kit.join(), k, bad]).toEqual([kit.join(), k, []]);
                expect(new Set(items.map((e) => e.id)).size).toBe(items.length);
                expect(items.reduce((n, e) => n + e.sets, 0)).toBeLessThanOrEqual(SESSION_SET_CAP);
              }
              const w = weeklySets(b.workouts, b.order, b.lifts);
              for (const m of MUSCLES) expect(w[m]).toBeLessThanOrEqual(SET_BANDS[level].cap);
            }
  }, 60_000); // every kit × level × aim × split: slow on a busy CI runner
});

describe('what fills a slot (section 4)', () => {
  it('loaded versions first, then the ladder by level', () => {
    expect(atHome('bench', ['dumbbells', 'bench'], { level: 'some' })).toBe('dbbench');
    expect(atHome('bench', ['dumbbells'], { level: 'some' })).toBe('floorpress');
    expect(atHome('bench', ['bands'], { level: 'some' })).toBe('bandpush');
    expect(atHome('bench', [], { level: 'some' })).toBe('pushup');
    expect(atHome('bench', [], { level: 'new' })).toBe('kneepush');
    expect(atHome('bench', [], { level: 'experienced' })).toBe('slowpush');
    expect(atHome('bench', [], { level: 'back', older: true })).toBe('wallpush');
    expect(atHome('squat', ['kettlebell'], { level: 'some' })).toBe('gobletsquat');
    expect(atHome('squat', ['rucksack'], { level: 'some' })).toBe('rucksquat');
    // Some and Lots with no load: a one-leg lift in the squat's place.
    expect(atHome('squat', [], { level: 'some' })).toBe('bwlunge');
    expect(atHome('squat', ['chair'], { level: 'some' })).toBe('bwbulgarian');
    expect(atHome('squat', [], { level: 'new' })).toBe('bwsquat');
  });
  it('a pull-down: the bar ladder with a bar, else a row; with nothing, the towel row hold', () => {
    expect(atHome('latpull', ['bar'], { level: 'new' })).toBe('hang');
    expect(atHome('latpull', ['bar'], { level: 'some' })).toBe('negpull');
    expect(atHome('latpull', ['bar'], { level: 'experienced' })).toBe('chinup');
    expect(atHome('latpull', [], { level: 'some' })).toBe('towelrow');
    expect(atHome('latpull', ['bands'], { level: 'some' })).toBe('bandrow');
    expect(atHome('pullup', ['dumbbells', 'bench'], { level: 'some' })).toBe('dbrow');
  });
  it('a movement with nothing in the kit is left out', () => {
    expect(atHome('latraise', [], { level: 'some' })).toBeNull();
    expect(atHome('curl', [], { level: 'some' })).toBeNull();
    expect(atHome('latraise', ['bands'], { level: 'some' })).toBe('bandraise');
  });
});

describe('65 and over, and New (section 9, answer 8)', () => {
  const older = (kit: HomeKit[]) => ids('fb3', { aim: 'general', level: 'back', place: 'home', kit, older: true });
  it('starts with the wall push-up, a supported split squat and the bridge; no pike, shrimp, hollow hold or bar', () => {
    const x = older([]);
    for (const id of ['wallpush', 'splitsup', 'bridge', 'deadbug']) expect(x).toContain(id);
    for (const id of ['pikepush', 'shrimp', 'shrimpwall', 'hollow', 'plank', 'hang', 'negpull', 'chinup'])
      expect(x).not.toContain(id);
    // A bar ticked changes nothing at 65 and over unless swapped in, even where the split names a pull-up.
    expect(older(['bar'])).not.toContain('hang');
    const ub = ids('ul4', { aim: 'general', level: 'back', place: 'home', kit: ['bar'], older: true });
    for (const id of ['pullup', 'chinup', 'negpull', 'hang']) expect(ub).not.toContain(id);
  });
  it('sit-to-stand only with a chair; without one the bodyweight squat, and no chair is mentioned', () => {
    expect(older(['chair'])).toContain('sitstand');
    expect(older([])).not.toContain('sitstand');
    expect(older([])).toContain('bwsquat');
  });
  it('New: the knee push-up, bodyweight squat and split squat, at 2 sets', () => {
    const b = buildSplit('fb3', { aim: 'general', level: 'new', place: 'home', kit: [] });
    const all = b ? b.order.flatMap((k) => b.workouts[k]?.items ?? []) : [];
    for (const id of ['kneepush', 'bwsquat', 'bwsplit', 'plank']) expect(all.map((e) => e.id)).toContain(id);
    expect(all.every((e) => e.sets <= 2)).toBe(true);
  });
});

describe('reps, rest and time (section 7)', () => {
  const all = (kit: HomeKit[], aim: (typeof AIMS)[number] = 'general', k: SplitKey = 'fb3') => {
    const b = buildSplit(k, { aim, level: 'some', place: 'home', kit });
    return b ? b.order.flatMap((k) => b.workouts[k]?.items ?? []) : [];
  };
  it('8 to 20, 8 to 15 a side, 30 to 45 seconds held; 6 to 15 for strength', () => {
    const x = all([]),
      by = (id: string) => x.find((e) => e.id === id);
    expect([by('pushup')?.lo, by('pushup')?.hi, by('pushup')?.rest]).toEqual([8, 20, 120]);
    expect([by('bwlunge')?.lo, by('bwlunge')?.hi]).toEqual([8, 15]);
    expect([by('towelrow')?.lo, by('towelrow')?.hi, by('towelrow')?.u]).toEqual([30, 45, 'sec']);
    const legs = all([], 'general', 'ppl3');
    expect(legs.find((e) => e.id === 'slbridge')?.rest).toBe(90);
    expect(legs.find((e) => e.id === 'calf1')?.rest).toBe(90);
    const s = all([], 'strength').find((e) => e.id === 'pushup');
    expect([s?.lo, s?.hi]).toEqual([6, 15]);
  });
  it('a set a side takes half a set longer', () => {
    expect(sessionMins(10)).toBe(35);
    expect(sessionMins(10, 6)).toBe(45);
  });
});

describe('legs days (answer 6)', () => {
  it('squat, one-leg and hinge lifts at home count; bridges, calves and curls do not', () => {
    expect(heavyLegs([{ id: 'bwlunge' }])).toBe(true);
    expect(heavyLegs([{ id: 'bwslrdl' }])).toBe(true);
    expect(heavyLegs([{ id: 'bwsquat' }])).toBe(true);
    expect(heavyLegs([{ id: 'slbridge' }, { id: 'calf1' }, { id: 'towelcurl' }])).toBe(false);
    const plan = cleanExercise({
      v: 1,
      split: {
        id: 'fb3',
        aim: 'general',
        level: 'some',
        place: 'home',
        kit: [],
        weekdays: [1, 3, 5],
        from: '2026-11-16',
      },
    }) as ExercisePlan;
    expect(legsOfPlan(plan)).toEqual([true, true, true]);
  });
});

describe('the sport aim at home (section 8, answer 7)', () => {
  it('every pattern it needs is there with any kit', () => {
    for (const kit of KITS)
      for (const level of LEVELS) {
        const x = ids('fb3', { aim: 'run', level, place: 'home', kit }).map((id) => EXERCISES[id]?.pattern);
        for (const p of ['hinge', 'single', 'calf', 'calfbent'] as const)
          expect([kit.join(), level, p, x.includes(p)]).toEqual([kit.join(), level, p, true]);
        expect(x.includes('squat') || x.filter((p) => p === 'single').length >= 1).toBe(true);
      }
  });
  it('heavier sets of 5 to 8 only on a weight; without weights the one-leg lift at 6 to 10, and the card says so', () => {
    for (const kit of KITS) {
      const b = buildSplit('fb3', { aim: 'run', level: 'some', place: 'home', kit });
      for (const e of b ? b.order.flatMap((k) => b.workouts[k]?.items ?? []) : [])
        if (e.lo === 5)
          expect((EXERCISES[e.id]?.needs ?? []).some((n) => ['dumbbells', 'kettlebell', 'weight'].includes(n))).toBe(
            true,
          );
    }
    const c = card([], { aim: 'run' });
    expect(c?.heavier).toMatch(/^Harder sets of 6 to 10 reps: Shrimp squat, hand on a wall/);
    expect(c?.gaps?.[0]).toBe(
      'This aim’s research used heavy weights. Without them, one-leg versions are the heaviest option, and the effect on your sport is likely to be smaller.',
    );
    expect(c?.gaps?.[1]).toBe('The hinge here is light without a weight.');
    expect(card(['dumbbells'], { aim: 'run' })?.heavier).toMatch(/^Heavier sets of 5 to 8 reps: /);
  });
});

describe('the gap lines (section 4, mockups 1 and 4)', () => {
  it('Nothing: the pull, the legs and what is left out; at most three', () => {
    expect(card([])?.gaps).toEqual([
      'Nothing to pull on here, so the pull is a towel row hold and a floor raise. Your back gets less work than your chest.',
      'Without weights, legs progress by harder versions on one leg.',
      'Left out at home: side shoulders and biceps.',
    ]);
    for (const kit of KITS) expect((card(kit)?.gaps ?? []).length).toBeLessThanOrEqual(3);
  });
  it('each only when true', () => {
    expect(card(['bar'])?.gaps ?? []).not.toContain('No pull-down without a bar. Rows take its place.');
    expect(card(['bands'])?.gaps).toContain('No pull-down without a bar. Rows take its place.');
    expect(card(['dumbbells'])?.gaps).toContain('Without a bench, pressing is from the floor.');
    expect(card(['dumbbells', 'bench'])?.gaps ?? []).not.toContain('Without a bench, pressing is from the floor.');
    expect(card(['rucksack'])?.gaps ?? []).not.toContain(
      'Without weights, legs progress by harder versions on one leg.',
    );
    expect((card(['dumbbells', 'bench', 'bar'])?.gaps ?? []).length).toBe(0);
  });
  it('never on a plan from before the kit, nor the old "dumbbells and a bench" note', () => {
    const old = recommend(cleanAnswers({ days: 3, level: 'some', aim: 'general', place: 'home' }), 30).cards;
    expect(old.find((c) => c.id === 'fb3')?.gaps).toBeUndefined();
    expect(JSON.stringify(old)).not.toMatch(/dumbbells and a bench/);
  });
});

describe('the kit kept with the answers and the plan', () => {
  it('cleanAnswers keeps the kit; [] is Nothing; junk is not asked', () => {
    expect(cleanAnswers({ place: 'home', kit: ['bench', 'bar', 'x'] }).kit).toEqual(['bar', 'bench']);
    expect(cleanAnswers({ place: 'home', kit: [] }).kit).toEqual([]);
    expect(cleanAnswers({ place: 'home', kit: 'bar' }).kit).toBeUndefined();
  });
  it('a home split keeps its kit; a gym one never has one', () => {
    const s = (place: string) =>
      (
        cleanExercise({
          v: 1,
          split: { id: 'fb3', place, kit: ['bar'], weekdays: [1], from: '2026-11-16' },
        }) as ExercisePlan
      ).split?.kit;
    expect(s('home')).toEqual(['bar']);
    expect(s('gym')).toBeUndefined();
  });
  it('swaps at home come from the kit', () => {
    const x = alternatives('pushup', 'home', []).map((a) => a.id);
    expect(x).toContain('wallpush');
    expect(x).not.toContain('inclinepush');
    expect(x).not.toContain('dbbench');
    expect(alternatives('pushup', 'home', ['dumbbells', 'bench']).map((a) => a.id)[0]).toBe('dbbench');
    expect(alternatives('latpull', 'home', ['bands']).map((a) => a.id)).toContain('bandrow');
  });
});

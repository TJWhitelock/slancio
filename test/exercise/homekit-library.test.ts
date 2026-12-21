// The home kit's library (home-kit plan, 20 Dec, section 5; owner's answers all Recommended): the bodyweight ladders and
// the second batch's weights, rucksack and bands. Every rung exists, works named muscles, has a one-line cue and stays in
// its ladder's movement; nothing loops; no anchor the plan left out is ever named; the gym's library is unchanged.
import { describe, expect, it } from 'vitest';
import { meta } from '../../src/shared/model/defaults.ts';
import {
  allowedAt,
  EXERCISES,
  HOME_KITS,
  HOME_ORDER,
  hasNeed,
  KIT_WORDS,
  kitText,
  LADDERS,
  ladderOf,
  LIBRARY_IDS,
  needsGym,
  STARTS,
  cleanKit,
} from '../../src/shared/model/library.ts';
import { worksOf } from '../../src/shared/model/splits.ts';
import type { Exercise } from '../../src/shared/model/types.ts';

const HOME = LIBRARY_IDS.filter((id) => EXERCISES[id]?.hk);
const ex = (id: string): Exercise => ({ id, n: EXERCISES[id]?.n ?? id, sets: 2, lo: 8, hi: 12, w: null, step: 0 });

describe('the list', () => {
  it('is the eight options of answer 1, in order', () => {
    expect(['Nothing', ...HOME_KITS.map((k) => KIT_WORDS[k].l)]).toEqual([
      'Nothing',
      'Resistance bands',
      'Pull-up bar',
      'Dumbbells',
      'Kettlebell',
      'Bench',
      'Sturdy chair or step',
      'Rucksack you can fill',
    ]);
    expect(kitText([])).toBe('Nothing');
    expect(kitText(['rucksack', 'chair'])).toBe('Chair or step, Rucksack');
    expect(kitText(['bench', 'dumbbells'])).toBe('Dumbbells, Bench');
  });
  it('is cleaned to known keys, once each; anything but a list is "not asked"', () => {
    expect(cleanKit(['bench', 'dumbbells', 'bench', 'sofa'])).toEqual(['dumbbells', 'bench']);
    expect(cleanKit([])).toEqual([]);
    expect(cleanKit('dumbbells')).toBeUndefined();
    expect(cleanKit(undefined)).toBeUndefined();
  });
  it('a bench counts as a step; dumbbells or a kettlebell count as a weight; Nothing is the floor', () => {
    expect(hasNeed(['bench'], 'step')).toBe(true);
    expect(hasNeed(['chair'], 'step')).toBe(true);
    expect(hasNeed(['kettlebell'], 'weight')).toBe(true);
    expect(hasNeed([], 'step')).toBe(false);
    expect(allowedAt('pushup', [])).toBe(true);
    expect(allowedAt('inclinepush', [])).toBe(false);
    expect(allowedAt('gobletsquat', ['kettlebell'])).toBe(true);
    expect(allowedAt('squat', [...HOME_KITS])).toBe(false);
    expect(allowedAt('legpress', [...HOME_KITS])).toBe(false);
    expect(allowedAt('pullup', ['bar'])).toBe(true);
    expect(allowedAt('pullup', ['dumbbells', 'bench'])).toBe(false);
  });
});

describe('the ladders', () => {
  it('every rung exists, works named muscles, has a cue, and keeps its ladder’s movement', () => {
    for (const [k, rungs] of Object.entries(LADDERS)) {
      const p = EXERCISES[rungs[0] ?? '']?.pattern;
      expect(new Set(rungs).size, k).toBe(rungs.length);
      for (const id of rungs) {
        expect(EXERCISES[id], id).toBeDefined();
        expect(EXERCISES[id]?.pattern, id).toBe(p);
        expect(worksOf(id).primary.length, id).toBeGreaterThan(0);
        expect(meta(ex(id)).cue, id).not.toBe('');
        expect(ladderOf(id)).toBe(k);
      }
    }
  });
  it('every start is a rung of its own ladder', () => {
    for (const [k, by] of Object.entries(STARTS))
      for (const ids of Object.values(by)) for (const id of ids) expect(LADDERS[k]).toContain(id);
  });
  it('every home entry works named muscles and has a cue; none needs a gym', () => {
    expect(HOME.length).toBeGreaterThanOrEqual(60);
    for (const id of HOME) {
      expect(worksOf(id).primary.length, id).toBeGreaterThan(0);
      expect(meta(ex(id)).cue, id).not.toBe('');
      expect(needsGym(EXERCISES[id] as never), id).toBe(false);
    }
  });
  it('the home order names only entries or ladders there are', () => {
    for (const ids of Object.values(HOME_ORDER))
      for (const id of ids ?? []) expect(id.startsWith('@') ? LADDERS[id.slice(1)] : EXERCISES[id], id).toBeDefined();
  });
});

describe('the words', () => {
  it('never name an anchor the plan left out, and make no claims', () => {
    const all = LIBRARY_IDS.flatMap((id) => [EXERCISES[id]?.n ?? '', meta(ex(id)).cue]).join('\n');
    for (const w of [
      'table row',
      'door row',
      'door anchor',
      'towel in the door',
      'between two chairs',
      'radiator',
      'banister',
      'door handle',
    ])
      expect(all.toLowerCase()).not.toContain(w);
    for (const id of HOME) {
      const s = `${EXERCISES[id]?.n} ${meta(ex(id)).cue}`;
      expect(s, id).not.toMatch(/\b(safe|safer|safely|injur|prevent|protect|rehab|missed)/i);
    }
  });
  it('a chair is always a sturdy or solid one', () => {
    for (const id of HOME) {
      const c = meta(ex(id)).cue;
      if (/chair/i.test(c)) expect(c, id).toMatch(/sturdy|solid/i);
    }
  });
});

describe('the first demos (home-kit plan PR 5, mockups 7 and 8)', () => {
  it('the ten the figure can draw, and their supported versions share them', async () => {
    const { demoFor } = await import('../../src/shared/content/demos.ts');
    for (const id of [
      'wallpush',
      'kneepush',
      'pushup',
      'sitstand',
      'bwsquat',
      'bwsplit',
      'bridge',
      'bwslrdl',
      'towelrow',
      'calf2',
      'splitsup',
      'calf2sup',
    ])
      expect(demoFor(id), id).not.toBeNull();
    expect(demoFor('towelrow')?.hold).toBe(true);
    expect(demoFor('pushup')?.points).toEqual([
      'Hands a little wider than your shoulders, body in one line from head to heels.',
      'Lower until your chest is a fist’s height from the floor, elbows at about 45 degrees.',
      'Press back up without letting your hips sag.',
    ]);
  });
});

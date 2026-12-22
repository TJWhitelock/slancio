// Team sport and Racket sport exercises (22 Dec; the team-racket plan, the owner chose every Recommended answer). The
// library gains a side lunge (its own movement, gym and bodyweight), hip adduction (the starter programme's id, so its
// demo, cue and history carry over) with a side-lying version, a cable Pallof press, and outward shoulder turns
// (cable, side-lying dumbbell, band). Nothing builds them in this commit's tests: they are swaps, the own-split
// library and the race plans' leg list. A day's swap to one of them survives an older app's save (format 30).
// Made-up data only.
import { describe, expect, it } from 'vitest';
import { carryForward, FMT, unknownTo } from '../../src/shared/model/carry.ts';
import { meta } from '../../src/shared/model/defaults.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { LEG_PATTERNS } from '../../src/shared/model/goalplan.ts';
import {
  allowedAt,
  EXERCISES,
  HOME_KITS,
  HOME_ORDER,
  LADDERS,
  LIBRARY_IDS,
  PATTERNS,
  STARTS,
} from '../../src/shared/model/library.ts';
import { atHome, heavyLegs, NOT_COUNTED, worksOf } from '../../src/shared/model/splits.ts';
import { alternatives } from '../../src/shared/model/trainer.ts';
import type { Exercise } from '../../src/shared/model/types.ts';
import { cleanDay } from '../../src/shared/model/validate.ts';

// biome-ignore lint/suspicious/noExplicitAny: a saved month's JSON, read loosely
type Loose = Record<string, any>;
const ex = (id: string): Exercise => ({ id, n: EXERCISES[id]?.n ?? id, sets: 2, lo: 10, hi: 15, w: null, step: 0 });
/** The new entries, as the plan's table names them. */
const NEW: Readonly<Record<string, { n: string; pattern: string; kit: string }>> = {
  gobletside: { n: 'Goblet side lunge (per leg)', pattern: 'sideways', kit: 'free' },
  bwside: { n: 'Side lunge (per leg)', pattern: 'sideways', kit: 'body' },
  sidesup: { n: 'Side lunge, holding a support (per leg)', pattern: 'sideways', kit: 'body' },
  adduction: { n: 'Seated hip adduction', pattern: 'adduct', kit: 'machine' },
  sideadd: { n: 'Side-lying inner-thigh raise (per leg)', pattern: 'adduct', kit: 'body' },
  pallof: { n: 'Cable Pallof press (per side)', pattern: 'trunk', kit: 'machine' },
  cableer: { n: 'Cable external rotation (per arm)', pattern: 'cuff', kit: 'machine' },
  dber: { n: 'Side-lying dumbbell external rotation (per arm)', pattern: 'cuff', kit: 'free' },
  bander: { n: 'Band external rotation, both arms', pattern: 'cuff', kit: 'body' },
};
const CUES: Readonly<Record<string, string>> = {
  gobletside: 'Sit to one side, other leg straight. Push back up through the bent leg.',
  bwside: 'Feet wide. Sit to one side, other leg straight, then push back to the middle.',
  sidesup: 'Hold a sturdy chair or a wall. Sit to one side, other leg straight.',
  sideadd: 'Lying on your side, top foot in front. Lift the bottom leg a little, lower slowly.',
  pallof: 'Stand side-on to the cable, handle at your chest. Press out and back without turning.',
  cableer: 'Elbow at your side, light weight. Turn out, come back slowly.',
  dber: 'Lying on your side, elbow on your hip, light weight. Turn the forearm up, lower slowly.',
  bander: 'Band in both hands, elbows at your sides. Turn the forearms out, come back slowly.',
};
const BANNED =
  /\bsafe(r|ly)?\b|injur|prevent|protect|missed|nudge|faster|stronger|fewer|\bhelps?\b|\bbetter\b|recover|tennis elbow|groin|rotator|for your sport|anchor|door/i;

describe('the library: three new movements and nine entries', () => {
  it('the movements sideways, adduct and cuff (no wrist work)', () => {
    for (const p of ['sideways', 'adduct', 'cuff']) expect(PATTERNS).toContain(p);
    expect(PATTERNS).not.toContain('wrist');
    expect(LIBRARY_IDS.filter((id) => /wrist/i.test(`${id} ${EXERCISES[id]?.n}`))).toEqual([]);
  });
  it('each entry with its name, movement and kit; adduction keeps the starter programme’s id and cue', () => {
    for (const [id, want] of Object.entries(NEW)) expect(EXERCISES[id], id).toMatchObject(want);
    expect(meta(ex('adduction')).cue).toBe('Squeeze in and control the return. Do not let the weights slam.');
    // Home versions: the gym entries' own, and which are home only.
    expect(EXERCISES.adduction?.home).toBe('sideadd');
    expect(EXERCISES.pallof?.home).toBe('sideplank');
    expect(EXERCISES.cableer?.home).toBe('dber');
    expect(EXERCISES.sidesup?.hk).toBe(true);
    expect(EXERCISES.bander?.hk).toBe(true);
    for (const id of ['gobletside', 'bwside', 'sideadd', 'dber']) expect(EXERCISES[id]?.hk, id).toBeUndefined();
  });
  it('every new entry has its one-line cue, and the cues and names make no claims', () => {
    for (const [id, cue] of Object.entries(CUES)) expect(meta(ex(id)).cue, id).toBe(cue);
    for (const id of Object.keys(NEW)) expect(`${EXERCISES[id]?.n} ${meta(ex(id)).cue}`, id).not.toMatch(BANNED);
  });
  it('what each works: side lunges the quads (half for glutes), Pallof the core, outward turns the rear shoulders', () => {
    for (const id of ['gobletside', 'bwside', 'sidesup'])
      expect(worksOf(id), id).toEqual({
        primary: ['quads'],
        secondary: ['glutes'],
      });
    expect(worksOf('pallof').primary).toEqual(['core']);
    for (const id of ['cableer', 'dber', 'bander']) expect(worksOf(id).primary, id).toEqual(['rear']);
  });
  it('adduction is not counted in the weekly sets (no muscle in the list fits): said, not left out by mistake', () => {
    expect([...NOT_COUNTED].sort()).toEqual(['adduction', 'sideadd']);
    for (const id of NOT_COUNTED) expect(worksOf(id).primary, id).toEqual([]);
    // Every other library entry works a named muscle.
    for (const id of LIBRARY_IDS) if (!NOT_COUNTED.has(id)) expect(worksOf(id).primary.length, id).toBeGreaterThan(0);
  });
  it('the side lunges are heavy leg work; adduction is not', () => {
    for (const id of ['gobletside', 'bwside', 'sidesup']) expect(heavyLegs([{ id }]), id).toBe(true);
    for (const id of ['adduction', 'sideadd']) expect(heavyLegs([{ id }]), id).toBe(false);
  });
  it('race plans treat the side lunge and adduction as leg work (cut before an event, lighter weeks)', () => {
    expect(LEG_PATTERNS.has('sideways')).toBe(true);
    expect(LEG_PATTERNS.has('adduct')).toBe(true);
    expect(LEG_PATTERNS.has('cuff')).toBe(false);
  });
});

describe('at home', () => {
  it('with nothing: the bodyweight side lunge and the side-lying raise; no outward turns', () => {
    expect(allowedAt('bwside', [])).toBe(true);
    expect(allowedAt('sidesup', [])).toBe(true);
    expect(allowedAt('sideadd', [])).toBe(true);
    expect(allowedAt('gobletside', [])).toBe(false);
    expect(allowedAt('dber', [])).toBe(false);
    expect(allowedAt('bander', [])).toBe(false);
    expect(allowedAt('bander', ['bands'])).toBe(true);
    expect(allowedAt('dber', ['dumbbells'])).toBe(true);
    expect(allowedAt('gobletside', ['kettlebell'])).toBe(true);
    for (const id of ['adduction', 'pallof', 'cableer']) expect(allowedAt(id, [...HOME_KITS]), id).toBe(false);
  });
  it('the home order and the side lunge ladder: supported at 65 and over, the bodyweight one otherwise', () => {
    expect(HOME_ORDER.sideways).toEqual(['gobletside', '@side']);
    expect(HOME_ORDER.adduct).toEqual(['sideadd']);
    expect(HOME_ORDER.cuff).toEqual(['dber', 'bander']);
    expect(LADDERS.side).toEqual(['sidesup', 'bwside']);
    expect(STARTS.side).toEqual({ older: ['sidesup'], new: ['bwside'], some: ['bwside'], lots: ['bwside'] });
    expect(atHome('gobletside', [], { level: 'some' })).toBe('bwside');
    expect(atHome('gobletside', [], { level: 'some', older: true })).toBe('sidesup');
    expect(atHome('gobletside', ['dumbbells'], { level: 'some' })).toBe('gobletside');
    expect(atHome('adduction', [], { level: 'new' })).toBe('sideadd');
    expect(atHome('cableer', [], { level: 'some' })).toBeNull();
    expect(atHome('cableer', ['bands'], { level: 'some' })).toBe('bander');
    expect(atHome('cableer', ['dumbbells', 'bands'], { level: 'some' })).toBe('dber');
    expect(atHome('pallof', [], { level: 'some' })).toBe('sideplank');
    // At 65 and over the long holds are the dead bug (as OLDER_HOLDS does for the plank), the Pallof press's too.
    expect(atHome('pallof', [], { level: 'some', older: true })).toBe('deadbug');
  });
});

describe('swaps stay within the movement', () => {
  it('each new gym entry has at least one swap, and only side lunges swap with side lunges', () => {
    for (const id of ['gobletside', 'bwside', 'adduction', 'sideadd', 'pallof', 'cableer', 'dber'])
      expect(alternatives(id).length, id).toBeGreaterThan(0);
    expect(alternatives('gobletside').map((a) => a.id)).toEqual(['bwside']);
    expect(alternatives('bwside').map((a) => a.id)).toEqual(['gobletside']);
    expect(alternatives('cableer').map((a) => a.id)).toEqual(['dber']);
    // A side lunge never stands in for a one-leg lift, or the other way round.
    for (const a of alternatives('splitsquat')) expect(EXERCISES[a.id]?.pattern, a.id).not.toBe('sideways');
  });
  it('the starter programme’s hip adduction row now swaps to the side-lying raise, and has a home version', () => {
    const lowerB = defaultCfg().workouts.lowerB;
    expect(lowerB?.items.some((e) => e.id === 'adduction')).toBe(true);
    expect(alternatives('adduction').map((a) => a.id)).toEqual(['sideadd']);
    expect(atHome('adduction', ['dumbbells'], { level: 'some' })).toBe('sideadd');
  });
  it('the Pallof press swaps with the other trunk work, the side plank first', () => {
    expect(alternatives('pallof')[0]?.id).toBe('sideplank');
  });
});

/* ---------- format 30: a day's swap to a new exercise ---------- */
const D = '2026-12-15';
const month = (gym: Loose): Loose => ({ [D]: cleanDay({ gym }) });
const carried = (stored: Loose, save: Loose, fmt: number): Loose =>
  carryForward('m-2026-12', save, stored, unknownTo('m-2026-12', fmt)) as Loose;
/** The day as an app that doesn't know the new ids saves it: its cleaning drops a swap to one. */
const older = (gym: Loose, drop: readonly string[]): Loose => {
  const g = JSON.parse(JSON.stringify(gym)) as Loose;
  for (const [k, to] of Object.entries(g.swap ?? {})) if (drop.includes(to as string)) delete g.swap[k];
  if (g.swap && !Object.keys(g.swap).length) delete g.swap;
  return { [D]: { gym: g } };
};

describe('older apps: a day’s swap to one of the new exercises (format 30)', () => {
  it('format 30, and the day key only a month knows', () => {
    // 29 is race plans 6b's; the food model's next change takes 31.
    expect(FMT).toBe(30);
    expect(unknownTo('m-2026-12', 29)).toEqual(['gym.swap.sport']);
    expect(unknownTo('m-2026-12', 30)).toEqual([]);
    expect(unknownTo('cfg', 29)).toEqual([]);
  });
  it('cleaning keeps a swap to a new exercise (this app knows it)', () => {
    expect(cleanDay({ gym: { choice: 'A', swap: { splitsquat: 'gobletside' } } }).gym?.swap).toEqual({
      splitsquat: 'gobletside',
    });
  });
  it('a save from format 29 that dropped a swap to the goblet side lunge gets it back; its own swaps stay', () => {
    const gym = { choice: 'A', swap: { bwside: 'gobletside', bench: 'dbbench' } },
      out = carried(month(gym), older(gym, ['gobletside']), 29);
    expect(out[D].gym.swap).toEqual({ bwside: 'gobletside', bench: 'dbbench' });
    // Every new id the older app drops comes back.
    for (const to of ['gobletside', 'bwside', 'adduction', 'sideadd', 'pallof', 'cableer', 'dber']) {
      const g = { choice: 'A', swap: { x1: to } };
      expect(carried(month(g), older(g, [to]), 29)[D].gym.swap, to).toEqual({ x1: to });
    }
  });
  it('not a swap to anything else, not over that app’s own swap, and a format 30 save is taken as it is', () => {
    const gym = { choice: 'A', swap: { bench: 'dbbench' } };
    expect(carried(month(gym), older(gym, ['dbbench']), 29)[D].gym).not.toHaveProperty('swap');
    const mine = { choice: 'A', swap: { bwside: 'gobletside' } },
      own = carried(month(mine), { [D]: { gym: { choice: 'A', swap: { bwside: 'bwlunge' } } } }, 29);
    expect(own[D].gym.swap).toEqual({ bwside: 'bwlunge' });
    expect(carried(month(mine), older(mine, ['gobletside']), 30)[D].gym).not.toHaveProperty('swap');
  });
  it('a swap to a home-only exercise comes back from format 23 as before (the push-up)', () => {
    const gym = { choice: 'A', swap: { bench: 'pushup' } };
    expect(carried(month(gym), older(gym, ['pushup']), 23)[D].gym.swap).toEqual({ bench: 'pushup' });
    expect(carried(month(gym), older(gym, ['pushup']), 29)[D].gym).not.toHaveProperty('swap');
  });
});

// Team sport and Racket sport exercises (22 Dec; the team-racket plan, the owner chose every Recommended answer). The
// library gains a side lunge (its own movement, gym and bodyweight), hip adduction (the starter programme's id, so its
// demo, cue and history carry over) with a side-lying version, a cable Pallof press, and outward shoulder turns
// (cable, side-lying dumbbell, band). Nothing builds them in this commit's tests: they are swaps, the own-split
// library and the race plans' leg list. A day's swap to one of them survives an older app's save (format 30).
// Made-up data only.
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { carryForward, FMT, unknownTo, FMT_PLANBY } from '../../src/shared/model/carry.ts';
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
import {
  atHome,
  type BuildOpts,
  buildSplit,
  heavyLegs,
  NOT_COUNTED,
  SPLIT_KEYS,
  worksOf,
} from '../../src/shared/model/splits.ts';
import { alternatives, cleanAnswers, recommend } from '../../src/shared/model/trainer.ts';
import type { Exercise } from '../../src/shared/model/types.ts';
import { cleanDay } from '../../src/shared/model/validate.ts';
import BASELINE from './sport-baseline.json';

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
    expect(FMT).toBe(FMT_PLANBY);
    expect(unknownTo('m-2026-12', 29)).toEqual([
      'gym.swap.sport',
      'meals.more',
      'cardio.work',
      'gym.lite',
      'gym.eff',
      'study.more',
    ]);
    expect(unknownTo('m-2026-12', 30)).toEqual(['meals.more', 'cardio.work', 'gym.lite', 'gym.eff', 'study.more']);
    // Your own (review, 22 Dec): the plan's one item key.
    expect(unknownTo('cfg', 29)).toEqual([
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    expect(unknownTo('cfg', 30)).toEqual([
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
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

describe('older apps: Your own with one of the new exercises (format 30, review 22 Dec)', () => {
  // An older app's cleanOwn keeps only library ids it knows, so its save drops the new ones from Your own.
  const NEW_IDS = ['gobletside', 'bwside', 'sidesup', 'adduction', 'sideadd', 'pallof', 'cableer', 'dber', 'bander'];
  const it_ = (id: string, sets = 3) => ({
    id,
    n: EXERCISES[id]?.n ?? id,
    sets,
    lo: 8,
    hi: 12,
    w: null,
    step: EXERCISES[id]?.step ?? 0,
  });
  const plan = (own: Loose): Loose => {
    const c = defaultCfg() as unknown as Loose;
    c.exercise = { v: 1, split: { id: 'own', from: '2026-12-01' }, own };
    return c;
  };
  const OWN = {
    base: 'fb3',
    place: 'gym',
    days: [
      { key: 'own1', name: 'Legs', lower: true, items: [it_('squat'), it_('gobletside', 2), it_('adduction', 2)] },
      { key: 'own2', name: 'Pull', lower: false, items: [it_('seatedrow'), it_('cableer', 2), it_('pallof', 2)] },
    ],
  };
  const dropNew = (own: Loose): Loose => ({
    ...own,
    days: own.days.map((d: Loose) => ({ ...d, items: d.items.filter((e: Loose) => !NEW_IDS.includes(e.id)) })),
  });
  const save = (stored: Loose, incoming: Loose, fmt: number): Loose =>
    carryForward('cfg', incoming, stored, unknownTo('cfg', fmt)) as Loose;
  it('a save from format 29 that dropped them gets Your own back whole', () => {
    const out = save(plan(OWN), plan(dropNew(OWN)), 29);
    expect(out.exercise.own).toEqual(OWN);
    // Every new id comes back, wherever it was in the day.
    for (const id of NEW_IDS) {
      const one = {
        base: 'fb3',
        place: 'gym',
        days: [{ key: 'own1', name: 'A', lower: false, items: [it_(id), it_('squat')] }],
      };
      expect(save(plan(one), plan(dropNew(one)), 29).exercise.own, id).toEqual(one);
    }
  });
  it('one that app changed is its own (it rebuilt the workouts from it); a format 30 save is taken as it is', () => {
    const changed = structuredClone(dropNew(OWN));
    changed.days[0].items[0].sets = 4;
    expect(save(plan(OWN), plan(changed), 29).exercise.own).toEqual(changed);
    const renamed = { ...dropNew(OWN), days: [{ ...dropNew(OWN).days[0], name: 'Lower' }, dropNew(OWN).days[1]] };
    expect(save(plan(OWN), plan(renamed), 29).exercise.own).toEqual(renamed);
    expect(save(plan(OWN), plan(dropNew(OWN)), 30).exercise.own).toEqual(dropNew(OWN));
  });
  it('a Your own with none of them, or none stored, is left as the save has it', () => {
    const plain = dropNew(OWN);
    expect(save(plan(plain), plan(plain), 29).exercise.own).toEqual(plain);
    const c = defaultCfg() as unknown as Loose;
    expect(save(c, plan(plain), 29).exercise.own).toEqual(plain);
  });
});

describe('the gap line: outward shoulder turns left out at home (the plan 2.5, LEFT_WORDS.cuff)', () => {
  const gaps = (sport: 'racket' | undefined, kit: string[]) =>
    recommend(
      cleanAnswers({ days: 3, aim: 'run', ...(sport ? { sport } : {}), level: 'some', place: 'home', kit }),
    ).cards.flatMap((c) => c.gaps ?? []);
  it('Racket at home with nothing to turn against (a kettlebell and a bar): named where the card has room', () => {
    // It joins the kit's own left-out line, last.
    expect(gaps('racket', ['kettlebell', 'bar'])).toContain(
      'Left out at home: side shoulders, biceps and outward shoulder turns.',
    );
    expect(gaps('racket', ['rucksack', 'bar'])).toContain(
      'Left out at home: side shoulders and outward shoulder turns.',
    );
  });
  it('not with dumbbells or bands (they do them), not for Running, and never past the three lines', () => {
    for (const kit of [['dumbbells'], ['bands'], ['kettlebell', 'bar', 'dumbbells']])
      expect(gaps('racket', kit).join(' '), kit.join()).not.toMatch(/outward/);
    expect(gaps(undefined, ['kettlebell', 'bar']).join(' ')).not.toMatch(/outward/);
    for (const c of recommend(
      cleanAnswers({ days: 3, aim: 'run', sport: 'racket', level: 'some', place: 'home', kit: [] }),
    ).cards)
      expect((c.gaps ?? []).length).toBeLessThanOrEqual(3);
  });
});

/* ---------- the check: what Team and Racket sport plans get ---------- */
const ALL_PLACES: readonly BuildOpts[] = [
  { place: 'gym' },
  { place: 'gym', equip: 'free' },
  { place: 'gym', equip: 'machine' },
  { place: 'home' },
  { place: 'home', kit: [] },
  { place: 'home', kit: ['dumbbells'] },
  { place: 'home', kit: ['bands'] },
  { place: 'home', kit: [...HOME_KITS] },
];
const LEVELS = ['new', 'back', 'some', 'experienced'] as const;
type Built = NonNullable<ReturnType<typeof buildSplit>>;
const every = (sport: 'team' | 'racket', more: Partial<BuildOpts> = {}) =>
  ALL_PLACES.flatMap((pl) =>
    LEVELS.flatMap((level) =>
      [false, true].flatMap((older) =>
        SPLIT_KEYS.map((id) => {
          const o: BuildOpts = { aim: 'run', sport, level, ...pl, ...(older ? { older } : {}), ...more };
          return {
            id,
            o,
            b: buildSplit(id, o) as Built,
            at: `${sport} ${id} ${JSON.stringify(pl)} ${level}${older ? ' 65+' : ''}`,
          };
        }),
      ),
    ),
  );
const pats = (b: Built): string[] =>
  b.order.flatMap((k) => (b.workouts[k]?.items ?? []).map((e) => EXERCISES[e.id]?.pattern ?? ''));
const idsOf = (b: Built): string[] => b.order.flatMap((k) => (b.workouts[k]?.items ?? []).map((e) => e.id));
/** 65 and over at home from the kit: the long holds are the dead bug (OLDER_HOLDS). */
const olderHome = (o: BuildOpts): boolean => !!o.older && o.place === 'home' && !!o.kit;

describe('the check: Team sport', () => {
  it('every split but one day a week has a leg curl, a side lunge, adduction and a side plank', () => {
    for (const { id, o, b, at } of every('team')) {
      if (id === 'fb1') continue;
      const p = pats(b);
      // 65 and over at home have no leg curl rung (the home kit's starts), as for every aim.
      if (!olderHome(o)) expect(p, at).toContain('kneeflex');
      expect(p, at).toContain('sideways');
      expect(p, at).toContain('adduct');
      expect(idsOf(b), at).toContain(olderHome(o) ? 'deadbug' : 'sideplank');
      // Never the Racket sport's own work.
      expect(p, at).not.toContain('cuff');
      expect(idsOf(b), at).not.toContain('pallof');
    }
  });
  it('the gym versions: goblet side lunge and seated hip adduction; at home with nothing, bodyweight', () => {
    const gym = buildSplit('fb3', { aim: 'run', sport: 'team', level: 'some', place: 'gym' }) as Built;
    expect(idsOf(gym)).toEqual(expect.arrayContaining(['gobletside', 'adduction', 'sideplank', 'legcurl']));
    const none = buildSplit('fb3', { aim: 'run', sport: 'team', level: 'some', place: 'home', kit: [] }) as Built;
    expect(idsOf(none)).toEqual(expect.arrayContaining(['bwside', 'sideadd', 'sideplank']));
    const older = buildSplit('fb3', { aim: 'run', sport: 'team', level: 'some', place: 'home', kit: [], older: true });
    expect(idsOf(older as Built)).toEqual(expect.arrayContaining(['sidesup', 'sideadd', 'deadbug']));
  });
  it('the mockup: Full body 3 at the gym, B gains the side lunge and adduction (2 × 10–15), A’s plank is the side plank', () => {
    const b = buildSplit('fb3', { aim: 'run', sport: 'team', level: 'some', place: 'gym' }) as Built,
      A = b.workouts.fba?.items ?? [],
      B = b.workouts.fbb?.items ?? [];
    expect(B.slice(-2).map((e) => [e.id, e.sets, e.lo, e.hi, e.rest])).toEqual([
      ['gobletside', 2, 10, 15, 90],
      ['adduction', 2, 10, 15, 90],
    ]);
    const plankAt = (
      buildSplit('fb3', { aim: 'run', level: 'some', place: 'gym' }) as Built
    ).workouts.fba?.items.findIndex((e) => e.id === 'plank');
    expect(A[plankAt ?? -1]).toMatchObject({ id: 'sideplank', u: 'sec', lo: 30, hi: 45 });
    expect(A.map((e) => e.id)).not.toContain('plank');
  });
});

describe('the check: Racket sport', () => {
  it('every split has a side lunge (but one day a week), rear-shoulder work and a Pallof press or side plank', () => {
    for (const { id, o, b, at } of every('racket')) {
      const p = pats(b),
        ids = idsOf(b);
      if (id !== 'fb1') expect(p, at).toContain('sideways');
      expect(p, at).toContain('reardelt');
      const trunk = o.place === 'gym' ? 'pallof' : olderHome(o) ? 'deadbug' : 'sideplank';
      expect(ids, at).toContain(trunk);
      expect(p, at).not.toContain('adduct');
    }
  });
  it('outward shoulder turns wherever the kit allows: cable at the gym, dumbbells or a band at home, none with nothing', () => {
    for (const { id, o, b, at } of every('racket')) {
      if (id === 'fb1') {
        expect(pats(b), at).not.toContain('cuff');
        continue;
      }
      const kit = o.kit,
        want =
          o.place === 'gym'
            ? o.equip === 'free'
              ? 'dber'
              : 'cableer'
            : !kit || kit.includes('dumbbells')
              ? 'dber'
              : kit.includes('bands')
                ? 'bander'
                : null;
      const cuff = idsOf(b).filter((x) => EXERCISES[x]?.pattern === 'cuff');
      expect(cuff, at).toEqual(want ? [want] : []);
      if (!want) continue;
      // On a session with a pull, last, 2 light sets of 10 to 15.
      const k = b.order.find((x) => b.workouts[x]?.items.some((e) => e.id === want)) ?? '',
        items = b.workouts[k]?.items ?? [];
      expect(
        items.some((e) => ['hpull', 'vpull'].includes(EXERCISES[e.id]?.pattern ?? '')),
        at,
      ).toBe(true);
      expect(items.at(-1), at).toMatchObject({ id: want, sets: 2, lo: 10, hi: 15, rest: 90 });
    }
  });
  it('the mockup: Upper/lower 4 at the gym, Upper A ends with the cable turn, Lower A’s plank is the Pallof press', () => {
    const b = buildSplit('ul4', { aim: 'run', sport: 'racket', level: 'some', place: 'gym' }) as Built,
      run = buildSplit('ul4', { aim: 'run', level: 'some', place: 'gym' }) as Built;
    expect(b.workouts.upa?.items.at(-1)).toMatchObject({ id: 'cableer', sets: 2, lo: 10, hi: 15 });
    const at = run.workouts.lowa?.items.findIndex((e) => e.id === 'plank') ?? -1;
    expect(at).toBeGreaterThan(-1);
    expect(b.workouts.lowa?.items[at]).toMatchObject({ id: 'pallof', sets: run.workouts.lowa?.items[at]?.sets });
    expect(b.workouts.lowa?.items[at]).not.toHaveProperty('u');
    expect(b.workouts.lowa?.items.map((e) => e.id)).toContain('gobletside');
    // Only the week's first plank: Upper B has none, Lower B's dead bug stays.
    expect(b.workouts.lowb?.items.map((e) => e.id)).toContain('deadbug');
  });
});

describe('the check, for both sports', () => {
  it('no session over 20 sets, no exercise twice in a session, no jump, hop, Nordic or Copenhagen', () => {
    for (const sport of ['team', 'racket'] as const)
      for (const { b, at } of every(sport)) {
        for (const k of b.order) {
          const items = b.workouts[k]?.items ?? [];
          expect(
            items.reduce((n, e) => n + e.sets, 0),
            `${at} ${k}`,
          ).toBeLessThanOrEqual(20);
          expect(new Set(items.map((e) => e.id)).size, `${at} ${k}`).toBe(items.length);
          for (const e of items) expect(`${e.id} ${e.n}`).not.toMatch(/jump|hop|bound|plyo|nordic|copenhagen|wrist/i);
        }
      }
  });
  it('the trunk work is swapped in place: the first plank or dead bug’s spot and sets, no extra sets', () => {
    for (const sport of ['team', 'racket'] as const)
      for (const { id, o, b, at } of every(sport)) {
        const plain = buildSplit(id, { ...o, sport: 'cycle' }) as Built,
          firstAt = (x: Built) => {
            for (const k of x.order) {
              const i = (x.workouts[k]?.items ?? []).findIndex((e) => EXERCISES[e.id]?.pattern === 'trunk');
              if (i >= 0) return { k, i };
            }
            return null;
          },
          was = firstAt(plain);
        if (!was) continue;
        // The same session, the same sets, and the same lifts before it (a lift the over-cap pass took out aside).
        const mine = b.workouts[was.k]?.items ?? [],
          theirs = plain.workouts[was.k]?.items ?? [],
          i = mine.findIndex((e) => EXERCISES[e.id]?.pattern === 'trunk'),
          now = mine[i];
        expect(EXERCISES[now?.id ?? '']?.pattern, at).toBe('trunk');
        expect(now?.sets, at).toBe(theirs[was.i]?.sets);
        const prior = (xs: typeof mine, n: number, other: typeof mine) =>
          xs
            .slice(0, n)
            .map((e) => e.id)
            .filter((x) => other.some((y) => y.id === x));
        expect(prior(mine, i, theirs), at).toEqual(prior(theirs, was.i, mine));
        // Trunk sets for the week are the same as Cycling's: a swap, not an addition.
        const trunkSets = (x: Built) =>
          x.order.reduce(
            (n, k) =>
              n +
              (x.workouts[k]?.items ?? [])
                .filter((e) => EXERCISES[e.id]?.pattern === 'trunk')
                .reduce((m, e) => m + e.sets, 0),
            0,
          );
        expect(trunkSets(b), at).toBe(trunkSets(plain));
      }
  });
  it('what the check adds stays at every session length', () => {
    for (const sport of ['team', 'racket'] as const)
      for (const length of [30, 45, 60])
        for (const { id, b, o, at } of every(sport, { length })) {
          const full = buildSplit(id, { ...o, length: undefined }) as Built;
          for (const x of idsOf(full).filter((e) =>
            ['sideways', 'adduct', 'cuff'].includes(EXERCISES[e]?.pattern ?? ''),
          ))
            expect(idsOf(b), `${at} ${length}`).toContain(x);
        }
    // Every split, place, level and age at three lengths, each built twice: about 1s of work, a full minute allowed
    // (the 5s default was close on a busy machine). Every case is the point, so none is left out to save time.
  }, 60_000);
  it('one day a week: the shared core and the trunk swap only', () => {
    for (const sport of ['team', 'racket'] as const)
      for (const { id, b, at } of every(sport)) {
        if (id !== 'fb1') continue;
        expect(pats(b), at).not.toEqual(expect.arrayContaining(['sideways']));
        expect(
          pats(b).filter((p) => ['sideways', 'adduct', 'cuff'].includes(p)),
          at,
        ).toEqual([]);
      }
  });
  it('New and Back take no heavier 5 to 8 sets', () => {
    for (const sport of ['team', 'racket'] as const)
      for (const { o, b, at } of every(sport)) {
        if (o.level !== 'new' && o.level !== 'back') continue;
        for (const k of b.order)
          for (const e of b.workouts[k]?.items ?? []) expect(e.lo === 5 && e.hi === 8, `${at} ${e.id}`).toBe(false);
      }
  });
  it('Running, Cycling, Something else and every other aim build exactly as before (worked out on main, 95d2a57)', () => {
    const places: BuildOpts[] = ALL_PLACES as BuildOpts[],
      who: BuildOpts[] = [
        { aim: 'general' },
        { aim: 'strength' },
        { aim: 'muscle' },
        { aim: 'run' },
        { aim: 'run', sport: 'cycle' },
        { aim: 'run', sport: 'other' },
      ];
    const out: Record<string, string> = {};
    for (const w of who)
      for (const id of SPLIT_KEYS) {
        const all: unknown[] = [];
        for (const pl of places)
          for (const level of LEVELS)
            for (const older of [false, true])
              for (const length of [undefined, 30, 45, 60])
                all.push(
                  buildSplit(id, { ...w, ...pl, level, ...(older ? { older } : {}), ...(length ? { length } : {}) }),
                );
        out[`${w.aim}${w.sport ? `/${w.sport}` : ''} ${id}`] = createHash('sha256')
          .update(JSON.stringify(all))
          .digest('hex')
          .slice(0, 16);
      }
    expect(out).toEqual(BASELINE);
    // Every aim, split, place, level, age and length is built: over 1s of work, which a busy machine stretched past the
    // 5s default. The hashes cover every case exactly, so none can be left out to save time; a full minute is allowed.
  }, 60_000);
});

/* ---------- the words on screen ---------- */
describe('the words: the sub-lines and the one-day line, and nothing else added', () => {
  const ADDED = [
    'General fitness reps, heavier sets on one or two leg lifts, plus hamstring, inner-thigh and side-to-side work',
    'General fitness reps, heavier sets on one or two leg lifts, plus shoulder, trunk and side-to-side work',
    'One day a week has room for the shared leg work only.',
    ...Object.values(NEW).map((x) => x.n),
    ...Object.values(CUES),
  ];
  it('no claims, none of the banned words, no "Added for" line', () => {
    for (const s of ADDED) expect(s).not.toMatch(BANNED);
    for (const s of ADDED) expect(s).not.toMatch(/added for|nudge/i);
    // The sub-lines name kinds of work, never a turn, a twist or grip (the KINDS test's list).
    for (const s of ADDED.slice(0, 2)) expect(s).not.toMatch(/rotat|twist|grip/i);
  });
  it('the split sheet shows the one-day line after Room for cardio, only for Team or Racket sport', async () => {
    const { SplitFacts } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/SplitPicker.tsx', import.meta.url))
    )) as { SplitFacts: FunctionComponent<{ c: unknown }> };
    const show = (sport: 'team' | 'racket' | 'cycle') => {
      const c = recommend(cleanAnswers({ days: 1, aim: 'run', sport, level: 'some' })).cards.find(
        (x) => x.id === 'fb1',
      );
      return renderToStaticMarkup(createElement(SplitFacts, { c: c as never }))
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ');
    };
    for (const sport of ['team', 'racket'] as const) {
      const t = show(sport);
      expect(t.indexOf('One day a week has room for the shared leg work only.')).toBeGreaterThan(
        t.indexOf('Room for cardio:'),
      );
      expect(t.indexOf('Full body:')).toBeGreaterThan(t.indexOf('One day a week has room'));
    }
    expect(show('cycle')).not.toContain('One day a week has room');
  });
});

/* ---------- the demo sheet ---------- */
describe('the demo sheet', () => {
  const sheetText = async (id: string, name: string): Promise<string> => {
    const { DemoSheet } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/sheets/demo.tsx', import.meta.url))
    )) as { DemoSheet: FunctionComponent<{ id: string; name: string; cue?: string }> };
    return renderToStaticMarkup(createElement(DemoSheet, { id, name, cue: CUES[id] }));
  };
  it('a still demo shows Start and End, with no Play or Pause even when motion is allowed', async () => {
    const html = await sheetText('cableer', 'Cable external rotation (per arm)');
    expect(html).toContain('<figcaption>Start</figcaption>');
    expect(html).toContain('<figcaption>End</figcaption>');
    expect(html).not.toMatch(/>(Play|Pause)</);
    expect(html).toContain('Where you feel it: </b>The back of the shoulder.');
    expect(html).toContain(CUES.cableer);
  });
  it('the goblet side lunge moves (one rep, slowly, with Pause), as the mockup', async () => {
    const html = await sheetText('gobletside', 'Goblet side lunge (per leg)');
    expect(html).toContain('One rep, slowly.');
    expect(html).toMatch(/>Pause</);
    expect(html).toContain('The thigh and glute of the bent leg, and the inside of the straight one.');
  });
  it('the Pallof press: no drawing, the cue and the video link', async () => {
    const html = await sheetText('pallof', 'Cable Pallof press (per side)');
    expect(html).toContain('There’s no drawing for this exercise yet.');
    expect(html).toContain(CUES.pallof);
    expect(html).toContain('Watch a video');
  });
  it('the demo texts make no claims', async () => {
    const { ALL_DEMOS } = await import('../../src/shared/content/demos.ts');
    for (const id of ['gobletside', 'bwside', 'cableer', 'bander']) {
      const d = ALL_DEMOS[id];
      expect(`${d?.feel} ${d?.points.join(' ')}`, id).not.toMatch(BANNED);
    }
  });
});

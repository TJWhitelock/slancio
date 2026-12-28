// Phase L4, prebuilt gym splits: 2 to 6 days a week from the app's exercise library, with sets, reps and rest by each
// exercise's job (research brief §1.2), weekly sets per muscle in the research's range for each split (§1.6), double
// progression (§1.3) and the 3 + 1 easier-week cadence (§1.4).
import { describe, expect, it } from 'vitest';
import { blockWeek, easierSets } from '../../src/shared/model/cadence.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { meta, restSeconds } from '../../src/shared/model/defaults.ts';
import { EXERCISES, GYM_ONLY } from '../../src/shared/model/library.ts';
import {
  type Aim,
  MAJOR,
  MAX_WEEKLY_SETS,
  MUSCLES,
  SESSION_SET_CAP,
  SET_BANDS,
  sessionMins,
  SPLIT_KEYS,
  SPLITS,
  buildSplit,
  heavyLegs,
  nextLoad,
  scheme,
  splitForDays,
  splitSets,
  splitsForDays,
  type Muscle,
  muscleName,
  worksOf,
} from '../../src/shared/model/splits.ts';
import { alternatives } from '../../src/shared/model/trainer.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import type { Exercise } from '../../src/shared/model/types.ts';

const AIMS: Aim[] = ['general', 'muscle', 'strength'];
const LEVELS = ['new', 'some', 'experienced'] as const;
const PLACES = ['gym', 'home'] as const;

describe('the split for the days a week (research §1.6)', () => {
  it('2 Full body 2, 3 Full body 3, 4 Upper/lower, 5 U/L + PPL, 6 PPL 6', () => {
    expect([2, 3, 4, 5, 6].map((d) => splitForDays(d))).toEqual(['fb2', 'fb3', 'ul4', 'ulppl5', 'ppl6']);
  });
  it('offers Upper, lower, full body and PPL 3 as the three-day alternatives, after Full body 3', () => {
    expect(splitsForDays(3)).toEqual(['fb3', 'ulfb3', 'ppl3']);
  });
  it('keeps new lifters to Full body 3 above three days (ACSM: 2–3 days for novices)', () => {
    for (const d of [4, 5, 6]) expect(splitForDays(d, 'new')).toBe('fb3');
  });
  it('clamps odd input to 1–6 days (Full body 1, 16 Dec)', () => {
    expect(splitForDays(0)).toBe('fb1');
    expect(splitForDays(1)).toBe('fb1');
    expect(splitForDays(9)).toBe('ppl6');
    expect(splitForDays(Number.NaN)).toBe('fb3');
  });
  it('has a split for every number of days from 1 to 6, including PPL 3, PPL 6 and a five-day one', () => {
    expect(new Set(SPLIT_KEYS.map((k) => SPLITS[k].days))).toEqual(new Set([1, 2, 3, 4, 5, 6]));
    expect(SPLITS.ppl3.days).toBe(3);
    expect(SPLITS.ppl6.days).toBe(6);
    expect(SPLITS.ulppl5.days).toBe(5);
  });
});

describe('every split', () => {
  for (const k of SPLIT_KEYS)
    describe(k, () => {
      const def = SPLITS[k];
      it('has as many usual weekdays as days, each once, and sessions with plan-safe keys', () => {
        expect(def.weekdays).toHaveLength(def.days);
        expect(new Set(def.weekdays).size).toBe(def.days);
        const keys = def.sessions.map((s) => s.key);
        expect(new Set(keys).size).toBe(keys.length);
        for (const key of keys) {
          expect(key).toMatch(/^[a-z0-9]{1,40}$/);
          expect(['none', 'pilates']).not.toContain(key);
        }
        expect(keys.length).toBeLessThanOrEqual(12);
      });
      it('uses only library exercises, each with a cue and what it works', () => {
        for (const place of PLACES) {
          const b = buildSplit(k, { place });
          expect(b).not.toBeNull();
          for (const w of Object.values(b?.workouts ?? {}))
            for (const e of w.items) {
              expect(Object.hasOwn(EXERCISES, e.id), e.id).toBe(true);
              expect(meta(e).cue, e.id).not.toBe('');
              expect(worksOf(e.id).primary.length, e.id).toBeGreaterThan(0);
            }
        }
      });
      it('at home: nothing that needs a gym, and no exercise twice in a session', () => {
        for (const place of PLACES)
          for (const w of Object.values(buildSplit(k, { place })?.workouts ?? {})) {
            const ids = w.items.map((e) => e.id);
            expect(new Set(ids).size, `${k} ${place} ${w.name}`).toBe(ids.length);
            if (place === 'home') for (const id of ids) expect(GYM_ONLY, `${k}: ${id}`).not.toContain(id);
          }
      });
      it('keeps every muscle inside its level’s band, at the gym and at home, for every aim (Agreed rules, 16 Dec)', () => {
        for (const place of PLACES)
          for (const aim of AIMS)
            for (const level of LEVELS) {
              const s = splitSets(k, { aim, level, place }),
                band = SET_BANDS[level],
                floor = level === 'new' ? 3 : 4;
              for (const m of MUSCLES) expect(s[m], `${k} ${place} ${aim} ${level} ${m}`).toBeLessThanOrEqual(band.cap);
              // PPL 3 at home: one row stands in for the gym's three (the home library), so its back is lower. Full body 1
              // is one session: below the floor, but it holds strength (research §1.8), so only the cap applies.
              for (const m of MAJOR)
                if (k !== 'fb1' && !(k === 'ppl3' && place === 'home' && m === 'back'))
                  expect(s[m], `${k} ${place} ${aim} ${level} ${m}`).toBeGreaterThanOrEqual(floor);
            }
      });
      it('new lifters: 2 sets an exercise, and simpler lifts in place of the barbell ones at the gym', () => {
        for (const aim of AIMS) {
          const b = buildSplit(k, { aim, level: 'new', place: 'gym' });
          for (const w of Object.values(b?.workouts ?? {}))
            for (const e of w.items) {
              expect(e.sets, `${k} ${e.id}`).toBe(2);
              expect(['squat', 'deadlift', 'rdl', 'bench', 'bbrow', 'ohp']).not.toContain(e.id);
            }
        }
      });
      it('sessions of 4–8 exercises and at most 20 hard sets, with an honest time (2.75 min a set + warm-up)', () => {
        for (const aim of AIMS)
          for (const level of LEVELS) {
            const b = buildSplit(k, { aim, level });
            for (const w of Object.values(b?.workouts ?? {})) {
              const sets = w.items.reduce((n, e) => n + e.sets, 0);
              expect(w.items.length, `${k} ${w.name}`).toBeGreaterThanOrEqual(level === 'new' ? 3 : 4);
              expect(w.items.length, `${k} ${w.name}`).toBeLessThanOrEqual(8);
              expect(sets, `${k} ${w.name}`).toBeLessThanOrEqual(SESSION_SET_CAP);
              expect(w.mins).toBe(sessionMins(sets));
            }
          }
      });
      it('a session length trims accessories from the end, keeping at least four exercises', () => {
        const long = buildSplit(k, { level: 'experienced', aim: 'muscle' }),
          short = buildSplit(k, { level: 'experienced', aim: 'muscle', length: 45 });
        for (const key of long?.order ?? []) {
          const a = long?.workouts[key],
            b = short?.workouts[key];
          expect(b?.items.length ?? 0).toBeGreaterThanOrEqual(Math.min(4, a?.items.length ?? 0));
          // Only exercises from the full session, in its order: nothing added or moved.
          const ids = (b?.items ?? []).map((e) => e.id),
            full = (a?.items ?? []).map((e) => e.id);
          expect(ids).toEqual(full.filter((id) => ids.includes(id)));
        }
      });
      it('never suggests more than 20 sets a week for any muscle, at the gym or at home', () => {
        expect(def.range[1]).toBeLessThanOrEqual(MAX_WEEKLY_SETS);
        for (const place of PLACES)
          for (const aim of AIMS) {
            const s = splitSets(k, { aim, place });
            for (const m of MUSCLES) expect(s[m], `${k} ${place} ${m}`).toBeLessThanOrEqual(MAX_WEEKLY_SETS);
          }
      });
      it('prescribes every exercise inside the research tables for its job (Agreed rules "Rep ranges")', () => {
        for (const aim of AIMS)
          for (const level of LEVELS)
            for (const s of def.sessions)
              s.items.forEach(([id, role, sets]) => {
                const hold = !!EXERCISES[id]?.sec,
                  sc = scheme(role, sets, aim, level, hold);
                expect(sc.sets).toBeGreaterThanOrEqual(2);
                expect(sc.sets).toBeLessThanOrEqual(level === 'new' ? 3 : 4);
                if (hold) {
                  expect([sc.lo, sc.hi]).toEqual([30, 45]);
                  return;
                }
                if (role === 'main') {
                  const want =
                    aim === 'strength'
                      ? level === 'new'
                        ? [5, 8]
                        : [3, 6]
                      : aim === 'muscle' && level !== 'new'
                        ? [6, 10]
                        : [8, 12];
                  expect([sc.lo, sc.hi], `${aim} ${level}`).toEqual(want);
                  expect(sc.rest).toBeGreaterThanOrEqual(120);
                  expect(sc.rest).toBeLessThanOrEqual(180);
                } else if (role === 'hyp') {
                  expect([sc.lo, sc.hi]).toEqual(aim === 'strength' && level !== 'new' ? [6, 10] : [8, 12]);
                  expect(sc.rest).toBe(120);
                } else {
                  expect([sc.lo, sc.hi]).toEqual([10, 15]);
                  expect(sc.rest).toBe(90);
                }
              });
      });
    });
  it('trains each big muscle at least twice a week on every split but PPL 3 (research [3])', () => {
    for (const k of SPLIT_KEYS) {
      if (k === 'ppl3' || k === 'fb1') continue;
      const def = SPLITS[k],
        each = def.days / def.sessions.length;
      // Doing most of the work, or helping (since 18 Dec squats and lunges help the glutes rather than lead).
      const works = (id: string, m: Muscle): boolean =>
        worksOf(id).primary.includes(m) || worksOf(id).secondary.includes(m);
      for (const m of MAJOR) {
        const sessions = def.sessions.filter((s) => s.items.some(([id]) => works(id, m))).length;
        expect(sessions * each, `${k} ${m}`).toBeGreaterThanOrEqual(2);
      }
    }
  });
  it('marks the legs and lower days as lower body, and the others not', () => {
    expect(SPLITS.ul4.sessions.map((s) => s.lower)).toEqual([false, true, false, true]);
    expect(SPLITS.ppl6.sessions.filter((s) => s.lower).map((s) => s.key)).toEqual(['legsa', 'legsb']);
    expect(heavyLegs(buildSplit('fb2')?.workouts.fba?.items ?? [])).toBe(true);
    expect(heavyLegs(buildSplit('ul4')?.workouts.upa?.items ?? [])).toBe(false);
  });
  it('builds workouts the saved plan keeps as they are, rest and all', () => {
    for (const k of SPLIT_KEYS) {
      const b = buildSplit(k, { aim: 'strength' });
      const c = defaultCfg();
      c.workouts = b?.workouts ?? {};
      c.order = b?.order ?? [];
      const out = cleanCfg(JSON.parse(JSON.stringify(c)));
      expect(out.workouts).toEqual(b?.workouts);
      expect(out.order).toEqual(b?.order);
    }
  });
  it('the new library lifts pair with their home version, so swaps work', () => {
    expect(alternatives('deadlift').map((x) => x.id)).toContain('dbrdl');
    expect(alternatives('ohp').map((x) => x.id)).toContain('shoulderpress');
    expect(alternatives('bbrow').map((x) => x.id)).toContain('dbrow');
  });
  it('an unknown split builds nothing', () => {
    expect(buildSplit('nope' as never)).toBeNull();
  });
});

describe('rest between sets', () => {
  it("uses an exercise's own rest when it has one, else the library's", () => {
    const e: Exercise = { id: 'squat', n: 'Back squat', sets: 3, lo: 3, hi: 6, w: null, step: 2.5 };
    expect(restSeconds(e)).toBe(150);
    expect(restSeconds({ ...e, rest: 180 })).toBe(180);
  });
  it('a saved rest is whole seconds from 15 s to 10 minutes; junk is dropped', () => {
    const c = defaultCfg();
    const items = c.workouts[Object.keys(c.workouts)[0] as string]?.items as Exercise[];
    Object.assign(items[0] as Exercise, { rest: 2000 });
    Object.assign(items[1] as Exercise, { rest: 'x' });
    Object.assign(items[2] as Exercise, { rest: 90.4 });
    const out = cleanCfg(JSON.parse(JSON.stringify(c))),
      w = out.workouts[Object.keys(out.workouts)[0] as string]?.items ?? [];
    expect(w[0]?.rest).toBe(600);
    expect(w[1]?.rest).toBeUndefined();
    expect(w[2]?.rest).toBe(90);
  });
});

describe('double progression (research §1.3)', () => {
  const e: Exercise = { id: 'squat', n: 'Back squat', sets: 3, lo: 8, hi: 12, w: null, step: 2.5 };
  const at = (w: number, r: number, n = 3) => Array.from({ length: n }, () => ({ w, r }));
  it('goes up once every set reached the top of the range two sessions running', () => {
    expect(nextLoad(e, [at(60, 12), at(60, 12)])).toEqual({ kind: 'up', w: 62.5, by: 2.5 });
  });
  it('one session at the top is not enough: aim for more reps first', () => {
    expect(nextLoad(e, [at(60, 12), at(60, 11)])).toEqual({ kind: 'reps', w: 60 });
    expect(nextLoad(e, [at(60, 12)])).toEqual({ kind: 'reps', w: 60 });
  });
  it('the jump is 2–10% in whole steps, at least one step', () => {
    for (const w of [20, 40, 60, 100, 140, 200]) {
      const r = nextLoad(e, [at(w, 12), at(w, 12)]);
      expect(r.kind).toBe('up');
      if (r.kind !== 'up') continue;
      expect(r.by % 2.5).toBe(0);
      expect(r.by).toBeGreaterThanOrEqual(2.5);
      if (w * 0.1 >= 2.5) expect(r.by / w).toBeLessThanOrEqual(0.1);
      expect(r.by / w).toBeGreaterThanOrEqual(0.02);
    }
  });
  it('keeps the weight when the reps fell below the range two sessions running', () => {
    expect(nextLoad(e, [at(60, 6), at(60, 7)])).toEqual({ kind: 'hold', w: 60, why: 'below' });
    expect(nextLoad(e, [at(60, 6), at(60, 9)])).toEqual({ kind: 'reps', w: 60 });
  });
  it('nothing logged: start; holds and exercises with no weight step only add reps', () => {
    expect(nextLoad(e, [])).toEqual({ kind: 'start' });
    expect(nextLoad({ ...e, step: 0 }, [at(60, 12), at(60, 12)]).kind).toBe('reps');
    expect(nextLoad({ ...e, u: 'sec' }, [at(0, 60), at(0, 60)]).kind).toBe('reps');
  });
});

describe('the easier-week cadence (research §1.4, §2.5; the agreed default 4 + 1, 18 Dec)', () => {
  const from = '2026-11-16';
  it('by default builds 4 weeks, then 1 easier week, and repeats with no end', () => {
    const flags = Array.from({ length: 10 }, (_, i) => blockWeek(from, addD(from, i * 7 + 3)).easier);
    expect(flags).toEqual([false, false, false, false, true, false, false, false, false, true]);
    expect(blockWeek(from, '2026-12-14')).toMatchObject({ block: 1, week: 5, easier: true });
    expect(blockWeek(from, '2026-12-21')).toMatchObject({ block: 2, week: 1, easier: false });
  });
  it('can be 3 + 1 or 5 + 1', () => {
    expect(blockWeek(from, '2026-12-07', 3)).toMatchObject({ block: 1, week: 4, easier: true });
    expect(blockWeek(from, '2026-12-14', 4)).toMatchObject({ week: 5, easier: true });
    expect(blockWeek(from, '2026-12-21', 5)).toMatchObject({ week: 6, easier: true });
  });
  it('weeks before the start are not part of it', () => {
    expect(blockWeek(from, '2026-11-15')).toMatchObject({ block: 0, week: 0, easier: false });
  });
  it('an easier gym week cuts sets by a third to a half and never below one', () => {
    expect([1, 2, 3, 4, 5].map(easierSets)).toEqual([1, 1, 2, 2, 3]);
    for (const s of [2, 3, 4, 5, 6]) {
      const cut = 1 - easierSets(s) / s;
      expect(cut).toBeGreaterThanOrEqual(1 / 3 - 1e-9);
      expect(cut).toBeLessThanOrEqual(0.5);
    }
  });
});

describe('the machine lifts and strength at home (review, 18 Dec)', () => {
  it('heavy machine leg lifts make a legs day; rear shoulders have a label', () => {
    expect(heavyLegs([{ id: 'hacksquat' }])).toBe(true);
    expect(heavyLegs([{ id: 'hipthrustm' }])).toBe(true);
    expect(muscleName('rear')).toBe('Rear shoulders');
    expect(muscleName('chest')).toBe('Chest');
  });
  it('every session keeps four exercises (three for new lifters), at home too, for every aim', () => {
    for (const k of SPLIT_KEYS)
      for (const place of ['gym', 'home'] as const)
        for (const level of ['new', 'some', 'experienced'] as const)
          for (const aim of ['general', 'strength', 'muscle'] as const)
            for (const w of Object.values(buildSplit(k, { level, aim, place })?.workouts ?? {}))
              expect(w.items.length, `${k} ${place} ${level} ${aim} ${w.name}`).toBeGreaterThanOrEqual(
                level === 'new' ? 3 : 4,
              );
  });
});

describe('Your week (27 Dec, D7): each workout fits the length asked for', () => {
  const mainIds = (b: ReturnType<typeof buildSplit>): string[] =>
    (b?.order ?? []).flatMap((k) => (b?.workouts[k]?.items ?? []).map((e) => e.id));
  for (const k of SPLIT_KEYS)
    for (const level of LEVELS)
      for (const aim of [...AIMS, 'run'] as Aim[])
        it(`${k}, ${level}, ${aim}: 30, 45 and 60 fit; 75 is never shorter than 60; no main lift goes`, () => {
          const at = (length?: number) => buildSplit(k, { level, aim, ...(length ? { length } : {}) });
          for (const length of [30, 45, 60]) {
            const b = at(length);
            for (const w of Object.values(b?.workouts ?? {})) {
              expect(w.mins).toBeLessThanOrEqual(length + 5);
              expect(w.items.length).toBeGreaterThanOrEqual(3);
            }
          }
          const sixty = at(60),
            sf = at(75);
          for (const x of sixty?.order ?? [])
            expect(sf?.workouts[x]?.mins ?? 0).toBeGreaterThanOrEqual(sixty?.workouts[x]?.mins ?? 0);
          // A lift built with no length and gone at 30 minutes is never one of the split's main lifts.
          if (level !== 'new') {
            const main = new Set(
                SPLITS[k].sessions.flatMap((s) =>
                  (aim === 'strength' && s.strength ? s.strength : s.items)
                    .filter((x) => x[1] === 'main')
                    .flatMap((x) => [x[0], x[0] === 'deadlift' ? 'rdl' : x[0]]),
                ),
              ),
              kept = new Set(mainIds(at(30)));
            for (const id of mainIds(at())) if (!kept.has(id)) expect(main.has(id)).toBe(false);
          }
        });
  it('75 minutes is longer than 60 for someone with some lifting, within the session and weekly caps', () => {
    const sixty = buildSplit('fb3', { level: 'some', aim: 'general', length: 60 }),
      sf = buildSplit('fb3', { level: 'some', aim: 'general', length: 75 });
    const total = (b: typeof sf): number => (b?.order ?? []).reduce((n, k) => n + (b?.workouts[k]?.mins ?? 0), 0);
    expect(total(sf)).toBeGreaterThan(total(sixty));
    for (const w of Object.values(sf?.workouts ?? {}))
      expect(w.items.reduce((n, e) => n + e.sets, 0)).toBeLessThanOrEqual(SESSION_SET_CAP);
    const sets = splitSets('fb3', { level: 'some', aim: 'general', length: 75 });
    for (const m of MUSCLES) expect(sets[m]).toBeLessThanOrEqual(SET_BANDS.some.cap);
  });
});

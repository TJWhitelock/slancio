// Phase 17, programmes: pick one by days, goal, experience, session length and gym or home, and it writes ordinary
// workouts into the plan.
import { describe, expect, it } from 'vitest';
import { _setDocsForTest, cfg } from '../../src/app/lib/docs.ts';
import { defaultCfg, meta } from '../../src/shared/model/defaults.ts';
import { cleanBody, cleanCfg } from '../../src/shared/model/validate.ts';
import {
  PROGRAMMES,
  GYM_ONLY,
  PROGRAMME_EXERCISES,
  buildProgramme,
  choices,
  lengthFor,
  notes,
  type Goal,
  type Length,
  type Place,
} from '../../src/shared/model/programmes.ts';
import { applyProgramme, deleteExercise } from '../../src/app/lib/changes/plan.ts';
import { liftTrends } from '../../src/app/lib/progress.ts';
import { lastSets, suggestion, weekStats } from '../../src/app/lib/plan.ts';
import { exerciseNames, totals } from '../../src/app/lib/stats.ts';
import type { Day } from '../../src/shared/model/types.ts';

const LENGTHS: Length[] = [30, 45, 60],
  PLACES: Place[] = [`gym`, 'home'],
  GOALS: Goal[] = ['general', 'muscle', 'glute'];
// Gym-only exercises: anything with a home version must not appear in a home programme. A hand-kept list as well as
// the catalogue's own, so a gym exercise added without a home version is caught.
const NEEDS_GYM = [
  'squat',
  'bench',
  'seatedrow',
  'rdl',
  'calf',
  'legpress',
  'latpull',
  'hipthrust',
  'bhipthrust',
  'legcurl',
  'seatedlegcurl',
  'pushdown',
  'facepull',
  'pullup',
  'pullorpull',
  'legext',
  'abduction',
  'backext',
  'dip',
  'fly',
  'pullthrough',
  'legpresshigh',
];

describe('every programme', () => {
  it('builds at every length, at the gym and at home, from known exercises with a cue and sensible numbers', () => {
    for (const p of Object.values(PROGRAMMES))
      for (const len of LENGTHS)
        for (const place of PLACES) {
          const b = buildProgramme({ id: p.id, lifts: p.sessions.length }, len, place);
          expect(b, `${p.id} ${len} ${place}`).not.toBeNull();
          if (!b) continue;
          expect(b.order).toEqual(p.sessions.map((s) => s.key));
          for (const w of Object.values(b.workouts)) {
            expect(w.items.length).toBeGreaterThan(0);
            for (const e of w.items) {
              expect(PROGRAMME_EXERCISES).toContain(e.id);
              expect(meta(e).cue, e.id).not.toBe('');
              expect(e.sets).toBeGreaterThanOrEqual(1);
              expect(e.lo).toBeLessThanOrEqual(e.hi);
              if (place === 'home') {
                expect(GYM_ONLY, `${p.id}: ${e.id} at home`).not.toContain(e.id);
                expect(NEEDS_GYM, `${p.id}: ${e.id} at home`).not.toContain(e.id);
              }
            }
          }
        }
  });
  it('gets longer with the session length: 30 minutes is tier A, 45 adds B, 60 adds C', () => {
    const n = (len: Length) =>
      Object.values(buildProgramme({ id: 'fb2', lifts: 2 }, len, 'gym')?.workouts ?? {}).map((w) => w.items.length);
    expect(n(30)).toEqual([3, 3]);
    expect(n(45)).toEqual([6, 6]);
    expect(n(60)).toEqual([8, 8]);
    expect(buildProgramme({ id: 'fb2', lifts: 2 }, 45, 'gym')?.workouts.fb2a?.mins).toBe(45);
  });
  it('rotating full body keeps each session to about 30 minutes: tier A and the first tier B exercise', () => {
    const b = buildProgramme({ id: 'rfb', lifts: 5 }, 60, 'gym');
    expect(b?.lifts).toBe(5);
    expect(b?.workouts.fb3a?.items.map((e) => e.id)).toEqual(['squat', 'bench', 'latpull', 'legcurl']);
    expect(b?.workouts.fb3a?.mins).toBe(30);
  });
  it('uses seconds for holds, and the home version where one is given for that session', () => {
    const b = buildProgramme({ id: 'fb2', lifts: 2 }, 60, 'home');
    expect(b?.workouts.fb2b?.items.find((e) => e.id === 'plank')?.u).toBe('sec');
    expect(b?.workouts.fb2a?.items[0]?.id).toBe('gobletsquat');
    const u = buildProgramme({ id: 'ul4', lifts: 4 }, 45, 'home');
    expect(u?.workouts.ul4ua?.items.map((e) => e.id).slice(0, 3)).toEqual(['dbbench', 'csrow', 'dbrow']);
  });
  it('an unknown programme builds nothing', () => {
    expect(buildProgramme({ id: 'nope', lifts: 3 }, 45, 'gym')).toBeNull();
  });
});

describe('what is offered', () => {
  it('follows the table of days and goals, best first', () => {
    expect(choices(2, 'general', 'some').map((c) => c.id)).toEqual(['fb2', 'gfb2']);
    expect(choices(3, 'muscle', 'some')[0]?.id).toBe('ulf3');
    expect(choices(4, 'glute', 'some')[0]?.id).toBe('gul4');
    expect(choices(5, 'muscle', 'experienced')[0]?.id).toBe('ulppl5');
    for (const d of [2, 3, 4, 5]) for (const g of GOALS) expect(choices(d, g, 'some').length).toBeGreaterThan(0);
  });
  it('keeps the most demanding options from new lifters, and offers them three days plus walking first', () => {
    for (const d of [4, 5])
      for (const g of GOALS) {
        const list = choices(d, g, 'new');
        expect(
          list.some((c) => PROGRAMMES[c.id]?.notNew),
          `${d} ${g}`,
        ).toBe(false);
        expect(list[0]).toMatchObject({ lifts: 3, cardio: d - 3 }); // three lifting days, the rest walking or cardio
        expect(new Set(list.map((c) => `${c.id}${c.lifts}${c.cardio}`)).size).toBe(list.length);
      }
  });
  it('clamps days to 2 to 5', () => {
    expect(choices(1, 'general', 'some')).toEqual(choices(2, 'general', 'some'));
    expect(choices(7, 'general', 'some')).toEqual(choices(5, 'general', 'some'));
  });
  it('says plainly when a choice has a catch', () => {
    expect(notes({ id: 'fb2', lifts: 2 }, 'muscle', 45, 'gym')).toEqual([
      'Progress is slower on two days than on three or four, but still worthwhile and within NHS guidance.',
      'Sixty-minute sessions suit this best, if you can.',
    ]);
    expect(notes({ id: 'ul4', lifts: 4 }, 'muscle', 30, 'home').join(' ')).toMatch(/Thirty-minute.*pull-up bar/);
    expect(notes({ id: 'fb3', lifts: 3, cardio: 1 }, 'general', 45, 'gym')).toEqual([
      'Plus one day of brisk walking or cardio.',
    ]);
    expect(notes({ id: 'fb3', lifts: 3, cardio: 2 }, 'general', 45, 'gym')).toEqual([
      'Plus two days of brisk walking or cardio.',
    ]);
    // New lifters are kept to 45 minutes, so they aren't told 60 would be better.
    expect(notes({ id: 'fb2', lifts: 2 }, 'muscle', 45, 'gym', 'new').join(' ')).not.toMatch(/Sixty/);
    expect(notes({ id: 'rfb', lifts: 4 }, 'muscle', 30, 'gym')).toEqual([]);
    for (const id of ['ulf3', 'ul4', 'gul4', 'gul5', 'ulppl5'])
      expect(notes({ id, lifts: 4 }, 'general', 45, 'home').join(' '), id).toMatch(/pull-up bar/);
    expect(notes({ id: 'fb3', lifts: 3 }, 'general', 45, 'home')).toEqual([]);
  });
});

describe('setting one up', () => {
  it('replaces the workouts, sets lifts a week, and keeps the history of lifts done before', () => {
    const c = defaultCfg();
    const day: Day = { gym: { choice: 'lowerA', done: true, sets: { hipthrust: [{ w: 50, r: 10 }] } } };
    _setDocsForTest({
      cfg: { t: 1, data: c },
      body: { t: 1, data: cleanBody({}) },
      'm-2026-11': { t: 1, data: { '2026-11-16': day } },
    });
    expect(applyProgramme({ id: 'gfb3', lifts: 3 }, 45, 'gym').ok).toBe(true);
    expect(Object.keys(cfg().workouts)).toEqual(['gfba', 'gfbb', 'gfbc']);
    expect(cfg().order).toEqual(['gfba', 'gfbb', 'gfbc']);
    expect(cfg().settings.lifts).toBe(3);
    expect(cfg().settings.prog).toBe('gfb3');
    expect(lastSets('hipthrust', '2026-12-01')?.sets[0]).toEqual({ w: 50, r: 10 });
    expect(applyProgramme({ id: 'nope', lifts: 3 }, 45, 'gym').ok).toBe(false);
  });
  it('saved plans keep a known programme name and drop anything else', () => {
    const c = defaultCfg() as unknown as { settings: Record<string, unknown> };
    c.settings.prog = 'ul4';
    expect(cleanCfg(c).settings.prog).toBe('ul4');
    c.settings.prog = 'toString';
    expect(cleanCfg(c).settings.prog).toBe('');
    delete c.settings.prog;
    expect(cleanCfg(c).settings.prog).toBe('');
  });
});

describe('more about the content', () => {
  it('locks every programme at 60 minutes, at the gym and at home', () => {
    const all: Record<string, unknown> = {};
    for (const p of Object.values(PROGRAMMES))
      for (const place of PLACES) {
        const b = buildProgramme({ id: p.id, lifts: p.sessions.length }, 60, place);
        all[`${p.id} ${place}`] = Object.fromEntries(
          Object.entries(b?.workouts ?? {}).map(([k, w]) => [
            k,
            w.items.map((e) => `${e.id} ${e.sets}x${e.lo}-${e.hi}${e.u ? 's' : ''}`),
          ]),
        );
      }
    expect(all).toMatchSnapshot();
  });
  it('never has the same exercise twice in a session', () => {
    for (const p of Object.values(PROGRAMMES))
      for (const len of LENGTHS)
        for (const place of PLACES)
          for (const w of Object.values(buildProgramme({ id: p.id, lifts: 3 }, len, place)?.workouts ?? {})) {
            const ids = w.items.map((e) => e.id);
            expect(new Set(ids).size, `${p.id} ${w.name} ${len} ${place}`).toBe(ids.length);
          }
  });
  it('uses the home versions given for particular sessions, and side planks in seconds', () => {
    const home = (id: string, key: string) =>
      buildProgramme({ id, lifts: 3 }, 60, 'home')?.workouts[key]?.items.map((e) => e.id) ?? [];
    expect(home('ulf3', 'ulf3f')).toContain('csrow');
    expect(home('gfb3', 'gfbc')[0]).toBe('dbhipthrust');
    expect(home('ul4', 'ul4lb')).toContain('goodmorning');
    expect(home('gul4', 'gullb')).toEqual(expect.arrayContaining(['slhipthrust', 'towelcurl']));
    expect(buildProgramme({ id: 'gul4', lifts: 4 }, 60, 'gym')?.workouts.gullb?.items[1]?.id).toBe('bhipthrust');
    expect(
      buildProgramme({ id: 'fb3', lifts: 3 }, 60, 'gym')?.workouts.fb3c?.items.find((e) => e.id === 'sideplank')?.u,
    ).toBe('sec');
  });
  it('keeps the glutes and core day short, and new lifters to 45 minutes', () => {
    expect(buildProgramme({ id: 'gul5', lifts: 5 }, 60, 'gym')?.workouts.gulg?.mins).toBe(45);
    expect(lengthFor('new', 60)).toBe(45);
    expect(lengthFor('new', 30)).toBe(30);
    expect(lengthFor('some', 60)).toBe(60);
  });
});

describe('after setting one up', () => {
  const MON = '2026-11-16';
  function seed(days: Record<string, Day>) {
    const c = defaultCfg();
    c.settings.start = '2026-11-02';
    const months: Record<string, { t: number; data: Record<string, Day> }> = {};
    for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
    _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: cleanBody({}) }, ...months });
  }
  it('workouts done before still count as lifts, and their exercises keep their names and units', () => {
    seed({ [MON]: { gym: { choice: 'lowerA', done: true, sets: { kickback: [{ w: 10, r: 12 }] } } } });
    applyProgramme({ id: 'fb2', lifts: 2 }, 45, 'home');
    expect(weekStats(MON).lifts).toBe(1);
    expect(totals('2026-11-16', '2026-11-22').lifts).toBe(1);
    expect(exerciseNames().kickback).toBe('Cable kickback (per leg)');
    expect(cfg().retired.kickback).toEqual({ n: 'Cable kickback (per leg)' });
    expect(cfg().retired.hipthrust).toEqual({ n: 'Hip thrust' }); // not in the home programme
    // An exercise that comes back leaves the retired list.
    applyProgramme({ id: 'gfb3', lifts: 3 }, 60, 'gym');
    expect(cfg().retired.hipthrust).toBeUndefined();
    expect(cfg().settings).toMatchObject({ prog: 'gfb3', progLen: 60, progPlace: 'gym' });
  });
  it('the legs-yesterday check knows the upper, lower, full body full-body day is a leg day', () => {
    seed({ [MON]: { gym: { choice: 'ulf3l', done: true } } });
    applyProgramme({ id: 'ulf3', lifts: 3 }, 45, 'gym');
    expect(suggestion('2026-11-17').choice).toBe('ulf3u');
  });
  it('saved plans keep the answers and the retired names, and drop junk', () => {
    const c = defaultCfg() as unknown as { settings: Record<string, unknown>; retired: unknown };
    c.settings.progLen = 60;
    c.settings.progPlace = 'home';
    c.retired = { kickback: { n: 'Cable kickback', u: 'reps' }, plank: { n: 'Plank', u: 'sec' }, bad: { n: '' } };
    const out = cleanCfg(c);
    expect(out.settings).toMatchObject({ progLen: 60, progPlace: 'home' });
    expect(out.retired).toEqual({ kickback: { n: 'Cable kickback' }, plank: { n: 'Plank', u: 'sec' } });
    c.settings.progLen = 50;
    c.settings.progPlace = 'moon';
    expect(cleanCfg(c).settings).toMatchObject({ progLen: 45, progPlace: 'gym' });
  });
});

describe('retired names', () => {
  it('a timed exercise keeps its seconds, deleting one by hand keeps its name, and the list stops at 120', () => {
    const c = defaultCfg();
    c.workouts.lowerA?.items.push({
      id: 'wallsit',
      n: 'Wall sit',
      sets: 2,
      lo: 30,
      hi: 45,
      w: null,
      step: 0,
      u: 'sec',
    });
    _setDocsForTest({
      cfg: { t: 1, data: c },
      body: { t: 1, data: cleanBody({}) },
      'm-2026-11': {
        t: 1,
        data: { '2026-11-16': { gym: { choice: 'lowerA', done: true, sets: { wallsit: [{ r: 40 }] } } } },
      },
    });
    applyProgramme({ id: 'fb2', lifts: 2 }, 60, 'gym'); // 60 minutes: the curl is in the programme
    expect(cfg().retired.wallsit).toEqual({ n: 'Wall sit', u: 'sec' });
    expect(cfg().retired.curl).toBeUndefined();
    expect(liftTrends('2026-11-02', '2026-11-22').find((x) => x.id === 'wallsit')?.best).toBe('40 s');
    const i = cfg().workouts.fb2a?.items.findIndex((e) => e.id === 'curl') ?? -1;
    expect(i).toBeGreaterThanOrEqual(0);
    deleteExercise('fb2a', i);
    expect(cfg().retired.curl).toEqual({ n: 'Dumbbell biceps curl' });
    for (let k = 0; k < 130; k++) cfg().retired[`x${k}`] = { n: `X${k}` };
    const n = Object.keys(cfg().retired).length;
    deleteExercise('fb2a', 0);
    expect(Object.keys(cfg().retired).length).toBe(n); // full: nothing more is added
  });
});

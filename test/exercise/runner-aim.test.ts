// Exercise set-up rework (19 Dec, the owner approved the plan; Fable's review D2 and the strength-for-runners research,
// S3 3.5.2). C3: a bent-knee calf raise, at the gym (a seated calf raise machine) and at home (a seated dumbbell calf
// raise), as an accessory leg lift with its own demo. C4: the aim "Help my running": general fitness reps and sets,
// a week that has a squat or leg press, a hinge, a single-leg lift and both calf raises (added only to legs sessions,
// within the 20-set cap), and heavier sets on one or two leg lifts for Some and Lots. Made-up data only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { demoFor } from '../../src/shared/content/demos.ts';
import { blendPose, joints } from '../../src/shared/content/figure.ts';
import { defaultCfg, meta } from '../../src/shared/model/defaults.ts';
import { LEG_PATTERNS } from '../../src/shared/model/goalplan.ts';
import { EXERCISES, GYM_ONLY, PATTERNS } from '../../src/shared/model/library.ts';
import {
  type Aim,
  type BuildOpts,
  buildSplit,
  heavyLegs,
  SESSION_SET_CAP,
  SPLIT_KEYS,
  scheme,
  worksOf,
} from '../../src/shared/model/splits.ts';
import { alternatives, cleanAnswers, recommend } from '../../src/shared/model/trainer.ts';
import { chooseSplit, legsDays } from '../../src/shared/model/exerciseplan.ts';
import { cleanExercise, loadExercise } from '../../src/shared/model/exercise.ts';
import { fromSplit } from '../../src/shared/model/ownsplit.ts';
import type { Level } from '../../src/shared/model/library.ts';
import { MON } from '../fixtures.ts';

const src = (p: string): string => readFileSync(fileURLToPath(new URL(`../../src/${p}`, import.meta.url)), 'utf8');

describe('C3: the bent-knee calf raise', () => {
  it('a machine one at the gym, with a dumbbell one for home, in a pattern of their own', () => {
    expect(PATTERNS).toContain('calfbent');
    expect(EXERCISES.seatedcalf).toMatchObject({
      n: 'Seated calf raise',
      kit: 'machine',
      home: 'bentcalf',
      pattern: 'calfbent',
    });
    expect(EXERCISES.bentcalf).toMatchObject({ n: 'Seated dumbbell calf raise', kit: 'free', pattern: 'calfbent' });
    expect(EXERCISES.bentcalf?.home).toBeUndefined();
    expect(GYM_ONLY).toContain('seatedcalf');
    expect(GYM_ONLY).not.toContain('bentcalf');
  });
  it('works the calves, swaps only for each other, and is an accessory leg lift', () => {
    for (const id of ['seatedcalf', 'bentcalf'])
      expect(worksOf(id), id).toEqual({ primary: ['calves'], secondary: [] });
    expect(alternatives('seatedcalf').map((x) => x.id)).toEqual(['bentcalf']);
    expect(alternatives('bentcalf').map((x) => x.id)).toEqual(['seatedcalf']);
    expect(alternatives('bentcalf', 'home')).toEqual([]);
    expect(alternatives('seatedcalf', 'home').map((x) => x.id)).toEqual(['bentcalf']);
    // Never a stand-in for the straight-knee raise, or the other way round: they train the calf differently.
    expect(alternatives('calf').map((x) => x.id)).not.toContain('seatedcalf');
    expect(LEG_PATTERNS.has('calfbent')).toBe(true);
    expect(src('shared/model/coach.ts')).toMatch(/const ACCESSORY[^;]*'calfbent'/);
  });
  it('has its rest and a cue', () => {
    for (const id of ['seatedcalf', 'bentcalf']) {
      const m = meta({ id, n: '', sets: 3, lo: 12, hi: 15, w: null, step: 2 });
      expect(m.rest, id).toBe('60 to 90 sec');
      expect(m.cue.length, id).toBeGreaterThan(20);
    }
    expect(meta({ id: 'bentcalf', n: '', sets: 3, lo: 12, hi: 15, w: null, step: 2 }).cue).toMatch(/knees/);
  });
  it('has a demo: seated, the toes stay put while the heels rise, the hips stay on the seat', () => {
    for (const id of ['seatedcalf', 'bentcalf']) {
      const d = demoFor(id);
      if (!d) throw new Error(`no demo for ${id}`);
      expect(d.view).toBe('side');
      expect(d.a.hip).toEqual(d.b.hip);
      const a = joints(d.a, d.view),
        b = joints(d.b, d.view);
      expect(a.heel[1] - b.heel[1], id).toBeGreaterThan(3);
      expect(Math.abs(b.toe[0] - a.toe[0]), id).toBeLessThan(1);
      // Sitting: the thigh is about level and the knee well bent at the start.
      expect(Math.abs(a.knee[1] - a.hip[1]), id).toBeLessThan(3);
      let heel = Number.POSITIVE_INFINITY;
      for (let i = 0; i <= 20; i++) {
        const j = joints(blendPose(d.a, d.b, i / 20), d.view);
        expect(j.toe[1], `${id} toe at ${i / 20}`).toBeCloseTo(90, 6);
        expect(j.heel[1], `${id} heel at ${i / 20}`).toBeLessThanOrEqual(heel + 1e-9);
        heel = j.heel[1];
      }
      expect(d.props.some((p) => p.k === 'box')).toBe(true);
    }
    expect(demoFor('bentcalf')?.props.some((p) => p.k === 'weight')).toBe(true);
    expect(demoFor('bentcalf')?.points.join(' ')).toMatch(/knees/);
  });
});

/* ---------- C4: the aim "Help my running" ---------- */
const PATTERN_OF = (id: string): string => EXERCISES[id]?.pattern ?? '';
const NEEDS = ['squat', 'hinge', 'single', 'calf', 'calfbent'] as const;
const LEVELS: readonly Level[] = ['new', 'back', 'some', 'experienced'];
const combos = (): { id: (typeof SPLIT_KEYS)[number]; o: BuildOpts }[] =>
  SPLIT_KEYS.flatMap((id) =>
    (['gym', 'home'] as const).flatMap((place) =>
      (place === 'gym' ? (['mix', 'free', 'machine'] as const) : (['mix'] as const)).flatMap((equip) =>
        LEVELS.map((level) => ({
          id,
          o: { aim: 'run' as Aim, level, place, ...(equip !== 'mix' ? { equip } : {}) },
        })),
      ),
    ),
  );

describe('C4: "Help my running" is an aim, kept wherever an aim is kept', () => {
  it('kept by the answers, the stored choice and Your own', () => {
    expect(cleanAnswers({ aim: 'run' }).aim).toBe('run');
    const c = defaultCfg();
    c.settings.start = MON;
    const r = chooseSplit(c, { id: 'fb3', aim: 'run', level: 'some', place: 'gym' }, MON);
    if (!r.ok) throw new Error(r.problem);
    const plan = loadExercise(r.cfg.exercise).plan;
    expect(plan?.split?.aim).toBe('run');
    expect((cleanExercise(JSON.parse(JSON.stringify(r.cfg.exercise))) as typeof plan)?.split?.aim).toBe('run');
    // Your own, started from a split built for running, carries what was added.
    const own = fromSplit('ppl3', { aim: 'run', level: 'some', place: 'gym' });
    expect(own.days.flatMap((d) => d.items).some((e) => PATTERN_OF(e.id) === 'calfbent')).toBe(true);
  });
  it('behaves as general fitness for reps and sets', () => {
    for (const role of ['main', 'hyp', 'acc'] as const)
      for (const level of LEVELS)
        expect(scheme(role, 3, 'run', level), `${role} ${level}`).toEqual(scheme(role, 3, 'general', level));
    // The sessions without legs are exactly the general ones.
    for (const { id, o } of combos()) {
      const run = buildSplit(id, o),
        gen = buildSplit(id, { ...o, aim: 'general' });
      if (!run || !gen) throw new Error(id);
      for (const k of gen.order)
        if (!heavyLegs(gen.workouts[k]?.items ?? []))
          expect(run.workouts[k], `${id} ${JSON.stringify(o)} ${k}`).toEqual(gen.workouts[k]);
    }
  });
});

describe('C4: the runner check across the week', () => {
  it('a squat or leg press, a hinge, a single-leg lift and both calf raises, wherever a legs session has room', () => {
    const short: string[] = [];
    for (const { id, o } of combos()) {
      const b = buildSplit(id, o);
      if (!b) throw new Error(id);
      const week = new Set(b.order.flatMap((k) => (b.workouts[k]?.items ?? []).map((e) => PATTERN_OF(e.id))));
      for (const n of NEEDS) if (!week.has(n)) short.push(`${id} ${o.place} ${o.equip ?? 'mix'} ${o.level}: ${n}`);
      for (const k of b.order) {
        const items = b.workouts[k]?.items ?? [];
        expect(
          items.reduce((n, e) => n + e.sets, 0),
          `${id} ${k}`,
        ).toBeLessThanOrEqual(SESSION_SET_CAP);
        expect(new Set(items.map((e) => e.id)).size, `${id} ${k} twice`).toBe(items.length);
      }
    }
    // Full body, 1 day is one 20-set session already: a calf raise takes the place of its last accessory (owner, 21
    // Dec), and the bent-knee one doesn't fit.
    expect(short.filter((x) => !(x.startsWith('fb1 ') && x.endsWith(': calfbent')))).toEqual([]);
  });
  it('adds only to a session that already has heavy legs, preferring the one with the fewest sets', () => {
    for (const { id, o } of combos()) {
      const run = buildSplit(id, o),
        gen = buildSplit(id, { ...o, aim: 'general' });
      if (!run || !gen) throw new Error(id);
      for (const k of gen.order) {
        const was = new Set((gen.workouts[k]?.items ?? []).map((e) => e.id)),
          added = (run.workouts[k]?.items ?? []).filter((e) => !was.has(e.id));
        if (added.length) expect(heavyLegs(gen.workouts[k]?.items ?? []), `${id} ${k}`).toBe(true);
        for (const e of added) expect(e.sets, `${id} ${k} ${e.id}`).toBeGreaterThanOrEqual(2);
      }
    }
    // Upper/lower 4 at the gym: both calf raises are there; the bent-knee one goes to a lower day.
    const ul4 = buildSplit('ul4', { aim: 'run', level: 'some', place: 'gym' });
    const where = ul4?.order.filter((k) => ul4.workouts[k]?.items.some((e) => e.id === 'seatedcalf'));
    expect(where?.length).toBe(1);
    expect(ul4?.workouts[where?.[0] ?? '']?.lower).toBe(true);
    // At home it is the dumbbell one; with free weights at the gym too.
    const home = buildSplit('ppl3', { aim: 'run', level: 'some', place: 'home' });
    expect(home?.workouts.legs?.items.map((e) => e.id) ?? []).toContain('bentcalf');
    const free = buildSplit('ppl3', { aim: 'run', level: 'some', place: 'gym', equip: 'free' });
    expect(Object.values(free?.workouts ?? {}).flatMap((w) => w.items.map((e) => e.id))).toContain('bentcalf');
  });
  it('heavier sets, 5 to 8 reps, on one or two main squat or hinge lifts for Some and Lots; never for New or Back', () => {
    for (const { id, o } of combos()) {
      const b = buildSplit(id, o);
      if (!b) throw new Error(id);
      const heavy = new Set(
        b.order.flatMap((k) => (b.workouts[k]?.items ?? []).filter((e) => e.lo === 5 && e.hi === 8).map((e) => e.id)),
      );
      if (o.level === 'new' || o.level === 'back') expect([...heavy], `${id} ${o.level}`).toEqual([]);
      else {
        expect(heavy.size, `${id} ${JSON.stringify(o)}`).toBeGreaterThanOrEqual(1);
        expect(heavy.size, `${id} ${JSON.stringify(o)}`).toBeLessThanOrEqual(2);
        for (const x of heavy) expect(['squat', 'hinge'], x).toContain(PATTERN_OF(x));
      }
    }
    // General fitness never has them.
    const gen = buildSplit('fb3', { aim: 'general', level: 'some', place: 'gym' });
    expect(Object.values(gen?.workouts ?? {}).flatMap((w) => w.items.filter((e) => e.lo === 5))).toEqual([]);
  });
  it('legs days are worked out from the split as built for the person (aim and experience)', () => {
    expect(src('shared/model/exerciseplan.ts')).toMatch(/buildSplit\(s\.id, \{[^}]*aim: s\.aim[^}]*level: s\.level/);
    const c = defaultCfg();
    c.settings.start = MON;
    for (const aim of ['run', 'general'] as const) {
      const r = chooseSplit(c, { id: 'ul4', aim, level: 'some', place: 'gym' }, MON);
      if (!r.ok) throw new Error(r.problem);
      expect(legsDays(loadExercise(r.cfg.exercise).plan ?? null)).toEqual([{ day: 2 }, { day: 5 }]);
    }
  });
});

describe('C1–C4 review fixes: the runner check stays inside legs sessions and the aim', () => {
  const pick = (e: { id: string; lo: number; hi: number; sets: number; rest?: number }) => ({
    id: e.id,
    lo: e.lo,
    hi: e.hi,
    sets: e.sets,
    rest: e.rest,
  });
  it('every non-legs session is exactly the General build: ids, reps, sets and rest (gym and home, each level)', () => {
    for (const { id, o } of combos()) {
      const run = buildSplit(id, o),
        gen = buildSplit(id, { ...o, aim: 'general' });
      if (!run || !gen) throw new Error(id);
      for (const k of gen.order) {
        if (heavyLegs(gen.workouts[k]?.items ?? [])) continue;
        expect((run.workouts[k]?.items ?? []).map(pick), `${id} ${JSON.stringify(o)} ${k}`).toEqual(
          (gen.workouts[k]?.items ?? []).map(pick),
        );
      }
    }
  });
  it('the heavier 5–8 sets only on a legs session’s lifts', () => {
    for (const { id, o } of combos()) {
      const b = buildSplit(id, o);
      if (!b) throw new Error(id);
      for (const k of b.order)
        for (const e of b.workouts[k]?.items ?? [])
          if (e.lo === 5 && e.hi === 8) expect(heavyLegs(b.workouts[k]?.items ?? []), `${id} ${k} ${e.id}`).toBe(true);
    }
  });
  it('the heavier lifts rest as the strength scheme’s main lifts do', () => {
    for (const { id, o } of combos()) {
      if (o.level === 'new' || o.level === 'back') continue;
      const b = buildSplit(id, o);
      if (!b) throw new Error(id);
      for (const k of b.order)
        for (const e of b.workouts[k]?.items ?? [])
          if (e.lo === 5 && e.hi === 8)
            expect(e.rest, `${id} ${k} ${e.id}`).toBe(
              scheme('main', e.sets, 'strength', o.level ?? 'some', false, e.id).rest,
            );
    }
    const ppl = buildSplit('ppl3', { aim: 'run', level: 'some', place: 'gym' });
    expect(ppl?.workouts.legs?.items.find((e) => e.id === 'squat')?.rest).toBe(180);
  });
  it('the 20-set trim for "Help my running" never touches another aim (the baseline can’t change)', () => {
    expect(src('shared/model/splits.ts')).toMatch(
      /if \(o\.aim === 'run'\)\s*\n\s*for \(const k of order\)\s*\n\s*for \(let guard = 0; guard < 40/,
    );
  });
  it('the shortest session asked for: past it, no accessory is left but the lifts the runner check needs most', () => {
    let trimmed = 0;
    for (const { id, o } of combos()) {
      const b = buildSplit(id, { ...o, length: 30 }),
        full = buildSplit(id, o);
      if (!b || !full) throw new Error(id);
      for (const k of b.order) {
        const w = b.workouts[k];
        if (!w || w.mins <= 30 || w.items.length <= 4) continue;
        // Still longer than asked: no calf raise is left in it (a run-added one goes last, after the accessories).
        const calves = w.items.filter((e) => /^calf/.test(PATTERN_OF(e.id)));
        expect(
          calves.map((e) => e.id),
          `${id} ${JSON.stringify(o)} ${k} ${w.mins}`,
        ).toEqual([]);
      }
      for (const k of full.order)
        if ((full.workouts[k]?.items.length ?? 0) > (b.workouts[k]?.items.length ?? 0)) trimmed++;
    }
    expect(trimmed).toBeGreaterThan(0);
  });
});

/* ----- the screens ----- */
type Screen = FunctionComponent<Record<string, unknown>>;
const V: Record<string, Screen> = {};
const text = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(V[name] as Screen, props))
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;| /g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ');
beforeAll(async () => {
  for (const [file, name] of [
    ['views/setup/SplitPicker.tsx', 'SplitFacts'],
    ['views/settings/trainer.tsx', 'TrainerQuestions'],
  ] as const) {
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
    )) as Record<string, Screen>;
    V[name] = m[name] as Screen;
  }
});
const RUN = (level: Level) => cleanAnswers({ days: 3, aim: 'run', level, place: 'gym' });
describe('C4: what the screens say', () => {
  it('set-up offers four aims; Help with a sport (21 Dec) asks which, Running saying what it sets', () => {
    const f = src('app/views/setup/ExerciseParts.tsx');
    expect(f).toMatch(/\{ v: 'run', l: 'Help with a sport', meta: 'Training around your matches or races' \}/);
    expect(src('shared/model/trainer.ts')).toContain(
      'General fitness reps, heavier sets on one or two leg lifts, calf raises',
    );
  });
  it('Settings offers it too', () => {
    expect(text('TrainerQuestions', { a: RUN('some'), set: () => {} })).toContain('Help with a sport');
  });
  it('the split facts name the heavier lifts in one line, for Some and Lots only', () => {
    const c = recommend(RUN('some')).cards.find((x) => x.id === 'fb3');
    if (!c) throw new Error('no card');
    expect(c.heavier).toBe('Heavier sets of 5 to 8 reps: Back squat and Romanian deadlift.');
    expect(text('SplitFacts', { c })).toContain('Heavier sets of 5 to 8 reps: Back squat and Romanian deadlift.');
    expect(recommend(RUN('new')).cards.find((x) => x.id === 'fb3')?.heavier).toBeUndefined();
    expect(
      recommend(cleanAnswers({ days: 3, level: 'some' })).cards.find((x) => x.id === 'fb3')?.heavier,
    ).toBeUndefined();
    // 65 and over builds gentler: no heavier sets.
    expect(recommend(RUN('some'), 70).cards.find((x) => x.id === 'fb3')?.heavier).toBeUndefined();
  });
  it('never claims to prevent injury, protect anything, or that runners must lift; no jumps', () => {
    const said = [
      src('shared/model/trainer.ts').match(/General fitness reps[^']*/)?.[0] ?? '',
      text('TrainerQuestions', { a: RUN('some'), set: () => {} }),
      ...(['new', 'back', 'some', 'experienced'] as const).flatMap((l) =>
        recommend(RUN(l)).cards.flatMap((c) => [
          c.heavier ?? '',
          ...c.notes,
          c.how,
          c.cardio,
          ...c.workouts.flatMap((w) => w.items),
        ]),
      ),
    ].join(' ');
    expect(said).toContain('Help with a sport');
    expect(said).not.toMatch(/injur|prevent|protect|must lift|need to lift|have to lift|jump|plyo|bound/i);
    for (const id of ['seatedcalf', 'bentcalf'])
      expect(demoFor(id)?.points.join(' ')).not.toMatch(/injur|prevent|protect/i);
  });
});

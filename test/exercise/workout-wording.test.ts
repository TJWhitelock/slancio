// Workout wording (18 Dec, the owner chose the recommended mockups): split names with their days, the honest figure
// where a split can't reach the usual sets, the third-set card for new lifters on Full body, 1 day, and the "Back after
// a break" experience band, and 65 and over from the birth date (owner, 19 Dec). Made-up data only.
import { describe, expect, it } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { buildSplit, liftLevel, MAJOR, SET_BANDS, SPLITS, scheme, weeklySets } from '../../src/shared/model/splits.ts';
import { cleanAnswers, choose, recommend, type Answers, weeklySetsLine } from '../../src/shared/model/trainer.ts';
import {
  dismiss,
  emptyStore,
  suggestions,
  thirdSet,
  undoAccept,
  type CoachInput,
} from '../../src/shared/model/coach.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { MON } from '../fixtures.ts';

const A = (o: Partial<Answers> = {}): Answers => ({
  days: 3,
  length: 45,
  level: 'some',
  aim: 'general',
  place: 'gym',
  avoid: [],
  ...o,
});
const card = (a: Answers, id: string) => recommend(a).cards.find((c) => c.id === id);

describe('names with their days', () => {
  it('the number reads as days, not a version', () => {
    expect(SPLITS.fb1.name).toBe('Full body, 1 day');
    expect(SPLITS.fb2.name).toBe('Full body, 2 days');
    expect(SPLITS.fb3.name).toBe('Full body, 3 days');
    expect(SPLITS.ppl3.name).toBe('Push, pull, legs, 3 days');
    expect(SPLITS.ul4.name).toBe('Upper/lower, 4 days');
    expect(SPLITS.ppl6.name).toBe('Push, pull, legs, 6 days');
    // The two with no number keep their names.
    expect(SPLITS.ulfb3.name).toBe('Upper, lower, full body');
    expect(SPLITS.ulppl5.name).toBe('Upper/lower and push, pull, legs');
  });
  it('inside a sentence the days aren’t said twice', () => {
    expect(recommend(A({ days: 2 })).reason).toBe(
      'With two days a week, Full body works every muscle twice a week and meets the NHS strength guidance.',
    );
    expect(choose(A({ days: 2 }), 'fb3').note).toBe(
      'Full body needs three days and you have two, so some sessions would wait until the next week.',
    );
  });
  it('one day a week: what it works, with no promise about strength (final review, nit 1)', () => {
    expect(recommend(A({ days: 1 })).reason).toBe(
      'With one day a week, Full body works every big muscle in one full session.',
    );
  });
});

describe('the honest figure', () => {
  it('Push, pull, legs, 3 days: each lift once a week, for everyone', () => {
    for (const level of ['new', 'back', 'some', 'experienced'] as const)
      expect(card(A({ level }), 'ppl3')?.honest).toBe('Each lift once a week, in focused sessions.');
  });
  it('Full body, 1 day says what it gives when it falls short of the usual sets', () => {
    const c = card(A({ days: 1, level: 'experienced' }), 'fb1');
    expect(c?.honest).toMatch(
      /^About [a-z]+ hard sets for each main muscle a week\. Building is slower than on two or three days\.$/,
    );
    // It's also a note, so Change programme's card shows it.
    expect(c?.notes[0]).toBe(c?.honest);
  });
  it('the figure is the split’s own weekly sets, rounded', () => {
    const a = A({ days: 1, level: 'some' }),
      b = buildSplit('fb1', { level: 'some', aim: 'general', place: 'gym' });
    if (!b) throw new Error('no split');
    const w = weeklySets(b.workouts, b.order, b.lifts),
      avg = Math.round(MAJOR.reduce((n, m) => n + w[m], 0) / MAJOR.length);
    expect(avg).toBe(4);
    expect(card(a, 'fb1')?.honest).toMatch(/^About four hard sets/);
  });
  it('Full body, 2 days for Lots says so too; three or more days never do', () => {
    expect(card(A({ days: 2, level: 'experienced' }), 'fb2')?.honest).toMatch(
      /Building is slower than on three or more days\.$/,
    );
    for (const level of ['new', 'back', 'some', 'experienced'] as const)
      for (const id of ['fb3', 'ulfb3', 'ul4', 'ulppl5', 'ppl6', 'own'])
        expect(card(A({ level, days: 4 }), id)?.honest ?? null).toBeNull();
  });
  it('not for new lifters: they start at 2 sets on purpose, with the third-set card', () => {
    expect(card(A({ days: 1, level: 'new' }), 'fb1')?.honest).toBeNull();
    expect(card(A({ days: 2, level: 'new' }), 'fb2')?.honest).toBeNull();
  });
  it('a split near the usual sets says nothing', () => {
    // Back after a break aims for 6: two full-body days give about that.
    expect(card(A({ days: 2, level: 'back' }), 'fb2')?.honest).toBeNull();
  });
});

describe('back after a break, and 65 and over', () => {
  it('is kept as an answer; anything unknown is still "some"', () => {
    expect(cleanAnswers({ level: 'back' }).level).toBe('back');
    expect(cleanAnswers({ level: 'older' }).level).toBe('some');
  });
  it('the band: 6 to 8 sets a week, at most 12', () => {
    expect(SET_BANDS.back).toEqual({ aim: 6, muscleAim: 8, cap: 12, perExercise: 3 });
    for (const id of ['fb2', 'fb3', 'ulfb3', 'ppl3', 'ul4', 'ulppl5', 'ppl6'] as const)
      for (const aim of ['general', 'muscle', 'strength'] as const) {
        const b = buildSplit(id, { level: 'back', aim, place: 'gym' });
        if (!b) throw new Error(id);
        const w = weeklySets(b.workouts, b.order, b.lifts);
        for (const m of MAJOR) expect(w[m], `${id} ${aim} ${m}`).toBeLessThanOrEqual(12);
        for (const k of b.order) for (const e of b.workouts[k]?.items ?? []) expect(e.sets).toBeLessThanOrEqual(3);
      }
  });
  it('moderate reps, as for new lifters: no 3 to 6 on the barbell', () => {
    expect(scheme('main', 3, 'strength', 'back', false, 'squat')).toMatchObject({ lo: 5, hi: 8 });
    expect(scheme('main', 4, 'muscle', 'back')).toMatchObject({ sets: 3, lo: 8, hi: 12 });
    expect(scheme('main', 3, 'strength', 'some', false, 'squat')).toMatchObject({ lo: 3, hi: 6 });
  });
  it('65 and over, from the birth date: "Some" and "Lots" start gentler; "New" and the answer itself unchanged', () => {
    expect(liftLevel('some', 65)).toBe('back');
    expect(liftLevel('experienced', 71)).toBe('back');
    expect(liftLevel('new', 70)).toBe('new');
    expect(liftLevel('some', 64)).toBe('some');
    expect(liftLevel('some', null)).toBe('some');
    expect(weeklySetsLine({ level: 'some', aim: 'general' }, 66)).toBe(
      'About 6 hard sets for each main muscle a week at 65 and over.',
    );
    expect(weeklySetsLine({ level: 'some', aim: 'general' }, 40)).toBe(
      'About 10 hard sets for each main muscle a week at your level.',
    );
    expect(recommend(A({ days: 4, level: 'some' }), 70).reason).toContain('a gentler start');
  });
  it('keeps the gym lifts (the simpler swaps are for new lifters) and reads well in the reason', () => {
    const b = buildSplit('fb3', { level: 'back', aim: 'general', place: 'gym' });
    expect(b?.workouts[b.order[0] ?? '']?.items.map((e) => e.id)).toContain('squat');
    expect(recommend(A({ days: 4, level: 'back' })).reason).toBe(
      'With four days a week and a gentler start, Upper/lower works each muscle twice a week in focused sessions.',
    );
  });
});

const day = (n: number): string => addD(MON, n);
describe('Ready for a third set?', () => {
  function plan(): Cfg {
    const c = defaultCfg(),
      b = buildSplit('fb1', { level: 'new', aim: 'general', place: 'gym' });
    if (!b) throw new Error('no split');
    c.workouts = structuredClone(b.workouts);
    c.order = [...b.order];
    c.retired = {};
    c.settings.track = { ...c.settings.track, train: true };
    return c;
  }
  const lifted = (c: Cfg): Day => {
    const k = c.order[0] ?? '',
      id = c.workouts[k]?.items[0]?.id ?? '';
    return { gym: { choice: k, done: true, sets: { [id]: [{ w: 10, r: 10 }] } } };
  };
  function input(c: Cfg, dates: string[], today: string, o: Partial<CoachInput> = {}): CoachInput {
    const days = Object.fromEntries(dates.map((d) => [d, lifted(c)]));
    return {
      cfg: c,
      days: dates,
      dayOf: (d) => days[d],
      today,
      store: emptyStore(),
      level: 'new',
      split: { id: 'fb1', from: MON },
      ...o,
    };
  }
  it('starts at 2 sets an exercise', () => {
    const c = plan();
    for (const e of c.workouts[c.order[0] ?? '']?.items ?? []) expect(e.sets).toBe(2);
  });
  it('comes after two weeks of sessions, with the four main lifts named', () => {
    const c = plan(),
      [cd] = thirdSet(input(c, [day(5), day(12), day(19)], day(19)));
    expect(cd).toMatchObject({ id: 'sets', kind: 'sets', title: 'Ready for a third set?', label: 'Add a set' });
    expect(cd?.body).toBe(
      "You've done two weeks of Full body. A third set on the goblet squat, chest press machine, dumbbell Romanian " +
        'deadlift and lat pulldown takes about ten more minutes.',
    );
    expect(suggestions(input(c, [day(5), day(12), day(19)], day(19))).map((x) => x.id)).toContain('sets');
  });
  it('not before two weeks, nor with one session, nor before the split began', () => {
    const c = plan();
    expect(thirdSet(input(c, [day(5), day(12)], day(12)))).toEqual([]);
    expect(thirdSet(input(c, [day(5)], day(30)))).toEqual([]);
    expect(thirdSet(input(c, [day(-20), day(-13)], day(1)))).toEqual([]);
  });
  it('only for new lifters on Full body, 1 day', () => {
    const c = plan(),
      dates = [day(5), day(12), day(19)];
    expect(thirdSet(input(c, dates, day(19), { level: 'some' }))).toEqual([]);
    expect(thirdSet(input(c, dates, day(19), { split: { id: 'fb2', from: MON } }))).toEqual([]);
    expect(thirdSet(input(c, dates, day(19), { split: undefined }))).toEqual([]);
  });
  it('Add a set: 3 sets on the four, nothing else changed, and Undo puts it back', () => {
    const c = plan(),
      [cd] = thirdSet(input(c, [day(5), day(12), day(19)], day(19)));
    if (!cd) throw new Error('no card');
    const r = cd.accept({ cfg: c, store: emptyStore(), today: day(19), record: (_p, n) => n });
    if (!r.ok) throw new Error(r.problem);
    const items = r.cfg.workouts[c.order[0] ?? '']?.items ?? [];
    expect(items.map((e) => e.sets)).toEqual(items.map((_e, i) => (i < 4 ? 3 : 2)));
    expect(c.workouts[c.order[0] ?? '']?.items[0]?.sets).toBe(2);
    expect(undoAccept({ cfg: r.cfg, store: r.store }, r.undo).cfg.workouts).toEqual(c.workouts);
    // Taken: it doesn't come again.
    expect(thirdSet(input(r.cfg, [day(5), day(12), day(19)], day(40)))).toEqual([]);
  });
  it('Not now puts it off for about a month', () => {
    const c = plan(),
      dates = [day(5), day(12), day(19)],
      [cd] = thirdSet(input(c, dates, day(19)));
    if (!cd) throw new Error('no card');
    const { store } = dismiss(emptyStore(), cd);
    expect(thirdSet(input(c, dates, day(26), { store }))).toEqual([]);
    expect(thirdSet(input(c, [...dates, day(26), day(33)], day(33), { store })).map((x) => x.id)).toEqual(['sets']);
  });
});

describe('65 and over when the split is built (owner, 19 Dec)', () => {
  it('a 70-year-old with "Some" gets the gentler sets; the answer stays "Some"', async () => {
    const { chooseSplit } = await import('../../src/shared/model/exerciseplan.ts');
    const { loadExercise } = await import('../../src/shared/model/exercise.ts');
    const at = (born?: string): Cfg => {
      const c = defaultCfg();
      c.settings.start = MON;
      if (born) c.settings.born = born;
      const r = chooseSplit(c, { id: 'fb3', level: 'some', aim: 'general', place: 'gym' }, MON);
      if (!r.ok) throw new Error(r.problem);
      return r.cfg;
    };
    const total = (c: Cfg): number =>
      Object.values(c.workouts).reduce((n, w) => n + w.items.reduce((m, e) => m + e.sets, 0), 0);
    const older = at(`${Number(MON.slice(0, 4)) - 70}-01`),
      younger = at(`${Number(MON.slice(0, 4)) - 40}-01`);
    expect(total(older)).toBeLessThan(total(younger));
    expect(total(at(undefined))).toBe(total(younger)); // no birth date: as given
    expect(loadExercise(older.exercise).plan?.split?.level).toBe('some');
  });
});

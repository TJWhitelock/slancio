// The second review of K's scenarios (29 Dec), each with what should happen.
import { describe, it, expect } from 'vitest';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { chooseSplit, exerciseOf, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import type { Goal as RaceGoal } from '../../src/shared/model/goalplan.ts';
import { gymDayOptions, startGoal } from '../../src/shared/model/gymdays.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import { mergePlan3, mergeWords } from '../../src/shared/model/planmerge.ts';
import type { StudyPlan } from '../../src/shared/model/studyplans.ts';
import type { Block, Cfg } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';

const MON = '2026-11-16';
const TODAY = '2026-12-29';
const copy = (c: Cfg): Cfg => JSON.parse(JSON.stringify(c)) as Cfg;
const edit = (c: Cfg, f: (c: Cfg) => void): Cfg => {
  const n = copy(c);
  f(n);
  return cleanCfg(n);
};
const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};

function person(): Cfg {
  const c = defaultCfg();
  c.settings.start = MON;
  c.goals = defaultGoals();
  for (const d of [0, 1, 2, 3, 4, 5, 6]) c.schedule[d] = (c.schedule[d] ?? []).filter((b) => b.kind !== 'gym');
  for (const d of [1, 3, 5])
    c.schedule[d] = [
      ...(c.schedule[d] ?? []),
      { id: `g${d}`, s: '18:00', e: '19:00', label: 'Gym session', kind: 'gym' },
    ];
  const s = ok(chooseSplit(c, { id: 'ppl3', weekdays: [1, 3, 5], level: 'some' }, MON));
  return cleanCfg(ok(saveCardio(s, { ...defaultCardio(MON), own: true }, MON)));
}
const gymDays = (c: Cfg): number[] =>
  [0, 1, 2, 3, 4, 5, 6].filter((d) => (c.schedule[d] ?? []).some((b) => b.kind === 'gym'));

const block = (w: number, p: string, name: string): Block =>
  ({ id: `${p}-${w}`, s: '18:00', e: '19:00', label: name, kind: 'study', m: 60, p, by: 'setup' }) as Block;
const studyPlan = (id: string, name: string, on: number[]): StudyPlan => ({
  id,
  name,
  shade: 0,
  target: 'daily',
  week: 0,
  days: [0, 1, 2, 3, 4, 5, 6].map((d) => (on.includes(d) ? 60 : 0)),
  exams: [],
});
const withPlans = (ps: StudyPlan[]) => (c: Cfg) => {
  c.settings.studyPlans = ps;
  for (let w = 0; w < 7; w++)
    c.schedule[w] = [
      ...(c.schedule[w] ?? []).filter((b) => b.by !== 'setup'),
      ...ps.filter((p) => (p.days[w] ?? 0) > 0).map((p) => block(w, p.id, p.name)),
    ];
};
const daysOf = (c: Cfg, p: string): number[] =>
  Object.entries(c.schedule)
    .filter(([, l]) => l.some((b) => b.p === p))
    .map(([w]) => Number(w));

describe('a study clash follows only the plans that clashed (must-fix 1)', () => {
  it('p1 changed on both; the other phone added p2 on Tue and Thu: p2 keeps its blocks', () => {
    const base = edit(person(), withPlans([studyPlan('p1', 'Spanish', [1, 3])]));
    const mine = edit(base, withPlans([studyPlan('p1', 'Spanish', [1, 5])]));
    const theirs = edit(base, withPlans([studyPlan('p1', 'Spanish', [1, 6]), studyPlan('p2', 'Maths', [2, 4])]));
    const r = mergePlan3(base, mine, theirs, TODAY);
    expect(r.cfg.settings.studyPlans?.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(daysOf(r.cfg, 'p2')).toEqual([2, 4]);
    expect(daysOf(r.cfg, 'p1')).toEqual([1, 5]);
  });
});

describe('a cardio plan changed on both keeps this phone’s programme with it (must-fix 2)', () => {
  it('a cardio setting flipped here; a half-marathon plan started there, switching the split: this phone’s split stays', () => {
    const base = person();
    const G: RaceGoal = {
      dist: 'half',
      date: addD(MON, 7 * 15 + 6),
      days: [2, 4, 6],
      longDay: 6,
      from: 60,
      start: MON,
    };
    const two = gymDayOptions(base, G, TODAY).find((o) => o.n === 2);
    if (!two) throw new Error('no option');
    const theirs = cleanCfg(
      ok(startGoal(base, { ...(exerciseOf(base).plan?.cardio ?? defaultCardio(MON)), goal: G }, two, TODAY)),
    );
    const mine = edit(base, (c) => {
      const ex = c.exercise as { cardio: { noHardBeforeLegs: boolean } };
      ex.cardio.noHardBeforeLegs = !ex.cardio.noHardBeforeLegs;
    });
    expect(exerciseOf(theirs).plan?.split?.id).not.toBe('ppl3');
    const r = mergePlan3(base, mine, theirs, TODAY);
    const p = exerciseOf(r.cfg).plan;
    expect(p?.split?.id).toBe('ppl3');
    expect(r.cfg.workouts).toEqual(mine.workouts);
    expect(p?.cardio).toEqual(exerciseOf(mine).plan?.cardio);
    expect(gymDays(r.cfg)).toEqual(gymDays(mine));
    expect(mergeWords(r.clashes, r)).toMatch(
      /Your programme and cardio plan were changed on both; this phone's were kept\./,
    );
  });
});

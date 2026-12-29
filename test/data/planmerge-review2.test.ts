// The second review of K's scenarios (29 Dec), each with what should happen.
import { describe, it, expect } from 'vitest';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { chooseSplit, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import { mergePlan3 } from '../../src/shared/model/planmerge.ts';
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

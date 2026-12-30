// The second review of K's scenarios (29 Dec), each with what should happen.
import { describe, it, expect } from 'vitest';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { chooseSplit, exerciseOf, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import type { Goal as RaceGoal } from '../../src/shared/model/goalplan.ts';
import { gymDayOptions, startGoal } from '../../src/shared/model/gymdays.ts';
import { defaultGoals, finishWith, type Goals, markShown, setDated, setFollow } from '../../src/shared/model/goals.ts';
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
    // Only the cardio plan was changed on both; the programme and gym times go with it from this phone.
    expect(mergeWords(r.clashes, r)).toBe(
      "Combined with changes from your other device. Your cardio plan was changed on both; this phone's was kept. Your programme and times in Your day from your other device weren't kept.",
    );
  });
});

describe('goals (should-fix 1 and 2, and the same goal set on both)', () => {
  it('base with no goals stored: eating following here, training dated there: both kept', () => {
    const base = edit(person(), (c) => void delete (c as { goals?: unknown }).goals);
    const mine = edit(base, (c) => {
      const r = setFollow(defaultGoals(), 'eating', true, TODAY, false);
      if (!r.ok) throw new Error(r.problem);
      c.goals = r.goals;
    });
    const theirs = edit(base, (c) => {
      const r = setDated(defaultGoals(), 'training', { start: '2026-12-28', end: '2027-03-21' }, TODAY, false);
      if (!r.ok) throw new Error(r.problem);
      c.goals = r.goals;
    });
    const r = mergePlan3(base, mine, theirs, TODAY);
    const g = r.cfg.goals as Goals;
    expect(g.training.kind).toBe('dated');
    expect(g.follow?.eating).toBeDefined();
    expect(r.clashes).toEqual([]);
  });
  it('the finished card shown here, Run again chosen there: the new run stands, no clash', () => {
    const base = edit(person(), (c) => {
      const r = setDated(c.goals as Goals, 'training', { start: '2026-11-16', end: '2026-12-20' }, '2026-11-16');
      if (!r.ok) throw new Error(r.problem);
      c.goals = r.goals;
    });
    const mine = edit(base, (c) => {
      const r = markShown(c.goals as Goals, 'training', TODAY);
      if (!r.ok) throw new Error(r.problem);
      c.goals = r.goals;
    });
    const theirs = edit(base, (c) => {
      const r = finishWith(c.goals as Goals, 'training', 'again', TODAY);
      if (!r.ok) throw new Error(r.problem);
      c.goals = r.goals;
    });
    const r = mergePlan3(base, mine, theirs, TODAY);
    expect(((r.cfg.goals as Goals).training as { end: string }).end).not.toBe('2026-12-20');
    expect(r.clashes).toEqual([]);
  });
  it('the card shown here only: kept', () => {
    const base = edit(person(), (c) => {
      const r = setDated(c.goals as Goals, 'training', { start: '2026-11-16', end: '2026-12-20' }, '2026-11-16');
      if (!r.ok) throw new Error(r.problem);
      c.goals = r.goals;
    });
    const mine = edit(base, (c) => {
      const r = markShown(c.goals as Goals, 'training', TODAY);
      if (!r.ok) throw new Error(r.problem);
      c.goals = r.goals;
    });
    const theirs = edit(base, (c) => void (c.settings.goal = 'there'));
    const r = mergePlan3(base, mine, theirs, TODAY);
    expect(((r.cfg.goals as Goals).training as { shown?: string }).shown).toBe(TODAY);
  });
  it('the same goal set on both phones on different days: no clash', () => {
    const base = person(),
      dated = (on: string) => (c: Cfg) => {
        const r = setDated(c.goals as Goals, 'study', { start: '2026-12-28', end: '2027-03-28' }, on);
        if (!r.ok) throw new Error(r.problem);
        c.goals = r.goals;
      },
      r = mergePlan3(base, edit(base, dated('2026-12-27')), edit(base, dated(TODAY)), TODAY);
    expect((r.cfg.goals as Goals).study).toMatchObject({ kind: 'dated', end: '2027-03-28' });
    expect(r.clashes).toEqual([]);
  });
});

describe('the week’s gym times (should-fix 3 and 4)', () => {
  const later = (c: Cfg) => {
    for (const d of [1, 3, 5])
      c.schedule[d] = (c.schedule[d] ?? []).map((b) => (b.kind === 'gym' ? { ...b, s: '07:00', e: '08:00' } : b));
  };
  const sets = (n: number) => (c: Cfg) => {
    const w = c.workouts[c.order[0] as string];
    if (w?.items[0]) w.items[0].sets += n;
  };
  const note = (c: Cfg) =>
    void (c.schedule[1] = [
      ...(c.schedule[1] ?? []),
      { id: 'n1', s: '12:00', e: '', label: 'Lunch', kind: 'note' } as Block,
    ]);
  it('the programme changed here only, a note added here on Monday, the gym time moved there: both kept', () => {
    const base = person(),
      r = mergePlan3(base, edit(edit(base, sets(1)), note), edit(base, later), TODAY);
    expect(r.cfg.schedule[1]?.find((b) => b.kind === 'gym')?.s).toBe('07:00');
    expect(r.cfg.schedule[1]?.some((b) => b.id === 'n1')).toBe(true);
    expect(r.clashes).toEqual([]);
  });
  it('the programme changed on both and the gym time moved there: this phone’s times, and that is said', () => {
    const base = person(),
      r = mergePlan3(base, edit(base, sets(1)), edit(edit(base, later), sets(2)), TODAY);
    expect(r.cfg.schedule[1]?.find((b) => b.kind === 'gym')?.s).toBe('18:00');
    expect(mergeWords(r.clashes, r)).toBe(
      "Combined with changes from your other device. Your programme was changed on both; this phone's was kept. Your times in Your day from your other device weren't kept.",
    );
  });
});

describe('a habit that didn’t fit (should-fix 6)', () => {
  it('removed here and changed there, over the limit: not called new', () => {
    const hs = Array.from({ length: 50 }, (_, i) => ({ k: `h${i}`, label: `H${i}` }));
    const base = edit(person(), (c) => void (c.habits = hs));
    const mine = edit(base, (c) => void (c.habits = [...hs.slice(1), { k: 'hn', label: 'New' }]));
    const theirs = edit(base, (c) => void (c.habits = hs.map((h, i) => (i === 0 ? { ...h, label: 'Edited' } : h))));
    const r = mergePlan3(base, mine, theirs, TODAY);
    expect(r.cfg.habits).toHaveLength(50);
    expect(mergeWords(r.clashes, r)).toBe(
      "Combined with changes from your other device. A habit from your other device didn't fit: there's room for 50.",
    );
  });
});

describe('the names and their order (nits)', () => {
  it('only the Recipes switches changed on both: named as such, not as targets', () => {
    const base = person(),
      r = mergePlan3(
        base,
        edit(base, (c) => void (c.settings.foodPrefs = { lessSalt: true })),
        edit(base, (c) => void (c.settings.foodPrefs = { lowerSatFat: true })),
        TODAY,
      );
    expect(r.clashes.map((c) => c.label)).toEqual(['Recipes switches']);
  });
  it('targets and the Recipes switches both changed on both: both named', () => {
    const base = person(),
      both = (kcal: number, p: 'lessSalt' | 'lowerSatFat') => (c: Cfg) => {
        c.settings.kcal = kcal;
        c.settings.foodPrefs = { [p]: true };
      },
      r = mergePlan3(base, edit(base, both(1800, 'lessSalt')), edit(base, both(2400, 'lowerSatFat')), TODAY);
    expect(r.clashes.map((c) => c.label)).toEqual(['targets and Recipes switches']);
  });
  it('named by what each phone changed from the base, not by how the two phones differ', () => {
    const base = person(),
      r = mergePlan3(
        base,
        edit(base, (c) => {
          c.settings.kcal = 1800;
          c.settings.foodPrefs = { lessSalt: true };
        }),
        edit(base, (c) => {
          c.settings.protein = 150;
          c.settings.foodPrefs = { lessSalt: true };
        }),
        TODAY,
      );
    expect(r.clashes.map((c) => c.label)).toEqual(['targets and Recipes switches']);
  });
  it('the activity minutes target is named as the screens name it', () => {
    const base = person(),
      r = mergePlan3(
        base,
        edit(base, (c) => void (c.settings.brisk = 120)),
        edit(base, (c) => void (c.settings.brisk = 200)),
        TODAY,
      );
    expect(r.clashes.map((c) => c.label)).toEqual(['activity minutes target']);
  });
  it('with more than three, the programme comes first and is never hidden in "other settings"', () => {
    const base = person(),
      change = (n: number) => (c: Cfg) => {
        c.settings.name = `Name ${n}`;
        c.settings.diet = n === 1 ? 'vegan' : 'pescatarian';
        c.settings.kcal = 1800 + n;
        c.habits = [{ k: 'h-a', label: `Habit ${n}` }];
        const w = c.workouts[c.order[0] as string];
        if (w?.items[0]) w.items[0].sets += n;
      },
      base2 = edit(base, (c) => void (c.habits = [{ k: 'h-a', label: 'Habit' }])),
      r = mergePlan3(base2, edit(base2, change(1)), edit(base2, change(2)), TODAY);
    expect(r.clashes.map((c) => c.label).slice(0, 4)).toEqual(['programme', 'targets', 'diet', 'habits']);
    expect(mergeWords(r.clashes, r)).toMatch(/Your programme, targets and other settings were changed on both/);
  });
});

describe('a gym time moved on both phones, the programme changed on one (third review, must-fix)', () => {
  const at = (time: string) => (c: Cfg) =>
    void (c.schedule[1] = (c.schedule[1] ?? []).map((b) => (b.kind === 'gym' ? { ...b, s: time } : b)));
  const sets = (c: Cfg) => {
    const w = c.workouts[c.order[0] as string];
    if (w?.items[0]) w.items[0].sets += 1;
  };
  it('the programme changed here: this phone’s time, named', () => {
    const base = person(),
      r = mergePlan3(base, edit(edit(base, at('07:00')), sets), edit(base, at('20:00')), TODAY);
    expect(r.cfg.schedule[1]?.find((b) => b.kind === 'gym')?.s).toBe('07:00');
    expect(r.clashes.map((c) => c.label)).toEqual(['times in Your day']);
  });
  it('the programme changed there: still this phone’s time (changed on both), named', () => {
    const base = person(),
      r = mergePlan3(base, edit(base, at('07:00')), edit(edit(base, at('20:00')), sets), TODAY);
    expect(r.cfg.schedule[1]?.find((b) => b.kind === 'gym')?.s).toBe('07:00');
    expect(r.clashes.map((c) => c.label)).toEqual(['times in Your day']);
  });
});

// The second review of K's scenarios (29 Dec), each with what should happen.
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { chooseSplit, exerciseOf, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import type { Goal as RaceGoal } from '../../src/shared/model/goalplan.ts';
import { applyGymDays, gymDayOptions, startGoal } from '../../src/shared/model/gymdays.ts';
import { defaultGoals, finishWith, type Goals, markShown, setDated, setFollow } from '../../src/shared/model/goals.ts';
import { mergePlan3, mergeWords } from '../../src/shared/model/planmerge.ts';
import type { StudyPlan } from '../../src/shared/model/studyplans.ts';
import type { Block, Cfg } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { stable } from '../../src/shared/model/history.ts';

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

describe('training days changed on one phone, a gym time moved on the other (fourth review)', () => {
  const at = (d: number, time: string) => (c: Cfg) =>
    void (c.schedule[d] = (c.schedule[d] ?? []).map((b) => (b.kind === 'gym' ? { ...b, s: time } : b)));
  const days = (ds: number[]) => (c: Cfg) => {
    const r = applyGymDays(c, ds, TODAY);
    if (!r.ok) throw new Error(r.problem);
    Object.assign(c, r.cfg);
  };
  /** Move workout › Every week: Monday's gym block to another day, keeping its id. */
  const move = (from: number, to: number) => (c: Cfg) => {
    const g = (c.schedule[from] ?? []).find((b) => b.kind === 'gym');
    if (!g || from === to || (c.schedule[to] ?? []).some((b) => b.kind === 'gym')) return;
    c.schedule[from] = (c.schedule[from] ?? []).filter((b) => b.id !== g.id);
    c.schedule[to] = [...(c.schedule[to] ?? []), g];
  };
  const where = (c: Cfg): string[] =>
    [0, 1, 2, 3, 4, 5, 6].flatMap((d) =>
      (c.schedule[d] ?? []).filter((b) => b.kind === 'gym').map((b) => `${d}:${b.id}`),
    );
  it('the days changed there, Monday’s time moved here: the other phone’s days, and the lost time said', () => {
    const base = person(),
      theirs = edit(base, days([2, 3, 5])),
      r = mergePlan3(base, edit(base, at(1, '07:00')), theirs, TODAY);
    expect(gymDays(r.cfg)).toEqual([2, 3, 5]);
    expect(where(r.cfg)).toEqual(where(theirs));
    expect(r.clashes).toEqual([]);
    expect(mergeWords(r.clashes, r)).toBe(
      "Combined with changes from your other device. A gym time you moved here wasn't kept: your other device changed the training days.",
    );
  });
  it('the days changed here, Monday’s time moved there: this phone’s days, and the other phone’s move named', () => {
    const base = person(),
      mine = edit(base, days([2, 3, 5])),
      r = mergePlan3(base, mine, edit(base, at(1, '07:00')), TODAY);
    expect(gymDays(r.cfg)).toEqual([2, 3, 5]);
    expect(where(r.cfg)).toEqual(where(mine));
    expect(mergeWords(r.clashes, r)).toBe(
      "Combined with changes from your other device. Your times in Your day from your other device weren't kept.",
    );
  });
  it('the days changed there (Mon to Tue), Monday’s gym moved to Sunday by hand here: the other phone’s days, and said', () => {
    const base = person(),
      theirs = edit(base, days([2, 3, 5])),
      r = mergePlan3(base, edit(base, move(1, 0)), theirs, TODAY);
    expect(gymDays(r.cfg)).toEqual([2, 3, 5]);
    // Both moved it to different days: this phone's move is the one said (nit).
    expect(mergeWords(r.clashes, r)).toBe(
      "Combined with changes from your other device. A workout you moved to another day here wasn't kept: your other device changed the training days.",
    );
  });
  it('the days changed there (Mon to Sun), Monday’s gym moved to Tuesday by hand here: Sunday, and said', () => {
    const base = person(),
      r = mergePlan3(base, edit(base, move(1, 2)), edit(base, days([0, 3, 5])), TODAY);
    expect(gymDays(r.cfg)).toEqual([0, 3, 5]);
    expect(mergeWords(r.clashes, r)).toMatch(
      /A workout you moved to another day here wasn't kept: your other device changed the training days\./,
    );
  });
  it('the days changed there, a workout the other phone left alone moved to another day here: the new days, and said', () => {
    const base = person(),
      r = mergePlan3(base, edit(base, move(5, 6)), edit(base, days([2, 3, 5])), TODAY);
    expect(gymDays(r.cfg)).toEqual([2, 3, 5]);
    expect(mergeWords(r.clashes, r)).toBe(
      "Combined with changes from your other device. A workout you moved to another day here wasn't kept: your other device changed the training days.",
    );
  });
  it('no programme change, Monday’s gym moved by hand on both (Tue here, Sun there): this phone’s day, named', () => {
    const base = person(),
      r = mergePlan3(base, edit(base, move(1, 2)), edit(base, move(1, 0)), TODAY);
    expect(gymDays(r.cfg)).toEqual([2, 3, 5]);
    expect(r.clashes.map((c) => c.label)).toEqual(['times in Your day']);
    const r2 = mergePlan3(base, edit(base, move(1, 0)), edit(base, move(1, 2)), TODAY);
    expect(gymDays(r2.cfg)).toEqual([0, 3, 5]);
  });
  it('days picked as the base’s own, Wednesday moved to Sunday by hand on the other phone: no duplicate, its move kept', () => {
    const base = person(),
      r = mergePlan3(base, edit(base, move(3, 0)), edit(base, days([1, 3, 5])), TODAY);
    const ids = [0, 1, 2, 3, 4, 5, 6].flatMap((d) => (r.cfg.schedule[d] ?? []).map((y) => y.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(gymDays(r.cfg)).toEqual([0, 1, 5]);
  });
  it('the days changed there moved a workout, and this phone deleted it: nothing said', () => {
    const base = person(),
      g1 = (base.schedule[1] ?? []).find((b) => b.kind === 'gym') as Block,
      r = mergePlan3(
        base,
        edit(base, (c) => void (c.schedule[1] = (c.schedule[1] ?? []).filter((b) => b.id !== g1.id))),
        edit(base, days([2, 3, 5])),
        TODAY,
      );
    expect(gymDays(r.cfg)).toEqual([2, 3, 5]);
    expect(mergeWords(r.clashes, r)).toBe('Combined with changes from your other device.');
  });
  it('the days changed there, with that workout’s time changed on its own day, and its time changed here: the lost time said', () => {
    const base = person(),
      r = mergePlan3(base, edit(base, at(3, '07:00')), edit(edit(base, days([2, 3, 6])), at(3, '20:00')), TODAY);
    expect(r.cfg.schedule[3]?.find((b) => b.kind === 'gym')?.s).toBe('20:00');
    expect(mergeWords(r.clashes, r)).toBe(
      "Combined with changes from your other device. A gym time you moved here wasn't kept: your other device changed the training days.",
    );
  });
  it('the days changed there dropped a workout, and its time changed here: the lost time said', () => {
    // A goal plan with 2 gym days started on the other phone (a split with fewer days: gymdays.ts startGoal).
    const base = person(),
      G: RaceGoal = { dist: 'half', date: addD(MON, 7 * 15 + 6), days: [2, 4, 6], longDay: 6, from: 60, start: MON },
      two = gymDayOptions(base, G, TODAY).find((o) => o.n === 2);
    if (!two) throw new Error('no option');
    const theirs = cleanCfg(
        ok(startGoal(base, { ...(exerciseOf(base).plan?.cardio ?? defaultCardio(MON)), goal: G }, two, TODAY)),
      ),
      gone = [0, 1, 2, 3, 4, 5, 6].find((d) =>
        (base.schedule[d] ?? []).some(
          (b) => b.kind === 'gym' && !Object.values(theirs.schedule).some((l) => l.some((y) => y.id === b.id)),
        ),
      );
    if (gone === undefined) throw new Error('nothing dropped');
    const r = mergePlan3(base, edit(base, at(gone, '06:00')), theirs, TODAY);
    expect(gymDays(r.cfg)).toEqual(gymDays(theirs));
    expect(mergeWords(r.clashes, r)).toBe(
      "Combined with changes from your other device. A gym time you moved here wasn't kept: your other device changed the training days.",
    );
  });
  it('a block already on two days in the base is left alone', () => {
    const base = edit(person(), (c) => {
        const g = (c.schedule[1] ?? []).find((b) => b.kind === 'gym') as Block;
        c.schedule[2] = [...(c.schedule[2] ?? []), g];
      }),
      g1 = (base.schedule[1] ?? []).find((b) => b.kind === 'gym') as Block,
      r = mergePlan3(
        base,
        edit(base, at(1, '07:00')),
        edit(base, (c) => void (c.settings.goal = 'there')),
        TODAY,
      );
    expect(where(r.cfg).filter((x) => x.endsWith(`:${g1.id}`))).toEqual([`1:${g1.id}`, `2:${g1.id}`]);
  });
  it('a gym block moved to another day by hand there, its time moved here: only on its new day', () => {
    const base = person(),
      g1 = (base.schedule[1] ?? []).find((b) => b.kind === 'gym') as Block,
      theirs = edit(base, (c) => {
        c.schedule[1] = (c.schedule[1] ?? []).filter((b) => b.id !== g1.id);
        c.schedule[2] = [...(c.schedule[2] ?? []), g1];
      }),
      r = mergePlan3(base, edit(base, at(1, '07:00')), theirs, TODAY);
    expect(where(r.cfg).filter((x) => x.endsWith(`:${g1.id}`))).toEqual([`2:${g1.id}`]);
    expect(mergeWords(r.clashes, r)).toMatch(/A gym time you moved here wasn't kept/);
  });
  it('a block is never on two days, and the gym days match the programme whenever its phone changed the days', () => {
    // One phone may change the training days; the other moves gym times and gym days by hand (Move workout ›
    // Every week keeps the block's id).
    const daysOp = fc.option(fc.shuffledSubarray([0, 1, 2, 3, 4, 5, 6], { minLength: 3, maxLength: 3 }), {
      nil: undefined,
    });
    const handOp = fc.oneof(
      fc.tuple(
        fc.constant('time' as const),
        fc.integer({ min: 0, max: 6 }),
        fc.constantFrom('06:00', '07:00', '20:00'),
      ),
      fc.tuple(fc.constant('move' as const), fc.integer({ min: 0, max: 6 }), fc.integer({ min: 0, max: 6 })),
    );
    const hand = (c: Cfg, ops: readonly (typeof handOp extends fc.Arbitrary<infer T> ? T : never)[]): Cfg =>
      ops.reduce((acc, o) => (o[0] === 'time' ? edit(acc, at(o[1], o[2])) : edit(acc, move(o[1], o[2]))), c);
    const base = person();
    fc.assert(
      fc.property(daysOp, fc.array(handOp, { maxLength: 3 }), fc.boolean(), (ds, ops, mineChangesDays) => {
        const a = ds ? edit(base, days([...ds].sort())) : base,
          b2 = hand(base, ops),
          r = mineChangesDays ? mergePlan3(base, a, b2, TODAY) : mergePlan3(base, b2, a, TODAY);
        const ids = [0, 1, 2, 3, 4, 5, 6].flatMap((d) => (r.cfg.schedule[d] ?? []).map((y) => y.id));
        expect(new Set(ids).size).toBe(ids.length);
        // Only when the kept programme's days differ from the base's (days picked as the base's own change nothing).
        const wd = (c: Cfg) => [...((c.exercise as { split: { weekdays: number[] } }).split.weekdays ?? [])].sort();
        if (stable(wd(r.cfg)) !== stable(wd(base))) expect(gymDays(r.cfg)).toEqual(wd(r.cfg));
      }),
      { numRuns: 120, seed: 29 },
    );
  });
});

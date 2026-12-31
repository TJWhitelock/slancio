// The plan combined field by field when two devices changed it (review item 29): shared/model/planmerge.ts, pure.
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { chooseSplit } from '../../src/shared/model/exerciseplan.ts';
import { applyGymDays } from '../../src/shared/model/gymdays.ts';
import { defaultGoals, type Goals, setDated, setOngoing } from '../../src/shared/model/goals.ts';
import { historyOf, stable, versionOn, withHistory } from '../../src/shared/model/history.ts';
import { byId, mergePlan3, mergeWords, set3 } from '../../src/shared/model/planmerge.ts';
import { ALLERGENS, type Allergen } from '../../src/shared/model/prefs.ts';
import type { StudyPlan } from '../../src/shared/model/studyplans.ts';
import type { Cfg, Habit } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';

const TODAY = '2026-12-29';
const copy = (c: Cfg): Cfg => JSON.parse(JSON.stringify(c)) as Cfg;
/** The plan without its history, as text with its keys in order. */
const plain = (c: Cfg): string => {
  const { history: _, ...rest } = c as Cfg & { history?: unknown };
  return stable(rest);
};
const plan = (): Cfg => {
  const c = cleanCfg(defaultCfg());
  c.settings.start = '2026-11-02';
  c.settings.studyPlans = [
    { id: 'p1', name: 'Spanish', shade: 0, target: 'weekly', week: 180, days: [0, 0, 0, 0, 0, 0, 0], exams: [] },
  ];
  c.habits = [
    { k: 'h-a', label: 'Read' },
    { k: 'h-b', label: 'Water' },
  ];
  return cleanCfg(c);
};
const edit = (c: Cfg, f: (c: Cfg) => void): Cfg => {
  const n = copy(c);
  f(n);
  return cleanCfg(n);
};
const merge = (b: Cfg, m: Cfg, t: Cfg) => mergePlan3(b, m, t, TODAY);

describe('the probe: a stale phone’s unrelated edit never takes back the other phone’s newer settings', () => {
  it('2,500 kcal and a milk allergy set on phone B survive a goal changed on phone A', () => {
    const base = plan(),
      b = edit(base, (c) => {
        c.settings.kcal = 2500;
        c.settings.mealPrefs.allergens = ['milk'];
      }),
      a = edit(base, (c) => {
        c.settings.goal = 'Run a 10k';
      });
    const r = merge(base, a, b);
    expect(r.cfg.settings.kcal).toBe(2500);
    expect(r.cfg.settings.mealPrefs.allergens).toEqual(['milk']);
    expect(r.cfg.settings.goal).toBe('Run a 10k');
    expect(r.clashes).toEqual([]);
  });
});

describe('each group', () => {
  it('targets go as one set: both changed keeps this phone’s whole set, named', () => {
    const base = plan(),
      m = edit(base, (c) => {
        c.settings.kcal = 1800;
      }),
      t = edit(base, (c) => {
        c.settings.protein = 150;
      });
    const r = merge(base, m, t);
    expect([r.cfg.settings.kcal, r.cfg.settings.protein]).toEqual([1800, base.settings.protein]);
    expect(r.clashes.map((c) => c.label)).toEqual(['targets']);
  });
  it('a Recipes switch and the protein target it set go together (setFoodSwitch)', () => {
    const base = plan(),
      m = edit(base, (c) => {
        c.settings.foodPrefs = { moderateProtein: true };
        c.settings.protein = 90;
      }),
      t = edit(base, (c) => {
        c.settings.kcal = 2600;
      });
    const r = merge(base, m, t);
    expect(r.cfg.settings.foodPrefs).toEqual({ moderateProtein: true });
    expect(r.cfg.settings.protein).toBe(90);
    expect(r.cfg.settings.kcal).toBe(base.settings.kcal);
  });
  it('allergies and foods left out are combined as sets, never a clash', () => {
    const base = edit(plan(), (c) => {
        c.settings.mealPrefs.allergens = ['eggs', 'fish'];
        c.settings.leaveOut = ['wrists'];
      }),
      m = edit(base, (c) => {
        c.settings.mealPrefs.allergens = ['eggs', 'milk'];
        c.settings.leaveOut = ['wrists', 'back'];
      }),
      t = edit(base, (c) => {
        c.settings.mealPrefs.allergens = ['eggs', 'fish', 'nuts'];
        c.settings.leaveOut = [];
      });
    const r = merge(base, m, t);
    // Fish removed here stays removed; milk and nuts added on each phone are both kept; wrists removed there goes.
    expect([...r.cfg.settings.mealPrefs.allergens].sort()).toEqual(['eggs', 'milk', 'nuts']);
    expect(r.cfg.settings.leaveOut).toEqual(['back']);
    expect(r.clashes).toEqual([]);
  });
  it('the diet goes with its being chosen, apart from the allergies', () => {
    const base = plan(),
      m = edit(base, (c) => {
        c.settings.diet = 'vegan';
        c.settings.setup = { ...(c.settings.setup as NonNullable<Cfg['settings']['setup']>), dietChosen: true };
      }),
      t = edit(base, (c) => {
        c.settings.mealPrefs.allergens = ['soya'];
        c.settings.setup = { ...(c.settings.setup as NonNullable<Cfg['settings']['setup']>), nudge: false };
      });
    const r = merge(base, m, t);
    expect(r.cfg.settings.diet).toBe('vegan');
    expect(r.cfg.settings.setup?.dietChosen).toBe(true);
    expect(r.cfg.settings.setup?.nudge).toBe(false);
    expect(r.cfg.settings.mealPrefs).toEqual({ diet: 'vegan', allergens: ['soya'] });
    expect(r.clashes).toEqual([]);
  });
  it('subjects and busy weeks are sets', () => {
    const base = edit(plan(), (c) => {
        c.settings.subjects = ['Maths'];
        c.busy = ['2026-12-07'];
      }),
      m = edit(base, (c) => {
        c.settings.subjects = ['Maths', 'Physics'];
        c.busy = [];
      }),
      t = edit(base, (c) => {
        c.settings.subjects = ['Maths', 'Art'];
        c.busy = ['2026-12-07', '2026-12-14'];
      });
    const r = merge(base, m, t);
    // Art goes after the subject it followed on the other device.
    expect(r.cfg.settings.subjects).toEqual(['Maths', 'Art', 'Physics']);
    expect(r.cfg.busy).toEqual(['2026-12-14']);
  });
  it('a saved route changed on both keeps this phone’s, named (review of K, should-fix 6)', () => {
    const base = edit(plan(), (c) => void (c.settings.routes = [{ n: 'Park loop', km: 5 }])),
      km = (n: number) => (c: Cfg) => void (c.settings.routes = [{ n: 'Park loop', km: n }]),
      r = merge(base, edit(base, km(6)), edit(base, km(7)));
    expect(r.cfg.settings.routes).toEqual([{ n: 'Park loop', km: 6 }]);
    expect(r.clashes.map((c) => c.label)).toEqual(['saved routes']);
  });
  it('habits by key: an edit on each phone kept, both additions kept, an edit beats a delete', () => {
    const base = plan(),
      m = edit(base, (c) => {
        c.habits = [
          { k: 'h-a', label: 'Read 20 minutes' },
          { k: 'h-c', label: 'Stretch' },
        ];
      }),
      t = edit(base, (c) => {
        c.habits = [
          { k: 'h-a', label: 'Read' },
          { k: 'h-b', label: 'Water 2 litres' },
          { k: 'h-d', label: 'Walk' },
        ];
      });
    const r = merge(base, m, t);
    // h-b deleted here but edited there: kept, with the edit.
    expect(r.cfg.habits.map((h) => h.label)).toEqual(['Read 20 minutes', 'Water 2 litres', 'Walk', 'Stretch']);
    expect(r.clashes).toEqual([]);
  });
  it('habits: the same habit edited on both keeps this phone’s, named', () => {
    const base = plan(),
      m = edit(base, (c) => {
        (c.habits[0] as Habit).label = 'Read here';
      }),
      t = edit(base, (c) => {
        (c.habits[0] as Habit).label = 'Read there';
      });
    const r = merge(base, m, t);
    expect(r.cfg.habits[0]?.label).toBe('Read here');
    expect(r.clashes.map((c) => c.label)).toEqual(['habits']);
  });
  it('study plans by id, with the old single target kept in step and extras only for plans still there', () => {
    const base = plan(),
      p2: StudyPlan = {
        id: 'p2',
        name: 'Maths',
        shade: 1,
        target: 'weekly',
        week: 120,
        days: [0, 0, 0, 0, 0, 0, 0],
        exams: [],
      },
      m = edit(base, (c) => {
        c.settings.studyPlans = [...(c.settings.studyPlans ?? []), p2];
        c.settings.topics = { p2: ['Algebra'] };
      }),
      t = edit(base, (c) => {
        c.settings.studyPlans = [{ ...(c.settings.studyPlans?.[0] as StudyPlan), week: 300 }];
        c.settings.topics = { p1: ['Verbs'] };
      });
    const r = merge(base, m, t);
    expect(r.cfg.settings.studyPlans?.map((p) => [p.id, p.week])).toEqual([
      ['p1', 300],
      ['p2', 120],
    ]);
    expect(r.cfg.settings.studyMin).toBe(7);
    expect(r.cfg.settings.topics).toEqual({ p1: ['Verbs'], p2: ['Algebra'] });
    expect(r.clashes).toEqual([]);
  });
  it('a phone that hasn’t stored study plans yet takes the other device’s', () => {
    const base = edit(plan(), (c) => {
        delete c.settings.studyPlans;
      }),
      m = edit(base, (c) => {
        c.settings.studyMin = 4;
      }),
      t = plan();
    const r = merge(base, m, t);
    expect(r.cfg.settings.studyPlans?.map((p) => p.id)).toEqual(['p1']);
  });
  it('training goes as one bundle with the week’s gym blocks; other blocks merge by id', () => {
    const base = plan(),
      split = chooseSplit(base, { id: 'fb3' }, TODAY);
    if (!split.ok) throw new Error(split.problem);
    const chosen = split.cfg,
      m = edit(chosen, (c) => {
        const mon = c.schedule[1] ?? [];
        c.schedule[1] = mon.filter((b) => b.kind !== 'gym');
      }),
      t = edit(base, (c) => {
        const mon = c.schedule[1] ?? [];
        c.schedule[1] = mon.map((b) => (b.id === 'mon-work' ? { ...b, s: '10:00' } : b));
      });
    const r = merge(base, m, t);
    expect(r.cfg.workouts).toEqual(chosen.workouts);
    expect(r.cfg.exercise).toEqual(chosen.exercise);
    const mon = r.cfg.schedule[1] ?? [];
    expect(mon.some((b) => b.kind === 'gym')).toBe(false);
    expect(mon.find((b) => b.id === 'mon-work')?.s).toBe('10:00');
  });
  it('weigh-in days go with the weigh-in row (setWeighDays)', () => {
    const base = plan(),
      m = edit(base, (c) => {
        c.settings.weighDays = [];
        c.settings.show = { ...c.settings.show, weigh: false };
      }),
      t = edit(base, (c) => {
        c.settings.weighDays = [...c.settings.weighDays, 3].sort();
        c.settings.show = { ...c.settings.show, period: true };
      });
    const r = merge(base, m, t);
    expect(r.cfg.settings.weighDays).toEqual([]);
    expect(r.cfg.settings.show).toMatchObject({ weigh: false, period: true });
    expect(r.clashes.map((c) => c.label)).toEqual(['weigh-ins']);
  });
  it('how food is tracked comes with the set-up and macros by meal (setFood)', () => {
    const base = plan(),
      m = edit(base, (c) => {
        c.settings.track.food = 'mfp';
        c.settings.macroBy = 'meal';
      }),
      t = edit(base, (c) => {
        c.settings.track.habits = !c.settings.track.habits;
      });
    const r = merge(base, m, t);
    expect([r.cfg.settings.track.food, r.cfg.settings.macroBy, r.cfg.settings.track.habits]).toEqual([
      'mfp',
      'meal',
      base.settings.track.habits,
    ]);
    expect(r.clashes.map((c) => c.label)).toEqual(['choices in What you track']);
  });
  it('a block changed on both keeps this phone’s, named as the week', () => {
    const base = plan(),
      move = (s: string) => (c: Cfg) => {
        c.schedule[2] = (c.schedule[2] ?? []).map((b) => (b.id === 'tue-study' ? { ...b, s } : b));
      },
      r = merge(base, edit(base, move('20:00')), edit(base, move('18:00')));
    expect(r.cfg.schedule[2]?.find((b) => b.id === 'tue-study')?.s).toBe('20:00');
    expect(r.clashes.map((c) => c.label)).toEqual(['times in Your day']);
  });
  it('a setting no group names is a group of its own', () => {
    const base = plan(),
      m = edit(base, (c) => {
        c.settings.hideNumbers = true;
      }),
      t = edit(base, (c) => {
        c.settings.units = { w: 'st', h: 'ft', d: 'mi', m: 'in' };
      });
    const r = merge(base, m, t);
    expect(r.cfg.settings.hideNumbers).toBe(true);
    expect(r.cfg.settings.units?.w).toBe('st');
  });
  it('the goals, the coach’s notes, the physio’s list and saved recipes use their own merges', () => {
    const base = plan(),
      m = edit(base, (c) => {
        c.recipes = { v: 1, saved: [{ c: 't-here', m: 'lunch', at: 5 }], logged: [] };
      }),
      t = edit(base, (c) => {
        c.recipes = { v: 1, saved: [{ c: 't-there', m: 'dinner', at: 6 }], logged: [] };
      });
    const r = merge(base, m, t);
    expect(r.cfg.recipes?.saved.map((x) => x.c).sort()).toEqual(['t-here', 't-there']);
    expect(r.clashes).toEqual([]);
  });
  it('the history stays the other device’s, with the combined plan from today', () => {
    const base = plan(),
      t0 = edit(base, (c) => {
        c.settings.lifts = 5;
      }),
      t = withHistory(base, t0, '2026-12-10'),
      m = edit(base, (c) => {
        c.settings.kcal = 1700;
      });
    const r = merge(base, m, t);
    expect(versionOn(r.cfg, '2026-12-01').settings.lifts).toBe(base.settings.lifts);
    expect(versionOn(r.cfg, '2026-12-15').settings.kcal).toBe(base.settings.kcal);
    expect(versionOn(r.cfg, TODAY).settings.kcal).toBe(1700);
    expect(historyOf(r.cfg)?.changes.map((c) => c.on)).toEqual(['2026-12-10', TODAY]);
  });
});

describe('goals, area by area (review of K, must-fix 1)', () => {
  const withGoals = (c: Cfg): Cfg => edit(c, (n) => void (n.goals = defaultGoals()));
  const dated =
    (area: 'training' | 'study', end: string, on = TODAY) =>
    (c: Cfg) => {
      const r = setDated(c.goals as Goals, area, { start: '2026-12-28', end }, on);
      if (!r.ok) throw new Error(r.problem);
      c.goals = r.goals;
    };
  it('study dated on this phone and training dated on the other: both kept, no clash', () => {
    const base = withGoals(plan()),
      r = merge(base, edit(base, dated('study', '2027-03-28')), edit(base, dated('training', '2027-04-25')));
    const g = r.cfg.goals as Goals;
    expect([g.study.kind, g.training.kind]).toEqual(['dated', 'dated']);
    expect(r.clashes).toEqual([]);
  });
  it('training stopped on the other phone stays stopped when this phone changed study', () => {
    const base = edit(withGoals(plan()), dated('training', '2027-04-25', '2026-12-20')),
      b = edit(base, (c) => {
        const r = setOngoing(c.goals as Goals, 'training', TODAY);
        if (!r.ok) throw new Error(r.problem);
        c.goals = r.goals;
      }),
      r = merge(base, edit(base, dated('study', '2027-03-28')), b);
    expect((r.cfg.goals as Goals).training.kind).toBe('ongoing');
    expect(r.clashes).toEqual([]);
  });
  it('the same area changed differently on both: this phone’s, named', () => {
    const base = withGoals(plan()),
      r = merge(base, edit(base, dated('study', '2027-03-28')), edit(base, dated('study', '2027-05-30')));
    expect((r.cfg.goals as Goals).study).toMatchObject({ kind: 'dated', end: '2027-03-28' });
    expect(r.clashes.map((c) => c.label)).toEqual(['training and study goals']);
  });
});

describe('the week follows the part of the plan kept (review of K, must-fix 3 and should-fix 1c)', () => {
  const gymDays = (c: Cfg) =>
    Object.entries(c.schedule)
      .filter(([, l]) => l.some((b) => b.kind === 'gym'))
      .map(([w]) => Number(w))
      .sort();
  it('a programme changed on both: this phone’s is kept, and so are its gym days', () => {
    const s = chooseSplit(plan(), { id: 'fb3' }, '2026-12-01');
    if (!s.ok) throw new Error(s.problem);
    const base = cleanCfg(s.cfg),
      days = (base.exercise as { split: { weekdays: number[] } }).split.weekdays,
      g = applyGymDays(base, days.includes(2) ? [0, 3, 6] : [2, 4, 6], TODAY);
    if (!g.ok) throw new Error(g.problem);
    const mine = edit(base, (c) => {
        const w = c.workouts[c.order[0] as string];
        if (w?.items[0]) w.items[0].sets += 1;
      }),
      r = merge(base, mine, cleanCfg(g.cfg));
    expect(r.clashes.map((c) => c.label)).toContain('programme');
    // This phone's split and its gym blocks, not the other phone's new gym days.
    expect(r.cfg.exercise).toEqual(mine.exercise);
    expect(gymDays(r.cfg)).toEqual(gymDays(mine));
    expect(gymDays(cleanCfg(g.cfg))).not.toEqual(gymDays(mine));
  });
  it('the same study plan changed on both: this phone’s, with the study blocks set-up placed for it', () => {
    const block = (w: number) => ({
      id: `s${w}`,
      s: '18:00',
      e: '19:00',
      label: 'Spanish',
      kind: 'study' as const,
      m: 60,
      p: 'p1',
      by: 'setup' as const,
    });
    const days = (on: number[]) => (c: Cfg) => {
      c.settings.studyPlans = [
        {
          ...(c.settings.studyPlans?.[0] as StudyPlan),
          target: 'daily',
          days: [0, 1, 2, 3, 4, 5, 6].map((d) => (on.includes(d) ? 60 : 0)),
        },
      ];
      for (let w = 0; w < 7; w++)
        c.schedule[w] = [
          ...(c.schedule[w] ?? []).filter((b) => b.by !== 'setup'),
          ...(on.includes(w) ? [block(w)] : []),
        ];
    };
    const base = edit(plan(), days([1, 3])),
      r = merge(base, edit(base, days([1, 5])), edit(base, days([2, 3])));
    const placed = Object.entries(r.cfg.schedule)
      .filter(([, l]) => l.some((b) => b.by === 'setup'))
      .map(([w]) => Number(w));
    expect(r.cfg.settings.studyPlans?.[0]?.days.map((m, d) => (m ? d : -1)).filter((d) => d >= 0)).toEqual([1, 5]);
    expect(placed).toEqual([1, 5]);
  });
});

describe('what goes with the programme (review of K, should-fix 1a and 1b)', () => {
  const split = (): Cfg => {
    const s = chooseSplit(plan(), { id: 'fb3' }, '2026-12-01');
    if (!s.ok) throw new Error(s.problem);
    return cleanCfg(s.cfg);
  };
  const moreSets = (c: Cfg) => {
    const w = c.workouts[c.order[0] as string];
    if (w?.items[0]) w.items[0].sets += 1;
  };
  it('the programme kept from this phone brings its cardio plan, named when the other phone changed it', () => {
    const base = split(),
      t = edit(base, (c) => {
        moreSets(c);
        moreSets(c);
        c.exercise = { ...(c.exercise as object), cardio: { ...defaultCardio('2026-12-28'), perWeek: 3 } };
      }),
      r = merge(base, edit(base, moreSets), t);
    expect((r.cfg.exercise as { cardio?: unknown }).cardio).toEqual((base.exercise as { cardio?: unknown }).cardio);
    expect(r.clashes.map((c) => c.label)).toEqual(expect.arrayContaining(['programme', 'cardio plan']));
  });
  it('the days you could lift go with the programme; the days you could do cardio with the cardio plan (G5)', () => {
    const base = split(),
      lift = edit(base, (c) => void (c.settings.liftAvail = [1, 3, 5])),
      cardioDays = edit(base, (c) => void (c.settings.cardioAvail = [2, 4])),
      apart = merge(base, lift, cardioDays);
    expect(apart.cfg.settings.liftAvail).toEqual([1, 3, 5]);
    expect(apart.cfg.settings.cardioAvail).toEqual([2, 4]);
    expect(apart.clashes).toEqual([]);
    // Changed on both phones with the cardio plan: one group, named as the cardio plan.
    const plan3 = edit(
        base,
        (c) =>
          void (c.exercise = { ...(c.exercise as object), cardio: { ...defaultCardio('2026-12-28'), perWeek: 3 } }),
      ),
      r = merge(base, cardioDays, plan3);
    expect(r.clashes.map((c) => c.label)).toEqual(['cardio plan']);
    expect(r.cfg.settings.cardioAvail).toEqual([2, 4]);
    // Changed on both phones with the programme: named as the programme.
    const r2 = merge(base, lift, edit(base, moreSets));
    expect(r2.clashes.map((c) => c.label)).toEqual(['programme']);
  });
  it('a weight accepted only on the other phone is dropped with its programme, so the card can come back', () => {
    const base = edit(
        split(),
        (c) => void (c.coach = { v: 1, dismissed: {}, next: { bench: { w: 40, on: '2026-12-20' } }, lighter: [] }),
      ),
      t = edit(base, (c) => {
        moreSets(c);
        moreSets(c);
        c.coach = {
          v: 1,
          dismissed: { x: 'y' },
          next: { bench: { w: 40, on: '2026-12-20' }, squat: { w: 60, on: TODAY } },
          lighter: [],
        };
      }),
      r = merge(base, edit(base, moreSets), t);
    const coach = r.cfg.coach as { next: Record<string, unknown>; dismissed: Record<string, string> };
    expect(Object.keys(coach.next)).toEqual(['bench']);
    expect(coach.dismissed).toEqual({ x: 'y' });
  });
});

describe('what the person is told about a removal undone or a habit that didn’t fit (review of K, should-fix 4)', () => {
  it('a habit removed here but changed on the other phone is kept, and said', () => {
    const base = plan(),
      a = edit(base, (c) => void (c.habits = c.habits.filter((h) => h.k !== 'h-a'))),
      b = edit(base, (c) => void (c.habits = c.habits.map((h) => (h.k === 'h-a' ? { ...h, label: 'Read more' } : h)))),
      r = merge(base, a, b);
    expect(r.cfg.habits.map((h) => h.label)).toContain('Read more');
    expect(mergeWords(r.clashes, r)).toBe(
      'Combined with changes from your other device. A habit you removed was kept because it was changed on your other device.',
    );
  });
  it('a study plan removed here but changed on the other phone is kept, and said', () => {
    const p2: StudyPlan = {
        id: 'p2',
        name: 'Maths',
        shade: 1,
        target: 'weekly',
        week: 60,
        days: [0, 0, 0, 0, 0, 0, 0],
        exams: [],
      },
      base = edit(plan(), (c) => void (c.settings.studyPlans = [...(c.settings.studyPlans ?? []), p2])),
      a = edit(base, (c) => void (c.settings.studyPlans = c.settings.studyPlans?.filter((p) => p.id !== 'p2'))),
      b = edit(
        base,
        (c) =>
          void (c.settings.studyPlans = c.settings.studyPlans?.map((p) => (p.id === 'p2' ? { ...p, week: 90 } : p))),
      ),
      r = merge(base, a, b);
    expect(r.cfg.settings.studyPlans?.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(mergeWords(r.clashes, r)).toMatch(
      /A study plan you removed was kept because it was changed on your other device\.$/,
    );
  });
  it('a new habit from the other phone that didn’t fit is said', () => {
    const full = (n: number, pre: string) =>
        Array.from({ length: n }, (_, i) => ({ k: `${pre}${i}`, label: `${pre} ${i}` })),
      base = edit(plan(), (c) => void (c.habits = full(48, 'h'))),
      r = merge(
        base,
        edit(base, (c) => void (c.habits = [...c.habits, ...full(2, 'm')])),
        edit(base, (c) => void (c.habits = [...c.habits, ...full(1, 't')])),
      );
    expect(r.cfg.habits).toHaveLength(50);
    expect(r.clashes).toEqual([]);
    expect(mergeWords(r.clashes, r)).toBe(
      "Combined with changes from your other device. A habit from your other device didn't fit: there's room for 50.",
    );
  });
  it('several of each', () => {
    expect(
      mergeWords([], {
        revived: { habits: 2, plans: 0 },
        dropped: { habits: 0, plans: 2 },
        movedHere: 0,
        daysLost: 0,
        timeDays: 0,
      }),
    ).toBe(
      "Combined with changes from your other device. Habits you removed were kept because they were changed on your other device. Study plans from your other device didn't fit: there's room for 6.",
    );
  });
});

describe('lists', () => {
  it('an item added on the other side goes after the one it followed there', () => {
    const k = (x: string) => x;
    expect(byId(['a', 'b', 'c'], ['a', 'b', 'c', 'm'], ['a', 'x', 'b', 'c'], k).list).toEqual([
      'a',
      'x',
      'b',
      'c',
      'm',
    ]);
  });
  it('the order is from the side that reordered', () => {
    const k = (x: string) => x;
    // m followed c here, so it follows c in the other device's order.
    expect(byId(['a', 'b', 'c'], ['a', 'b', 'c', 'm'], ['c', 'b', 'a'], k).list).toEqual(['c', 'm', 'b', 'a']);
  });
  it('over the cap, this phone’s come first, then the other device’s additions; those that don’t fit are reported', () => {
    const k = (x: string) => x;
    expect(byId(['a'], ['a', 'm'], ['a', 't'], k, 2)).toMatchObject({ list: ['a', 'm'], clash: false, dropped: ['t'] });
  });
  it('a set keeps what either side added and drops what either side removed', () => {
    expect(set3([1, 2], [1, 3], [2, 4]).sort()).toEqual([3, 4]);
  });
});

describe('what the person is told', () => {
  it('no clashes', () => {
    expect(mergeWords([])).toBe('Combined with changes from your other device.');
  });
  it('one group, plural and singular', () => {
    expect(mergeWords([{ label: 'targets', plural: true }])).toBe(
      "Combined with changes from your other device. Your targets were changed on both; this phone's were kept.",
    );
    expect(mergeWords([{ label: 'programme', plural: false }])).toBe(
      "Combined with changes from your other device. Your programme was changed on both; this phone's was kept.",
    );
  });
  it('what the other device changed and wasn’t kept, because it goes with a part kept from this phone', () => {
    expect(mergeWords([{ label: 'programme', plural: false, coupled: true }])).toBe(
      "Combined with changes from your other device. Your programme from your other device wasn't kept.",
    );
  });
  it('several groups', () => {
    expect(
      mergeWords([
        { label: 'targets', plural: true },
        { label: 'diet', plural: false },
      ]),
    ).toBe(
      "Combined with changes from your other device. Your targets and diet were changed on both; this phone's were kept.",
    );
    expect(mergeWords(['a', 'b', 'c', 'd'].map((label) => ({ label, plural: true })))).toBe(
      "Combined with changes from your other device. Your a, b and other settings were changed on both; this phone's were kept.",
    );
  });
});

/* ---------- properties ---------- */
interface Op {
  group: string;
  run: (c: Cfg) => void;
}
const ops: fc.Arbitrary<Op> = fc.oneof(
  fc.integer({ min: 1200, max: 3500 }).map((n) => ({ group: 'targets', run: (c: Cfg) => void (c.settings.kcal = n) })),
  fc.integer({ min: 40, max: 200 }).map((n) => ({ group: 'targets', run: (c: Cfg) => void (c.settings.protein = n) })),
  fc.tuple(fc.constantFrom(...ALLERGENS), fc.boolean()).map(([a, on]) => ({
    group: 'allergies',
    run: (c: Cfg) => {
      const l = c.settings.mealPrefs.allergens.filter((x) => x !== a);
      c.settings.mealPrefs.allergens = on ? [...l, a] : l;
    },
  })),
  fc.tuple(fc.constantFrom('Maths', 'Art', 'Physics', 'Music'), fc.boolean()).map(([s, on]) => ({
    group: 'subjects',
    run: (c: Cfg) => {
      const l = c.settings.subjects.filter((x) => x !== s);
      c.settings.subjects = on ? [...l, s] : l;
    },
  })),
  fc.constantFrom<Cfg['settings']['diet']>('any', 'vegan', 'vegetarian', 'pescatarian').map((d) => ({
    group: 'diet',
    run: (c: Cfg) => void (c.settings.diet = d),
  })),
  fc.string({ maxLength: 12 }).map((g) => ({ group: 'goal', run: (c: Cfg) => void (c.settings.goal = g) })),
  fc.boolean().map((on) => ({ group: 'Appearance settings', run: (c: Cfg) => void (c.settings.matchPhone = on) })),
  fc.tuple(fc.constantFrom('h-a', 'h-b', 'h-c', 'h-d'), fc.constantFrom('add', 'remove', 'rename')).map(([k, how]) => ({
    group: 'habits',
    run: (c: Cfg) => {
      if (how === 'remove') c.habits = c.habits.filter((h) => h.k !== k);
      else if (how === 'add' && !c.habits.some((h) => h.k === k)) c.habits = [...c.habits, { k, label: `New ${k}` }];
      else c.habits = c.habits.map((h) => (h.k === k ? { ...h, label: `${h.label}!`.slice(0, 50) } : h));
    },
  })),
  fc.constantFrom('2026-12-07', '2026-12-14', '2026-12-21').map((ws) => ({
    group: 'busy',
    run: (c: Cfg) => void (c.busy = c.busy.includes(ws) ? c.busy.filter((x) => x !== ws) : [...c.busy, ws]),
  })),
  fc.tuple(fc.integer({ min: 0, max: 6 }), fc.constantFrom('20:00', '06:30', '12:15')).map(([w, s]) => ({
    group: `week${w}`,
    run: (c: Cfg) => {
      const l = c.schedule[w] ?? [];
      const i = l.findIndex((b) => b.kind === 'note');
      if (i >= 0) c.schedule[w] = l.map((b, j) => (j === i ? { ...b, s } : b));
    },
  })),
  fc.constantFrom<'kg' | 'st' | 'lb'>('kg', 'st', 'lb').map((w) => ({
    group: 'units',
    run: (c: Cfg) => void (c.settings.units = { w, h: 'cm', d: 'km', m: 'cm' }),
  })),
  fc.integer({ min: 30, max: 600 }).map((week) => ({
    group: 'study',
    run: (c: Cfg) =>
      void (c.settings.studyPlans = (c.settings.studyPlans ?? []).map((p) => ({ ...p, week }) as StudyPlan)),
  })),
);
const apply = (c: Cfg, list: readonly Op[]): Cfg =>
  edit(c, (n) => {
    for (const o of list) o.run(n);
  });
/** Arrays sorted, so two plans can be compared whatever order the lists came in. */
const unordered = (c: Cfg): string =>
  JSON.stringify(JSON.parse(plain(c)), (_, v: unknown) =>
    Array.isArray(v) ? [...v].sort((a, b) => (stable(a) < stable(b) ? -1 : 1)) : v,
  );
const opList = fc.array(ops, { maxLength: 6 });

describe('properties', () => {
  it('identity: unchanged on one side takes the other side whole', () => {
    fc.assert(
      fc.property(opList, (list) => {
        const base = plan(),
          x = apply(base, list);
        expect(plain(merge(base, base, base).cfg)).toBe(plain(base));
        expect(plain(merge(base, x, base).cfg)).toBe(plain(x));
        expect(plain(merge(base, base, x).cfg)).toBe(plain(x));
      }),
      { numRuns: 60 },
    );
  });
  it('changes to different groups all survive, with no clash', () => {
    fc.assert(
      fc.property(opList, opList, (a, b) => {
        const mineGroups = new Set(a.map((o) => o.group)),
          theirs = b.filter((o) => !mineGroups.has(o.group)),
          base = plan(),
          r = merge(base, apply(base, a), apply(base, theirs));
        expect(r.clashes).toEqual([]);
        expect(plain(r.cfg)).toBe(plain(apply(base, [...a, ...theirs])));
      }),
      { numRuns: 120 },
    );
  });
  it('symmetry: with no clash either way, the same plan whichever phone is "this phone"', () => {
    fc.assert(
      fc.property(opList, opList, (a, b) => {
        const base = plan(),
          m = apply(base, a),
          t = apply(base, b),
          r1 = merge(base, m, t),
          r2 = merge(base, t, m);
        fc.pre(!r1.clashes.length && !r2.clashes.length);
        expect(unordered(r1.cfg)).toBe(unordered(r2.cfg));
      }),
      { numRuns: 120 },
    );
  });
  it('an allergen added on either phone is never lost, and none appears from nowhere', () => {
    fc.assert(
      fc.property(opList, opList, opList, (z, a, b) => {
        const base = apply(plan(), z),
          m = apply(base, a),
          t = apply(base, b),
          got = new Set(merge(base, m, t).cfg.settings.mealPrefs.allergens),
          had = new Set<Allergen>(base.settings.mealPrefs.allergens);
        for (const x of [...m.settings.mealPrefs.allergens, ...t.settings.mealPrefs.allergens])
          if (!had.has(x)) expect(got.has(x)).toBe(true);
        for (const x of got)
          expect(m.settings.mealPrefs.allergens.includes(x) || t.settings.mealPrefs.allergens.includes(x)).toBe(true);
      }),
      { numRuns: 120 },
    );
  });
  it('the result is a sound plan, and merging it again changes nothing (idempotent)', () => {
    fc.assert(
      fc.property(opList, opList, (a, b) => {
        const base = plan(),
          m = apply(base, a),
          t = apply(base, b),
          r = merge(base, m, t).cfg;
        expect(plain(cleanCfg(r))).toBe(plain(r));
        expect(plain(merge(base, r, t).cfg)).toBe(plain(r));
      }),
      { numRuns: 120 },
    );
  });
  it('days gone by are judged by the other device’s plan, as they were', () => {
    fc.assert(
      fc.property(opList, opList, (a, b) => {
        const base = plan(),
          t = withHistory(base, apply(base, b), '2026-12-10'),
          r = merge(base, apply(base, a), t).cfg;
        for (const d of ['2026-11-15', '2026-12-09', '2026-12-10', '2026-12-28'])
          expect(stable(versionOn(r, d))).toBe(stable(versionOn(t, d)));
      }),
      { numRuns: 80 },
    );
  });
  it('two devices editing and syncing at random end on the same plan', () => {
    type Phone = { base: Cfg; t: number; local: Cfg; pending: boolean };
    const step = fc.oneof(
      fc.tuple(fc.constantFrom(0, 1), ops).map(([p, op]) => ({ kind: 'edit' as const, p, op })),
      fc.constantFrom(0, 1).map((p) => ({ kind: 'push' as const, p })),
      fc.constantFrom(0, 1).map((p) => ({ kind: 'pull' as const, p })),
    );
    fc.assert(
      fc.property(fc.array(step, { maxLength: 20 }), (steps) => {
        let server = { t: 1, data: plan() };
        const phones: Phone[] = [0, 1].map(() => ({ base: server.data, t: 1, local: server.data, pending: false }));
        const push = (ph: Phone) => {
          if (!ph.pending) return;
          if (ph.t === server.t) {
            server = { t: server.t + 1, data: ph.local };
            Object.assign(ph, { base: ph.local, t: server.t, pending: false });
          } else
            Object.assign(ph, { local: merge(ph.base, ph.local, server.data).cfg, base: server.data, t: server.t });
        };
        const pull = (ph: Phone) => {
          if (ph.t === server.t) return;
          if (!ph.pending) Object.assign(ph, { local: server.data, base: server.data, t: server.t });
          else Object.assign(ph, { local: merge(ph.base, ph.local, server.data).cfg, base: server.data, t: server.t });
        };
        for (const s of steps) {
          const ph = phones[s.p] as Phone;
          if (s.kind === 'edit') Object.assign(ph, { local: apply(ph.local, [s.op]), pending: true });
          else if (s.kind === 'push') push(ph);
          else pull(ph);
        }
        for (let i = 0; i < 6; i++)
          for (const ph of phones) {
            push(ph);
            pull(ph);
          }
        for (const ph of phones) {
          expect(ph.pending).toBe(false);
          expect(plain(ph.local)).toBe(plain(server.data));
        }
      }),
      { numRuns: 80 },
    );
  });
  it('junk from anywhere never throws, and gives a sound plan', () => {
    fc.assert(
      fc.property(fc.anything(), fc.anything(), fc.anything(), (b, m, t) => {
        const r = mergePlan3(b, m, t, TODAY);
        expect(r.cfg.v).toBe(4);
      }),
      { numRuns: 200 },
    );
  });
});

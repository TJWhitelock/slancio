// L4-L6 integration: the three logic parts working together on one plan. The coach reads L4's easier weeks and L5's
// exams of every study plan as each day had them; L6's protein guide counts L4's cardio plan; the Planner's hidden meal
// windows come from L6's moved meal blocks while L4's split and L5's study blocks stay; eating and classes follow
// training's dates while study follows the exam of any plan. Made-up plans and days only.
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveExam } from '../src/app/lib/changes/study.ts';
import { setFollow } from '../src/app/lib/changes/exercise.ts';
import { followExam, setTrainingWeeks } from '../src/app/lib/changes/goals.ts';
import { coachCards, goals } from '../src/app/lib/coaching.ts';
import { examOn } from '../src/app/lib/dated.ts';
import { proteinGuide } from '../src/app/lib/diet.ts';
import { cfg } from '../src/app/lib/docs.ts';
import { cardioPlannedOn } from '../src/app/lib/exercise.ts';
import { mealClash, migrateMealBlocks, windowsFor } from '../src/app/lib/mealtimes.ts';
import { defaultCardio } from '../src/shared/model/cardio.ts';
import { addD } from '../src/shared/model/dates.ts';
import { chooseSplit, saveCardio } from '../src/shared/model/exerciseplan.ts';
import { areaLabel, followLabel } from '../src/shared/model/goals.ts';
import { templateOn, versionOn, withHistory } from '../src/shared/model/history.ts';
import { type StudyPlan, withStudyPlans } from '../src/shared/model/studyplans.ts';
import type { Cfg, Day, SetLog } from '../src/shared/model/types.ts';
import { cleanCfg } from '../src/shared/model/validate.ts';
import { MON, useDocs as setDocs } from './fixtures.ts';
import { _setDocsForTest, allDocs } from '../src/app/lib/docs.ts';

const D = (n: number): string => addD(MON, n);
const sets = (w: number, ...reps: number[]): SetLog[] => reps.map((r) => ({ w, r }));
const ok = (r: { ok: boolean; cfg?: Cfg }): Cfg => {
  if (!r.ok || !r.cfg) throw new Error('change refused');
  return r.cfg;
};
const plans = (p1Exam: string, spExam: string): StudyPlan[] => [
  {
    id: 'p1',
    name: 'Practice Exam',
    shade: 0,
    target: 'weekly',
    week: 300,
    days: [0, 0, 0, 0, 0, 0, 0],
    exams: [{ id: 'a', name: 'Part A', date: p1Exam }],
  },
  {
    id: 'sp',
    name: 'Spanish',
    shade: 1,
    target: 'daily',
    week: 0,
    days: [0, 20, 20, 20, 20, 20, 0],
    exams: [{ id: 'b', name: '', date: spExam }],
  },
];
/** Puts a plan in place as the app's plan (the days stay). */
function putPlanDoc(c: Cfg): void {
  allDocs().cfg = { t: 1, data: c };
}

describe('the coach: L4’s easier weeks and L5’s exams of every plan, on a plan with L6’s diet', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  /** Squats twice a week for 16 weeks, a little heavier each week. */
  const days = (): Record<string, Day> => {
    const out: Record<string, Day> = {};
    for (let w = 0; w < 16; w++)
      for (const k of [0, 3])
        out[D(w * 7 + k)] = { gym: { choice: 'a', done: true, sets: { squat: sets(60 + w * 2.5, 8, 8, 8) } } };
    return out;
  };
  /** Two study plans from the start, Spanish's exam on D(59) (a Thursday) eased for; the plans changed on D(70), when
   *  the old single exam became Part A's (D(200)). A Vegan diet. */
  function plan(): Cfg {
    setDocs(days(), (c) => {
      c.settings.track.train = true;
      c.settings.taper = true;
      c.settings.diet = 'vegan';
      // Goals stored, all ongoing: no lighter weeks of the old plan's own.
      c.goals = { v: 1, training: { kind: 'ongoing' }, study: { kind: 'ongoing' }, eating: { kind: 'ongoing' } };
    });
    let c = cleanCfg(cfg());
    c = withHistory(c, { ...c, settings: withStudyPlans(c.settings, plans(D(200), D(59)), MON) }, MON);
    c = withHistory(c, { ...c, settings: withStudyPlans(c.settings, plans(D(200), D(59)).slice(0, 1), D(70)) }, D(70));
    expect(c.settings.exam).toBe(D(200));
    return c;
  }
  it('Spanish’s exam fortnight (a plan since removed) counts as a lighter week; the split’s easier week does the job', () => {
    putPlanDoc(plan());
    // The taper week before Spanish's exam (D(49)) restarted the count: five weeks by D(98), six by D(105).
    vi.setSystemTime(new Date(`${D(98)}T12:00:00`));
    expect(examOn(D(55)).exam).toBe(D(59));
    expect(coachCards(D(98)).filter((c) => c.kind === 'lighter')).toEqual([]);
    vi.setSystemTime(new Date(`${D(105)}T12:00:00`));
    expect(coachCards(D(105)).filter((c) => c.kind === 'lighter')).toHaveLength(1);
    // A split chosen on D(91) with an easier week every 4th week (D(112)): next week is it, so the coach says nothing.
    putPlanDoc(ok(chooseSplit(plan(), { id: 'fb3', cadence: 3 }, D(91))));
    expect(coachCards(D(105)).filter((c) => c.kind === 'lighter')).toEqual([]);
    expect(cfg().settings.diet).toBe('vegan');
  });
});

describe('L6’s protein guide counts L4’s cardio plan', () => {
  it('cardio only: 1.4 g/kg from the cardio plan; with workouts, 1.6', () => {
    setDocs();
    let c = cleanCfg(cfg());
    // Training tracked with no lifts a week: no plan to go on yet.
    c.settings.track.train = true;
    c.settings.lifts = 0;
    expect(proteinGuide(c, 70)).toBeNull();
    c = ok(saveCardio(c, defaultCardio(MON), MON));
    expect(proteinGuide(c, 70)?.perKg).toBe(1.4);
    c = ok(chooseSplit(c, { id: 'fb3' }, MON));
    expect(proteinGuide(c, 70)?.perKg).toBe(1.6);
  });
});

describe('the Planner’s hidden meal windows: L6’s moved meal blocks beside L4’s split and L5’s study blocks', () => {
  it('lunch moves out of the week from today; study and gym blocks stay; a hard session straight after lunch clashes', () => {
    setDocs({}, (c) => {
      c.schedule[2] = [
        { id: 'wk', s: '06:30', e: '', label: 'Wake up', kind: 'routine' },
        { id: 'l', s: '12:30', e: '13:15', label: 'Lunch', kind: 'routine' },
        { id: 'sl', s: '12:30', e: '13:00', label: 'Lunch', kind: 'study', p: 'sp' },
        { id: 'g', s: '17:00', e: '18:00', label: 'Gym session', kind: 'gym' },
        { id: 'st', s: '19:00', e: '20:00', label: 'Study', kind: 'study', p: 'sp' },
      ];
    });
    let c = cleanCfg(cfg());
    c = withHistory(c, { ...c, settings: withStudyPlans(c.settings, plans(D(200), D(59)), MON) }, MON);
    c = ok(chooseSplit(c, { id: 'fb3' }, MON));
    c = ok(saveCardio(c, { ...defaultCardio(MON), perWeek: 5 }, MON));
    putPlanDoc(c);
    // D(15) and D(8) are Tuesdays.
    const tue = D(15),
      r = migrateMealBlocks(cfg(), tue);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const after = r.cfg;
    putPlanDoc(after);
    // Only the routine Lunch went: the study block called Lunch, the gym and study blocks (with their plan) stay.
    expect(templateOn(after, tue).map((b) => b.id)).toEqual(['wk', 'sl', 'g', 'st']);
    expect(templateOn(after, D(8)).map((b) => b.id)).toEqual(['wk', 'l', 'sl', 'g', 'st']);
    expect(after.schedule[2]?.find((b) => b.id === 'st')?.p).toBe('sp');
    // Nothing else changed: the split, the cardio plan and the study plans are as they were, on every day.
    for (const d of [D(0), D(8), D(15), D(30)]) {
      expect(versionOn(after, d).exercise).toEqual(versionOn(c, d).exercise);
      expect(versionOn(after, d).settings.studyPlans).toEqual(versionOn(c, d).settings.studyPlans);
    }
    // The windows: breakfast from waking, lunch from the moved block's time.
    const w = windowsFor(after, templateOn(after, tue));
    expect(w.breakfast.s).toBe('06:30');
    expect(w.lunch).toEqual({ s: '12:30', e: '13:30' });
    // The week's hard cardio sessions: straight after lunch clashes (hard: an hour's gap), an easy one doesn't.
    const week = [0, 1, 2, 3, 4, 5, 6].flatMap((k) => cardioPlannedOn(addD(tue, k - 2)));
    expect(week.some((s) => s.hard)).toBe(true);
    expect(mealClash('14:00', '14:45', w, 60)).toBe('lunch');
    expect(mealClash('14:00', '14:45', w, 0)).toBeNull();
  });
});

describe('eating and classes follow training’s dates; study follows the exam of any plan', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${MON}T12:00:00`));
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it('a 12-week block, eating following it, two plans: each label from its own dates, past days unchanged', () => {
    setDocs({}, (c) => {
      c.goals = { v: 1, training: { kind: 'ongoing' }, study: { kind: 'ongoing' }, eating: { kind: 'ongoing' } };
    });
    const c = cleanCfg(cfg());
    putPlanDoc(withHistory(c, { ...c, settings: withStudyPlans(c.settings, plans(D(200), D(40)), MON) }, MON));
    expect(setTrainingWeeks(12, MON).ok).toBe(true);
    expect(setFollow('eating', true, MON).ok).toBe(true);
    followExam(MON);
    // Spanish's exam (D(40), a Saturday) is the next one: study is dated to it; eating and classes read training's weeks.
    expect(areaLabel(goals(MON), 'study', D(10))).toBe('30 days to your exam');
    expect(followLabel(goals(MON), 'eating', D(10))).toBe('Week 2 of 12');
    expect(followLabel(goals(MON), 'classes', D(10))).toBe('Week 2 of 12');
    // Spanish's exam moved later on D(14): study follows it from then; eating and classes don't move.
    vi.setSystemTime(new Date(`${D(14)}T12:00:00`));
    expect(saveExam('sp', '', D(47), 'b', D(14)).ok).toBe(true);
    followExam(D(14));
    expect(areaLabel(goals(D(14)), 'study', D(20))).toBe('27 days to your exam');
    expect(areaLabel(goals(D(14)), 'study', D(10))).toBe('30 days to your exam');
    expect(followLabel(goals(D(14)), 'eating', D(20))).toBe('Week 3 of 12');
    // Eating stops following from D(14): days before keep the block's weeks.
    expect(setFollow('eating', false, D(14)).ok).toBe(true);
    expect(followLabel(goals(D(14)), 'eating', D(20))).toBeNull();
    expect(followLabel(goals(D(14)), 'eating', D(10))).toBe('Week 2 of 12');
    expect(cfg().settings.studyPlans?.find((p) => p.id === 'sp')?.exams[0]?.date).toBe(D(47));
  });
});

// Phase L5 (screens), deliberately changed: with several plans the top line counts them and the week ("2 plans · …"), as
// the design has it; each plan's card under it counts down to its own exams (test/studyui-L5.test.ts).
describe('Study’s top line counts the study plans (L1 TODO(L5), then L5 screens)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${D(10)}T12:00:00`));
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it('the plans and the week, with no exam and no dated study goal, before and after each exam', async () => {
    const { contextLine } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../src/app/components/TopBar.tsx', import.meta.url))
    )) as { contextLine: (tab: string, t?: string) => string };
    setDocs({}, (c) => {
      c.goals = { v: 1, training: { kind: 'ongoing' }, study: { kind: 'ongoing' }, eating: { kind: 'ongoing' } };
    });
    const c = cleanCfg(cfg());
    putPlanDoc(withHistory(c, { ...c, settings: withStudyPlans(c.settings, plans(D(200), D(40)), MON) }, MON));
    for (const d of [D(10), D(40), D(41)]) expect(contextLine('study', d), d).toMatch(/^2 plans · .+ this week$/);
  });
});

// Keep the module's docs clean for whatever runs next in this worker.
afterEach(() => {
  _setDocsForTest({});
});

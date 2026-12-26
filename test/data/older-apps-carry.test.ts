// L4-L6 integration: one protection against older apps for all three parts (carry.ts). Every save says which format it
// was written in (`fmt`); what a lower format can't know (the exercise plan from 4, study plans from 5, the diet type,
// meal times and meal tick times from 6, cardio logs from 4) is carried forward from the stored copy, its past
// included; a save at this version's format is taken as it is, removals included. Made-up plans and days only; test
// addresses at example.com.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  carryForward,
  carrySave,
  FMT,
  needsStored,
  saveFmt,
  settleStudy,
  unknownTo,
  FMT_WORKOUT,
  FMT_STUDY2,
  FMT_LEAVE,
  FMT_PLANBY,
} from '../../src/shared/model/carry.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { chooseSplit, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { type History, MAX_HISTORY_BYTES, versionOn, withHistory } from '../../src/shared/model/history.ts';
import { type StudyPlan, studyMirrors, withStudyPlans } from '../../src/shared/model/studyplans.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { call, setUpServerTests, token } from '../harness.ts';
import { localNow } from '../../src/worker/push.ts';
import { _setDocsForTest } from '../../src/app/lib/docs.ts';
import { blockStudied, studyByPlan } from '../../src/app/lib/studyplans.ts';

const PLANS: StudyPlan[] = [
  {
    id: 'p1',
    name: 'Practice Exam',
    shade: 0,
    target: 'weekly',
    week: 300,
    days: [0, 0, 0, 0, 0, 0, 0],
    exams: [{ id: 'a', name: 'Part A', date: '2026-11-27' }],
  },
  {
    id: 'sp',
    name: 'Spanish',
    shade: 1,
    target: 'daily',
    week: 0,
    days: [0, 20, 20, 20, 20, 20, 0],
    exams: [{ id: 'b', name: '', date: '2027-01-15' }],
  },
];
const ok = (r: { ok: boolean; cfg?: Cfg }): Cfg => {
  if (!r.ok || !r.cfg) throw new Error('change refused');
  return r.cfg;
};
const change = (c: Cfg, on: string, edit: (n: Cfg) => void): Cfg => {
  const n = structuredClone(c);
  edit(n);
  return withHistory(c, n, on);
};
/** The account's plan as the current app made it: a split and cardio (L4), two study plans (L5), a diet type and
 *  meal reminders (L6), each changed more than once, on different days. */
function account(): Cfg {
  let c = cleanCfg(defaultCfg());
  c.settings.start = '2026-10-05';
  c.settings.exam = '2026-11-27';
  c.settings.examName = 'Practice Exam';
  c.settings.lifts = 3;
  // A dated target the production app knows too: 3 lift days a week, 4 from 26 Oct (then the split's 3 from 2 Nov).
  c = change(c, '2026-10-26', (n) => {
    n.settings.lifts = 4;
  });
  c = ok(chooseSplit(c, { id: 'ppl3' }, '2026-11-02'));
  c = ok(saveCardio(c, defaultCardio('2026-11-09'), '2026-11-09'));
  c = change(c, '2026-11-16', (n) => {
    n.settings = withStudyPlans(n.settings, structuredClone(PLANS), '2026-11-16');
  });
  c = change(c, '2026-11-20', (n) => {
    n.settings.diet = 'pescatarian';
  });
  c = change(c, '2026-11-25', (n) => {
    n.settings.diet = 'any';
  });
  c = change(c, '2026-11-30', (n) => {
    n.settings = withStudyPlans(
      n.settings,
      (n.settings.studyPlans ?? []).map((p) => (p.id === 'sp' ? { ...p, days: [0, 30, 30, 30, 30, 30, 0] } : p)),
      '2026-11-30',
    );
  });
  c = ok(saveCardio(c, { ...defaultCardio('2026-12-01'), perWeek: 4 }, '2026-12-01'));
  c.settings.mealTimes = { v: 1, remind: { lunch: '12:30' }, rough: {} };
  // What the redesign's earlier phases keep beside the plan (int r1 #1): goals, the coach's store, the trainer's
  // answers and rewards.
  c.goals = { v: 1, training: { kind: 'ongoing' }, study: { kind: 'ongoing' }, eating: { kind: 'ongoing' } };
  c.coach = { v: 1, dismissed: { lighter: 'x' }, next: {}, lighter: ['2026-11-23'] };
  c.trainer = { days: 3, length: 45, level: 'some', aim: 'general', place: 'gym', avoid: ['lunges'] };
  c.rewards = { advent: { v: 1, year: 2026, doors: [3] } };
  return cleanCfg(c);
}
/** The account's plan with a ledger: days up to 19 Oct compacted, each frozen with what it read. */
function withLedger(c: Cfg): Cfg {
  const h = (c as DatedCfg).history as History;
  return cleanCfg({
    ...c,
    history: {
      ...h,
      ledger: {
        from: '2026-10-05',
        until: '2026-10-19',
        days: { '2026-10-06': [1, 2, 0, 1, 0, 4, 0, 2, 1, 1, 60, 0] },
        targets: { '2026-10-05': [100, 2000, 0, 0, 0, 31, 150, 1] },
        weeks: { '2026-10-05': [3, 1, 5, 150, 100, 31, 0, 5] },
        ex: { cardio: { '2026-10-07': [{ id: 's3', act: 'run', type: 'easy', mins: 30 }] }, easier: [], split: {} },
        examRefs: { '2026-10-05': ['p1', 'a', 'Part A', 'Practice Exam'] },
      },
    },
  });
}
/** The plan as the production app (0f26c2c, no format) sends it: none of the redesign, so no history, ledger, goals,
 *  coach's store, trainer's answers, rewards, exercise plan, study plans, diet type, meal times or idea preferences;
 *  the festive look read as the default; a meal option's allergens, an exercise's own rest and a study block's plan
 *  gone. */
function production(c: Cfg): Cfg {
  const o = olderAt(c, 0) as DatedCfg & Record<string, unknown>,
    st = o.settings as unknown as Record<string, unknown>;
  for (const k of ['history', 'goals', 'coach', 'trainer', 'rewards']) delete o[k];
  delete st.pom;
  delete (st.mealPrefs as Record<string, unknown>).ideas;
  if (st.look === 'festive' || st.look === 'festiveDark') st.look = 'berry';
  for (const list of Object.values(o.meals))
    for (const m of list)
      for (const k of ['allergens', 'none', 'has']) delete (m as unknown as Record<string, unknown>)[k];
  for (const w of Object.values(o.workouts)) for (const e of w.items) delete e.rest;
  for (const list of Object.values(o.schedule)) for (const b of list) delete b.p;
  return o;
}
const OWNED_SINCE: Record<string, number> = { exercise: 4, studyPlans: 5, diet: 6, mealTimes: 6 };
/** The plan as an app of format `fmt` sends it: what it can't know is gone (its own cleaning dropped it), from the
 *  plan, every change's "before" and the ledger. */
function olderAt(c: Cfg, fmt: number): Cfg {
  const o = structuredClone(c) as DatedCfg & Record<string, unknown>,
    st = o.settings as unknown as Record<string, unknown>;
  for (const [k, since] of Object.entries(OWNED_SINCE)) {
    if (fmt >= since) continue;
    if (k === 'exercise') delete o.exercise;
    else delete st[k];
    for (const ch of o.history?.changes ?? []) {
      if (k === 'exercise') delete ch.before.exercise;
      else delete (ch.before.settings as Record<string, unknown> | undefined)?.[k];
    }
  }
  if (o.history) o.history.changes = o.history.changes.filter((ch) => JSON.stringify(ch.before) !== '{"settings":{}}');
  return o;
}
/** A plan with its history, as the tests read it. */
type DatedCfg = Cfg & { history?: History };
/** The account's plan with a study block on Wednesdays (6 Jan) for the first plan by default: so a tick or extra
 *  without its own plan counts for Practice Exam, not Spanish. */
function withStudyPlansFrom(c: Cfg): Cfg {
  const out = structuredClone(c);
  out.schedule[3] = [{ id: 'st', s: '18:00', e: '20:00', label: 'Study', kind: 'study' }];
  return cleanCfg(out);
}
/** Every day from the plan's start to a fortnight from now. */
const DAYS = Array.from({ length: 80 }, (_, i) => addD('2026-10-01', i));
/** The dated parts an app of this format can't know, as each day read them. */
const pastOf = (c: Cfg, fmt: number) =>
  DAYS.map((d) => {
    const v = versionOn(c, d);
    return {
      d,
      ...(fmt < 4 ? { exercise: v.exercise ?? null } : {}),
      ...(fmt < 5 ? { plans: v.settings.studyPlans ?? null } : {}),
      ...(fmt < 6 ? { diet: v.settings.diet } : {}),
    };
  });

describe('format numbers (carry.ts)', () => {
  it('reads `fmt`, L5’s `plans: 1` as 5, and anything else as an older app’s (0)', () => {
    // Phase L2 added format 7 (the name and the set-up state); Phase L3 format 8 (work hours and real times); the first
    // run's follow-ups format 9 (the set-up dated).
    expect(saveFmt({ fmt: FMT })).toBe(FMT_PLANBY);
    expect(saveFmt({ fmt: 11 })).toBe(11);
    expect(saveFmt({ fmt: 10 })).toBe(10);
    expect(saveFmt({ fmt: 9 })).toBe(9);
    expect(saveFmt({ fmt: 4 })).toBe(4);
    expect(saveFmt({ fmt: 7 })).toBe(7);
    expect(saveFmt({ fmt: 8 })).toBe(8);
    expect(saveFmt({ plans: 1 })).toBe(5);
    expect(saveFmt({ fmt: 6, plans: 1 })).toBe(6);
    for (const junk of ['6', 6.5, -1, 0, null, {}, [], true, 1e9, Number.NaN])
      expect(saveFmt({ fmt: junk }), String(junk)).toBe(0);
    expect(saveFmt({ plans: '1' })).toBe(0);
    expect(saveFmt({ plans: 2 })).toBe(0);
    expect(saveFmt(null)).toBe(0);
    expect(saveFmt('fmt')).toBe(0);
  });
  it('what each format can’t know, per document', () => {
    // No format (the production app): everything since, the history included (int r1 #1).
    expect(unknownTo('cfg', 0)).toEqual([
      'goals',
      'coach',
      'trainer',
      'rewards',
      'ideas',
      'exercise',
      'studyPlans',
      'pom',
      'diet',
      'mealTimes',
      'name',
      'setup',
      'work',
      'lastName',
      'tint',
      'sex',
      'festive',
      'units',
      'calc',
      'born',
      'hideNumbers',
      'pausedPlans',
      'studyMonth',
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'history',
      'look',
      'meal.allergens',
      'meal.has',
      'exercise.rest',
      'block.p',
      'setup.food',
      'setup.past',
      'setup.flow',
      'habit.when',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    expect(unknownTo('cfg', 4)).toEqual([
      'studyPlans',
      'pom',
      'diet',
      'mealTimes',
      'name',
      'setup',
      'work',
      'lastName',
      'tint',
      'sex',
      'festive',
      'units',
      'calc',
      'born',
      'hideNumbers',
      'pausedPlans',
      'studyMonth',
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'meal.has',
      'block.p',
      'setup.food',
      'setup.past',
      'setup.flow',
      'habit.when',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    expect(unknownTo('cfg', 5)).toEqual([
      'diet',
      'mealTimes',
      'name',
      'setup',
      'work',
      'lastName',
      'tint',
      'sex',
      'festive',
      'units',
      'calc',
      'born',
      'hideNumbers',
      'pausedPlans',
      'studyMonth',
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'meal.has',
      'setup.food',
      'setup.past',
      'setup.flow',
      'habit.when',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // Phase L2: a save from the L4–L6 build can't know the name or the set-up state.
    expect(unknownTo('cfg', 6)).toEqual([
      'name',
      'setup',
      'work',
      'lastName',
      'tint',
      'sex',
      'festive',
      'units',
      'calc',
      'born',
      'hideNumbers',
      'pausedPlans',
      'studyMonth',
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'setup.food',
      'setup.past',
      'setup.flow',
      'habit.when',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // Phase L3: one from the L2 build can't know the work hours, or set-up's food (screens r1 S2).
    expect(unknownTo('cfg', 7)).toEqual([
      'work',
      'lastName',
      'tint',
      'sex',
      'festive',
      'units',
      'calc',
      'born',
      'hideNumbers',
      'pausedPlans',
      'studyMonth',
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'setup.food',
      'setup.past',
      'setup.flow',
      'habit.when',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // The first run's follow-ups: one from the L3 build doesn't date the set-up.
    expect(unknownTo('cfg', 8)).toEqual([
      'lastName',
      'tint',
      'sex',
      'festive',
      'units',
      'calc',
      'born',
      'hideNumbers',
      'pausedPlans',
      'studyMonth',
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'setup.past',
      'setup.flow',
      'habit.when',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // The last name (15 Dec): its own format, as a format 9 build may be on staging.
    expect(unknownTo('cfg', 9)).toEqual([
      'lastName',
      'tint',
      'sex',
      'festive',
      'units',
      'calc',
      'born',
      'hideNumbers',
      'pausedPlans',
      'studyMonth',
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'setup.flow',
      'habit.when',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // Format 11: your own colour (15 Dec).
    expect(unknownTo('cfg', 10)).toEqual([
      'tint',
      'sex',
      'festive',
      'units',
      'calc',
      'born',
      'hideNumbers',
      'pausedPlans',
      'studyMonth',
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'setup.flow',
      'habit.when',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // Format 12: sex, from About you (15 Dec).
    expect(unknownTo('cfg', 11)).toEqual([
      'sex',
      'festive',
      'units',
      'calc',
      'born',
      'hideNumbers',
      'pausedPlans',
      'studyMonth',
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'setup.flow',
      'habit.when',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    expect(unknownTo('cfg', 12)).toEqual([
      'festive',
      'units',
      'calc',
      'born',
      'hideNumbers',
      'pausedPlans',
      'studyMonth',
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'setup.flow',
      'habit.when',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    expect(unknownTo('cfg', 13)).toEqual([
      'units',
      'calc',
      'born',
      'hideNumbers',
      'pausedPlans',
      'studyMonth',
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'setup.flow',
      'habit.when',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    expect(unknownTo('cfg', 14)).toEqual([
      'units',
      'calc',
      'born',
      'hideNumbers',
      'pausedPlans',
      'studyMonth',
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'habit.when',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // Format 16: Settings → Units (16 Dec).
    expect(unknownTo('cfg', 15)).toEqual([
      'units',
      'calc',
      'born',
      'hideNumbers',
      'pausedPlans',
      'studyMonth',
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // Format 17: the calorie calculator's kept answers (17 Dec).
    expect(unknownTo('cfg', 16)).toEqual([
      'calc',
      'born',
      'hideNumbers',
      'pausedPlans',
      'studyMonth',
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // Format 18: the month and year of birth (17 Dec).
    expect(unknownTo('cfg', 17)).toEqual([
      'born',
      'hideNumbers',
      'pausedPlans',
      'studyMonth',
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // Format 19: Hide numbers (17 Dec).
    expect(unknownTo('cfg', 18)).toEqual([
      'hideNumbers',
      'pausedPlans',
      'studyMonth',
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // Format 20: paused study plans (17 Dec).
    expect(unknownTo('cfg', 19)).toEqual([
      'pausedPlans',
      'studyMonth',
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    expect(unknownTo('cfg', 20)).toEqual([
      'studyMonth',
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    expect(unknownTo('cfg', 21)).toEqual([
      'macroBy',
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // Format 22: tracking macros meal by meal (18 Dec).
    expect(unknownTo('cfg', 22)).toEqual([
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // Format 23: the "Your health" answers (20 Dec).
    expect(unknownTo('cfg', 23)).toEqual([
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // Format 24: the sport of "Help with a sport" (21 Dec).
    expect(unknownTo('cfg', 24)).toEqual([
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // Format 25: the physio list (21 Dec).
    expect(unknownTo('cfg', 25)).toEqual([
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // Format 26: Meal preferences for recipes (21 Dec; 25 is the physio list's, on main); 27 the stretch step's size
    // and tick answer (yoga batch C).
    expect(unknownTo('cfg', 26)).toEqual([
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // Format 28: race plans 6a's goal parts (gym days, lined-up easier weeks, leg exercises for after the race,
    // lighter weeks).
    expect(unknownTo('cfg', 27)).toEqual([
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // Format 29: race plans 6b (walk breaks, a recent time, the marathon's long run, steps, ride and swim goals).
    expect(unknownTo('cfg', 28)).toEqual([
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    expect(unknownTo('cfg', 29)).toEqual([
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // Format 31: eating times (22 Dec), dated.
    expect(unknownTo('cfg', 30)).toEqual([
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    expect(unknownTo('cfg', 31)).toEqual([
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    // Format 35: the "Also leave out" ticks (23 Dec), not dated.
    expect(unknownTo('cfg', FMT_STUDY2)).toEqual(['foodLeaveOut', 'setup.plan']);
    // Format 36: Plan by, the study time, Days and times' marker and the split picked (26 Dec).
    expect(unknownTo('cfg', FMT_LEAVE)).toEqual(['setup.plan']);
    expect(unknownTo('cfg', FMT_PLANBY)).toEqual([]);
    expect(unknownTo('m-2026-12', 0)).toEqual([
      'skip.plan',
      'set.t',
      'cardio',
      'tick',
      'extra.p',
      'run',
      'gym.time',
      'cardio.at',
      'day.at',
      'gym.homeKit',
      'gym.swap',
      'px',
      'gym.swap.sport',
      'meals.more',
      'cardio.work',
      'gym.lite',
      'gym.eff',
      'study.more',
      'at',
      'nokcal',
    ]);
    expect(unknownTo('m-2026-12', 4)).toEqual([
      'tick',
      'extra.p',
      'run',
      'gym.time',
      'cardio.at',
      'day.at',
      'gym.homeKit',
      'gym.swap',
      'px',
      'gym.swap.sport',
      'meals.more',
      'cardio.work',
      'gym.lite',
      'gym.eff',
      'study.more',
      'at',
      'nokcal',
    ]);
    // Phase L3: a workout's real times, a cardio session's time and one day's times are format 8's.
    expect(unknownTo('m-2026-12', 6)).toEqual([
      'gym.time',
      'cardio.at',
      'day.at',
      'gym.homeKit',
      'gym.swap',
      'px',
      'gym.swap.sport',
      'meals.more',
      'cardio.work',
      'gym.lite',
      'gym.eff',
      'study.more',
    ]);
    expect(unknownTo('m-2026-12', 8)).toEqual([
      'gym.homeKit',
      'gym.swap',
      'px',
      'gym.swap.sport',
      'meals.more',
      'cardio.work',
      'gym.lite',
      'gym.eff',
      'study.more',
    ]);
    // Format 24: the home kit on a day (21 Dec).
    expect(unknownTo('m-2026-12', 24)).toEqual([
      'px',
      'gym.swap.sport',
      'meals.more',
      'cardio.work',
      'gym.lite',
      'gym.eff',
      'study.more',
    ]);
    // Format 30: a day's swap to one of Team and Racket sport's exercises (22 Dec).
    expect(unknownTo('m-2026-12', 29)).toEqual([
      'gym.swap.sport',
      'meals.more',
      'cardio.work',
      'gym.lite',
      'gym.eff',
      'study.more',
    ]);
    // Format 31: the morning and evening snacks on a day (eating times, 22 Dec).
    expect(unknownTo('m-2026-12', 30)).toEqual(['meals.more', 'cardio.work', 'gym.lite', 'gym.eff', 'study.more']);
    expect(unknownTo('m-2026-12', 31)).toEqual(['cardio.work', 'gym.lite', 'gym.eff', 'study.more']);
    expect(unknownTo('body', 0)).toEqual([]);
    // Phase L3: a format 7 save can't know the work hours, so the Worker reads the stored copy for it.
    expect(needsStored('cfg', 7)).toBe(true);
    // The follow-ups: nor does a format 8 save date the set-up; a plan saved now needs nothing stored.
    expect(needsStored('cfg', 8)).toBe(true);
    // Nor a format 9 save the last name (15 Dec); a plan saved now needs nothing stored.
    expect(needsStored('cfg', 9)).toBe(true);
    // Nor a format 10 save your own colour (15 Dec).
    expect(needsStored('cfg', 10)).toBe(true);
    // Nor a format 11 save sex (15 Dec).
    expect(needsStored('cfg', 11)).toBe(true);
    // Nor a format 14 save when a habit is due (16 Dec).
    expect(needsStored('cfg', 14)).toBe(true);
    // Nor a format 15 save the units (16 Dec).
    expect(needsStored('cfg', 15)).toBe(true);
    // Nor a format 16 save the calculator's kept answers (17 Dec).
    expect(needsStored('cfg', 16)).toBe(true);
    // Nor a format 17 save the month and year of birth (17 Dec).
    expect(needsStored('cfg', 17)).toBe(true);
    // Nor a format 18 save Hide numbers (17 Dec).
    expect(needsStored('cfg', 18)).toBe(true);
    // Nor a format 19 save paused study plans (17 Dec).
    expect(needsStored('cfg', 19)).toBe(true);
    // Nor a format 20 save monthly study targets (18 Dec).
    expect(needsStored('cfg', 20)).toBe(true);
    expect(needsStored('cfg', 21)).toBe(true);
    expect(needsStored('cfg', 22)).toBe(true);
    expect(needsStored('cfg', 23)).toBe(true);
    expect(needsStored('cfg', 24)).toBe(true);
    // Nor a format 25 save the Meal preferences switches (21 Dec), nor a format 26 save the stretch step's size and
    // tick answer (yoga batch C, 21 Dec: format 27).
    expect(needsStored('cfg', 25)).toBe(true);
    expect(needsStored('cfg', 26)).toBe(true);
    // Nor a format 27 save a goal plan's gym days, lined-up weeks, leg exercises for after the race or lighter weeks
    // (race plans 6a: format 28).
    expect(needsStored('cfg', 27)).toBe(true);
    expect(needsStored('cfg', 28)).toBe(true);
    // (race plans 6b: format 29; Team and Racket sport's Your own: format 30).
    expect(needsStored('cfg', 29)).toBe(true);
    // Nor a format 30 save the eating times (22 Dec: format 31).
    expect(needsStored('cfg', 30)).toBe(true);
    // Nor a format 31 save the row goal, saved routes and a ride to work (23 Dec: format 32).
    expect(needsStored('cfg', 31)).toBe(true);
    // Nor a format 32 save the workout extras (23 Dec: format 33).
    expect(needsStored('cfg', 32)).toBe(true);
    expect(needsStored('cfg', FMT_WORKOUT)).toBe(true);
    // Nor a format 34 save the "Also leave out" ticks (23 Dec: format 35).
    expect(needsStored('cfg', FMT_STUDY2)).toBe(true);
    // Nor a format 35 save Plan by, the study time, Days and times' marker and the split picked (26 Dec: format 36).
    expect(needsStored('cfg', FMT_LEAVE)).toBe(true);
    expect(needsStored('cfg', FMT_PLANBY)).toBe(false);
    expect(needsStored('m-2026-12', 30)).toBe(true);
    expect(needsStored('m-2026-12', 31)).toBe(true);
    expect(needsStored('m-2026-12', 32)).toBe(true);
    expect(needsStored('m-2026-12', FMT_WORKOUT)).toBe(true);
    expect(needsStored('m-2026-12', FMT_STUDY2)).toBe(false);
    expect(needsStored('m-2026-12', FMT_LEAVE)).toBe(false);
  });
  it('a format 31 to 34 save keeps the stored "Also leave out" ticks; a format 35 save takes its own', () => {
    const stored = defaultCfg();
    stored.settings.foodLeaveOut = ['pork', 'allium'];
    const older = JSON.parse(JSON.stringify(stored)) as Cfg;
    delete older.settings.foodLeaveOut;
    const t = '2026-12-23';
    for (const f of [31, 32, FMT_WORKOUT, FMT_STUDY2]) {
      expect((carrySave('cfg', older, stored, f, t) as Cfg).settings.foodLeaveOut).toEqual(['pork', 'allium']);
    }
    expect((carrySave('cfg', older, stored, FMT_LEAVE, t) as Cfg).settings.foodLeaveOut).toBeUndefined();
  });
  it('the ledger’s parts come with their keys: frozen days keep the exercise plan and which exam it was', () => {
    const c = account() as DatedCfg;
    const ledger = {
      from: '2026-10-05',
      until: '2026-10-19',
      days: {},
      targets: {},
      weeks: {},
      ex: { cardio: { '2026-10-07': [{ id: 's3', act: 'run', type: 'easy', mins: 30 }] }, easier: [], split: {} },
      examRefs: { '2026-10-05': ['p1', 'a', 'Part A', 'Practice Exam'] },
    };
    const stored = { ...c, history: { ...c.history, ledger } };
    const older = (fmt: number) => {
      const o = olderAt(stored as Cfg, fmt) as DatedCfg;
      const l = { ...ledger } as Record<string, unknown>;
      if (fmt < 4) delete l.ex;
      if (fmt < 5) delete l.examRefs;
      return { ...o, history: { ...o.history, ledger: l } };
    };
    // No format: the stored history and ledger, whole (int r1 #1).
    const at0 = carrySave('cfg', older(0), stored, 0, '2026-12-10') as DatedCfg;
    expect(at0.history?.ledger).toEqual((cleanCfg(stored) as DatedCfg).history?.ledger);
    expect(at0.history?.ledger?.examRefs).toEqual(ledger.examRefs);
    // A format that knows the exercise plan keeps its own ledger part (here: none), and still gets the exam refs.
    const at4 = carryForward('cfg', older(4), stored, unknownTo('cfg', 4)) as DatedCfg;
    expect(at4.history?.ledger?.ex).toEqual(ledger.ex);
    expect(at4.history?.ledger?.examRefs).toEqual(ledger.examRefs);
  });
  it('meal by meal’s ledger part comes back for a save below format 22 (18 Dec)', () => {
    const c = account() as DatedCfg;
    const ledger = {
      from: '2026-10-05',
      until: '2026-10-19',
      days: {},
      targets: {},
      weeks: {},
      macro: { '2026-10-07': 1, '2026-10-12': 0 },
    };
    const stored = { ...c, history: { ...c.history, ledger } };
    const o = olderAt(stored as Cfg, 21) as DatedCfg;
    const { macro: _gone, ...without } = ledger;
    const back = carryForward(
      'cfg',
      { ...o, history: { ...o.history, ledger: without } },
      stored,
      unknownTo('cfg', 21),
    ) as DatedCfg;
    expect(back.history?.ledger?.macro).toEqual(ledger.macro);
    expect((cleanCfg(back) as DatedCfg).history?.ledger?.macro).toEqual(ledger.macro);
  });
  it('a month: cardio sessions come back for a format below 4 only; tick times below 6 only', () => {
    const month: Record<string, Day> = {
      '2026-12-02': {
        cardio: [{ id: 's3', act: 'run', type: 'easy', mins: 30 }],
        meals: { lunch: { id: 'own', n: 'Soup', kcal: 300, p: 12, done: true, at: '12:40' } },
      },
    };
    const old: Record<string, Day> = {
      '2026-12-02': { brisk: 20, meals: { lunch: { id: 'own', n: 'Soup', kcal: 300, p: 12, done: true } } },
    };
    const at = (fmt: number) =>
      carryForward('m-2026-12', old, month, unknownTo('m-2026-12', fmt)) as Record<string, Day>;
    expect(at(0)['2026-12-02']).toMatchObject({ brisk: 20, cardio: month['2026-12-02']?.cardio });
    expect(at(0)['2026-12-02']?.meals?.lunch?.at).toBe('12:40');
    expect(at(4)['2026-12-02']?.cardio).toBeUndefined();
    expect(at(4)['2026-12-02']?.meals?.lunch?.at).toBe('12:40');
    expect(at(6)).toBe(old);
    // A day the save doesn't have isn't brought back (only the days it sends are its).
    expect(
      Object.keys(
        carryForward('m-2026-12', { '2026-12-03': { brisk: 5 } }, month, unknownTo('m-2026-12', 0)) as object,
      ),
    ).toEqual(['2026-12-03']);
  });
});

/** A day as the current app logs it: a study block ticked by the timer for Spanish with its real times, extra study
 *  for Spanish, a skip the plan made, a timer running for Spanish in 25/5 mode, and a set with its own weight. */
const STUDY_DAY: Day = {
  t: { st: { m: 120, k: 'study', l: 'Study', p: 'sp', s: '18:00', e: '20:00' } },
  extra: [{ id: 'x1', label: 'Extra study', kind: 'study', mins: 45, s: '21:00', e: '21:45', done: true, p: 'sp' }],
  skip: { g: { to: '2026-12-04', plan: 'next' } },
  run: { at: 1_765_000_000_000, id: 'st', p: 'sp', pom: 1, had: 1 },
  gym: { choice: 'a', done: true, sets: { squat: [{ w: 60, r: 8, t: 1 }] } },
};
/** The same day as the production app saves it again (its cleanDay drops all of those). */
function productionDay(day: Day): Day {
  const o = structuredClone(day);
  for (const t of Object.values(o.t ?? {})) for (const k of ['p', 's', 'e'] as const) delete t[k];
  for (const x of o.extra ?? []) delete x.p;
  for (const x of Object.values(o.skip ?? {})) delete x.plan;
  if (o.run) for (const k of ['p', 'pom', 'had'] as const) delete o.run[k];
  for (const list of Object.values(o.gym?.sets ?? {})) for (const x of list) delete x.t;
  delete o.cardio;
  return o;
}

describe('a month: what the production app drops from a day comes back (int r1 #2)', () => {
  it('a tick’s plan and real times, an extra’s plan, a skip’s plan, a timer’s plan and a set’s own weight', () => {
    const month = { '2026-12-02': STUDY_DAY },
      old = { '2026-12-02': { ...productionDay(STUDY_DAY), brisk: 20 } };
    const back = carryForward('m-2026-12', old, month, unknownTo('m-2026-12', 0)) as Record<string, Day>;
    expect(back['2026-12-02']).toEqual({ ...STUDY_DAY, brisk: 20 });
    // Format 5 knows the study fields: only what came before them (none here) would come back.
    const at5 = carryForward('m-2026-12', old, month, unknownTo('m-2026-12', 5)) as Record<string, Day>;
    expect(at5['2026-12-02']?.t?.st?.p).toBeUndefined();
  });
  it('only onto the same tick, extra, skip, timer or set: one changed since is the older app’s own', () => {
    const old = productionDay(STUDY_DAY);
    if (old.t?.st) old.t.st.m = 90; // ticked again by hand with another figure
    if (old.extra?.[0]) old.extra[0].kind = 'routine';
    if (old.skip?.g) old.skip.g.to = '2026-12-05';
    if (old.run) old.run.at += 1;
    const sq = old.gym?.sets?.squat?.[0];
    if (sq) sq.w = 65;
    const back = (
      carryForward(
        'm-2026-12',
        { '2026-12-02': old },
        { '2026-12-02': STUDY_DAY },
        unknownTo('m-2026-12', 0),
      ) as Record<string, Day>
    )['2026-12-02'];
    expect(back).toEqual(old);
  });
});

describe('the plan’s items: what the production app drops from them comes back (int r1 #1)', () => {
  it('a meal option’s allergens and what it has, an exercise’s own rest, a study block’s plan, the look', () => {
    const c = cleanCfg(defaultCfg());
    c.settings.look = 'ocean';
    const [opt] = c.meals.lunch;
    if (!opt) throw new Error('no meal option');
    Object.assign(opt, { allergens: ['nuts'], none: undefined, has: ['dairy'] });
    const [wk] = Object.keys(c.workouts),
      ex = wk ? c.workouts[wk]?.items[0] : undefined;
    if (!ex) throw new Error('no exercise');
    ex.rest = 90;
    c.schedule[1] = [{ id: 'st', s: '19:00', e: '20:00', label: 'Study', kind: 'study', p: 'sp' }];
    const stored = cleanCfg(c),
      old = production(stored);
    const back = cleanCfg(carryForward('cfg', old, stored, unknownTo('cfg', 0)));
    expect(back.settings.look).toBe('ocean');
    expect(back.meals.lunch[0]).toMatchObject({ allergens: ['nuts'], has: ['dairy'] });
    expect(wk ? back.workouts[wk]?.items[0]?.rest : 0).toBe(90);
    expect(back.schedule[1]?.[0]?.p).toBe('sp');
    // A different option under that id, or the look chosen on the old app: theirs.
    const renamed = production(stored);
    if (renamed.meals.lunch[0]) renamed.meals.lunch[0].n = 'Something else';
    renamed.settings.look = 'sage';
    const back2 = cleanCfg(carryForward('cfg', renamed, stored, unknownTo('cfg', 0)));
    expect(back2.meals.lunch[0]?.allergens).toBeUndefined();
    expect(back2.settings.look).toBe('sage');
    // Format 4 knows the rest but not a block's plan.
    const at4 = cleanCfg(carryForward('cfg', production(stored), stored, unknownTo('cfg', 4)));
    expect(wk ? at4.workouts[wk]?.items[0]?.rest : 0).toBeUndefined();
    expect(at4.schedule[1]?.[0]?.p).toBe('sp');
  });
});

describe('a combined history over its budget keeps the past (int r1 nit 4)', () => {
  it('the save starts from the stored history: the carried keys’ past and every other day stay', () => {
    const stored = account(),
      old = olderAt(stored, 5) as DatedCfg;
    // A history that, with the diet's entries put back, would be over the budget (padding the cleaning drops).
    const first = old.history?.changes[0];
    if (first) (first.before as Record<string, unknown>).pad = 'x'.repeat(MAX_HISTORY_BYTES);
    const out = carrySave('cfg', old, stored, 5, '2026-12-10') as Cfg;
    for (const d of DAYS.filter((x) => x < '2026-12-10'))
      expect(versionOn(out, d).settings, d).toEqual(versionOn(stored, d).settings);
    expect(out.settings.diet).toBe('any');
  });
});

describe('the old single study target and exam follow the carried plans (settleStudy)', () => {
  it('worked out again from today, as a dated change: the days gone by read as before', () => {
    const c = olderAt(account(), 4);
    // The stored mirrors were worked out on 30 Nov: Part A (27 Nov) had gone by; Spanish's exam is next.
    const stored = account(),
      carried = cleanCfg(carryForward('cfg', c, stored, unknownTo('cfg', 4)));
    // An older app's own study target and exam (it changed them on its own screens).
    const mine = change(carried, '2026-12-05', (n) => {
      n.settings.studyMin = 12;
      n.settings.exam = '2026-12-24';
    });
    const out = settleStudy(mine, '2026-12-10');
    expect(out.settings.studyPlans).toEqual(stored.settings.studyPlans);
    expect({ studyMin: out.settings.studyMin, exam: out.settings.exam }).toEqual({
      studyMin: studyMirrors(stored.settings.studyPlans ?? [], '2026-12-10').studyMin,
      exam: '2027-01-15',
    });
    for (const d of DAYS.filter((x) => x < '2026-12-10'))
      expect(versionOn(out, d).settings, d).toEqual(versionOn(mine, d).settings);
    // Plans not stored: nothing to follow.
    const none = cleanCfg(defaultCfg());
    expect(settleStudy(none, '2026-12-10')).toBe(none);
  });
});

describe('the Worker: one protection for every older app', () => {
  setUpServerTests();
  let jwt = '';
  beforeAll(async () => {
    jwt = await token({ email: 'sam@example.com' });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const put = (data: unknown, extra: Record<string, unknown>, name = 'cfg') =>
    call(`/api/docs/${name}`, { method: 'PUT', jwt, body: JSON.stringify({ t: Date.now(), data, ...extra }) });
  const stored = async (name = 'cfg') =>
    (JSON.parse((await call('/api/docs', { jwt })).text) as { docs: Record<string, { t: number; data: unknown }> })
      .docs[name] as { t: number; data: Cfg };
  /** The account's plan, saved by the current app over whatever is there. */
  async function fresh(c: Cfg = account()): Promise<number> {
    const was = await stored();
    const r = await put(c, { base: was?.t ?? 0, fmt: FMT });
    expect(r.status).toBe(200);
    return (JSON.parse(r.text) as { t: number }).t;
  }

  it('no format (the production app): the stored history, ledger and everything since are kept; its own change is from today', async () => {
    const acct = withLedger({
      ...account(),
      settings: {
        ...account().settings,
        look: 'sage',
        mealPrefs: { ...account().settings.mealPrefs, ideas: { v: 1, pins: [] } },
      },
    });
    const t = await fresh(acct),
      before = (await stored()).data as DatedCfg,
      today = localNow(new Date(), 'Europe/London').date;
    expect(before.history?.ledger?.until).toBe('2026-10-19');
    // The production app changes the lift target (it has no history: its change has no date of its own).
    const mine = production(before);
    mine.settings.lifts = 5;
    expect((await put(mine, { base: t })).status).toBe(200);
    const after = (await stored()).data as DatedCfg;
    // Every day before today reads exactly as it did: the lift target on 20 Oct is still 3 (4 from 26 Oct), and every
    // dated part of the redesign too.
    expect(versionOn(after, '2026-10-20').settings.lifts).toBe(3);
    expect(versionOn(after, '2026-10-27').settings.lifts).toBe(4);
    for (const d of DAYS.filter((x) => x < today)) {
      expect(versionOn(after, d).settings, d).toEqual(versionOn(before, d).settings);
      expect(versionOn(after, d).exercise ?? null, d).toEqual(versionOn(before, d).exercise ?? null);
    }
    // Its own change, from today.
    expect(after.settings.lifts).toBe(5);
    expect(after.history?.changes.at(-1)?.on).toBe(today);
    // The ledger, and everything the production app doesn't know, kept.
    expect(after.history?.ledger).toEqual(before.history?.ledger);
    for (const k of ['goals', 'coach', 'trainer', 'rewards', 'exercise'] as const)
      expect(after[k], k).toEqual(before[k]);
    expect(after.settings.studyPlans).toEqual(before.settings.studyPlans);
    expect(after.settings.diet).toBe('any');
    expect(after.settings.mealTimes).toEqual(before.settings.mealTimes);
    expect(after.settings.mealPrefs.ideas).toEqual(before.settings.mealPrefs.ideas);
    expect(after.settings.look).toBe('sage');
  });

  it.each([
    ['format 4', { fmt: 4 }, 4],
    ['L5’s `plans: 1`', { plans: 1 }, 5],
    ['format 5', { fmt: 5 }, 5],
  ])(
    '%s: nothing it can’t know is lost, the past is unchanged, its own change is dated as it dated it',
    async (_n, extra, fmt) => {
      const t = await fresh(),
        before = await stored();
      // The older app changes the lift target, dated by its own history on 5 Dec, and (where its format knows them)
      // the cardio plan and the study plans.
      let mine = change(olderAt(before.data, fmt), '2026-12-05', (n) => {
        n.settings.lifts = 5;
      });
      if (fmt >= 4) mine = ok(saveCardio(mine, null, '2026-12-06'));
      if (fmt >= 5)
        mine = change(mine, '2026-12-06', (n) => {
          n.settings = withStudyPlans(n.settings, (n.settings.studyPlans ?? []).slice(0, 1), '2026-12-06');
        });
      expect((await put(mine, { base: t, ...extra })).status).toBe(200);
      const after = (await stored()).data;
      // What it can't know: exactly the account's, on every day.
      expect(pastOf(after, fmt)).toEqual(pastOf(before.data, fmt));
      if (fmt < 6) expect(after.settings.mealTimes).toEqual({ v: 1, remind: { lunch: '12:30' }, rough: {} });
      // Its own: as it sent it, from the day it made it (not re-dated to the server's today).
      expect(versionOn(after, '2026-12-04').settings.lifts).toBe(before.data.settings.lifts);
      expect(versionOn(after, '2026-12-05').settings.lifts).toBe(5);
      if (fmt >= 4) expect((after.exercise as { cardio?: unknown }).cardio).toBeUndefined();
      if (fmt >= 5) expect(after.settings.studyPlans?.map((p) => p.id)).toEqual(['p1']);
      if (fmt >= 4)
        expect(versionOn(after, '2026-12-05').exercise).toEqual(versionOn(before.data, '2026-12-05').exercise);
    },
  );

  it('a current app’s change always wins: undoing the first plan change, clearing reminders, dropping the split', async () => {
    // Plans stored for the first time today on the current app, then Undo: the plan as it was, with no plans.
    const base = account(),
      { studyPlans: _, ...noPlans } = base.settings,
      undone = cleanCfg({ ...base, settings: noPlans, history: { v: 1, changes: [] } });
    let t = await fresh(base);
    let r = await put(
      { ...undone, settings: { ...undone.settings, mealTimes: { v: 1, remind: {}, rough: {} } } },
      {
        base: t,
        fmt: FMT,
      },
    );
    expect(r.status).toBe(200);
    t = (JSON.parse(r.text) as { t: number }).t;
    let now = (await stored()).data;
    expect(now.settings.studyPlans).toBeUndefined();
    expect(now.settings.mealTimes).toEqual({ v: 1, remind: {}, rough: {} });
    // And the exercise plan removed altogether, the diet changed back.
    const { exercise: _e, ...noEx } = now;
    r = await put({ ...noEx, settings: { ...now.settings, diet: 'vegetarian' } }, { base: t, fmt: FMT });
    expect(r.status).toBe(200);
    now = (await stored()).data;
    expect(now.exercise).toBeUndefined();
    expect(now.settings.diet).toBe('vegetarian');
    // A later format is taken as it is too.
    t = await fresh(base);
    r = await put(undone, { base: t, fmt: 7 });
    expect((await stored()).data.settings.studyPlans).toBeUndefined();
  });

  it.each([['6'], [6.5], [-1], [null], [{}], [[6]], [true], [1e9]])(
    'a junk format (%j) is read as an older app’s: nothing is dropped',
    async (junk) => {
      const t = await fresh();
      const { studyPlans: _, diet: _d, ...rest } = account().settings;
      const r = await put(
        { ...account(), settings: { ...rest, diet: 'vegan' }, exercise: undefined },
        { base: t, fmt: junk },
      );
      expect(r.status).toBe(200);
      const now = (await stored()).data;
      expect(now.settings.studyPlans?.map((p) => p.id)).toEqual(['p1', 'sp']);
      expect(now.settings.diet).toBe('any');
      expect(now.exercise).toEqual(account().exercise);
    },
  );

  it('a month saved by the production app: past study stays with its plan, and "Studied" keeps its times', async () => {
    const d = '2027-01-06',
      plan = withStudyPlansFrom(account());
    let r = await put({ [d]: STUDY_DAY }, { base: 0, fmt: FMT }, 'm-2027-01');
    expect(r.status).toBe(200);
    const t = (JSON.parse(r.text) as { t: number }).t;
    // The production app logs brisk walking on that day and saves the month again.
    r = await put({ [d]: { ...productionDay(STUDY_DAY), brisk: 20 } }, { base: t }, 'm-2027-01');
    expect(r.status).toBe(200);
    const month = (await stored('m-2027-01')).data as unknown as Record<string, Day>;
    _setDocsForTest({ cfg: { t: 1, data: plan }, 'm-2027-01': { t: 1, data: month } });
    expect(studyByPlan(d)).toEqual({ sp: 165 });
    expect(blockStudied(d, 'st')?.text).toBe('Studied 2 h · 18:00–20:00');
    expect(month[d]?.brisk).toBe(20);
    _setDocsForTest({});
  });

  it('a month: an older app’s save keeps the cardio sessions and tick times; a current one’s removal sticks', async () => {
    const month: Record<string, Day> = {
      '2026-12-02': {
        cardio: [{ id: 's3', act: 'run', type: 'easy', mins: 30 }],
        meals: { lunch: { id: 'own', n: 'Soup', kcal: 300, p: 12, done: true, at: '12:40' } },
      },
    };
    let r = await put(month, { base: 0, fmt: FMT }, 'm-2026-12');
    let t = (JSON.parse(r.text) as { t: number }).t;
    const old = {
      '2026-12-02': { brisk: 20, meals: { lunch: { id: 'own', n: 'Soup', kcal: 300, p: 12, done: true } } },
    };
    r = await put(old, { base: t }, 'm-2026-12');
    t = (JSON.parse(r.text) as { t: number }).t;
    let day = ((await stored('m-2026-12')).data as unknown as Record<string, Day>)['2026-12-02'];
    expect(day).toMatchObject({ brisk: 20, cardio: month['2026-12-02']?.cardio });
    expect(day?.meals?.lunch?.at).toBe('12:40');
    // The current app unticks the session: gone.
    r = await put({ '2026-12-02': { ...day, cardio: undefined } }, { base: t, fmt: FMT }, 'm-2026-12');
    expect(r.status).toBe(200);
    day = ((await stored('m-2026-12')).data as unknown as Record<string, Day>)['2026-12-02'];
    expect(day?.cardio).toBeUndefined();
  });

  it('the single study target and exam are worked out from the plans as of today in the UK, not UTC', async () => {
    // 23:30 UTC on 30 June is 00:30 on 1 July in London (summer time).
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-30T23:30:00Z'));
    jwt = await token({ email: 'sam@example.com' });
    const plans: StudyPlan[] = [
      { ...(PLANS[0] as StudyPlan), exams: [{ id: 'a', name: '', date: '2026-06-30' }] },
      { ...(PLANS[1] as StudyPlan), exams: [{ id: 'b', name: '', date: '2026-07-20' }] },
    ];
    let c = cleanCfg(defaultCfg());
    c = change(c, '2026-06-01', (n) => {
      n.settings = withStudyPlans(n.settings, plans, '2026-06-01');
    });
    expect(c.settings.exam).toBe('2026-06-30');
    const t = await fresh(c);
    const r = await put(olderAt(c, 0), { base: t });
    expect(r.status).toBe(200);
    const now = (await stored()).data as DatedCfg;
    // From 1 July (London's today), the next exam is 20 July; 30 June still reads the 30 June exam.
    expect(now.settings.exam).toBe('2026-07-20');
    expect(now.history?.changes.at(-1)?.on).toBe('2026-07-01');
    expect(versionOn(now, '2026-06-30').settings.exam).toBe('2026-06-30');
    vi.useRealTimers();
    jwt = await token({ email: 'sam@example.com' });
  });
});

/* ----- the app: this phone's copy written by an older version ----- */
function fakeStorage(init: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(init));
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}
describe('the app: an older copy on this phone takes what it couldn’t know, never the person’s new choices', () => {
  let ls: Storage;
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    ls = fakeStorage();
    vi.stubGlobal('localStorage', ls);
    vi.stubGlobal('location', { assign: vi.fn() });
    vi.stubGlobal('caches', { keys: async () => [], delete: async () => true });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  type Mods = {
    docs: typeof import('../../src/app/lib/docs.ts');
    study: typeof import('../../src/app/lib/changes/study.ts');
    exercise: typeof import('../../src/app/lib/changes/exercise.ts');
  };
  /** Starts the app offline on a copy written by an app with no format, runs `offline` (the person's taps), closes it,
   *  then starts it again online. Returns the plan after and what was sent. */
  async function run(
    offline: (m: Mods) => void,
    older: Cfg = olderAt(account(), 0),
    acct: Cfg = account(),
    pending = false,
  ): Promise<{ c: Cfg; put: { data: Cfg; fmt?: unknown } | undefined }> {
    ls.setItem('plantracker:who', 'alex@example.com');
    ls.setItem('plantracker:cfg', JSON.stringify({ t: 50, data: older }));
    if (pending) {
      ls.setItem('plantracker:pending', JSON.stringify(['cfg']));
      ls.setItem('plantracker:dirty', JSON.stringify({ cfg: ['*'] }));
    }
    ls.setItem('plantracker:sv', JSON.stringify({ cfg: 90 }));
    const sent: unknown[] = [],
      answers: (() => Response | Promise<Response>)[] = [
        () => Promise.reject(new TypeError('Failed to fetch')),
        () => Response.json({ user: 'alex@example.com', docs: { cfg: { t: 90, data: acct } } }),
        () => Response.json({ ok: true, t: 91 }),
      ];
    vi.stubGlobal('fetch', async (_p: string, init: RequestInit) => {
      sent.push(init.body ? JSON.parse(String(init.body)) : undefined);
      const a = answers.shift();
      if (!a) throw new Error('no answer left');
      return a();
    });
    {
      const sync = await import('../../src/app/lib/sync.ts');
      sync.loadPhoneCopy();
      await sync.pull();
      expect(sync.sync).toBe('offline');
      offline({
        docs: await import('../../src/app/lib/docs.ts'),
        study: await import('../../src/app/lib/changes/study.ts'),
        exercise: await import('../../src/app/lib/changes/exercise.ts'),
      });
    }
    vi.resetModules();
    const sync = await import('../../src/app/lib/sync.ts');
    const docs = await import('../../src/app/lib/docs.ts');
    sync.loadPhoneCopy();
    await sync.pull();
    expect(sync.sync).toBe('ok');
    await vi.runAllTimersAsync();
    expect(ls.getItem('plantracker:carry')).toBeNull();
    const put = sent.find((b) => (b as { data?: Cfg })?.data?.settings) as { data: Cfg; fmt?: unknown } | undefined;
    return { c: docs.cfg(), put };
  }
  it('a study plan and a split chosen offline stay the person’s, with the account’s past; the rest comes back', async () => {
    const { c, put } = await run(({ study, exercise }) => {
      expect(study.addPlan({ name: 'German', target: 'weekly', week: 120 }, '2026-12-10').ok).toBe(true);
      expect(exercise.chooseSplit({ id: 'fb3' }, '2026-12-10').ok).toBe(true);
    });
    const acct = account();
    expect(c.settings.studyPlans?.map((p) => p.name)).toEqual(['Practice Exam', 'German']);
    expect((c.exercise as { split?: { id: string } }).split?.id).toBe('fb3');
    for (const d of DAYS.filter((x) => x < '2026-12-10')) {
      expect(versionOn(c, d).settings.studyPlans ?? null, d).toEqual(versionOn(acct, d).settings.studyPlans ?? null);
      expect(versionOn(c, d).exercise ?? null, d).toEqual(versionOn(acct, d).exercise ?? null);
    }
    expect(c.settings.diet).toBe('any');
    expect(c.settings.mealTimes).toEqual(acct.settings.mealTimes);
    expect(put?.fmt).toBe(FMT);
    expect(put?.data.settings.studyPlans?.map((p) => p.name)).toEqual(['Practice Exam', 'German']);
    expect(ls.getItem('plantracker:cfg')).toContain(`"fmt":${FMT}`);
  });
  it('a split chosen offline before the account’s later cardio change: the account’s change isn’t put in its past', async () => {
    const { c } = await run(({ exercise }) => {
      expect(exercise.chooseSplit({ id: 'fb3' }, '2026-11-28').ok).toBe(true);
    });
    // The older copy's last change was on 30 Nov, so the person's change goes with it (history.ts record): from then
    // on the plan is the person's own; the account's change of 1 Dec belongs to the account's own plan, not this past.
    for (const d of ['2026-11-30', '2026-12-01', '2026-12-05']) expect(versionOn(c, d).exercise, d).toEqual(c.exercise);
    expect(versionOn(c, '2026-11-29').exercise).toEqual(versionOn(account(), '2026-11-29').exercise);
  });
  it('a copy from the production app with a change not sent yet: the account’s history, ledger and the rest kept', async () => {
    const acct = withLedger(account()),
      mine = production(acct);
    mine.settings.protein = 140;
    const today = localNow(new Date(), 'Europe/London').date;
    // Updated, and offline: a split chosen on the new app (this copy now has a history of that one change).
    const { c, put } = await run(
      ({ exercise }) => {
        expect(exercise.chooseSplit({ id: 'fb3' }, today).ok).toBe(true);
      },
      mine,
      acct,
      true,
    );
    expect((c.exercise as { split?: { id: string } }).split?.id).toBe('fb3');
    expect(c.settings.protein).toBe(140);
    expect(versionOn(c, '2026-10-20').settings.lifts).toBe(3);
    for (const d of DAYS.filter((x) => x < today))
      expect(versionOn(c, d).settings, d).toEqual(versionOn(acct, d).settings);
    expect((c as DatedCfg).history?.ledger).toEqual((acct as DatedCfg).history?.ledger);
    for (const k of ['goals', 'coach', 'trainer', 'rewards'] as const) expect(c[k], k).toEqual(acct[k]);
    for (const d of DAYS.filter((x) => x < today))
      expect(versionOn(c, d).exercise ?? null, d).toEqual(versionOn(acct, d).exercise ?? null);
    expect(c.settings.diet).toBe('any');
    expect(put?.fmt).toBe(FMT);
    expect(put?.data.goals).toEqual(acct.goals);
    expect((put?.data as DatedCfg | undefined)?.history?.ledger).toEqual((acct as DatedCfg).history?.ledger);
  });
  it('nothing changed offline: the account’s split and plans come back, the old study fields worked out from them', async () => {
    const { c } = await run(() => {});
    const acct = account();
    expect(c.exercise).toEqual(acct.exercise);
    expect(c.settings.studyPlans).toEqual(acct.settings.studyPlans);
    expect(c.settings.studyMin).toBe(studyMirrors(acct.settings.studyPlans ?? [], '2026-12-11').studyMin);
    for (const d of DAYS.filter((x) => x < '2026-12-10'))
      expect(versionOn(c, d).settings.studyPlans ?? null, d).toEqual(versionOn(acct, d).settings.studyPlans ?? null);
  });
  it('the older app’s own study target, made before the update: worked out from the account’s plans again', async () => {
    const older = change(olderAt(account(), 0), '2026-12-08', (n) => {
      n.settings.studyMin = 12;
    });
    const { c, put } = await run(() => {}, older);
    const plans = account().settings.studyPlans ?? [];
    expect(c.settings.studyPlans).toEqual(plans);
    expect(c.settings.studyMin).toBe(studyMirrors(plans, '2026-12-08').studyMin);
    expect(put).toBeUndefined();
  });
  it('a study plan added offline and undone: the account’s plans come back (Undo leaves it as the older copy had it)', async () => {
    const { c } = await run(({ docs, study }) => {
      const back = docs.snapshot(['cfg']);
      expect(study.addPlan({ name: 'German', target: 'weekly', week: 120 }, '2026-12-10').ok).toBe(true);
      back();
    });
    expect(c.settings.studyPlans).toEqual(account().settings.studyPlans);
  });
  const theirs: Record<string, Day> = {
    '2026-12-02': { cardio: [{ id: 's3', act: 'run', type: 'easy', mins: 30 }] },
    '2026-12-03': { cardio: [{ id: 's4', act: 'run', type: 'easy', mins: 20 }] },
  };
  /** Loads the account's month over this phone's copy of it, changed here on 2 Dec (written in format `fmt`). */
  async function month(fmt?: number): Promise<typeof import('../../src/app/lib/docs.ts')> {
    ls.setItem('plantracker:who', 'alex@example.com');
    ls.setItem(
      'plantracker:m-2026-12',
      JSON.stringify({ t: 50, data: { '2026-12-02': { brisk: 20 } }, ...(fmt === undefined ? {} : { fmt }) }),
    );
    ls.setItem('plantracker:sv', JSON.stringify({ 'm-2026-12': 40 }));
    ls.setItem('plantracker:pending', JSON.stringify(['m-2026-12']));
    ls.setItem('plantracker:dirty', JSON.stringify({ 'm-2026-12': ['2026-12-02'] }));
    vi.stubGlobal('fetch', async (_p: string, init: RequestInit) =>
      init?.method === 'PUT'
        ? Response.json({ ok: true, t: 91 })
        : Response.json({ user: 'alex@example.com', docs: { 'm-2026-12': { t: 90, data: theirs } } }),
    );
    const sync = await import('../../src/app/lib/sync.ts');
    sync.loadPhoneCopy();
    await sync.pull();
    await vi.runAllTimersAsync();
    return import('../../src/app/lib/docs.ts');
  }
  it('a month: a day changed on an older copy takes the account’s cardio sessions', async () => {
    const docs = await month();
    expect(docs.readDay('2026-12-02')).toMatchObject({ brisk: 20, cardio: theirs['2026-12-02']?.cardio });
  });
  it('a month written by this version is left as it is (a session unticked here stays unticked)', async () => {
    const docs = await month(FMT);
    expect(docs.readDay('2026-12-02').cardio).toBeUndefined();
    expect(docs.readDay('2026-12-03').cardio).toEqual(theirs['2026-12-03']?.cardio);
  });
});

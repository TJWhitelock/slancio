// The screens merge's fixes (B1–B6): a plan added mid-week, the study timer's block rule, Diet off and on the same day,
// Study and Planner set-up's Done with nothing changed, and cardio sessions a week below the fixed sessions. Made-up
// data only ("Practice Exam", "Spanish").
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { answersNow, setCardio, setUpPlanner, setUpStudy } from '../../src/app/lib/changes/setup.ts';
import * as plan from '../../src/app/lib/changes/plan.ts';
import * as studyCh from '../../src/app/lib/changes/study.ts';
import { cfg, putPlan, readDay } from '../../src/app/lib/docs.ts';
import { plannerFrom } from '../../src/app/lib/setup.ts';
import { planProgress, planWeekTargets, studyPlans } from '../../src/app/lib/studyplans.ts';
import * as V from '../../src/app/lib/studyview.ts';
import { workNow } from '../../src/app/lib/workplan.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { weekStats } from '../../src/app/lib/dated.ts';
import { type CardioPlan, defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { historyOf } from '../../src/shared/model/history.ts';
import { type StudyPlan, withStudyPlans } from '../../src/shared/model/studyplans.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { cleanSetup } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  S[name] = m[name] as Screen;
}
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(S[name] as Screen, props));
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;| /g, ' ')
    .replace(/\s+/g, ' ');

const D = (n: number): string => addD(MON, n);
const WEEK2 = D(7); // the plan's second week (a Monday)
const setNow = (d: string, hm = '12:00'): void => {
  vi.setSystemTime(new Date(`${d}T${hm}:00`));
};
const PRACTICE: StudyPlan = {
  id: 'p1',
  name: 'Practice Exam',
  shade: 0,
  target: 'weekly',
  week: 300,
  days: [0, 0, 0, 0, 0, 0, 0],
  exams: [],
};
/** One weekly study plan (Practice Exam, 5 h) from the plan's start; Monday's study block is its. */
const onePlan = (more: (c: Cfg) => void = () => {}): void =>
  useDocs({}, (c) => {
    c.settings = withStudyPlans(c.settings, [PRACTICE], MON);
    const b = c.schedule[1]?.find((x) => x.id === 's');
    if (b) b.p = 'p1';
    more(c);
  });

beforeAll(async () => {
  await load('components/StudyTimer.tsx', 'StudyTimer');
  await load('views/settings/index.tsx', 'More');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  setNow(MON);
  setUi({ date: MON, tab: 'today', settings: false, morePage: null, workout: false, sheet: null });
});
afterEach(() => vi.useRealTimers());

describe('B1: a study plan added mid-week', () => {
  it('keeps the plans already there at their own weekly target; the new one counts only the days left', () => {
    onePlan();
    const WED = addD(WEEK2, 2);
    setNow(WED);
    const pastWeek = planWeekTargets(MON),
      pastTotal = weekStats(MON).studyTarget;
    expect(planWeekTargets(WED)).toEqual({ p1: 300 });
    // Spanish, 3 h a week, added on the Wednesday: five days of seven left.
    const o = studyCh.addPlan({ name: 'Spanish', target: 'weekly', week: 180 }, WED);
    expect(o.ok).toBe(true);
    const sp = o.id as string,
      wk = planWeekTargets(WED);
    expect(wk.p1).toBe(300);
    expect(wk[sp]).toBe(130); // 180 × 5 / 7, to the nearest 5 minutes
    expect(planProgress('p1', WED, '12:00', WED)?.target).toBe(300);
    // The week's study target is both added up.
    expect(Math.round(weekStats(WED).studyTarget * 60)).toBe(430);
    // The week before never changes; the week after has both in full.
    expect(planWeekTargets(MON)).toEqual(pastWeek);
    expect(weekStats(MON).studyTarget).toBe(pastTotal);
    expect(planWeekTargets(addD(WED, 7))).toEqual({ p1: 300, [sp]: 180 });
  });
  it('a daily plan added mid-week counts its own minutes on the days left', () => {
    onePlan();
    const THU = addD(WEEK2, 3);
    setNow(THU);
    const o = studyCh.addPlan({ name: 'Spanish', target: 'daily', days: 30 }, THU);
    expect(o.ok).toBe(true);
    const wk = planWeekTargets(THU);
    expect(wk.p1).toBe(300);
    expect(wk[o.id as string]).toBe(120); // Thursday to Sunday, 30 min each
  });
});

describe('B2: the study timer attaches to a block only when started from it or overlapping it', () => {
  it('a timer started at noon from the Study tab is its own row at its real time, not the 19:30 block', () => {
    onePlan();
    setNow(MON, '12:00');
    expect(V.timerFor(MON, 'p1', '12:00')).toBeNull();
    // The hero says what comes next without saying the session is for it.
    expect(text(html('StudyTimer'))).not.toContain('For Practice Exam at 19:30');
    A.startStudy(V.timerFor(MON, 'p1', '12:00')?.id, undefined, 'p1');
    setNow(MON, '12:45');
    A.stopStudy();
    expect(readDay(MON).t?.s).toBeUndefined();
    expect(readDay(MON).extra?.find((x) => x.kind === 'study')).toMatchObject({ done: true, s: '12:00', e: '12:45' });
  });
  it('started within 15 minutes of the block, or during it, the timer is for that block', () => {
    onePlan();
    expect(V.timerFor(MON, 'p1', '19:20')?.id).toBe('s');
    expect(V.timerFor(MON, 'p1', '19:45')?.id).toBe('s');
    setNow(MON, '19:20');
    expect(text(html('StudyTimer'))).toContain('For Practice Exam at 19:30');
  });
});

describe('B3: Diet off and on again the same day', () => {
  it('comes back as MyFitnessPal when that was chosen earlier the same day', () => {
    useDocs();
    const WED = addD(WEEK2, 2);
    setNow(WED, '10:00');
    plan.setTrack({ food: 'mfp' });
    A.setArea('diet', false);
    expect(cfg().settings.track.food).toBe('off');
    A.setArea('diet', true);
    expect(cfg().settings.track.food).toBe('mfp');
    // And ticking meals, switched to the same day, comes back as ticking meals.
    plan.setTrack({ food: 'meals' });
    A.setArea('diet', false);
    A.setArea('diet', true);
    expect(cfg().settings.track.food).toBe('meals');
  });
  it('keeps what was used in the stored set-up, cleaned', () => {
    expect(cleanSetup({ todo: [], food: 'mfp' }).food).toBe('mfp');
    expect(cleanSetup({ todo: [], food: 'off' }).food).toBeUndefined();
    expect(cleanSetup({ todo: [] })).toEqual({
      todo: [],
      planner: true,
      nudge: true,
      planBy: 'times',
      planChosen: 'times',
    });
  });
});

describe('B4: Study set-up Done with nothing changed', () => {
  it.each([
    ['a line separator', 'Practice\u2028Exam'],
    ['a bidi control', 'Practice \u202eExam'],
  ])('never renames a plan whose stored name holds %s', (_, name) => {
    onePlan((c) => {
      c.settings = withStudyPlans(c.settings, [{ ...PRACTICE, name }], MON);
    });
    const WED = addD(WEEK2, 2);
    setNow(WED);
    const was = strip(cfg());
    expect(studyPlans()[0]?.name).toBe(name);
    expect(setUpStudy(answersNow(WED), WED).ok).toBe(true);
    expect(studyPlans()[0]?.name).toBe(name);
    // Nothing written but the set-up being done.
    expect(strip(cfg())).toBe(was);
  });
});

/** The plan without its set-up state (Done marks the area set up, and nothing else may change). */
const strip = (c: Cfg): string => JSON.stringify({ ...c, settings: { ...c.settings, setup: undefined } });

describe('B5: Planner set-up Done with work hours and nothing changed', () => {
  it('leaves an older plan’s weekly "Work" blocks as they are; only a real change makes them hours', () => {
    useDocs();
    const WED = addD(WEEK2, 2);
    setNow(WED);
    expect(cfg().settings.work).toBeUndefined();
    const a = { ...plannerFrom(cfg().schedule), work: workNow(cfg()) },
      schedule = JSON.stringify(cfg().schedule),
      history = JSON.stringify(historyOf(cfg()) ?? null);
    expect(setUpPlanner(a, WED).ok).toBe(true);
    expect(JSON.stringify(cfg().schedule)).toBe(schedule);
    expect(cfg().settings.work).toBeUndefined();
    expect(JSON.stringify(historyOf(cfg()) ?? null)).toBe(history);
    // Other hours: now they are stored from today, and the Work blocks leave the weekly plan.
    const w = workNow(cfg());
    if (w.mode !== 'same') throw new Error('expected the same hours each week');
    const week = w.week.map((x) => (x ? { s: '08:00', e: x.e } : x));
    expect(setUpPlanner({ ...a, work: { ...w, week } }, WED).ok).toBe(true);
    expect(cfg().settings.work).toBeDefined();
    expect(JSON.stringify(cfg().schedule)).not.toBe(schedule);
  });
  it('with hours already stored, Done with them unchanged writes nothing', () => {
    useDocs();
    const WED = addD(WEEK2, 2);
    setNow(WED);
    const w = workNow(cfg());
    const first = { ...plannerFrom(cfg().schedule), work: w };
    expect(setUpPlanner(first, WED).ok).toBe(true);
    // A day later the card opens again, filled in from the hours stored.
    setNow(addD(WED, 1));
    const was = JSON.stringify(cfg()),
      again = { ...plannerFrom(cfg().schedule), work: workNow(cfg()) };
    expect(setUpPlanner(again, addD(WED, 1)).ok).toBe(true);
    expect(strip(cfg())).toBe(strip(JSON.parse(was) as Cfg));
  });
});

describe('B6: cardio sessions a week below the fixed sessions', () => {
  const twoFixed = (): CardioPlan => ({
    ...defaultCardio(MON),
    perWeek: 3,
    fixed: [
      { id: 'c1', day: 6, act: 'run', type: 'long', km: 10 },
      { id: 'c2', day: 0, act: 'run', type: 'intervals', fmt: 'i400' },
    ],
  });
  const withCardio = (): void => {
    useDocs();
    const r = saveCardio(cfg(), twoFixed(), MON);
    if (!r.ok) throw new Error('cardio plan not saved');
    putPlan(r.cfg);
  };
  it('is refused with the reason, never raised quietly', () => {
    withCardio();
    const o = setCardio(1, 'run', MON);
    expect(o).toMatchObject({ ok: false, problem: 'You have 2 fixed sessions' });
    expect(cfg().exercise && JSON.stringify(cfg().exercise)).toContain('"perWeek":3');
    expect(setCardio(2, 'run', MON).ok).toBe(true);
  });
  it('the Settings hub says once that changes apply from today (13 Dec: it was on seven pages)', () => {
    setUi({ settings: true, morePage: null });
    const t = text(html('More'));
    expect(t.split('Changes apply from today. Days gone by keep what they had.').length).toBe(2);
    setUi({ settings: true, morePage: 'cardio' });
    expect(text(html('More'))).not.toContain('Changes apply from today');
  });
  it('Settings › Cardio and classes offers no fewer than the fixed sessions, and says why', () => {
    withCardio();
    setUi({ settings: true, morePage: 'cardio' });
    const h = html('More');
    expect(text(h)).toContain('You have 2 fixed sessions');
    // "1" can't be picked; "2" and "None" (no cardio plan) can.
    expect(h).toMatch(/<button[^>]*aria-disabled="true"[^>]*>1<\/button>/);
    expect(h).not.toMatch(/<button[^>]*aria-disabled="true"[^>]*>(2|None)<\/button>/);
  });
});

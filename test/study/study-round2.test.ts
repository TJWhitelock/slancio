// Leftovers batch 4, "Study round two" (23 Dec): timer presets, Add 5 minutes, Hide the clock and the quiet line at a
// block's end. Made-up data only ("Practice Exam", "Spanish").
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { stopRun } from '../../src/app/lib/changes/day.ts';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import { pomAt, pomMinutes } from '../../src/app/lib/studylog.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { type StudyPlan, withStudyPlans } from '../../src/shared/model/studyplans.ts';
import { cleanCfg, cleanDoc } from '../../src/shared/model/validate.ts';
import {
  carryForward,
  FMT,
  FMT_LEAVE,
  FMT_STUDY2,
  FMT_WORKOUT,
  needsStored,
  unknownTo,
} from '../../src/shared/model/carry.ts';
import * as V from '../../src/app/lib/studyview.ts';
import { studyPlans } from '../../src/app/lib/studyplans.ts';
import { papers, typeCounts } from '../../src/app/lib/study.ts';
import { nextReview, reviewsFor } from '../../src/app/lib/studyview.ts';
import { MON, useDocs } from '../fixtures.ts';
import { firstDay } from '../../src/app/lib/dated.ts';
import { placeSession } from '../../src/app/lib/studylog.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import type { Cfg } from '../../src/shared/model/types.ts';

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
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ');
const D = (n: number): string => addD(MON, n);
const setNow = (d: string, hm = '12:00'): void => {
  vi.setSystemTime(new Date(`${d}T${hm}:00`));
};
const at = (d: string, hm: string): number => new Date(`${d}T${hm}:00`).getTime();
const m = (n: number): number => n * 60000;

const PRACTICE: StudyPlan = {
  id: 'p1',
  name: 'Practice Exam',
  shade: 0,
  target: 'weekly',
  week: 600,
  days: [0, 0, 0, 0, 0, 0, 0],
  exams: [{ id: 'ea', name: 'Part A', date: D(70) }],
};
const plans = (list: StudyPlan[] = [PRACTICE]): void =>
  useDocs({}, (c) => {
    c.settings = withStudyPlans(c.settings, list, MON);
    for (let d = 0; d < 7; d++) c.schedule[d] = (c.schedule[d] ?? []).filter((x) => x.kind !== 'study');
  });

/** The study timer's choice for the next session (StudyTimer.tsx timerPick), loaded as the screens are. */
let setTimerPick: (v: { ty?: string | null }) => void = () => {};
beforeAll(async () => {
  await load('components/StudyTimer.tsx', 'StudyTimer');
  await load('components/StudyTimer.tsx', 'setTimerPick');
  setTimerPick = S.setTimerPick as unknown as typeof setTimerPick;
  await load('views/Study.tsx', 'Study');
  await load('views/You.tsx', 'YouTab');
  await load('components/sheets/study.tsx', 'StudyExamSheet');
  await load('components/sheets/study.tsx', 'LogTimeSheet');
  await load('components/sheets/study.tsx', 'StudyMenuSheet');
  await load('components/sheets/study.tsx', 'PaperSheet');
  await load('views/PlanWeek.tsx', 'PlanWeekPage');
  await load('components/sheets/study.tsx', 'StudyPlanSheet');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  setNow(MON);
  plans();
  setUi({ date: MON, tab: 'study', settings: false, morePage: null, workout: false, sheet: null });
});
afterEach(() => vi.useRealTimers());

describe('timer presets (AR 32-33)', () => {
  it('15/3 and 45/10 beside 25/5, each with a 15-minute break after about 90 minutes of study', () => {
    // 25/5 is as it was.
    expect(pomAt(m(115))).toMatchObject({ phase: 'long', part: 4, studied: m(100) });
    expect(pomAt(m(16), 15)).toMatchObject({ phase: 'break', part: 1, left: m(2), studied: m(15) });
    expect(pomAt(m(18), 15)).toMatchObject({ phase: 'study', part: 2 });
    // Six parts of 15 with five breaks of 3: the long break from 105 minutes.
    expect(pomAt(m(106), 15)).toMatchObject({ phase: 'long', part: 6, left: m(14), studied: m(90) });
    expect(pomAt(m(50), 45)).toMatchObject({ phase: 'break', part: 1, left: m(5), studied: m(45) });
    expect(pomAt(m(101), 45)).toMatchObject({ phase: 'long', part: 2, left: m(14), studied: m(90) });
    expect(pomMinutes(m(40), 15)).toBe(34);
  });
  it('"Add 5 minutes" lengthens that study part only', () => {
    expect(pomAt(m(26), 25, [1])).toMatchObject({ phase: 'study', part: 1, left: m(4), studied: m(26) });
    expect(pomAt(m(31), 25, [1])).toMatchObject({ phase: 'break', part: 1, studied: m(30) });
    expect(pomAt(m(35), 25, [1])).toMatchObject({ phase: 'study', part: 2, left: m(25) });
    expect(pomAt(m(36), 25, [1, 1])).toMatchObject({ phase: 'break', part: 1, studied: m(35) });
  });
  it('the preset is a choice on the hero once breaks are on, remembered, and taken by the next session', () => {
    expect(html('StudyTimer')).not.toContain('Study block');
    A.setStudyPom(true);
    const h = html('StudyTimer');
    let t = text(h);
    expect(t).toContain('Breaks: 25 min study, 5 min rest 15 min 25 min 45 min');
    expect(h).toContain('aria-label="Study block"');
    A.setStudyPomLen(45);
    expect(cfg().settings.pomLen).toBe(45);
    t = text(html('StudyTimer'));
    expect(t).toContain('Breaks: 45 min study, 10 min rest');
    expect(t).toContain('Not started: 45:00');
    A.startStudy(undefined, '', 'p1');
    expect(readDay(MON).run).toMatchObject({ pom: 1, pl: 45 });
    // A change of preset while it runs leaves the running session as it started.
    A.setStudyPomLen(15);
    setNow(MON, '12:50');
    t = text(html('StudyTimer'));
    expect(t).toContain('Short break · 45 min studied');
    expect(stopRun(MON, at(MON, '12:52'))).toBe(45);
    A.setStudyPomLen(25);
    expect(cfg().settings.pomLen).toBeUndefined();
  });
  it('"Add 5 minutes" on a running study part, kept on the timer and counted when it stops', () => {
    A.setStudyPom(true);
    A.startStudy(undefined, '', 'p1');
    setNow(MON, '12:20');
    expect(text(html('StudyTimer'))).toContain('Add 5 minutes');
    A.addStudyFive();
    expect(readDay(MON).run?.plus).toEqual([1]);
    setNow(MON, '12:27');
    const t = text(html('StudyTimer'));
    expect(t).toContain('Time left in this part: 3:00');
    expect(t).toContain('Study part 1 · 27 min studied');
    // Not in a break, and not without breaks.
    setNow(MON, '12:31');
    expect(text(html('StudyTimer'))).not.toContain('Add 5 minutes');
    expect(stopRun(MON, at(MON, '12:31'))).toBe(30);
  });
  it('no "Add 5 minutes" on a count-up timer', () => {
    A.startStudy(undefined, '', 'p1');
    setNow(MON, '12:10');
    expect(text(html('StudyTimer'))).not.toContain('Add 5 minutes');
  });
  it('one quiet line when a block ends: when the break is over', () => {
    A.setStudyPom(true);
    A.startStudy(undefined, '', 'p1');
    setNow(MON, '12:26');
    expect(text(html('StudyTimer'))).toContain('Block done. Break until 12:30.');
    setNow(MON, '12:31');
    expect(text(html('StudyTimer'))).not.toContain('Block done');
  });
  it('"Hide the clock" hides the running figures, and is remembered', () => {
    A.setStudyPom(true);
    A.startStudy(undefined, '', 'p1');
    setNow(MON, '12:10');
    expect(text(html('StudyTimer'))).toContain('Hide the clock');
    A.setStudyHideClock(true);
    expect(cfg().settings.hideClock).toBe(true);
    let h = html('StudyTimer'),
      t = text(h);
    expect(h).not.toContain('role="timer"');
    expect(t).not.toContain('15:00');
    expect(t).not.toContain('min studied');
    expect(t).toContain('Study part 1');
    expect(t).toContain('Show the clock');
    A.setStudyHideClock(false);
    h = html('StudyTimer');
    expect(h).toContain('role="timer"');
    expect(cfg().settings.hideClock).toBeUndefined();
  });
  it('the new settings and timer parts are kept by cleaning, and junk is dropped', () => {
    const c = cleanCfg({ settings: { pom: true, pomLen: 45, hideClock: true } });
    expect(c.settings).toMatchObject({ pomLen: 45, hideClock: true });
    const j = cleanCfg({ settings: { pomLen: 30, hideClock: 'yes' } });
    expect(j.settings.pomLen).toBeUndefined();
    expect(j.settings.hideClock).toBeUndefined();
    const run = { at: at(MON, '12:00'), pom: 1, pl: 15, plus: [1, 1, 2] };
    const doc = cleanDoc('m-2026-11', { t: 1, data: { [MON]: { run } } }).data as Record<string, { run?: unknown }>;
    expect(doc[MON]?.run).toEqual(run);
    const bad = cleanDoc('m-2026-11', {
      t: 1,
      data: { [MON]: { run: { at: at(MON, '12:00'), pl: 20, plus: ['x', -1, 2.5] } } },
    }).data as Record<string, { run?: unknown }>;
    expect(bad[MON]?.run).toEqual({ at: at(MON, '12:00') });
  });
});

describe('plan with extra time and pace as a sentence (AR 42, 54, 56)', () => {
  // Part A is 70 days away: 10 weeks at 10 h a week, less 15% and a half week in every 7, is about 79 h.
  it('says nothing until hours needed are given (Not sure), and the old "on pace for" figure is gone', () => {
    A.logStudy(60, '10:00', 'p1');
    const t = text(html('Study'));
    expect(t).toContain('Part A in 70 days · 25 Jan');
    expect(t).not.toContain('At this pace');
    expect(t).not.toContain('on pace for');
    expect(V.paceFor(PRACTICE, PRACTICE.exams[0] as never, MON)).toBeNull();
  });
  it('with hours needed that fit: one sentence on the plan card and on You', () => {
    expect(A.saveStudyExam('p1', 'Part A', D(70), 'ea', { h: 60 })).toBe(true);
    expect(cfg().settings.examPace).toEqual({ p1: { ea: { h: 60, on: MON } } });
    const t = text(html('Study'));
    expect(t).toContain('At this pace you’ll cover about 79 h by 25 Jan.');
    expect(t).not.toContain('needed');
    expect(t).not.toContain('More hours a week');
    expect(text(html('YouTab'))).toContain('At this pace you’ll cover about 79 h by 25 Jan.');
  });
  it('when it does not fit: the facts, then three equal choices', () => {
    A.saveStudyExam('p1', 'Part A', D(70), 'ea', { h: 70, x: 25 });
    const h = html('Study'),
      t = text(h);
    expect(t).toContain('At this pace you’ll cover about 79 h by 25 Jan.');
    // 70 h with +25%.
    expect(t).toContain('88 h needed for Part A.');
    expect(t).toContain('More hours a week Change hours needed A later sitting');
    expect(h).toContain('aria-label="Options for Part A"');
    // Equal weight: all three look the same.
    expect(h.match(/class="btn sm tonal"[^>]*>(More hours a week|Change hours needed|A later sitting)</g)?.length).toBe(
      3,
    );
  });
  it('nothing on exam day, after it, on a paused plan, or with no target', () => {
    A.saveStudyExam('p1', 'Part A', D(70), 'ea', { h: 200 });
    const e = studyPlans()[0]?.exams[0];
    if (!e) throw new Error('no exam');
    expect(V.paceFor(studyPlans()[0] as StudyPlan, e, D(70))).toBeNull();
    expect(V.paceFor(studyPlans()[0] as StudyPlan, e, D(71))).toBeNull();
    expect(V.paceFor({ ...(studyPlans()[0] as StudyPlan), week: 0 }, e, MON)).toBeNull();
    A.pauseStudyPlan('p1', true);
    expect(text(html('Study'))).not.toContain('At this pace');
  });
  it('the exam sheet asks hours needed (Not sure when empty), and extra time once a figure is in', () => {
    let h = html('StudyExamSheet', { plan: 'p1', id: 'ea' }),
      t = text(h);
    expect(t).toContain('Hours needed');
    expect(h).toContain('placeholder="Not sure"');
    expect(t).not.toContain('Plan with extra time');
    A.saveStudyExam('p1', 'Part A', D(70), 'ea', { h: 60 });
    h = html('StudyExamSheet', { plan: 'p1', id: 'ea' });
    t = text(h);
    expect(h).toContain('value="60"');
    expect(t).toContain('Plan with extra time');
    expect(t).toContain('None +25% +50% +100%');
    expect(h).toMatch(/aria-checked="true"[^>]*>None</);
    // Not sure again clears it; removing the exam takes its figures with it.
    A.saveStudyExam('p1', 'Part A', D(70), 'ea', {});
    expect(cfg().settings.examPace).toBeUndefined();
    A.saveStudyExam('p1', 'Part A', D(70), 'ea', { h: 60, x: 50 });
    A.removeStudyExam('p1', 'ea');
    expect(cfg().settings.examPace).toBeUndefined();
  });
  it('a new exam gets its figures too, and cleaning keeps only sound ones', () => {
    expect(A.saveStudyExam('p1', 'Part B', D(140), undefined, { h: 40, x: 100 })).toBe(true);
    const id = studyPlans()[0]?.exams.find((e) => e.name === 'Part B')?.id as string;
    expect(cfg().settings.examPace?.p1?.[id]).toEqual({ h: 40, x: 100, on: MON });
    const c = cleanCfg({ settings: { examPace: { p1: { ea: { h: 50, x: 25 }, eb: { h: -3, x: 30 }, ec: 'x' } } } });
    expect(c.settings.examPace).toEqual({ p1: { ea: { h: 50, x: 25 } } });
    expect(cleanCfg({ settings: { examPace: ['x'] } }).settings.examPace).toBeUndefined();
  });
  it('the past never changes: the figures are about today only, and no target moves', () => {
    const before = JSON.stringify(cfg().settings.studyPlans);
    A.saveStudyExam('p1', 'Part A', D(70), 'ea', { h: 300, x: 100 });
    expect(JSON.stringify(cfg().settings.studyPlans)).toBe(before);
    expect(cfg().settings.studyMin).toBe(10);
  });
});

describe('block types and practice papers (audit "next in line"; AR 45, 46)', () => {
  it('Log time and the timer take an optional type; the session keeps it', () => {
    setNow(MON, '12:00');
    expect(text(html('LogTimeSheet'))).toContain('Type');
    expect(html('LogTimeSheet')).toContain('No type');
    expect(A.logStudy(30, '10:00', 'p1', undefined, { ty: 'recall' })).toBe(true);
    expect(readDay(MON).extra?.[0]).toMatchObject({ mins: 30, ty: 'recall' });
    // The timer: picked in its "···", for the next session.
    expect(text(html('StudyMenuSheet'))).toContain('Type');
    setTimerPick({ ty: 'q' });
    expect(text(html('StudyTimer'))).toContain('Questions');
    A.startStudy(undefined, '', 'p1', undefined, { ty: 'q' });
    expect(readDay(MON).run?.ty).toBe('q');
    expect(stopRun(MON, at(MON, '12:20'))).toBe(20);
    expect(readDay(MON).extra?.find((x) => x.mins === 20)?.ty).toBe('q');
    setTimerPick({ ty: null });
  });
  it('the week’s mix as counts in the weekly check, only once a session has a type', () => {
    setNow(D(4), '20:00');
    setUi({ date: D(4), week: MON });
    expect(text(html('PlanWeekPage'))).not.toContain('Study this week');
    A.logStudy(30, '09:00', 'p1', undefined, { ty: 'read' });
    A.logStudy(30, '10:00', 'p1', undefined, { ty: 'q' });
    A.logStudy(30, '11:00', 'p1', undefined, { ty: 'q' });
    A.logStudy(30, '12:00', 'p1');
    setUi({ date: D(2) });
    A.logStudy(60, '18:00', 'p1', undefined, { ty: 'paper' });
    expect(typeCounts(MON, D(4))).toEqual({ read: 1, q: 2, paper: 1 });
    expect(text(html('PlanWeekPage'))).toContain('Study this week Read 1 · Questions 2 · Timed paper 1');
    // Last week's, on Monday.
    setNow(D(7), '09:00');
    setUi({ date: D(7), week: D(7) });
    expect(text(html('PlanWeekPage'))).toContain('Study last week Read 1 · Questions 2 · Timed paper 1');
  });
  it('a practice paper: logged with its date and score, listed plainly on Study, changed and removed with Undo', () => {
    setNow(D(3), '12:00');
    setUi({ date: D(3) });
    expect(text(html('Study'))).not.toContain('Practice papers');
    expect(text(html('StudyMenuSheet'))).toContain('Log a practice paper');
    const blank = text(html('PaperSheet', { day: null, id: null }));
    expect(blank).toContain('Log a practice paper');
    expect(blank).toContain('Paper');
    expect(blank).toContain('Score');
    expect(A.savePaper({ n: '2024 Paper 1', d: D(1), sc: '54/80' })).toBe(true);
    expect(A.savePaper({ n: '2023 Paper 2', d: D(3) })).toBe(true);
    expect(readDay(D(1)).pp).toEqual([{ id: expect.any(String), n: '2024 Paper 1', sc: '54/80' }]);
    expect(papers().map((x) => x.n)).toEqual(['2023 Paper 2', '2024 Paper 1']);
    let t = text(html('Study'));
    expect(t).toContain('Practice papers');
    expect(t).toMatch(/2023 Paper 2 Thu 19 Nov .*2024 Paper 1 Tue 17 Nov · 54\/80/);
    // No trend, no verdict.
    expect(t).not.toMatch(/trend|improv|better|worse|pass/i);
    // Moved to another day: it leaves the first.
    const id = readDay(D(1)).pp?.[0]?.id as string;
    expect(A.savePaper({ n: '2024 Paper 1', d: D(2), sc: '60/80' }, { day: D(1), id })).toBe(true);
    expect(readDay(D(1)).pp).toBeUndefined();
    expect(readDay(D(2)).pp?.[0]).toMatchObject({ n: '2024 Paper 1', sc: '60/80' });
    expect(text(html('PaperSheet', { day: D(2), id }))).toContain('Remove this paper');
    A.removePaper(D(2), id);
    expect(readDay(D(2)).pp).toBeUndefined();
    t = text(html('Study'));
    expect(t).not.toContain('2024 Paper 1');
    // Refused: no name, or a date still to come.
    expect(A.savePaper({ n: ' ', d: D(1) })).toBe(false);
    expect(A.savePaper({ n: 'Later', d: D(4) })).toBe(false);
  });
  it('cleaning keeps types and papers, and drops junk', () => {
    const doc = cleanDoc('m-2026-11', {
      t: 1,
      data: {
        [MON]: {
          t: { s: { m: 30, k: 'study', l: 'Study', ty: 'read' } },
          extra: [{ id: 'x1', label: 'Study', kind: 'study', mins: 20, s: '10:00', e: '10:20', ty: 'nope' }],
          pp: [{ id: 'a1', n: 'Paper 1', sc: '62%' }, { id: 'a2', n: '' }, 'x'],
          run: { at: at(MON, '12:00'), ty: 'paper' },
        },
      },
    }).data as Record<string, Record<string, unknown>>;
    const day = doc[MON] as { t?: Record<string, { ty?: string }>; extra?: { ty?: string }[]; pp?: unknown[] };
    expect(day.t?.s?.ty).toBe('read');
    expect(day.extra?.[0]?.ty).toBeUndefined();
    expect(day.pp).toEqual([{ id: 'a1', n: 'Paper 1', sc: '62%' }]);
    expect((doc[MON]?.run as { ty?: string } | undefined)?.ty).toBe('paper');
  });
});

describe('topics with spaced reviews (AR 44, minimal: 1, 3 and 7 days)', () => {
  it('a plan’s topics are added and removed on its sheet, with Undo for a removal', () => {
    let t = text(html('StudyPlanSheet', { id: 'p1' }));
    expect(t).toContain('Topics');
    expect(t).toContain('New topic');
    expect(A.addTopic('p1', 'Topic A')).toBe(true);
    expect(A.addTopic('p1', 'topic a')).toBe(false);
    expect(A.addTopic('p1', 'Topic B')).toBe(true);
    expect(cfg().settings.topics).toEqual({ p1: ['Topic A', 'Topic B'] });
    t = text(html('StudyPlanSheet', { id: 'p1' }));
    expect(t).toContain('Topic A');
    expect(html('StudyPlanSheet', { id: 'p1' })).toContain('aria-label="Remove Topic B"');
    A.removeTopic('p1', 'Topic B');
    expect(cfg().settings.topics).toEqual({ p1: ['Topic A'] });
    // A new plan has no topics yet: they come once it is added.
    expect(text(html('StudyPlanSheet', { id: null }))).not.toContain('New topic');
  });
  it('Log time and the timer offer the plan’s topics; the session keeps its topic', () => {
    setNow(MON, '12:00');
    expect(text(html('LogTimeSheet'))).not.toContain('Topic');
    A.addTopic('p1', 'Topic A');
    expect(text(html('LogTimeSheet'))).toContain('Topic');
    expect(text(html('StudyMenuSheet'))).toContain('Topic');
    expect(A.logStudy(30, '10:00', 'p1', undefined, { tp: 'Topic A' })).toBe(true);
    expect(readDay(MON).extra?.[0]).toMatchObject({ tp: ['Topic A'] });
    A.startStudy(undefined, '', 'p1', undefined, { tp: 'Topic A', ty: 'recall' });
    expect(readDay(MON).run).toMatchObject({ tp: 'Topic A', ty: 'recall' });
    stopRun(MON, at(MON, '12:15'));
    expect(readDay(MON).extra?.find((x) => x.mins === 15)).toMatchObject({ tp: ['Topic A'], ty: 'recall' });
  });
  it('reviews come 1, 3 and 7 days after the first session, each done by a later session on or after its day', () => {
    expect(nextReview([], MON)).toBeNull();
    expect(nextReview([MON], MON)).toBe(D(1));
    // Not done on the day: still due, never piled up.
    expect(nextReview([MON], D(2))).toBe(D(1));
    expect(nextReview([MON, D(1)], D(1))).toBe(D(3));
    // Done late (day 5): the next is counted on from that day (review, 23 Dec).
    expect(nextReview([MON, D(1), D(5)], D(5))).toBe(D(9));
    expect(nextReview([MON, D(1), D(3), D(7)], D(7))).toBeNull();
  });
  it('shown on the plan card only, at most 5, in words: today, tomorrow, or the day', () => {
    A.addTopic('p1', 'Topic A');
    A.addTopic('p1', 'Topic B');
    setNow(MON, '12:00');
    A.logStudy(30, '10:00', 'p1', undefined, { tp: 'Topic A' });
    setNow(D(1), '12:00');
    setUi({ date: D(1) });
    A.logStudy(30, '10:00', 'p1', undefined, { tp: 'Topic A' });
    A.logStudy(30, '11:00', 'p1', undefined, { tp: 'Topic B' });
    expect(reviewsFor(PRACTICE, D(1))).toEqual([
      { topic: 'Topic B', due: D(2) },
      { topic: 'Topic A', due: D(3) },
    ]);
    const t = text(html('Study'));
    expect(t).toContain('Topic B · Review tomorrow');
    expect(t).toContain('Topic A · Review on Thu');
    setNow(D(3), '09:00');
    setUi({ date: D(3) });
    expect(text(html('Study'))).toContain('Topic B · Review today');
    // Nothing on a paused plan.
    A.pauseStudyPlan('p1', true);
    expect(text(html('Study'))).not.toContain('Review');
  });
  it('cleaning keeps topics and a session’s topic, and drops junk', () => {
    const c = cleanCfg({ settings: { topics: { p1: ['A', 'a', ' B ', 7, ''], 'bad id!': ['C'] } } });
    expect(c.settings.topics).toEqual({ p1: ['A', 'B'] });
    const doc = cleanDoc('m-2026-11', {
      t: 1,
      data: {
        [MON]: { t: { s: { m: 30, k: 'study', l: 'Study', tp: 'Topic B' } }, run: { at: at(MON, '12:00'), tp: 5 } },
      },
    }).data as Record<string, { t?: Record<string, { tp?: string[] }>; run?: { tp?: unknown } }>;
    expect(doc[MON]?.t?.s?.tp).toEqual(['Topic B']);
    expect(doc[MON]?.run?.tp).toBeUndefined();
  });
});

describe('an older app keeps what it can’t know (format 34)', () => {
  it('format 34 comes on top of workout extras’ 33, and food extras’ 35 on top of it', () => {
    // Plan by (format 36, 26 Dec) comes after them.
    expect([FMT_WORKOUT, FMT_STUDY2, FMT_LEAVE, FMT]).toEqual([33, 34, 35, 36]);
    expect(unknownTo('cfg', FMT_WORKOUT)).toEqual([
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'setup.plan',
    ]);
    expect(unknownTo('m-2026-11', FMT_WORKOUT)).toEqual(['study.more']);
    expect(needsStored('m-2026-11', FMT_WORKOUT)).toBe(true);
    // A format 34 save can't know the "Also leave out" ticks (format 35); nothing on a day is newer than 34.
    expect(needsStored('cfg', FMT_STUDY2)).toBe(true);
    expect(needsStored('m-2026-11', FMT_STUDY2)).toBe(false);
    expect(needsStored('cfg', FMT_LEAVE)).toBe(true);
    expect(needsStored('cfg', FMT)).toBe(false);
  });
  it('the settings come back on a save from format 33; a save at 34 is taken as it is', () => {
    const stored = cleanCfg({
      settings: { pom: true, pomLen: 45, hideClock: true, examPace: { p1: { ea: { h: 60 } } }, topics: { p1: ['A'] } },
    });
    const older = cleanCfg({ settings: { pom: true } });
    const back = cleanCfg(carryForward('cfg', older, stored, unknownTo('cfg', FMT_WORKOUT)));
    expect(back.settings).toMatchObject({
      pomLen: 45,
      hideClock: true,
      examPace: { p1: { ea: { h: 60 } } },
      topics: { p1: ['A'] },
    });
    const now = cleanCfg(carryForward('cfg', older, stored, unknownTo('cfg', FMT)));
    expect(now.settings.pomLen).toBeUndefined();
    expect(now.settings.topics).toBeUndefined();
  });
  it('a day’s papers, a session’s type and topic and a running timer’s parts come back on a save from 33', () => {
    const run = { at: at(MON, '12:00'), pom: 1, pl: 15, plus: [1], ty: 'q', tp: 'A' },
      was = {
        [MON]: {
          t: { s: { m: 30, k: 'study', l: 'Study', p: 'p1', ty: 'read', tp: 'A' } },
          extra: [{ id: 'x1', label: 'Study', kind: 'study', mins: 20, s: '10:00', e: '10:20', done: true, ty: 'q' }],
          pp: [{ id: 'a1', n: 'Paper 1', sc: '62%' }],
          run,
        },
      },
      older = {
        [MON]: {
          t: { s: { m: 30, k: 'study', l: 'Study', p: 'p1' } },
          extra: [{ id: 'x1', label: 'Study', kind: 'study', mins: 20, s: '10:00', e: '10:20', done: true }],
          run: { at: run.at, pom: 1 },
        },
      };
    expect(carryForward('m-2026-11', older, was, unknownTo('m-2026-11', FMT_WORKOUT))).toEqual(was);
    // At 34, a removal is the person's: taken as it is.
    expect(carryForward('m-2026-11', older, was, unknownTo('m-2026-11', FMT_STUDY2))).toEqual(older);
  });
});

describe('review fixes (23 Dec)', () => {
  it('the pace takes off the plan’s study logged since the hours were set', () => {
    A.saveStudyExam('p1', 'Part A', D(70), 'ea', { h: 60 });
    for (const w of [0, 7, 14, 21]) {
      setNow(D(w), '20:00');
      setUi({ date: D(w) });
      expect(A.logStudy(600, '08:00', 'p1')).toBe(true);
    }
    setNow(D(28), '12:00');
    setUi({ date: D(28) });
    const p = V.paceFor(studyPlans()[0] as StudyPlan, studyPlans()[0]?.exams[0] as never, D(28));
    // 60 h less the 40 h done; 6 weeks at 10 h a week still to come cover about 47 h.
    expect(p).toMatchObject({ need: 20, cover: 47, fits: true });
  });
  it('a plan’s weekly hours are shared evenly between its exams still to come', () => {
    plans([{ ...PRACTICE, exams: [...PRACTICE.exams, { id: 'eb', name: 'Part B', date: D(140) }] }]);
    A.saveStudyExam('p1', 'Part A', D(70), 'ea', { h: 50 });
    const plan = studyPlans()[0] as StudyPlan,
      p = V.paceFor(plan, plan.exams[0] as never, MON);
    // 5 h a week each for 10 weeks, less 15% and a half week in every 7.
    expect(p).toMatchObject({ cover: 39, fits: false });
  });
  it('a review done late moves the next one on from that day', () => {
    expect(nextReview([MON, D(9)], D(9))).toBe(D(11));
    expect(nextReview([MON, D(1)], D(1))).toBe(D(3));
    expect(nextReview([MON, D(1), D(3)], D(3))).toBe(D(7));
    // A session before a review's day is not that review.
    expect(nextReview([MON, D(1), D(2)], D(2))).toBe(D(3));
  });
  it('a practice paper dated before the plan began never opens days before it', () => {
    useDocs({ [D(-300)]: { pp: [{ id: 'a1', n: 'Old paper' }] } });
    expect(firstDay()).toBe(MON);
  });
  it('the doesn’t-fit choices: Change hours needed and A later sitting, stacked at full width', () => {
    A.saveStudyExam('p1', 'Part A', D(70), 'ea', { h: 100 });
    const t = text(html('Study'));
    expect(t).toContain('More hours a week Change hours needed A later sitting');
    expect(t).not.toContain('Fewer hours');
  });
  it('a second topic in one block keeps the first, and both get their reviews', () => {
    const win = { id: 's', from: 'block' as const, s: '18:00', e: '20:00', m: 120, p: 'p1', label: 'Study' },
      one = placeSession({}, { s: '18:00', e: '18:45', m: 45, tp: 'Topic A' }, [win], 'Study'),
      two = one && placeSession(one.day, { s: '19:00', e: '19:45', m: 45, tp: 'Topic B' }, [win], 'Study');
    expect(two?.day.t?.s?.tp).toEqual(['Topic A', 'Topic B']);
  });
  it('merging two phones: topics and hours needed from the other phone are kept', () => {
    const base = cleanCfg({ settings: {} }),
      mine = structuredClone(base) as Cfg,
      theirs = structuredClone(base) as Cfg;
    mine.settings = withStudyPlans(mine.settings, [PRACTICE], MON);
    theirs.settings = withStudyPlans(theirs.settings, [PRACTICE], MON);
    mine.settings.topics = { p1: ['Topic A'] };
    theirs.settings.topics = { p1: ['Topic A', 'Topic B'] };
    theirs.settings.examPace = { p1: { ea: { h: 60 } } };
    const m = mergePlan(mine, theirs, MON);
    expect(m.settings.topics).toEqual({ p1: ['Topic A', 'Topic B'] });
    expect(m.settings.examPace).toEqual({ p1: { ea: { h: 60 } } });
  });
});

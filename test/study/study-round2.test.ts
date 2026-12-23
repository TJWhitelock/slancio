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

beforeAll(async () => {
  await load('components/StudyTimer.tsx', 'StudyTimer');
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

void D;

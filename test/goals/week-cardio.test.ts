// Planned cardio counts where the week is added up (fine-comb audit 30 Dec, H4). Planned cardio has its own weekly
// target, the "Cardio 1 of 2" Exercise already shows, and a cardio tick counts under Exercise: in the day ring, Week
// review's columns and targets, the week's score (Today's last week, You), You's figures and Settings › Your day. Weeks
// frozen into the ledger keep the cardio target they were judged by; frozen days keep their judged counts. Made-up data
// only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { activityOn, workoutCount } from '../../src/app/lib/activity.ts';
import * as exCh from '../../src/app/lib/changes/exercise.ts';
import { judgeFor } from '../../src/app/lib/changes/dated.ts';
import { dayCounts, ledgerJudge, weekScore, weekStats, weekTargets } from '../../src/app/lib/dated.ts';
import { allDocs, cfg, putDay, putPlan, readDay } from '../../src/app/lib/docs.ts';
import { cardioWeekOf } from '../../src/app/lib/exercise.ts';
import { cleanHistory, compactHistory, type DatedCfg, ledgerOf } from '../../src/app/lib/history.ts';
import { ringParts } from '../../src/app/lib/plan.ts';
import { hasAnyData } from '../../src/app/lib/progress.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { nextWeekTip, review } from '../../src/app/lib/week.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { LEDGER_WEEK } from '../../src/shared/model/history.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

const WEEK = addD(MON, 28); // a Monday, the plan's fifth week
type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
beforeAll(async () => {
  const load = async (file: string, name: string): Promise<void> => {
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
    )) as Record<string, Screen>;
    S[name] = m[name] as Screen;
  };
  await load('views/You.tsx', 'YouTab');
  await load('views/Week.tsx', 'Week');
  await load('views/settings/schedule.tsx', 'Schedule');
  await load('views/train/Home.tsx', 'Train');
  await load('views/Progress.tsx', 'Trends');
});
const html = (name: string): string => renderToStaticMarkup(createElement(S[name] as Screen));
const at = (d: string, hhmm = '12:00'): void => void vi.setSystemTime(new Date(`${d}T${hhmm}:00`));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at(addD(WEEK, 3));
  setUi({ date: addD(WEEK, 3), tab: 'today', you: 'progress', week: WEEK });
});
afterEach(() => vi.useRealTimers());

/** A runner (persona e): Exercise on, no lifts, no classes, no study, no activity minutes target; three runs a week. */
function useRunner(perWeek = 3, tweak: (c: Cfg) => void = () => {}): void {
  useDocs({}, (c) => {
    c.settings.lifts = 0;
    c.settings.pilates = 0;
    c.settings.brisk = 0;
    c.settings.track = { ...c.settings.track, study: false, food: 'meals' };
    for (let d = 0; d < 7; d++) c.schedule[d] = (c.schedule[d] ?? []).filter((b) => b.kind !== 'gym');
    tweak(c);
  });
  const r = saveCardio(cfg(), { ...defaultCardio(MON), acts: ['run'], perWeek }, MON);
  if (!r.ok) throw new Error(r.problem);
  putPlan(r.cfg);
}
/** A lifter who runs too (persona a): the default three workouts and a class, plus two runs a week. */
function useLifter(): void {
  useDocs({}, (c) => {
    c.settings.brisk = 0;
    c.settings.track = { ...c.settings.track, study: false, food: 'meals' };
  });
  const r = saveCardio(cfg(), { ...defaultCardio(MON), acts: ['run'], perWeek: 2 }, MON);
  if (!r.ok) throw new Error(r.problem);
  putPlan(r.cfg);
}
const sessions = (ws = WEEK) => cardioWeekOf(ws)?.sessions ?? [];
const tick = (n: number, ws = WEEK): void => {
  const s = sessions(ws)[n];
  if (!s) throw new Error('no session');
  expect(exCh.tickCardio(s.date, { id: s.id, act: s.act }, { mins: 30 }).ok).toBe(true);
};

describe('the week: planned cardio has its own target, under Exercise', () => {
  it('a runner who ticks one of three runs: Cardio 1 of 3, and the week scores it (not "nothing to count")', () => {
    useRunner();
    expect(sessions().length).toBe(3);
    tick(0);
    expect(weekTargets(WEEK)).toEqual([{ k: 'cardio', label: 'Cardio', done: 1, of: 3, unit: 'n' }]);
    const st = weekStats(WEEK);
    expect([st.cardio, st.cardioTarget]).toEqual([1, 3]);
    expect(weekScore(WEEK, addD(WEEK, 6))?.pct).toBe(0.33);
  });
  it('a lifter with a run ticked and no lifts: last week is not 0%, and the review names the run', () => {
    useLifter();
    tick(0);
    const ts = weekTargets(WEEK);
    expect(ts.map((x) => x.k)).toEqual(['lifts', 'class', 'cardio']);
    expect(ts.find((x) => x.k === 'cardio')).toMatchObject({ done: 1, of: 2 });
    // Today's last week, on the Monday after.
    const rv = review(addD(WEEK, 7), 9);
    expect(rv?.pct).toBeGreaterThan(0);
    expect(rv?.win).toBe('One of two cardio sessions done.');
  });
  it('the tip for a week short of its cardio is one that can be done: plan the times', () => {
    useRunner();
    at(addD(WEEK, 8));
    expect(nextWeekTip(WEEK)).toBe('Plan times for next week’s three cardio sessions now, so each has a slot.');
  });
  it('persona round 2, item 11: the tip counts next week’s sessions (one: “a time”, “it”)', () => {
    useRunner(1);
    at(addD(WEEK, 8));
    expect(nextWeekTip(WEEK)).toBe('Plan a time for next week’s cardio session now, so it has a slot.');
    expect(review(addD(WEEK, 7), 9)?.tip).toBe('Plan a time for next week’s cardio session now, so it has a slot.');
  });
  it('a day off leaves its session out of the target, as Today leaves it off the day', () => {
    useRunner();
    const s = sessions()[1];
    if (!s) throw new Error('no session');
    putDay(s.date, { ...readDay(s.date), off: 'Sick day' });
    expect(weekTargets(WEEK)).toEqual([{ k: 'cardio', label: 'Cardio', done: 0, of: 2, unit: 'n' }]);
  });
  it('the score counts ticks up to the day asked, as the other targets do', () => {
    useRunner();
    tick(0);
    tick(2);
    const first = sessions()[0]?.date as string;
    expect(weekTargets(WEEK, first)[0]).toMatchObject({ done: 1, of: 3 });
  });
});

describe('counting (review of F1): any session logged that week counts, up to the target, as lifts do', () => {
  it('one logged on a day with nothing planned counts towards Cardio n of m', () => {
    useRunner();
    const free = addD(WEEK, 6);
    expect(sessions().some((x) => x.date === free)).toBe(false);
    expect(exCh.tickCardio(free, { id: 'x1', act: 'run' }, { mins: 20 }).ok).toBe(true);
    expect(weekTargets(WEEK)).toEqual([{ k: 'cardio', label: 'Cardio', done: 1, of: 3, unit: 'n' }]);
    expect([weekStats(WEEK).cardio, weekStats(WEEK).cardioTarget]).toEqual([1, 3]);
  });
  it('never more than the target: five logged against three planned is 3 of 3', () => {
    useRunner();
    for (let i = 0; i < 5; i++)
      expect(exCh.tickCardio(addD(WEEK, i), { id: `x${i}`, act: 'run' }, { mins: 20 }).ok).toBe(true);
    expect(weekTargets(WEEK)[0]).toMatchObject({ done: 3, of: 3 });
    setUi({ tab: 'gym' });
    expect(html('Train')).toMatch(/<span class="what">Cardio<\/span><\/span><span class="val num">3 of 3<\/span>/);
    expect(html('YouTab')).toMatch(/<dt>Cardio<\/dt><dd class="num"><b>3 of 3<\/b>/);
  });
  it('up to the day asked: a later one isn’t counted yet', () => {
    useRunner();
    expect(exCh.tickCardio(addD(WEEK, 5), { id: 'x1', act: 'run' }, { mins: 20 }).ok).toBe(true);
    expect(weekTargets(WEEK, addD(WEEK, 4))[0]).toMatchObject({ done: 0, of: 3 });
  });
});

describe('the day: a cardio tick counts under Exercise, not Plan', () => {
  it('planned and ticked: the ring’s Exercise part, never its Plan part', () => {
    useRunner();
    const s = sessions()[0];
    if (!s) throw new Error('no session');
    const before = ringParts(dayCounts(s.date));
    expect(before.train).toEqual({ done: 0, total: 1 });
    tick(0);
    const p = ringParts(dayCounts(s.date));
    expect(p.train).toEqual({ done: 1, total: 1 });
    expect(p.plan.total).toBe(before.plan.total);
  });
  it('one logged that wasn’t planned adds to Exercise too', () => {
    useRunner();
    const free = addD(WEEK, 6);
    expect(sessions().some((x) => x.date === free)).toBe(false);
    expect(exCh.tickCardio(free, { id: 'x1', act: 'run' }, { mins: 20 }).ok).toBe(true);
    expect(ringParts(dayCounts(free)).train).toEqual({ done: 1, total: 1 });
  });
});

describe('screens', () => {
  it('Week review: Cardio in the targets, the run under Exercise, habits under Habits (not Move)', () => {
    useRunner();
    tick(0);
    at(addD(WEEK, 6));
    const h = html('Week');
    expect(h).toContain('<span>Cardio</span>');
    expect(h).toContain('33%');
    expect(h).not.toContain('Nothing to count yet');
    expect(h).toContain('>Habits</span>');
    expect(h).not.toContain('>Move</span>');
    expect(h).toContain('>Exercise</span>');
  });
  it('You: the run counts as a workout, the week has a Cardio figure, and Week review has a score', () => {
    useRunner();
    tick(0);
    expect(workoutCount()).toBe(1);
    expect(hasAnyData()).toBe(true);
    const h = html('YouTab');
    expect(h).toContain('1 workout');
    expect(h).not.toContain('0 workouts');
    expect(h).toContain('<dt>Cardio</dt>');
    expect(h).not.toContain('0 of 0');
    expect(h).not.toContain('Nothing to count yet');
    // The history it counts is the one listed under History.
    expect(activityOn(sessions()[0]?.date as string, addD(WEEK, 3)).map((x) => x.kind)).toEqual(['cardio']);
  });
  it('Exercise’s This week reads the same count as the target', () => {
    useRunner();
    tick(0);
    const s = sessions()[1];
    if (!s) throw new Error('no session');
    putDay(s.date, { ...readDay(s.date), off: 'Sick day' });
    setUi({ tab: 'gym' });
    expect(html('Train')).toMatch(/<span class="what">Cardio<\/span><\/span><span class="val num">1 of 2<\/span>/);
  });
  it('Settings › Your day: a run day names this week’s run, not "Nothing planned"; no line about zero workouts', () => {
    useRunner();
    const days = new Set(sessions(addD(WEEK, -7 * 0)).map((x) => x.date));
    expect(days.size).toBe(3);
    at(WEEK);
    const h = html('Schedule');
    // A runner with no lifts or classes: no "Zero workout days for zero workouts a week." (review of F1).
    expect(h).not.toMatch(/[Zz]ero workout/);
    expect(h).not.toContain('workout days for');
    // Every weekday with a run in the usual week says so (set-up audit W12).
    const rows = [...h.matchAll(/<button[^>]*data-opener="wd-(\d)"[\s\S]*?<\/button>/g)];
    expect(rows.length).toBe(7);
    for (const r of rows) {
      const d = addD(WEEK, (Number(r[1]) + 6) % 7);
      if (days.has(d)) {
        expect(r[0]).not.toContain('Nothing planned');
        // The usual week's session by name (set-up audit W12: no "This week:" left-overs).
        expect(r[0]).toMatch(/[A-Z][a-z]+ (run|repeats)|Intervals/);
        expect(r[0]).not.toContain('This week:');
      } else expect(r[0]).not.toContain('This week');
    }
  });
  it('Settings › Your day: a lifter still has the line about workout days', () => {
    useLifter();
    at(WEEK);
    expect(html('Schedule')).toMatch(/workout days for three workouts and one/);
  });
  it('Trends: no Workouts tile for a runner with no lifts, as You has none; a lifter keeps it', () => {
    useRunner();
    tick(0);
    at(addD(WEEK, 6));
    setUi({ range: '1m' });
    expect(html('Trends')).not.toContain('<dt>Workouts</dt>');
    useLifter();
    tick(0);
    expect(html('Trends')).toContain('<dt>Workouts</dt>');
  });
  it('Trends: a Cardio tile, done against its share of the target, as You counts it', () => {
    useRunner();
    tick(0);
    tick(1);
    at(addD(WEEK, 6));
    setUi({ range: '1m' });
    const h = html('Trends');
    expect(h).toMatch(/<dt>Cardio<\/dt><dd class="num"><b>2<\/b> <small>\/ \d+<\/small>/);
  });
});

describe('the ledger: frozen weeks keep the cardio target they were judged by', () => {
  const TODAY = addD(MON, 50);
  function compactAll(): void {
    at(TODAY);
    allDocs().cfg = { t: 1, data: compactHistory(cfg(), judgeFor(TODAY), { from: MON, today: TODAY, target: 0 }) };
  }
  function saveAndLoad(): void {
    const saved = JSON.parse(JSON.stringify(cfg())) as DatedCfg;
    allDocs().cfg = { t: 1, data: { ...cleanCfg(saved), history: cleanHistory(saved.history) } as Cfg };
  }
  it('a week row holds its cardio target (the ninth number); the target, the score and the days stay after compaction, a save and a load', () => {
    useRunner();
    tick(0);
    tick(1);
    at(addD(WEEK, 9));
    // A later change to the plan: four runs a week from today.
    const r = saveCardio(cfg(), { ...defaultCardio(MON), acts: ['run'], perWeek: 4 }, addD(WEEK, 7));
    if (!r.ok) throw new Error(r.problem);
    putPlan(r.cfg);
    const days = Array.from({ length: 7 }, (_, i) => addD(WEEK, i)),
      counts = days.map((d) => dayCounts(d)),
      targets = weekTargets(WEEK),
      score = weekScore(WEEK, TODAY);
    expect(targets).toEqual([{ k: 'cardio', label: 'Cardio', done: 2, of: 3, unit: 'n' }]);
    compactAll();
    const row = ledgerOf(cfg())?.weeks[WEEK];
    expect(row?.length).toBe(LEDGER_WEEK);
    expect(LEDGER_WEEK).toBe(9);
    expect(row?.[8]).toBe(3);
    expect(weekTargets(WEEK)).toEqual(targets);
    expect(weekScore(WEEK, TODAY)).toEqual(score);
    expect(days.map((d) => dayCounts(d))).toEqual(counts);
    saveAndLoad();
    expect(weekTargets(WEEK)).toEqual(targets);
    expect(days.map((d) => dayCounts(d))).toEqual(counts);
  });
  it('a frozen week reads its kept target: five logged against a kept 3 is 3 of 3, whatever the plan now gives', () => {
    // A week frozen with a cardio target of 3 (areas: Exercise and meals), while the plan now has four runs a week.
    const logs = Object.fromEntries(
      [0, 1, 2, 3, 4].map((i) => [addD(WEEK, i), { cardio: [{ id: `x${i}`, act: 'run' as const, mins: 20 }] }]),
    );
    useDocs(logs, (c) => {
      c.settings.lifts = 0;
      c.settings.pilates = 0;
      c.settings.brisk = 0;
      c.settings.track = { ...c.settings.track, study: false, food: 'meals' };
      for (let d = 0; d < 7; d++) c.schedule[d] = (c.schedule[d] ?? []).filter((b) => b.kind !== 'gym');
    });
    const r = saveCardio(cfg(), { ...defaultCardio(MON), acts: ['run'], perWeek: 4 }, MON);
    if (!r.ok) throw new Error(r.problem);
    putPlan({
      ...r.cfg,
      history: {
        v: 1,
        changes: [],
        ledger: {
          from: WEEK,
          until: addD(WEEK, 7),
          days: {},
          targets: {},
          weeks: { [WEEK]: [0, 0, 0, 0, 0, 65, 99, 0, 3] },
        },
      },
    } as Cfg);
    expect(cardioWeekOf(WEEK)?.sessions.length).toBe(4);
    expect(weekTargets(WEEK)).toEqual([{ k: 'cardio', label: 'Cardio', done: 3, of: 3, unit: 'n' }]);
    expect([weekStats(WEEK).cardio, weekStats(WEEK).cardioTarget]).toEqual([3, 3]);
  });
  it('the judge’s week row is full length', () => {
    useRunner();
    expect(ledgerJudge(TODAY).week(WEEK).length).toBe(LEDGER_WEEK);
  });
});

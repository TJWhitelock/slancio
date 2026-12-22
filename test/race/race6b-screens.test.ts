// Race plans 6b on screen (mockups 6–8 and 10, Recommended), with the clock pinned: F2's walk breaks in long runs (a
// switch and its run and walk minutes on the plan page, the run/walk timer on the long run's sheet), F3's recent time,
// G's steps in hard sessions and their two switches, and ride and swim plans' words. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hardSteps } from '../../src/app/lib/cardiowords.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { type CardioPlan, defaultCardio, startRunsNow, weekPlan } from '../../src/shared/model/cardio.ts';
import { addD, dow, wkStart } from '../../src/shared/model/dates.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { type Goal, goalStart, recentWords, runningFor } from '../../src/shared/model/goalplan.ts';
import { walkParts, whereIn } from '../../src/shared/model/runwalk.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
const load = async (file: string, name: string): Promise<void> => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  S[name] = m[name] as Screen;
};
beforeAll(async () => {
  await load('views/train/Cardio.tsx', 'CardioPlanPage');
  await load('components/sheets/cardio.tsx', 'CardioLogSheet');
  await load('components/sheets/goal.tsx', 'RecentSheet');
  await load('components/sheets/goal.tsx', 'GoalSheet');
});
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(S[name] as Screen, props));
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');

// A Saturday five weeks into a half marathon plan, with the clock at 08:00.
const START = addD(MON, 21);
const TODAY = addD(START, 7 * 5 + 5);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T08:00:00`));
  setUi({ date: TODAY, sheet: null });
});
afterEach(() => vi.useRealTimers());

const HALF: Goal = { dist: 'half', date: addD(START, 7 * 13 + 6), days: [2, 4, 6], longDay: 6, from: 60, start: START };
function withPlan(goal: Goal, more: Partial<CardioPlan> = {}): void {
  useDocs({}, (c: Cfg) => {
    c.settings.start = START;
    const r = saveCardio(c, { ...defaultCardio(START), own: true, goal, ...more }, START);
    if (!r.ok) throw new Error(r.problem);
    Object.assign(c, r.cfg);
  });
}

describe('F2: walk breaks in long runs', () => {
  it('long runs as run and walk parts, the last cut to fit', () => {
    const ps = walkParts(23, [9, 1]);
    expect(ps).toEqual([
      { k: 'run', m: 9 },
      { k: 'walk', m: 1 },
      { k: 'run', m: 9 },
      { k: 'walk', m: 1 },
      { k: 'run', m: 3 },
    ]);
    expect(whereIn(ps, 9 * 60 + 30)).toMatchObject({ part: { k: 'walk', m: 1 }, at: 1, left: 30 });
    expect(whereIn(ps, 23 * 60).done).toBe(true);
  });
  it('the plan page: the switch, off to start, and the run and walk minutes once it is on', () => {
    withPlan(HALF);
    let t = text(html('CardioPlanPage'));
    expect(t).toContain('Walk breaks in long runs');
    expect(t).not.toContain('Run and walk');
    withPlan({ ...HALF, wr: [4, 1] });
    const h = html('CardioPlanPage');
    t = text(h);
    expect(h).toMatch(
      /role="switch" aria-checked="true"[^>]*><span class="lbl"><span class="what">Walk breaks in long runs/,
    );
    expect(t).toContain('Run and walk 4 min, 1 min');
    // The long run says it, in this week's list.
    expect(t).toContain('run 4 min, walk 1 min');
  });
  it('a finish plan with planned walk breaks has the switch on at 9 and 1', () => {
    withPlan({ ...HALF, walk: true });
    expect(text(html('CardioPlanPage'))).toContain('Run and walk 9 min, 1 min');
  });
  it('not on a ride plan', () => {
    withPlan({ ...HALF, dist: 'ride100', from: 75 });
    expect(text(html('CardioPlanPage'))).not.toContain('Walk breaks');
  });
  it('the long run’s sheet today: Start the timer, then the timer', () => {
    withPlan({ ...HALF, wr: [9, 1] });
    const id = `g${dow(TODAY)}`,
      t = text(html('CardioLogSheet', { d: TODAY, id }));
    expect(t).toContain('Start the timer');
    expect(t).toContain('Done as planned');
    expect(t).toContain('run 9 min, walk 1 min');
    // Without walk breaks, no timer; on another day, none either.
    withPlan(HALF);
    expect(text(html('CardioLogSheet', { d: TODAY, id }))).not.toContain('Start the timer');
    withPlan({ ...HALF, wr: [9, 1] });
    expect(text(html('CardioLogSheet', { d: addD(TODAY, 7), id }))).not.toContain('Start the timer');
  });
});

describe('F3: a recent time', () => {
  const R = { d: '5k' as const, mins: 30, on: addD(TODAY, -9), course: 'same' as const };
  it('an “about” line for the plan’s distance, never compared', () => {
    expect(recentWords(R, '10k')).toBe('About 63 minutes for 10k, on a similar course.');
    expect(recentWords({ ...R, d: '10k', mins: 63 }, 'half')).toBe(
      'About 2 h 20 min for a half marathon, on a similar course.',
    );
    expect(recentWords({ ...R, d: '10k', mins: 63 }, '10k')).toBe('About 63 minutes for 10k, on a similar course.');
    expect(recentWords({ ...R, course: 'hilly' }, '10k')).toBe(
      'About 63 minutes for 10k, on a course like the one you ran.',
    );
  });
  it('on 10k and half plans only: Add a recent time, then the line on its row', () => {
    withPlan(HALF);
    expect(text(html('CardioPlanPage'))).toContain('Add a recent time');
    withPlan({ ...HALF, dist: '10k', from: 40 });
    expect(text(html('CardioPlanPage'))).toContain('Add a recent time');
    withPlan({ ...HALF, dist: 'marathon', from: 120 });
    expect(text(html('CardioPlanPage'))).not.toContain('recent time');
    withPlan({ ...HALF, dist: '5k', from: 30 });
    expect(text(html('CardioPlanPage'))).not.toContain('recent time');
    withPlan({ ...HALF, recent: { ...R, d: '10k', mins: 63 } });
    const t = text(html('CardioPlanPage'));
    expect(t).toContain('Recent time About 2 h 20 min for a half marathon, on a similar course.');
    expect(t).not.toContain('Add a recent time');
  });
  it('the sheet: distance, time, when and course, with the line once there is a time', () => {
    withPlan({ ...HALF, recent: { ...R, d: '10k', mins: 63 } });
    const t = text(html('RecentSheet'));
    for (const w of [
      'Add a recent time',
      'Distance',
      '5k',
      '10k',
      'Half',
      'Time in minutes',
      'When',
      'Course',
      'Similar',
      'Hillier',
      'Flatter',
    ])
      expect(t).toContain(w);
    expect(t).toContain('About 2 h 20 min for a half marathon, on a similar course.');
    withPlan(HALF);
    expect(text(html('RecentSheet'))).not.toContain('About');
    // Nothing on a marathon plan.
    withPlan({ ...HALF, dist: 'marathon', from: 120 });
    expect(html('RecentSheet')).toBe('');
  });
});

describe('F4: from set-up into Train for something', () => {
  it('How long you’ve been running from the running level, as the day it was given has it', () => {
    expect(runningFor('new', addD(TODAY, -20), TODAY)).toBe('newer');
    expect(runningFor('new', addD(TODAY, -120), TODAY)).toBeNull();
    expect(runningFor('lots', addD(TODAY, -2), TODAY)).toBe('longer');
    expect(runningFor('some', addD(TODAY, -100), TODAY)).toBe('longer');
    expect(runningFor('some', addD(TODAY, -10), TODAY)).toBeNull();
    expect(runningFor(undefined, undefined, TODAY)).toBeNull();
  });
  it('the goal sheet starts with it picked when there is no plan yet', () => {
    useDocs({}, (c: Cfg) => {
      c.settings.start = START;
      const r = saveCardio(c, { ...defaultCardio(START), runLevel: 'new', runFrom: addD(TODAY, -7) }, START);
      if (!r.ok) throw new Error(r.problem);
      Object.assign(c, r.cfg);
    });
    expect(html('GoalSheet')).toMatch(/aria-checked="true"[^>]*>Under 6 months</);
    useDocs({}, (c: Cfg) => {
      c.settings.start = START;
    });
    expect(html('GoalSheet')).not.toMatch(/aria-checked="true"[^>]*>(Under 6 months|6 months or more)</);
  });
  it('running that starts later: the plan starts that week, its runs before that day left out; Start now moves it', () => {
    const rs = addD(wkStart(TODAY), 9);
    expect(goalStart(TODAY, rs)).toBe(wkStart(rs));
    expect(goalStart(TODAY, addD(TODAY, -3))).toBe(wkStart(TODAY));
    // The start week: runs on the plan's days from runStart (a Wednesday) on.
    const g: Goal = { ...HALF, days: [1, 4, 6], start: wkStart(rs), date: addD(wkStart(rs), 7 * 13 + 6) },
      plan: CardioPlan = { ...defaultCardio(START), own: true, goal: g, runStart: rs };
    const days = weekPlan({ plan, date: rs }).sessions.map((s) => s.date);
    expect(days.every((d) => d >= rs)).toBe(true);
    expect(days.length).toBe(2);
    expect(startRunsNow(plan, TODAY).goal?.start).toBe(wkStart(TODAY));
  });
});

describe('G: steps in hard sessions', () => {
  const TUE = addD(TODAY, 3);
  const onTue = (): void => {
    vi.setSystemTime(new Date(`${TUE}T08:00:00`));
    setUi({ date: TUE, sheet: null });
  };
  const hard = {
    act: 'run' as const,
    type: 'intervals' as const,
    fmt: 'i400' as const,
    hard: true,
    desc: '6 × 400 m, 90 s rest',
  };
  it('the steps, the last one “if you like”; either switch hides its part', () => {
    expect(hardSteps(hard, undefined)).toBe(
      '10 min easy · 3 pick-ups · 6 × 400 m, 90 s rest · 5 min easy, if you like',
    );
    expect(hardSteps(hard, { noStart: true })).toBe('6 × 400 m, 90 s rest · 5 min easy, if you like');
    expect(hardSteps(hard, { noAfter: true })).toBe('10 min easy · 3 pick-ups · 6 × 400 m, 90 s rest');
    expect(hardSteps(hard, { noStart: true, noAfter: true })).toBeNull();
    const tempo = { ...hard, type: 'tempo' as const, desc: '20 min steady but hard, short phrases only' };
    expect(hardSteps({ ...tempo, fmt: undefined }, undefined)).toContain('· 20 min steady but hard');
    // Your own week's hard effort, an easy run, a class and the race have none.
    expect(hardSteps({ ...tempo, fmt: undefined, desc: 'hard effort' }, undefined)).toBeNull();
    expect(hardSteps({ ...hard, type: 'easy', hard: false }, undefined)).toBeNull();
    expect(hardSteps({ ...hard, act: 'class' }, undefined)).toBeNull();
    expect(hardSteps({ ...hard, id: 'race' }, undefined)).toBeNull();
  });
  it('on the hard session’s sheet, above Done as planned, which needs none of them', () => {
    onTue();
    withPlan(HALF);
    const h = html('CardioLogSheet', { d: TUE, id: 'g2' }),
      t = text(h);
    expect(t).toContain(
      'Steps 10 min easy · 3 pick-ups · 20 min steady but hard, short phrases only · 5 min easy, if you like',
    );
    expect(t.indexOf('Steps')).toBeLessThan(t.indexOf('Done as planned'));
    withPlan(HALF, { steps: { noStart: true } });
    expect(text(html('CardioLogSheet', { d: TUE, id: 'g2' }))).toContain(
      'Steps 20 min steady but hard, short phrases only · 5 min easy, if you like',
    );
    // An easy run's sheet has no steps.
    expect(text(html('CardioLogSheet', { d: addD(TUE, 2), id: 'g4' }))).not.toContain('Steps');
  });
  it('two switches on the plan page, on to start', () => {
    withPlan(HALF);
    const h = html('CardioPlanPage');
    expect(text(h)).toContain(
      'Steps in hard sessions Easy start and pick-ups 10 min easy, then 3 pick-ups Easy minutes after 5 min, if you like',
    );
    expect(h.match(/role="switch" aria-checked="true"[^>]*><span class="lbl"><span class="what">Easy/g)?.length).toBe(
      2,
    );
    withPlan(HALF, { steps: { noAfter: true } });
    expect(html('CardioPlanPage')).toMatch(
      /role="switch" aria-checked="false"[^>]*><span class="lbl"><span class="what">Easy minutes after/,
    );
    // A plan with no hard session (a newer runner's) has no switches.
    withPlan({ ...HALF, dist: '10k', from: 40, newer: true });
    expect(text(html('CardioPlanPage'))).not.toContain('Steps in hard sessions');
  });
});

describe('ride and pool-swim goals on screen', () => {
  const RIDE: Goal = { ...HALF, dist: 'ride100', from: 75 };
  const SWIM: Goal = { ...HALF, dist: 'swim1500', from: 600 };
  it('Train for something: one grouped What for list, nothing picked', () => {
    useDocs({}, (c: Cfg) => {
      c.settings.start = START;
    });
    const h = html('GoalSheet'),
      t = text(h);
    expect(t).toContain(
      'What for Run 5k 10k Half marathon Marathon Ride 50 km ride 100 km ride 160 km ride Pool swim 1500 m swim 3.8 km swim',
    );
    expect(h).not.toContain('aria-checked="true"');
  });
  it('a ride goal asks for rides, with no running questions', () => {
    withPlan(RIDE);
    const t = text(html('GoalSheet'));
    for (const w of [
      'Event day',
      'Your longest ride in the last 30 days, in minutes',
      'Days you can ride',
      'Long ride on',
    ])
      expect(t).toContain(w);
    expect(t).not.toContain('How long you’ve been running');
    expect(t).toContain('Long rides step up by about a fifth at most, with an easier week after every four. Rides on');
    expect(t).toContain('Your longest ride reaches 3 h 35 min before the taper.');
    expect(t).toContain('Long ride 3 h 35 min');
    expect(t).toContain('Event week');
  });
  it('a swim goal asks in metres', () => {
    withPlan(SWIM);
    const t = text(html('GoalSheet'));
    expect(t).toContain('Your longest swim without stopping in the last 30 days, in metres');
    expect(t).toContain('Long swim 700 m');
    expect(t).toContain('Swims on');
  });
  it('the plan page: the event, its weeks, and no running parts', () => {
    withPlan(RIDE);
    const t = text(html('CardioPlanPage'));
    expect(t).toContain('Training for 100 km ride ·');
    expect(t).toContain('Long ride 3 hours');
    expect(t).toContain('Event week');
    expect(t).toContain('Add a run, swim, row or class');
    for (const w of ['Walk breaks', 'Pick-ups', 'recent time', 'No runs logged', 'Make this week lighter'])
      expect(t).not.toContain(w);
    withPlan(SWIM);
    expect(text(html('CardioPlanPage'))).toContain('Long swim 1000 m');
  });
});

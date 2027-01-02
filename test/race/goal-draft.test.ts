// One goal builder for set-up and Train for something (Tom, 1 Jan): the answers make the goal, the plan and the date
// check's choices the same way wherever they are asked. Go further is a finish plan; Get quicker adds a harder session
// most build weeks, once the easy weeks a new or returning person has are past and the long run is 30 minutes or more.
// Easy runs never go past the week's long one. The sheet starts from set-up's answers, shown as "From your set-up".
// Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD, today, wkStart } from '../../src/shared/model/dates.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { withRunExp } from '../../src/shared/model/experience.ts';
import {
  aimReason,
  fromSetUp,
  type GoalAnswers,
  goalMissing,
  goalOf,
  goalProblem,
  NO_GOAL,
  quickDaysLine,
  STARTER_WHY,
  starterOf,
} from '../../src/shared/model/goaldraft.ts';
import { buildGoal, cleanGoal, type Goal, recentOk } from '../../src/shared/model/goalplan.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const A = (o: Partial<GoalAnswers> = {}): GoalAnswers => ({
  ...NO_GOAL,
  aim: 'further',
  dist: '10k',
  dated: 'none',
  from: '40',
  newer: 'longer',
  days: [2, 4, 6],
  longDay: 6,
  ...o,
});
const ctx = { today: MON, pace: null };
const hardWeeks = (g: Goal | null): number[] =>
  g
    ? buildGoal(g)
        .weeks.filter((w) => w.hard)
        .map((w) => w.no)
    : [];

describe('the answers make the goal', () => {
  it('nothing until every answer is in, and Save names what is missing, in order', () => {
    expect(goalOf({ ...NO_GOAL }, ctx).goal).toBeNull();
    expect(goalMissing({ ...NO_GOAL })).toEqual([
      'what you’re training for',
      'Go further or Get quicker',
      'the date',
      'your longest run',
      'the days you could run',
    ]);
    // How long you've been running: once a run distance is picked.
    expect(goalMissing({ ...NO_GOAL, dist: 'half' })).toContain('how long you’ve been running');
    expect(goalMissing(A())).toEqual([]);
    expect(goalOf(A({ aim: 'fitness' }), ctx).goal).toBeNull();
  });
  it('Go further: a finish plan, no hard session', () => {
    const g = goalOf(A(), ctx).final;
    expect(g).toMatchObject({ dist: '10k', from: 40, days: [2, 4, 6], longDay: 6, start: MON });
    expect(g?.aim).toBeUndefined();
    expect(hardWeeks(g)).toEqual([]);
  });
  it('Get quicker: a harder session most build weeks; none with two run days (and the line says why)', () => {
    const g = goalOf(A({ aim: 'quicker' }), ctx).final;
    expect(g?.aim).toBe('quicker');
    expect(hardWeeks(g).length).toBeGreaterThan(0);
    expect(hardWeeks(goalOf(A({ aim: 'quicker', days: [3, 6] }), ctx).final)).toEqual([]);
    expect(quickDaysLine('run')).toBe('A harder run needs 3 run days a week.');
  });
  it('Get quicker waits for a returner’s easy weeks, and for a long run of 30 minutes or more', () => {
    // Tom: back after a break, 4 easy weeks, a long run of 20 minutes today.
    const g = goalOf(A({ aim: 'quicker', from: '20' }), { ...ctx, easyWks: 4 }).final;
    expect(g?.easyWks).toBe(4);
    const hard = hardWeeks(g);
    expect(hard[0]).toBeGreaterThanOrEqual(5);
    for (const w of buildGoal(g as Goal).weeks) if (w.hard) expect(w.long ?? 0).toBeGreaterThanOrEqual(30);
  });
  it('easy runs never longer than the week’s long run (a 20-minute start)', () => {
    const g = goalOf(A({ from: '20' }), ctx).final as Goal,
      w1 = buildGoal(g).weeks[0];
    expect(w1?.long).toBe(25);
    expect(w1?.easy).toBeLessThanOrEqual(w1?.long ?? 0);
    expect(buildGoal({ ...g, from: 20 }).weeks.every((w) => w.long == null || w.easy <= w.long)).toBe(true);
  });
  it('the date too close: the four choices, nothing picked, and saving needs one', () => {
    const a = A({ dist: 'half', from: '60', dated: 'date', date: addD(MON, 7 * 8 + 6) }),
      m = goalOf(a, ctx);
    expect(m.short).toBe(true);
    expect(m.built?.fit).toBe('short');
    expect(m.final).toBeNull();
    expect(goalOf({ ...a, choice: 'keep' }, ctx).final?.dist).toBe('half');
    if (m.shorter) expect(goalOf({ ...a, choice: 'shorter' }, ctx).final?.dist).toBe(m.shorter);
    if (m.later) expect(goalOf({ ...a, choice: 'later' }, ctx).final?.date).toBe(m.later);
  });
  it('why no plan: a longest run out of range, too few days', () => {
    expect(goalProblem(A({ from: '10' }))).toBe(
      'Start with the run/walk start first: add a run to your week and pick how long you can run.',
    );
    expect(goalProblem(A({ dist: 'half', days: [2, 6] }))).toBe(
      'A half marathon plan needs 3 run days a week. With 2, I can build a 10k plan.',
    );
    expect(goalProblem(A({ dist: 'swim1500', from: '300' }))).toBe('Distance plans start from 400 m without stopping.');
  });
  it('kept when stored: the aim and the easy weeks', () => {
    const g = goalOf(A({ aim: 'quicker' }), { ...ctx, easyWks: 4 }).final as Goal;
    expect(cleanGoal(g)).toMatchObject({ aim: 'quicker', easyWks: 4 });
    expect(cleanGoal({ ...g, aim: 'faster', easyWks: 40 })?.aim).toBeUndefined();
  });
  it('"Add a recent time" stays off 5k plans', () => {
    expect([recentOk({ dist: '5k' }), recentOk({ dist: '10k' }), recentOk({ dist: 'half' })]).toEqual([
      false,
      true,
      true,
    ]);
  });
});

describe('who can pick what', () => {
  it('Get quicker needs a regular or experienced level in that activity', () => {
    expect(aimReason('run', 'new')).toBe('Opens once you’ve run most weeks for 3 months.');
    expect(aimReason('swim', null)).toBe('Opens once you’ve swum most weeks for 3 months.');
    expect(aimReason('run', 'some')).toBeNull();
    expect(aimReason('cycle', 'lots')).toBeNull();
  });
  it('a run/walk starter (under 20 minutes today): the distances wait, with the reason', () => {
    const e = (today: '1' | '5' | '20' | '30') => ({ hist: 'beginner' as const, now: null, brk: null, today });
    expect([starterOf(e('1')), starterOf(e('5')), starterOf(e('20')), starterOf(e('30'))]).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(STARTER_WHY).toBe('Opens once you can run 20 minutes without stopping.');
  });
  it('From your set-up: about 20 minutes today, and running 6 months or more from the history', () => {
    expect(fromSetUp({ hist: 'lots', now: 'break', brk: '3to12', today: '20' })).toEqual({
      from: '20',
      newer: 'longer',
    });
    expect(fromSetUp({ hist: 'regular', now: 'yes', brk: null, today: '30' })).toEqual({ from: '', newer: null });
    expect(fromSetUp({ hist: 'tried', now: null, brk: null, today: '20' })).toEqual({ from: '20', newer: 'newer' });
  });
});

describe('the Train for something sheet', () => {
  let GoalSheet: FunctionComponent;
  beforeAll(async () => {
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/sheets/goal.tsx', import.meta.url))
    )) as { GoalSheet: FunctionComponent };
    GoalSheet = m.GoalSheet;
  });
  const words = (): string =>
    renderToStaticMarkup(createElement(GoalSheet))
      .replace(/<[^>]+>/g, ' ')
      .replace(/&#x27;/g, "'")
      .replace(/\s+/g, ' ');
  const withPlan = (hist: 'lots' | 'new', today: '20' | '30') => {
    const t = today === '20' ? today : today;
    useDocs({}, (c) => {
      const d = wkStart(todayNow());
      const p = withRunExp(
        { ...defaultCardio(d), acts: ['run'] },
        {
          hist,
          now: hist === 'lots' ? 'break' : null,
          brk: hist === 'lots' ? '3to12' : null,
          today: t,
        },
        d,
      );
      const r = saveCardio(c, p, d) as { ok: true; cfg: Cfg };
      Object.assign(c, r.cfg);
    });
  };
  const todayNow = (): string => today();
  it('starts from set-up: "From your set-up · Change", the aim row with nothing picked', () => {
    withPlan('lots', '20');
    const t = words();
    expect(t).toContain('From your set-up');
    expect(t).toContain('Experienced, returning · about 20 minutes today · running 6 months or more');
    expect(t).toContain('Go further');
    expect(t).toContain('Get quicker');
    expect(t).not.toContain('Get quicker: Opens');
    // The longest run and how long you've been running wait behind Change.
    expect(t).not.toContain('Your longest run in the last 30 days');
  });
  it('a new runner: Get quicker greyed with its reason; the longest run asked, as set-up didn’t say it', () => {
    withPlan('new', '30');
    const t = words();
    expect(t).toContain('Get quicker: Opens once you’ve run most weeks for 3 months.');
    expect(t).toContain('From your set-up New runner · running under 6 months');
    expect(t).toContain('Your longest run in the last 30 days');
    expect(t).not.toContain('How long you’ve been running');
  });
});

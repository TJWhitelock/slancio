// The Cardio page and Add a session (batch D; Tom's review, 28 Dec, items 9, 10/16 and 11): a line under each answer,
// the shorter gap, and the session sheet tidied. ("Training for an event?" gave way to the goal page, 1 Jan.) Made-up people only.
import { describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { howLine } from '../../src/app/lib/cardiowords.ts';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import type { RunAnswer } from '../../src/shared/model/runwalk.ts';
import { expMeans } from '../../src/shared/model/experience.ts';
import { type CardioPlan, defaultCardio, weekPlan } from '../../src/shared/model/cardio.ts';
import { cardioCards } from '../../src/shared/model/cardiocards.ts';
import { exerciseOf, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import * as exCh from '../../src/app/lib/changes/exercise.ts';
import { storedCoach } from '../../src/app/lib/coaching.ts';
import { useDocs } from '../fixtures.ts';
import { both, freshEach, src } from './helpers.ts';
import { runExp } from '../runexp.ts';

freshEach();

describe('the Cardio page (item 9)', () => {
  it('each answer for today says where it starts you, from the run/walk ladder itself (stages 0, 1, 5 and 10)', () => {
    const start = (today: RunAnswer) => expMeans('run', { hist: 'beginner', now: null, brk: null, today })?.start;
    expect((['walk', '1', '5', '20', '30'] as const).map(start)).toEqual([
      'Your plan starts with brisk walks, up to 30 minutes, then run/walk.',
      'Your runs start from a minute or two, where you are today: run 1 min, walk 2 min, 8 times.',
      'Your runs start from 5 to 10 minutes, where you are today: run 5 min, walk 2 min, 4 times.',
      'Your runs start from about 20 minutes, where you are today: run 20 min, walk 2 min, run 5 min.',
      'Your runs start as ordinary runs, where you are today.',
    ]);
  });
  it('sessions, length and the longer one each say what they change', () => {
    expect(F.CARDIO_PER_LINE).toBe('Set sessions (matches, classes) aren’t counted here.');
    // One activity: one length for all (batch G: with several, each has its own usual length instead).
    const run = { cardioActs: ['run'] } as Partial<F.ExDraft>;
    expect(F.cardioMinsLine(both({ ...run, cardioExp: {} }))).toBe(
      'Your usual easy runs. Run/walk and hard sessions keep their own length.',
    );
    expect(F.cardioMinsLine(both({ cardioActs: ['cycle'] }))).toBe(
      'Your usual rides. Hard sessions keep their own length.',
    );
    // A new runner has no hard session (weekPlan): nothing said about one.
    expect(F.cardioMinsLine(both({ ...run, cardioExp: { run: runExp('30', 'lt3') } }))).toBe('Your usual easy runs.');
    // The longer one: a run when Run is picked (the plan makes it one), its length as the plan has it.
    expect(F.longLine(both(run))).toBe('One long run a week, about 45 min.');
    expect(F.longLine(both({ ...run, cardioMins: 45 }))).toBe('One long run a week, about 65 min.');
    expect(F.longLine(both({ cardioActs: ['cycle'] }))).toBe('One long ride a week, about 45 min.');
    expect(F.longLine(both({ ...run, cardioMins: null }))).toBe(
      'One long run a week, 1.5 times the usual and at least 45 min.',
    );
    // Batch G: runs and rides, each with its count: the long one a run, and why.
    expect(F.longLine(both())).toBe('One long run a week, about 45 min: with Run picked, the long one is a run.');
  });
  // Batch G (Tom's review item 7): with runs and rides, one length for all is no longer asked; each activity has its
  // own usual length (optional), and the week's sessions take it.
  it('with several activities, no one length for all: each activity’s own usual length, which its sessions take', () => {
    expect(F.cardioMinsAsked(both())).toBe(false);
    expect(F.problemOf('exercise', both({ cardioMins: null }))).not.toBe('Choose how long each cardio session lasts');
    const p = F.fillCardio(F.fillExercise(both({ cardioUsual: { cycle: { mins: 60 } } })), '2026-12-28'),
      rides = weekPlan({ plan: p, date: '2026-12-28' }).sessions.filter((s) => s.act === 'cycle' && s.type === 'easy');
    expect(p.usual).toEqual({ cycle: { mins: 60 } });
    for (const r of rides) expect(r.mins).toBe(60);
  });
  it('a Long set session is the week’s long one: no long run is promised beside it', () => {
    const d = both({ cardioSet: 'yes', cardioList: [{ id: 'c1', day: 6, act: 'cycle', type: 'long' }] });
    expect(F.longLine(d)).toBe('Your Long set session is the week’s long one.');
    expect(
      F.previewWeek(d)
        .days.flatMap((x) => x.items.map((i) => i.line))
        .join(),
    ).not.toMatch(/(?:^|,)Long run/);
  });
  it('the gap names the question on the page: “1 left: Running experience”, then today’s question (M2: its words)', () => {
    expect(F.exGaps('ex-cardio', both({ cardioExp: {} })).map((x) => x.label)).toEqual(['Running experience']);
    const tried = { hist: 'tried', now: null, brk: null, today: null } as const;
    expect(F.exGaps('ex-cardio', both({ cardioExp: { run: tried } })).map((x) => x.label)).toEqual([
      'How long can you run today, at a pace where you could chat?',
    ]);
  });
});

// H2 (audit, 30 Dec): a goal plan's long run starts at 20 minutes (goalplan.ts MIN_FROM), so a run/walk starter who
// can't run that long yet is never offered it, in set-up or after.
// Set-up's goal page offers a starter only "30 minutes without stopping" (cardio-goal-page.test.ts).
describe('the run/walk card and a goal plan (H2)', () => {
  // Review of H2, must-fix: an event set up from Train for something (not the card) answers the card, so stopping the
  // plan later never brings "You can set up an event now" back.
  it('a goal plan started answers the card: stopped later, the card stays away', () => {
    const t = '2026-12-28',
      onLadder: CardioPlan = {
        ...defaultCardio(t),
        own: true,
        fixed: [{ id: 'c1', act: 'run', day: 1, type: 'easy', rw: true }],
        perWeek: 1,
        rw: { stage: 10, since: t },
        runAns: '1',
      },
      event = () =>
        cardioCards({ cfg: cfg(), store: storedCoach().store, today: t, longest: null, rwDays: [t] }).filter(
          (c) => c.id === 'cardio:rw:event',
        );
    useDocs();
    const r = saveCardio(cfg(), onLadder, t);
    if (!r.ok) throw new Error(r.problem);
    putPlan(r.cfg);
    expect(event()).toHaveLength(1);
    expect(
      exCh.startGoal({ ...onLadder, goal: { dist: '5k', days: [1, 3, 6], longDay: 6, from: 20, start: t } }, null, t)
        .ok,
    ).toBe(true);
    expect(event()).toHaveLength(0);
    expect(exCh.stopGoal(onLadder, false, t).ok).toBe(true);
    expect(exerciseOf(cfg()).plan?.cardio?.goal).toBeUndefined();
    expect(exerciseOf(cfg()).plan?.cardio?.rw?.stage).toBe(10);
    expect(event()).toHaveLength(0);
  });
});

describe('Add a session (item 11)', () => {
  it('Easy · Long · Hard each say what they do, from the built rules', () => {
    expect(howLine('easy', 'run', true)).toBe('Only its day is kept free of weights and other cardio.');
    expect(howLine('long', 'run', true)).toBe(
      'The week’s long session. No legs the day before or after, where there’s room.',
    );
    expect(howLine('tempo', 'cycle', true)).toBe(
      'One of the week’s hard sessions. No legs the day before or after, where there’s room.',
    );
    // The setting off: a hard session keeps legs off the day before only (a long one still avoids the day after).
    expect(howLine('tempo', 'run', false)).toBe(
      'One of the week’s hard sessions. No legs the day before, where there’s room.',
    );
    expect(howLine('long', 'run', false)).toBe(
      'The week’s long session. No legs the day before or after, where there’s room.',
    );
    // A swim doesn't load the legs: no legs rule is said for it.
    expect(howLine('long', 'swim', true)).toBe('The week’s long session.');
  });
  it('the cardio picked comes first, then the rest; Walk is left out; the “Left closed” line is gone', () => {
    const sheet = src('app/components/sheets/cardio.tsx');
    expect(sheet).not.toContain('Left closed');
    expect(sheet).toContain("head: 'Your cardio'");
    expect(sheet).toContain("head: 'Others'");
    expect(src('app/views/setup/ExerciseParts.tsx')).toMatch(/mine=\{\[\.\.\.\(d\.cardioActs/);
  });
});

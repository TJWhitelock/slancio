// The Cardio page and Add a session (batch D; Tom's review, 28 Dec, items 9, 10/16 and 11): a line under each answer,
// the shorter gap, "Training for an event? Set it up after this.", and the session sheet tidied. Made-up people only.
import { describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { howLine } from '../../src/app/lib/cardiowords.ts';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import { closeSheet, ui } from '../../src/app/lib/ui.ts';
import type { RunAnswer } from '../../src/shared/model/runwalk.ts';
import { expMeans } from '../../src/shared/model/experience.ts';
import { type CardioPlan, defaultCardio, weekPlan } from '../../src/shared/model/cardio.ts';
import { cardioCards } from '../../src/shared/model/cardiocards.ts';
import { exerciseOf, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import * as exCh from '../../src/app/lib/changes/exercise.ts';
import { storedCoach } from '../../src/app/lib/coaching.ts';
import { useDocs } from '../fixtures.ts';
import { SETUP_EVENT } from '../../src/app/lib/storage.ts';
import { both, firstRun, freshEach, src, store } from './helpers.ts';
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
  it('the gap names the question on the page: “1 left: Running experience”, then “How long you can run”', () => {
    expect(F.exGaps('ex-cardio', both({ cardioExp: {} })).map((x) => x.label)).toEqual(['Running experience']);
    const tried = { hist: 'tried', now: null, brk: null, today: null } as const;
    expect(F.exGaps('ex-cardio', both({ cardioExp: { run: tried } })).map((x) => x.label)).toEqual([
      'How long you can run',
    ]);
  });
});

describe('“Training for an event? Set it up after this.” on the Cardio page (items 10, 16)', () => {
  it('offered in the first run while there is no goal plan; not from Settings', () => {
    firstRun();
    expect(F.eventRowOn(both())).toBe(true);
    useDocs();
    expect(F.eventRowOn(both())).toBe(false);
  });
  it('ticking marks the wish only: nothing is saved and set-up carries on', () => {
    firstRun();
    const before = JSON.stringify(cfg());
    F.wantEvent(true);
    expect(F.eventWanted()).toBe(true);
    expect(store.get(SETUP_EVENT)).toBe('1');
    expect(JSON.stringify(cfg())).toBe(before);
    expect(ui.sheet).toBeFalsy();
    F.wantEvent(false);
    expect(F.eventWanted()).toBe(false);
  });
  it('Your first week opens the goal sheet over itself once, without finishing set-up; Start clears the wish', () => {
    firstRun();
    expect(F.saveArea('exercise', both())).toBeNull();
    F.wantEvent(true);
    const was = F.flowView();
    expect(F.openEventWish()).toBe(true);
    expect(ui.sheet).toEqual({ k: 'goal' });
    expect(F.flowView()).toBe(was);
    closeSheet();
    expect(F.openEventWish()).toBe(false);
    F.wantEvent(true);
    F.finishFlow();
    expect(F.eventWanted()).toBe(false);
  });
  // Review of batch D, should-fix 3: a wish no longer valid never opens the sheet, and is cleared.
  it('the wish goes when Cardio is unticked on “What do you want to plan?”', () => {
    firstRun();
    F.wantEvent(true);
    const off = F.pickPlan(both(), 'cardio');
    expect(off.cardio).toBe('no');
    expect(F.eventWanted()).toBe(false);
    F.wantEvent(true);
    expect(F.pickPlan(off, 'cardio').cardio).toBe('yes');
    expect(F.eventWanted()).toBe(true);
    expect(F.pickPlan(off, 'gym').gym).toBe(false);
  });
  it('the wish goes when Exercise is dropped (“Don’t plan Exercise”)', () => {
    firstRun((c) => {
      if (c.settings.setup) c.settings.setup.todo = ['exercise', 'study'];
      c.settings.track.study = true;
    });
    F.wantEvent(true);
    F.dropArea('exercise');
    expect(F.eventWanted()).toBe(false);
  });
  it('saved without cardio to train for (weights only): the sheet doesn’t open, and Your first week shows nothing of it', () => {
    firstRun();
    expect(F.saveArea('exercise', both({ cardio: 'no', cardioActs: [] }))).toBeNull();
    F.wantEvent(true);
    expect(F.openEventWish()).toBe(false);
    expect(ui.sheet).toBeFalsy();
    expect(F.eventWish()).toBeNull();
  });
  it('Your first week calls it when it opens; the end link stays as a backup', () => {
    const flow = src('app/views/setup/Flow.tsx');
    expect(flow).toContain('F.openEventWish()');
    expect(flow).toContain('Training for an event?');
  });
  it('no goal plan in place is needed: with one, it isn’t offered', () => {
    firstRun();
    const r = saveCardio(
      cfg(),
      {
        ...defaultCardio('2026-12-28'),
        own: true,
        fixed: [],
        goal: { dist: '10k', days: [2, 4, 6], longDay: 6, from: 50, start: '2026-12-28' },
      },
      '2026-12-28',
    );
    if (!r.ok) throw new Error(r.problem);
    putPlan(r.cfg);
    expect(F.eventRowOn(both())).toBe(false);
  });
});

// H2 (audit, 30 Dec): a goal plan's long run starts at 20 minutes (goalplan.ts MIN_FROM), so a run/walk starter who
// can't run that long yet is never offered it, in set-up or after.
describe('“Training for an event?” is not offered to a run/walk starter (H2)', () => {
  const run = (ans: RunAnswer | null, acts: F.ExDraft['cardioActs'] = ['run']) =>
    both({ cardioActs: acts, cardioExp: ans ? { run: runExp(ans, ans === '30' ? '3to12' : null) } : {} });
  it('the Cardio page: hidden for any answer under 20 minutes, and until the run question is answered', () => {
    firstRun();
    for (const a of ['walk', '1', '5'] as const) {
      expect(F.eventRowOn(run(a)), a).toBe(false);
      // Review of H2: with a ride, pool swim or row picked too, there's an event to set up (not a run yet).
      for (const o of ['cycle', 'swim', 'row'] as const)
        expect(F.eventRowOn(run(a, ['run', o])), `${a}, ${o}`).toBe(true);
    }
    expect(F.eventRowOn(run(null))).toBe(false);
    expect(F.eventRowOn(run('20'))).toBe(true);
    expect(F.eventRowOn(run('30'))).toBe(true);
    // No run picked: nothing to ask about running.
    expect(F.eventRowOn(both({ cardioActs: ['cycle'], cardioExp: {} }))).toBe(true);
  });
  it('Your first week: no link, and a wish never opens the goal sheet, for a run/walk starter', () => {
    firstRun();
    expect(F.saveArea('exercise', run('1'))).toBeNull();
    expect(F.eventLinkOn()).toBe(false);
    F.wantEvent(true);
    expect(F.openEventWish()).toBe(false);
    expect(ui.sheet).toBeFalsy();
    // Item 6 (1 Jan): kept, and Your first week says why (never dropped silently).
    expect(F.eventWish()).toBe('starter');
  });
  it('Your first week: the link and the wish for a runner who can run 20 minutes', () => {
    firstRun();
    expect(F.saveArea('exercise', run('20'))).toBeNull();
    expect(F.eventLinkOn()).toBe(true);
    F.wantEvent(true);
    expect(F.openEventWish()).toBe(true);
    expect(ui.sheet).toEqual({ k: 'goal' });
  });
  it('the views ask: the Cardio page row by the draft, the end link and the cardio plan’s rows by the plan', () => {
    expect(src('app/views/setup/YourWeek.tsx')).toContain('F.eventRowOn(d)');
    expect(src('app/views/setup/Flow.tsx')).toContain('F.eventLinkOn()');
    const cardio = src('app/views/train/Cardio.tsx');
    expect(
      cardio.match(
        /eventsLater\(p\) \? null : \(\s*(<div className="list group">\s*)?<RowBtn\s+title="Train for something"/g,
      ),
    ).toHaveLength(2);
  });
  it('Your first week: the link and the wish for a run/walk starter with rides too (review of H2)', () => {
    firstRun();
    expect(F.saveArea('exercise', run('1', ['run', 'cycle']))).toBeNull();
    expect(F.eventLinkOn()).toBe(true);
    F.wantEvent(true);
    expect(F.openEventWish()).toBe(true);
    expect(ui.sheet).toEqual({ k: 'goal' });
  });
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

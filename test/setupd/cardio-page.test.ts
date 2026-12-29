// The Cardio page and Add a session (batch D; Tom's review, 28 Dec, items 9, 10/16 and 11): a line under each answer,
// the shorter gap, "Training for an event? Set it up after this.", and the session sheet tidied. Made-up people only.
import { describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { howLine, runMeta } from '../../src/app/lib/cardiowords.ts';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import { closeSheet, ui } from '../../src/app/lib/ui.ts';
import { RUN_ANSWERS } from '../../src/shared/model/runwalk.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { useDocs } from '../fixtures.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Day } from '../../src/shared/model/types.ts';
import { SETUP_EVENT } from '../../src/app/lib/storage.ts';
import { both, firstRun, freshEach, src, store } from './helpers.ts';

freshEach();

describe('the Cardio page (item 9)', () => {
  it('each run answer says where it starts you, from the run/walk ladder itself (stages 1, 5, 7 and 10)', () => {
    expect(RUN_ANSWERS.map((a) => runMeta(a.v))).toEqual([
      'Brisk walks first, then run/walk',
      'Run/walk: run 1 min, walk 2 min, 8 times',
      'Run/walk: run 5 min, walk 2 min, 4 times',
      'Run/walk: run 10 min, walk 2 min, twice',
      'Run/walk: run 20 min, walk 2 min, run 5 min',
      'Ordinary runs from the start',
    ]);
  });
  it('sessions, length and the longer one each say what they change', () => {
    expect(F.CARDIO_PER_LINE).toBe('Set sessions (matches, classes) aren’t counted here.');
    expect(F.cardioMinsLine(both({ cardioRun: null }))).toBe(
      'Your usual easy runs. Run/walk and hard sessions keep their own length.',
    );
    expect(F.cardioMinsLine(both({ cardioRun: '5' }))).toBe(
      'Your usual rides. Run/walk sessions keep their own length.',
    );
    // A new runner has no hard session (weekPlan): nothing said about one.
    expect(F.cardioMinsLine(both({ cardioRunFor: 'lt3' }))).toBe('Your usual easy runs.');
    // The longer one: a run when Run is picked (the plan makes it one), its length as the plan has it.
    expect(F.longLine(both())).toBe('One long run a week, about 45 min.');
    expect(F.longLine(both({ cardioMins: 45 }))).toBe('One long run a week, about 65 min.');
    expect(F.longLine(both({ cardioActs: ['cycle'] }))).toBe('One long ride a week, about 45 min.');
    expect(F.longLine(both({ cardioMins: null }))).toBe(
      'One long run a week, 1.5 times the usual and at least 45 min.',
    );
  });
  // Review of batch D, must-fix 2 and should-fixes 1 and 2: each line true of the week as it will be planned.
  it('None: no longer session, and nothing claimed about the other sessions’ length (a hard one keeps its own)', () => {
    expect(F.longLine(both({ cardioActs: ['run'], cardioLong: 'none' }))).toBe('No longer session.');
    expect(F.cardioMinsLine(both({ cardioActs: ['run'], cardioLong: 'none' }))).toBe(
      'Your usual easy runs. Hard sessions keep their own length.',
    );
  });
  it('the length names only the activities with an easy session that week (a ride that is the intervals isn’t one)', () => {
    // A month of 70-minute runs and rides, so the hard session fits the longest logged.
    const days: Record<string, Day> = {};
    for (let i = 3; i < 25; i += 3)
      days[addD('2026-12-28', -i)] = { cardio: [{ id: `x${i}`, act: i % 2 ? 'run' : 'cycle', mins: 70 }] } as Day;
    firstRun();
    useDocs(days, (c) => {
      c.settings.setup = {
        todo: ['exercise'],
        planner: true,
        nudge: true,
        flow: true,
        planBy: 'times',
        planChosen: 'times',
      };
    });
    for (const o of [{ cardioPer: 3 }, { cardioPer: 3, gym: false }, { gym: false }] as Partial<F.ExDraft>[]) {
      const lines = F.previewWeek(both(o)).days.flatMap((d) => d.items.filter((x) => x.cls === 'c').map((x) => x.line)),
        said = F.cardioMinsLine(both(o));
      expect(said.includes('rides'), `${JSON.stringify(o)}: ${said} / ${lines}`).toBe(
        lines.some((l) => /^Easy ride/.test(l)),
      );
      expect(said.includes('easy runs'), JSON.stringify(o)).toBe(lines.some((l) => /^Easy run/.test(l)));
    }
    // The case the review found: the only ride is the intervals.
    expect(F.cardioMinsLine(both({ cardioPer: 3, gym: false }))).toBe(
      'Your usual easy runs. Hard sessions keep their own length.',
    );
  });
  it('a Long set session is the week’s long one: no long run is promised beside it', () => {
    const d = both({ cardioSet: 'yes', cardioList: [{ id: 'c1', day: 6, act: 'cycle', type: 'long' }] });
    expect(F.longLine(d)).toBe('Your Long set session is the week’s long one.');
    expect(
      F.previewWeek(d)
        .days.flatMap((x) => x.items.map((i) => i.line))
        .join(),
    ).not.toMatch(/^Long run|,Long run/);
  });
  it('the gap names the run question shortly: “1 left: How long you can run”', () => {
    const g = F.exGaps('ex-cardio', both({ cardioRun: null }));
    expect(g.map((x) => x.label)).toEqual(['How long you can run']);
  });
});

describe('“Training for an event? Set it up after this.” on the Cardio page (items 10, 16)', () => {
  it('offered in the first run while there is no goal plan; not from Settings', () => {
    firstRun();
    expect(F.eventRowOn()).toBe(true);
    useDocs();
    expect(F.eventRowOn()).toBe(false);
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
  it('saved without cardio to train for (weights only, or set sessions only): the sheet doesn’t open, and the wish goes', () => {
    firstRun();
    expect(F.saveArea('exercise', both({ cardio: 'no', cardioActs: [] }))).toBeNull();
    F.wantEvent(true);
    expect(F.openEventWish()).toBe(false);
    expect(ui.sheet).toBeFalsy();
    expect(F.eventWanted()).toBe(false);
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
    expect(F.eventRowOn()).toBe(false);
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

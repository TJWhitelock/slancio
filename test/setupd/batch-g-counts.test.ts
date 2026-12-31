// Cardio with several activities in set-up and on the Cardio plan (batch G; Tom's review, 28 Dec, item 7; the approved
// mockup's frame (b)): "Sessions a week" with a stepper for each of run, ride, swim and row picked, its optional usual
// length, the total and the room the days have; the longer session's line names the activity and why. Saved, the plan
// keeps each count (dated, as the whole exercise plan is), and opened again the answers are as saved. Made-up people.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import { defaultCardio, perOf, weekPlan } from '../../src/shared/model/cardio.ts';
import { exerciseOf, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { useDocs } from '../fixtures.ts';
import { ABLE, both, freshEach } from './helpers.ts';

freshEach();
const ALL = [0, 1, 2, 3, 4, 5, 6];
const three = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
  both({
    cardioActs: ['cycle', 'swim', 'row'],
    cardioPerAct: { cycle: 1, swim: 1, row: 1 },
    cardioRun: null,
    cardioRunFor: null,
    liftAvail: ALL,
    cardioAvail: ALL,
    ...o,
  });
const text = (h: string): string => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('set-up: a count for each activity', () => {
  it('two or more of run, ride, swim and row: a count each, not set until given (L3, F2); one activity: one count for all', () => {
    expect(F.perActOf(three({ cardioPerAct: undefined }))).toEqual({});
    expect(F.perActOf(three())).toEqual({ cycle: 1, swim: 1, row: 1 });
    expect(F.perActOf(both({ cardioActs: ['cycle'] }))).toBeNull();
    const d = F.setPerAct(three(), 'cycle', 2);
    expect(F.perActOf(d)).toEqual({ cycle: 2, swim: 1, row: 1 });
    expect(F.cardioPerOf(d)).toBe(4);
  });
  it('the total and the room the days you could do cardio have, and what to do when it is past it', () => {
    // Cardio can use every day you could do cardio (weights days among them too, once no other is left).
    expect(F.perTotalLine(three())).toEqual({ all: '3 a week in all', room: 'Room for 7', over: null });
    const d = three({
      gym: false,
      liftAvail: [1, 3, 5],
      cardioAvail: [1, 3, 5],
      cardioPerAct: { cycle: 3, swim: 1, row: 1 },
    });
    expect(F.perTotalLine(d)).toEqual({
      all: '5 a week in all',
      room: 'Room for 3',
      over: '3 fit the days you could do cardio: take 2 off, or add a day.',
    });
    expect(F.cardioPerOf(d)).toBe(3);
    // More activities than room (re-review S4): the line says the way out (no minus can help), from Not set on (L3,
    // F2: every count starts Not set), and still once the room is full.
    const s4 = 'Room for 2 sessions a week: pick up to 2 activities, or add a day you could do cardio.',
      e = three({ gym: false, liftAvail: [1, 3], cardioAvail: [1, 3], cardioPerAct: undefined });
    expect(F.perTotalLine(e)?.over).toBe(s4);
    expect(F.perTotalLine(F.setPerAct(F.setPerAct(e, 'cycle', 1), 'swim', 1))?.over).toBe(s4);
    const one = three({
      gym: false,
      liftAvail: [1],
      cardioAvail: [1],
      cardioActs: ['cycle', 'swim'],
      cardioPerAct: undefined,
    });
    expect(F.perTotalLine(one)?.over).toBe(
      'Room for 1 session a week: pick one activity, or add a day you could do cardio.',
    );
    expect(F.perTotalLine(F.setPerAct(one, 'cycle', 1))?.over).toBe(
      'Room for 1 session a week: pick one activity, or add a day you could do cardio.',
    );
  });
  it('no one length for all: each activity’s usual length, optional, and Choose until picked', () => {
    expect(F.cardioMinsAsked(three())).toBe(false);
    expect(F.usualWords(three(), 'cycle')).toBe('Choose');
    const d = F.setUsualMins(three(), 'cycle', 45);
    expect(F.usualWords(d, 'cycle')).toBe('45 min');
    expect(F.usualWords(F.setUsualMins(d, 'cycle', null), 'cycle')).toBe('Choose');
  });
  it('the longer session’s line names the activity and why', () => {
    expect(F.longLine(three({ cardioPerAct: { cycle: 2, swim: 1, row: 1 } }))).toBe(
      'One long ride a week, about 45 min: Cycle has the most sessions.',
    );
    expect(F.longLine(three({ cardioPerAct: { cycle: 1, swim: 2, row: 2 } }))).toBe(
      'One long swim a week, about 45 min: Swim and Row have the most sessions, and Swim comes first.',
    );
    // Its length is 1.5 times its activity's usual one.
    expect(
      F.longLine(three({ cardioPerAct: { cycle: 2, swim: 1, row: 1 }, cardioUsual: { cycle: { mins: 45 } } })),
    ).toBe('One long ride a week, about 65 min: Cycle has the most sessions.');
    expect(F.longLine(both())).toBe('One long run a week, about 45 min: with Run picked, the long one is a run.');
  });
  it('the plan made keeps each count, the usual lengths given, and the week holds that many of each', () => {
    const d = three({ cardioPerAct: { cycle: 2, swim: 1, row: 1 }, cardioUsual: { swim: { mins: 30 } } }),
      p = F.fillCardio(F.fillExercise(d), '2026-12-28'),
      w = weekPlan({ plan: p, date: '2026-12-28' });
    expect(p.per).toEqual({ cycle: 2, swim: 1, row: 1 });
    expect(p.perWeek).toBe(4);
    expect(p.usual).toEqual({ swim: { mins: 30 } });
    expect(w.sessions.map((s) => s.act).sort()).toEqual(['cycle', 'cycle', 'row', 'swim']);
    expect(w.sessions.find((s) => s.act === 'swim' && s.type === 'easy')?.mins).toBe(30);
  });
  it('saved and opened again: the counts and usual lengths are as saved', () => {
    const d = three({
      cardioPerAct: { cycle: 2, swim: 1, row: 1 },
      cardioUsual: { cycle: { mins: 45 } },
      cardioLong: 0,
    });
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio?.per).toEqual({ cycle: 2, swim: 1, row: 1 });
    F._resetFlowForTest();
    const back = F.draftOf('exercise') as F.ExDraft;
    expect(F.perActOf(back)).toEqual({ cycle: 2, swim: 1, row: 1 });
    expect(back.cardioUsual).toEqual({ cycle: { mins: 45 } });
  });
  it('the Cardio page draws a stepper for each, its usual length under its name, and no one length for all', async () => {
    const m = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/YourWeek.tsx', import.meta.url))
      )) as Record<string, FunctionComponent<Record<string, unknown>>>,
      h = renderToStaticMarkup(
        createElement(m.CardioStep as FunctionComponent<Record<string, unknown>>, {
          d: three({
            gym: false,
            liftAvail: [1, 2, 4, 6],
            cardioAvail: [1, 2, 4, 6],
            cardioPerAct: { cycle: 2, swim: 1, row: 1 },
            cardioUsual: { cycle: { mins: 45 } },
          }),
          set: () => {},
        }),
      );
    expect(text(h)).toContain('Sessions a week');
    expect(text(h)).not.toContain('Each one lasts about');
    expect(text(h)).not.toContain('Cardio sessions a week');
    for (const a of ['cycle', 'swim', 'row']) {
      expect(h).toContain(`aria-label="Fewer ${a} sessions"`);
      expect(h).toContain(`aria-label="More ${a} sessions"`);
    }
    expect(text(h)).toContain('Usual length: 45 min ›');
    expect(text(h)).toContain('Usual length: Choose ›');
    expect(text(h)).toContain('4 a week in all');
    expect(text(h)).toContain('Room for 4');
    // At the room, every plus stops; a count of 1 can't go lower.
    expect(h.match(/aria-label="More [a-z]+ sessions" disabled=""/g)).toHaveLength(3);
    expect(h).toContain('aria-label="Fewer swim sessions" disabled=""');
    expect(h).not.toContain('aria-label="Fewer cycle sessions" disabled=""');
    expect(text(h)).toContain('One long ride a week, about 65 min: Cycle has the most sessions.');
  });
});

describe('the Cardio plan: activities and counts', () => {
  it('a second activity added: the first keeps its count and the new one starts at 1', () => {
    const p = { ...defaultCardio('2026-12-28'), acts: ['cycle' as const], perWeek: 3 },
      q = F.cardioActs(p, ['cycle', 'swim']);
    expect(q.per).toEqual({ cycle: 3, swim: 1 });
    expect(q.perWeek).toBe(4);
  });
  it('back to one activity: its count is the plan’s, and no counts are kept', () => {
    const p = {
        ...defaultCardio('2026-12-28'),
        acts: ['cycle' as const, 'swim' as const],
        per: { cycle: 2, swim: 1 },
        perWeek: 3,
      },
      q = F.cardioActs(p, ['swim']);
    expect(q.per).toBeUndefined();
    expect(q.perWeek).toBe(1);
    expect(F.cardioActs(p, ['cycle', 'swim', 'row']).per).toEqual({ cycle: 2, swim: 1, row: 1 });
  });
  it('the counts saved: the total is theirs with the set sessions', () => {
    const p = {
        ...defaultCardio('2026-12-28'),
        acts: ['cycle' as const, 'swim' as const],
        fixed: [{ id: 'c1', day: 6, act: 'class' as const, type: 'easy' as const, cls: 'yoga' as const }],
      },
      q = F.cardioCounts(p, { cycle: 2, swim: 2 });
    expect(q.per).toEqual({ cycle: 2, swim: 2 });
    expect(q.perWeek).toBe(5);
  });
});

describe('review of batch G: counts kept, never cut quietly (M1, S2)', () => {
  it('a plan of two activities with one count: the sheets start from it shared out, and an unchanged Save changes nothing', () => {
    const p = { ...defaultCardio('2026-12-28'), acts: ['cycle' as const, 'swim' as const], perWeek: 4 };
    expect(perOf(p)).toEqual({ cycle: 2, swim: 2 });
    expect(F.cardioActs(p, p.acts)).toBe(p);
  });
  it('fewer sessions than activities (re-review S4): an unchanged Save adds nothing, another activity keeps one count', () => {
    const p = { ...defaultCardio('2026-12-28'), acts: ['cycle' as const, 'swim' as const], perWeek: 1 };
    expect(perOf(p)).toBeNull();
    expect(F.cardioActs(p, p.acts)).toBe(p);
    const q = F.cardioActs(p, ['cycle', 'swim', 'row']);
    expect(q.per).toBeUndefined();
    expect(q.perWeek).toBe(1);
    expect(F.cardioActsWords(p, ['cycle', 'swim', 'row'])).toBe('');
  });
  it('set-up saved again with nothing changed writes nothing to a plan with one count (re-review N1)', () => {
    expect(
      F.saveArea(
        'exercise',
        three({ cardioActs: ['cycle', 'swim'], cardioPer: 4, cardioPerAct: { cycle: 2, swim: 2 }, cardioLong: 0 }),
      ),
    ).toBeNull();
    // As a plan saved before batch G: one count, no counts of its own.
    const p0 = exerciseOf(cfg()).plan?.cardio;
    if (!p0) throw new Error('no cardio');
    const { per: _p, ...old } = p0;
    putPlan(ok2(saveCardio(cfg(), old, '2026-12-28')));
    const before = JSON.stringify({ e: cfg().exercise, h: (cfg() as { history?: unknown }).history });
    F._resetFlowForTest();
    const back = F.draftOf('exercise') as F.ExDraft;
    // The plan set-up makes from it shares the one count out, as the screen starts from: no change to save.
    expect(F.fillCardio(F.fillExercise(back), '2026-12-28').per).toEqual({ cycle: 2, swim: 2 });
    expect(
      F.sameSuggested(exerciseOf(cfg()).plan?.cardio ?? null, F.fillCardio(F.fillExercise(back), '2026-12-28')),
    ).toBe(true);
    expect(F.saveArea('exercise', back)).toBeNull();
    expect(JSON.stringify({ e: cfg().exercise, h: (cfg() as { history?: unknown }).history })).toBe(before);
    expect(exerciseOf(cfg()).plan?.cardio?.per).toBeUndefined();
  });
  it.each([
    [['cycle', 'swim'] as const, 1],
    [['cycle', 'swim', 'row'] as const, 2],
  ])(
    'set-up: %j at %i a week (fewer sessions than activities) keeps its one count when something else changes (third review, S1)',
    (acts, n) => {
      expect(F.saveArea('exercise', three({ cardioActs: ['cycle', 'swim'], cardioPer: 4, cardioLong: 0 }))).toBeNull();
      const p0 = exerciseOf(cfg()).plan?.cardio;
      if (!p0) throw new Error('no cardio');
      const { per: _p, longDay: _l, ...rest } = p0;
      putPlan(ok2(saveCardio(cfg(), { ...rest, acts: [...acts], perWeek: n, noLong: true }, '2026-12-28')));
      F._resetFlowForTest();
      const back = F.draftOf('exercise') as F.ExDraft;
      // One count for all, as saved: the one stepper, at that count; at 1 no longer session to ask about.
      expect(F.perActOf(back)).toBeNull();
      expect(F.cardioPerOf(back)).toBe(n);
      expect(F.longAsked(back)).toBe(n >= 2);
      // Another Exercise answer changed and saved: the plan keeps its one count. (Row, added outside set-up, is asked
      // how long you can row, M7.)
      F.saveArea('exercise', { ...back, ...ABLE, cardioTime: '07:00' });
      const p = exerciseOf(cfg()).plan?.cardio;
      expect(p?.at).toBe('07:00');
      expect([p?.perWeek, p?.per, p?.acts]).toEqual([n, undefined, [...acts]]);
    },
  );
  it('set-up: a second activity picked starts with each count Not set; the one count given before is not shared out (L3, F2)', () => {
    expect(F.perActOf(three({ cardioActs: ['cycle', 'swim'], cardioPer: 3, cardioPerAct: undefined }))).toEqual({});
  });
  it('an activity added past 7: the biggest count comes down, and the save says so', () => {
    const p = {
      ...defaultCardio('2026-12-28'),
      acts: ['cycle' as const, 'swim' as const],
      per: { cycle: 4, swim: 3 },
      perWeek: 7,
    };
    const q = F.cardioActs(p, ['cycle', 'swim', 'row']);
    expect(q.per).toEqual({ cycle: 3, swim: 3, row: 1 });
    expect(q.perWeek).toBe(7);
    expect(F.cardioActsWords(p, ['cycle', 'swim', 'row'])).toBe('7 sessions a week is the most: Cycle is 3 now.');
    expect(F.cardioActsWords(p, ['cycle', 'swim'])).toBe('');
  });
  it('set-up: counts past the room the days have stop Next with the line, never saved cut down', () => {
    const d = three({
      gym: false,
      liftAvail: [1, 3],
      cardioAvail: [1, 3],
      cardioPerAct: { cycle: 2, swim: 1, row: 1 },
    });
    expect(F.problemOf('exercise', d)).toBe(
      'Room for 2 sessions a week: pick up to 2 activities, or add a day you could do cardio.',
    );
  });
});

function ok2<T>(r: { ok: true; cfg: T } | { ok: false; problem: string }): T {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
}
describe('third review of batch G: the small ones', () => {
  it('no days you could do cardio picked: the line asks for them, never “pick up to 0 activities”', () => {
    const d = three({ gym: false, liftAvail: [], cardioAvail: [] });
    expect(F.perTotalLine(d)?.over).toBe('Pick the days you could do cardio first.');
  });
  it('a run’s usual distance in the units set; a swim’s in metres', () => {
    const d = three({ cardioActs: ['run', 'swim'], cardioUsual: { run: { km: 8 }, swim: { km: 1.5 } } });
    expect(F.usualWords(d, 'swim')).toBe('1500 m');
    expect(F.usualWords(d, 'run')).toBe('8 km');
    const c = cfg();
    c.settings.units = { ...(c.settings.units ?? {}), d: 'mi' } as typeof c.settings.units;
    expect(F.usualWords(d, 'run')).toBe('5 mi');
  });
  it('Activities with the same ones picked in another order: no change', () => {
    const p = { ...defaultCardio('2026-12-28'), acts: ['cycle' as const, 'swim' as const, 'row' as const], perWeek: 3 };
    expect(F.cardioActs(p, ['swim', 'row', 'cycle'])).toBe(p);
  });
});
describe('Settings › Exercise’s “Cardio and classes” row names every activity with its count', () => {
  const value = async (): Promise<string> =>
    (
      (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/settings/groups.tsx', import.meta.url))
      )) as { cardioValue: () => string }
    ).cardioValue();
  const save = (p: Parameters<typeof saveCardio>[1]): void => {
    const r = saveCardio(cfg(), p, '2026-12-28');
    if (!r.ok) throw new Error(r.problem);
    putPlan(r.cfg);
  };
  it('several activities: each with its count, in the chips’ order; a class after it', async () => {
    const p = {
      ...defaultCardio('2026-12-28'),
      acts: ['row' as const, 'cycle' as const, 'swim' as const],
      per: { cycle: 2, swim: 1, row: 1 },
      perWeek: 4,
    };
    useDocs({}, (c) => {
      c.settings.pilates = 0;
    });
    save(p);
    expect(await value()).toBe('Cycle 2, Swim 1, Row 1 a week');
    useDocs({}, (c) => {
      c.settings.pilates = 1;
      c.settings.className = 'Barre';
    });
    save(p);
    expect(await value()).toBe('Cycle 2, Swim 1, Row 1 a week · Barre');
  });
  it('one count for several (fewer sessions than activities, or a plan from before): that count, as it is', async () => {
    useDocs({}, (c) => {
      c.settings.pilates = 0;
    });
    save({ ...defaultCardio('2026-12-28'), acts: ['cycle', 'swim'], perWeek: 1 });
    expect(await value()).toBe('Cycle, Swim: 1 a week');
  });
  it('one activity: as before', async () => {
    useDocs({}, (c) => {
      c.settings.pilates = 0;
    });
    save({ ...defaultCardio('2026-12-28'), acts: ['run'], perWeek: 3 });
    expect(await value()).toBe('Running, 3 a week');
  });
});

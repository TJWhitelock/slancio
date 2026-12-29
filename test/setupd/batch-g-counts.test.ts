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
import { defaultCardio, weekPlan } from '../../src/shared/model/cardio.ts';
import { exerciseOf, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { useDocs } from '../fixtures.ts';
import { both, freshEach } from './helpers.ts';

freshEach();
const ALL = [0, 1, 2, 3, 4, 5, 6];
const three = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
  both({ cardioActs: ['cycle', 'swim', 'row'], cardioRun: null, cardioRunFor: null, avail: ALL, ...o });
const text = (h: string): string => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('set-up: a count for each activity', () => {
  it('two or more of run, ride, swim and row: a count each, 1 until changed; one activity: one count for all', () => {
    expect(F.perActOf(three())).toEqual({ cycle: 1, swim: 1, row: 1 });
    expect(F.perActOf(both({ cardioActs: ['cycle'] }))).toBeNull();
    const d = F.setPerAct(three(), 'cycle', 2);
    expect(F.perActOf(d)).toEqual({ cycle: 2, swim: 1, row: 1 });
    expect(F.cardioPerOf(d)).toBe(4);
  });
  it('the total and the room the days you could train have, and what to do when it is past it', () => {
    // Cardio can use every day you could train (weights days too, once no other is left).
    expect(F.perTotalLine(three())).toEqual({ all: '3 a week in all', room: 'Room for 7', over: null });
    const d = three({ gym: false, avail: [1, 3], cardioPerAct: { cycle: 2, swim: 1, row: 1 } });
    expect(F.perTotalLine(d)).toEqual({
      all: '4 a week in all',
      room: 'Room for 2',
      over: '2 fit the days you could train: take 2 off, or add a day.',
    });
    expect(F.cardioPerOf(d)).toBe(2);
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
            avail: [1, 2, 4, 6],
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
  it('a plan of two activities with one count: the sheet starts from it, and an unchanged save keeps 4', () => {
    const p = { ...defaultCardio('2026-12-28'), acts: ['cycle' as const, 'swim' as const], perWeek: 4 };
    expect(F.cardioActs(p, p.acts).per).toEqual({ cycle: 2, swim: 2 });
    expect(F.cardioActs(p, p.acts).perWeek).toBe(4);
  });
  it('set-up: a second activity picked shares the count asked so far', () => {
    expect(F.perActOf(three({ cardioActs: ['cycle', 'swim'], cardioPer: 3, cardioPerAct: undefined }))).toEqual({
      cycle: 2,
      swim: 1,
    });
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
    const d = three({ gym: false, avail: [1, 3], cardioPerAct: { cycle: 2, swim: 1, row: 1 } });
    expect(F.problemOf('exercise', d)).toBe('2 fit the days you could train: take 2 off, or add a day.');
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
  it('one activity: as before', async () => {
    useDocs({}, (c) => {
      c.settings.pilates = 0;
    });
    save({ ...defaultCardio('2026-12-28'), acts: ['run'], perWeek: 3 });
    expect(await value()).toBe('Running, 3 a week');
  });
});

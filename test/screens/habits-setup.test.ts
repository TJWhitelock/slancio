// Habits as a set-up area (owner, 28 Dec: the corrected habits set-up). What is stored for a habit made from a
// ready-made start, how often left unchosen, and the rows' words. Made-up people only.
import { beforeEach, describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { habitDue, habitOwed, habitRecent, whenText } from '../../src/app/lib/habits.ts';
import { addD, today } from '../../src/shared/model/dates.ts';
import type { Habit } from '../../src/shared/model/types.ts';
import { cleanHabits, cleanSetup } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

describe('stored', () => {
  it('keeps the start, the size, the phone’s choice, the up-by time, whether it is new and the day it was added', () => {
    const [h] = cleanHabits([
      {
        k: 'h1',
        label: 'Read',
        sub: 'In bed',
        start: 'read',
        size: 10,
        where: 'across',
        at: '07:30',
        fresh: false,
        added: '2026-12-28',
        when: { open: true },
      },
    ]);
    expect(h).toEqual({
      k: 'h1',
      label: 'Read',
      sub: 'In bed',
      start: 'read',
      size: 10,
      where: 'across',
      at: '07:30',
      fresh: false,
      added: '2026-12-28',
      when: { open: true },
    });
  });
  it('drops anything else in them', () => {
    const [h] = cleanHabits([
      { k: 'h1', label: 'X', sub: '', start: 'juggle', size: 0, where: 'bed', at: '25:00', fresh: 'yes', added: 'x' },
    ]);
    expect(h).toEqual({ k: 'h1', label: 'X', sub: '' });
    expect(cleanHabits([{ k: 'h2', label: 'Y', sub: '', size: 400, when: { open: 'yes' } }])[0]).toEqual({
      k: 'h2',
      label: 'Y',
      sub: '',
    });
  });
  it('a count or minutes habit keeps no size (it has a goal)', () => {
    expect(cleanHabits([{ k: 'h1', label: 'W', sub: '', t: 'count', goal: 6, size: 5 }])[0]?.size).toBeUndefined();
  });
  it('set-up keeps "habits still to set up"', () => {
    expect(cleanSetup({ todo: [], habits: true }).habits).toBe(true);
    expect(cleanSetup({ todo: [], habits: 'yes' }).habits).toBeUndefined();
  });
});

describe('how often not chosen', () => {
  const OPEN: Habit = { k: 'h1', label: 'Shower', sub: '', when: { open: true } };
  beforeEach(() =>
    useDocs({}, (c) => {
      c.settings.start = addD(MON, -14);
      c.habits = [OPEN];
    }),
  );
  it('shows every day, never counts against a day, and says nothing about how often', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => habitDue(OPEN, addD(MON, i)))).toEqual(Array(7).fill(true));
    expect(habitOwed(OPEN, MON)).toBe(false);
    expect(whenText(OPEN)).toBe('');
    expect(habitRecent(OPEN, MON).of).toBe(0);
  });
});

describe('adding', () => {
  beforeEach(() => useDocs({}, (c) => void (c.habits = [])));
  it('stamps the day it was added, and keeps the start’s details', () => {
    A.saveHabit(null, {
      label: 'Read',
      sub: 'In bed',
      t: 'tick',
      goal: null,
      when: { open: true },
      start: 'read',
      size: 10,
      fresh: true,
    });
    const h = cfg().habits[0];
    expect(h).toMatchObject({ label: 'Read', start: 'read', size: 10, fresh: true, added: today(), sub: 'In bed' });
    expect(h?.when).toEqual({ open: true });
  });
  it('a change keeps the day it was added', () => {
    A.saveHabit(null, { label: 'Read', sub: '', t: 'tick', goal: null, start: 'read' });
    const k = cfg().habits[0]?.k ?? '';
    cfg().habits[0] = { ...(cfg().habits[0] as Habit), added: '2026-12-01' };
    A.saveHabit(k, { label: 'Read', sub: 'In bed', t: 'tick', goal: null, start: 'read', size: 5 });
    expect(cfg().habits[0]).toMatchObject({ added: '2026-12-01', size: 5, sub: 'In bed' });
  });
});

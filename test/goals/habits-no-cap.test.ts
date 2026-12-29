// No 12-habit limit (owner, 28 Dec: "ideally we don't need a cap"). A person can add habits up to the ceiling
// (MAX_HABITS, far above real use), and every part that keeps or sends them keeps them all: the plan, Settings,
// set-up's picks, a day's ticks and counts, the Show on Today switches, a frozen day's names and the habit reminders.
// At the ceiling the next is refused with one line, never kept and then lost. Made-up people only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { addHabit } from '../../src/app/lib/changes/plan.ts';
import { habitTimes } from '../../src/app/lib/notify.ts';
import { planSchedule } from '../../src/app/lib/remind.ts';
import { cleanHistory, type History } from '../../src/shared/model/history.ts';
import { MAX_HABITS } from '../../src/shared/limits.ts';
import { cleanCfg, cleanDay, cleanHabits, cleanShow } from '../../src/shared/model/validate.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import type { Habit } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const keys = (n: number): string[] => Array.from({ length: n }, (_, i) => `h-x${String(i).padStart(7, '0')}`);
const many = (n: number): Habit[] => keys(n).map((k, i) => ({ k, label: `Habit ${i + 1}`, sub: '' }));

describe('no habit limit', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${MON}T10:00:00`));
  });
  afterEach(() => vi.useRealTimers());

  it('the ceiling is far above any real use', () => {
    expect(MAX_HABITS).toBeGreaterThanOrEqual(50);
  });
  it('adds a 13th, 20th and 30th habit like the first', () => {
    useDocs();
    cfg().habits = [];
    for (let i = 0; i < 30; i++)
      expect(addHabit({ label: `Habit ${i + 1}`, sub: '', t: 'tick', goal: null })).toEqual({ ok: true });
    expect(cfg().habits).toHaveLength(30);
  });
  it('at the ceiling (re-review, 28 Dec): the next is refused with one line, never kept and then lost', () => {
    useDocs();
    cfg().habits = [];
    for (let i = 0; i < MAX_HABITS; i++)
      expect(addHabit({ label: `Habit ${i + 1}`, sub: '', t: 'tick', goal: null }).ok).toBe(true);
    const before = JSON.stringify(cfg().habits);
    expect(addHabit({ label: 'One more', sub: '', t: 'tick', goal: null })).toEqual({
      ok: false,
      problem: '50 habits is the most there’s room for.',
    });
    expect(JSON.stringify(cfg().habits)).toBe(before);
    // As on a reload or a sync: the plan's cleaner keeps every one.
    expect(cleanCfg(cfg()).habits.map((h) => h.label)).toEqual(cfg().habits.map((h) => h.label));
  });
  it('the plan keeps them all when cleaned (as on every load and sync), and only junk past the ceiling goes', () => {
    expect(cleanHabits(many(30))).toHaveLength(30);
    const c = defaultCfg();
    c.habits = many(30);
    expect(cleanCfg(c).habits).toHaveLength(30);
    expect(cleanHabits(many(MAX_HABITS + 5))).toHaveLength(MAX_HABITS);
  });
  it('a day keeps every habit’s tick and count', () => {
    const k = keys(40),
      d = cleanDay({
        hab: Object.fromEntries(k.map((x) => [x, true])),
        habn: Object.fromEntries(k.map((x) => [x, 3])),
      });
    expect(Object.keys(d.hab ?? {})).toHaveLength(40);
    expect(Object.keys(d.habn ?? {})).toHaveLength(40);
  });
  it('Show on Today keeps a late habit switched off', () => {
    const show: Record<string, boolean> = { brisk: true, weigh: true, period: false };
    for (const k of keys(40)) show[k] = false;
    expect(cleanShow(show)[keys(40)[39] as string]).toBe(false);
  });
  it('a frozen day keeps every habit’s name', () => {
    const names = Object.fromEntries(many(40).map((h) => [h.k, h.label])),
      h = cleanHistory({ v: 1, changes: [], ledger: { from: MON, until: '2026-11-23', names: { [MON]: names } } }) as
        | History
        | undefined;
    expect(Object.keys(h?.ledger?.names?.[MON] ?? {})).toHaveLength(40);
  });
  it('reminders: every habit owed is in the schedule, and every habit’s time is kept', () => {
    useDocs({}, (c) => {
      c.habits = many(20);
    });
    const h = planSchedule(MON).find(([at, k]) => k === 'h' && at.startsWith(`${MON}|`));
    expect(h?.[0].split('|')[1]?.split(',')).toHaveLength(20);
    expect(Object.keys(habitTimes(Object.fromEntries(keys(20).map((k) => [k, '20:00']))))).toHaveLength(20);
  });
});

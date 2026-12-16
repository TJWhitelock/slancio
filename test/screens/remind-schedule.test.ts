// Reminders from the plan (16 Dec, phase 1): the schedule the phone sends (kind and local time only), and when the
// offer card shows. Made-up plan only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import { busiest, DAYS_AHEAD, planSchedule } from '../../src/app/lib/remind.ts';
import { needsSend } from '../../src/app/lib/notify.ts';
import { showRemindOffer } from '../../src/app/lib/remindoffer.ts';
import { MON, useDocs } from '../fixtures.ts';
import type { Cfg } from '../../src/shared/model/types.ts';

describe('the schedule', () => {
  it('each workout with a time, and each day with something left; nothing else, for two weeks', () => {
    useDocs();
    const s = planSchedule(MON),
      w = s.filter(([, k]) => k === 'w').map(([at]) => at);
    // The test Monday's gym block at 18:00, in both weeks (the starter plan's other gym days come too).
    expect(w).toEqual(expect.arrayContaining([`${MON}T18:00`, `${addD(MON, 7)}T18:00`]));
    expect(w).not.toContain(`${MON}T19:30`);
    expect(w.length).toBe(new Set(w).size);
    expect(s.every(([at]) => at >= MON && at < addD(MON, DAYS_AHEAD))).toBe(true);
    expect(s).toContainEqual([MON, 'x']);
    // Only kind and time: no names.
    expect(JSON.stringify(s)).not.toMatch(/Gym|Study|Work/);
  });
  it('a workout done, or on a day off, is left out; a day off has nothing left', () => {
    useDocs();
    const before = planSchedule(MON).filter(([, k]) => k === 'w');
    useDocs({
      [MON]: { gym: { done: true } as never },
      [addD(MON, 7)]: { off: 'Holiday' },
    });
    const s = planSchedule(MON),
      w = s.filter(([, k]) => k === 'w').map(([at]) => at);
    expect(w).not.toContain(`${MON}T18:00`);
    expect(w.some((at) => at.startsWith(addD(MON, 7)))).toBe(false);
    expect(s).not.toContainEqual([addD(MON, 7), 'x']);
    expect(w.length).toBeLessThan(before.length);
  });
  // F1 (16 Dec, habits research): "something left" counts only what is owed that day, or the evening reminder comes
  // nearly every day and turns into a daily ping.
  const habitsOnly = (when?: { times: number } | { days: number[] }) => (c: Cfg) => {
    for (const k of Object.keys(c.schedule)) c.schedule[Number(k)] = [];
    c.settings.track = { ...c.settings.track, train: false, study: false, food: 'off', weight: false, body: false };
    c.settings.show = { ...c.settings.show, brisk: false };
    c.habits = [{ k: 'read', label: 'Read', sub: '', ...(when ? { when } : {}) }];
  };
  it('a times-a-week habit not yet met, with nothing else open, leaves nothing left that day (F1)', () => {
    useDocs({}, habitsOnly({ times: 3 }));
    expect(planSchedule(MON).filter(([, k]) => k === 'x')).toEqual([]);
  });
  it('an every-day habit, or a chosen-days one on its day, not done yet is something left (F1)', () => {
    useDocs({}, habitsOnly());
    expect(planSchedule(MON)).toContainEqual([MON, 'x']);
    useDocs({}, habitsOnly({ days: [1] }));
    const x = planSchedule(MON).filter(([, k]) => k === 'x');
    expect(x).toContainEqual([MON, 'x']);
    expect(x).not.toContainEqual([addD(MON, 1), 'x']);
  });
  it('a day off is sent as "o", so the morning and meal reminders keep quiet that day (F5)', () => {
    useDocs({ [addD(MON, 2)]: { off: 'Holiday' } });
    const s = planSchedule(MON);
    expect(s).toContainEqual([addD(MON, 2), 'o']);
    expect(s.filter(([, k]) => k === 'o')).toHaveLength(1);
  });
  it('a workout moved to another time that day goes at its new time', () => {
    useDocs({ [MON]: { at: { g: { s: '19:15', e: '20:15' } } } });
    expect(planSchedule(MON).filter(([, k]) => k === 'w')[0]).toEqual([`${MON}T19:15`, 'w']);
  });
});

describe('the offer card', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('never shows where this browser can’t show notifications', () => {
    useDocs({ [MON]: { t: { a: { m: 0, k: 'routine', l: 'Wake up' } } } });
    expect(showRemindOffer()).toBe(false);
  });
});

// Review (16 Dec): the server stops the evening reminder after a week with no schedule (F2), so an unchanged one is
// sent again once a day by anyone still using the app.
describe('sending the schedule again', () => {
  const at = Date.parse('2026-12-08T12:00:00Z'),
    body = '["a",[]]',
    stored = `${at}\n${body}`;
  it('not when it is the same and sent within the day', () => {
    expect(needsSend(stored, body, at + 3_600_000)).toBe(false);
  });
  it('when it is the same but a day old, when it changed, or when nothing (or junk, or an older copy) is stored', () => {
    expect(needsSend(stored, body, at + 2 * 86_400_000)).toBe(true);
    expect(needsSend(stored, '["a",[["2026-12-08","x"]]]', at + 60_000)).toBe(true);
    for (const s of ['', body, `junk\n${body}`]) expect(needsSend(s, body, at), s).toBe(true);
    // A clock put back: sent again rather than waiting.
    expect(needsSend(stored, body, at - 60_000)).toBe(true);
  });
});

// Phase 2 (16 Dec): the Reminders page says how many could come on a busy day, from this phone's switches and the
// plan's next two weeks. Friends notifications aren't counted (they come when people do things).
describe('a busy day', () => {
  const on = {
    morning: '07:30',
    evening: '21:00',
    meals: { lunch: '12:30', dinner: '19:00' },
    friends: 'rkc',
    work: 15 as const,
  };
  const D = '2026-12-07';
  it('adds the morning, the meals, the evening on a day with something left, and each workout', () => {
    const s: [string, 'w' | 'x' | 'o'][] = [
      [D, 'x'],
      [`${D}T07:00`, 'w'],
      [`${D}T18:00`, 'w'],
      ['2026-12-08', 'o'],
    ];
    // 7 Dec: morning + 2 meals + evening + 2 workouts = 6; 8 Dec, a day off: nothing.
    expect(busiest({ ...on, paused: false }, s, D)).toBe(6);
    expect(busiest({ ...on, work: null, evening: null, paused: false }, s, D)).toBe(3);
  });
  it('is 0 with nothing on, or with only Friends on', () => {
    expect(busiest({ morning: null, evening: null, meals: {}, friends: 'rk', work: null, paused: false }, [], D)).toBe(
      0,
    );
  });
  it('a day off is quiet: no morning or meals (and no evening: nothing is left)', () => {
    expect(busiest({ ...on, paused: false }, [[D, 'o']], D)).toBe(3);
    expect(
      busiest(
        { ...on, paused: false },
        [
          [D, 'o'],
          ['2026-12-08', 'o'],
        ],
        D,
        2,
      ),
    ).toBe(0);
  });
});

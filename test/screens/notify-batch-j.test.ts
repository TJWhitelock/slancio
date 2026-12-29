// Notifications and Friends, batch J (Tom, 28 Dec; the audit's changes): the count of a busy day's reminders, said
// above 5 a day. Made-up plan only.
import { fileURLToPath } from 'node:url';
import type { FunctionComponent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { busiestDay, NONE } from '../../src/app/lib/notify.ts';
import type { Entry } from '../../src/app/lib/remind.ts';
import { useDocs } from '../fixtures.ts';
import { answerAsk, askDue, noteReminders, remindersOn, withoutReminder } from '../../src/app/lib/remindask.ts';

const D = '2026-12-08',
  E = '2026-12-09';
/** Two days: the first with a workout at 18:00, two study blocks, a habit and something left; the second a day off. */
const SCHED: Entry[] = [
  [`${D}T00:00`, 'q'],
  [`${D}T07:00`, 'u'],
  [D, 'x'],
  [`${D}T18:00`, 'w'],
  [`${D}T12:00`, 'y'],
  [`${D}T19:30`, 'y'],
  [`${D}|rd`, 'h'],
  [`${D}T22:00`, 'q'],
  [`${E}T07:00`, 'u'],
  [E, 'o'],
  [E, 'x'],
];

describe('a busy day’s reminders (habits research: said above 5 a day)', () => {
  it('counts each reminder that day once per minute, never Friends notifications', () => {
    useDocs();
    expect(busiestDay(NONE, SCHED)).toBe(0);
    expect(busiestDay({ ...NONE, friends: 'rkc' }, SCHED)).toBe(0);
    const all = {
      ...NONE,
      morning: '07:30',
      evening: '21:00',
      meals: { breakfast: '08:00', lunch: '12:30', dinner: '18:30' },
      work: 15 as const,
      study: 10 as const,
      habits: { rd: '20:00' },
    };
    // Morning, evening, 3 meals, the workout (17:45), 2 study blocks twice each, and the habit: 11.
    expect(busiestDay(all, SCHED)).toBe(11);
    // At the start only: 9. Two at the same minute come as one notification: a meal at the study block's start.
    expect(busiestDay({ ...all, study: 0 }, SCHED)).toBe(9);
    expect(busiestDay({ ...all, study: 0, meals: { ...all.meals, lunch: '12:00' } }, SCHED)).toBe(8);
  });
  it('a day off has only the evening check-in', () => {
    useDocs();
    expect(
      busiestDay({ ...NONE, morning: '07:30', evening: '21:00' }, [
        [E, 'o'],
        [E, 'x'],
      ]),
    ).toBe(1);
  });
});

/** A phone's storage, empty. */
function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

describe('the 4- and 10-week check (habits research: "On for 4 weeks. Still want it?")', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', fakeStorage());
    useDocs();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const r = { ...NONE, morning: '07:30', meals: { dinner: '19:00' }, friends: 'rkc' };
  it('names each reminder on as the settings do; Friends notifications are never asked about', () => {
    expect(remindersOn(r)).toEqual([
      { id: 'morning', name: 'Today’s plan' },
      { id: 'meal:dinner', name: 'Dinner' },
    ]);
  });
  it('asks once at 4 weeks and once at 10, from when each was switched on; Keep answers that one', () => {
    noteReminders(r, '2026-11-01', true);
    expect(askDue(r, '2026-11-28')).toBeNull();
    expect(askDue(r, '2026-11-29')).toEqual({ id: 'morning', name: 'Today’s plan', weeks: 4 });
    answerAsk('morning', 4);
    expect(askDue(r, '2026-11-29')).toEqual({ id: 'meal:dinner', name: 'Dinner', weeks: 4 });
    answerAsk('meal:dinner', 4);
    expect(askDue(r, '2027-01-09')).toBeNull();
    expect(askDue(r, '2027-01-10')).toEqual({ id: 'morning', name: 'Today’s plan', weeks: 10 });
    answerAsk('morning', 10);
    answerAsk('meal:dinner', 10);
    expect(askDue(r, '2027-06-01')).toBeNull();
  });
  it('Don’t ask again: never again while it stays on; switched off and on again, the weeks start afresh', () => {
    noteReminders(r, '2026-11-01', true);
    answerAsk('morning', 4, true);
    answerAsk('meal:dinner', 4, true);
    expect(askDue(r, '2027-03-01')).toBeNull();
    const off = withoutReminder(r, 'morning');
    expect(off.morning).toBeNull();
    noteReminders(off, '2027-03-01', true);
    noteReminders(r, '2027-03-02', true);
    expect(askDue(r, '2027-03-29')).toBeNull();
    expect(askDue(r, '2027-03-30')).toEqual({ id: 'morning', name: 'Today’s plan', weeks: 4 });
  });
  it('a check that reads one as off for a moment keeps its weeks; only a change saved forgets it', () => {
    noteReminders(r, '2026-11-01', true);
    noteReminders(NONE, '2026-11-20', false);
    noteReminders(r, '2026-11-21', false);
    expect(askDue(r, '2026-11-29')?.weeks).toBe(4);
  });
  it('Turn off takes out only that reminder', () => {
    const all = { ...r, evening: '21:00', work: 15 as const, study: 0 as const, habits: { rd: '20:00' } };
    expect(withoutReminder(all, 'meal:dinner').meals).toEqual({});
    expect(withoutReminder(all, 'evening')).toEqual({ ...all, evening: null });
    expect(withoutReminder(all, 'work').work).toBeNull();
    expect(withoutReminder(all, 'study').study).toBeNull();
    expect(withoutReminder(all, 'habit:rd').habits).toEqual({});
  });
});

describe('each row’s second line: the words that arrive (Tom, 28 Dec)', () => {
  it('in quotes, the title left out where the row already has it', async () => {
    const { arrives } = await import('../../src/app/lib/notify.ts');
    expect(arrives('m')).toBe('“Good morning. Your plan for today is ready.”');
    expect(arrives('e')).toBe('“Evening check-in. A minute to tick off today?”');
    expect(arrives('l', 'Lunch')).toBe('“Time for lunch.”');
    expect(arrives('ma', 'Morning snack')).toBe('“Snack. Time for a snack.”');
    expect(arrives('h')).toBe('“Habits”');
    expect(arrives('w')).toBe('“Workout at 18:00”');
    expect(arrives('nope')).toBe('');
  });
});

describe('the Feed switches wait for a Friends profile (Tom, 28 Dec)', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', fakeStorage());
    useDocs();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const page = async (friends: string): Promise<string> => {
    const { REMIND } = await import('../../src/app/lib/storage.ts');
    localStorage.setItem(
      REMIND,
      JSON.stringify({ account: '', endpoint: 'https://push.example/e1', morning: '07:30', friends }),
    );
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { Notify } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/settings/notify.tsx', import.meta.url))
    )) as { Notify: FunctionComponent };
    return renderToStaticMarkup(createElement(Notify));
  };
  it('hidden with no profile; shown with one, or while a switch is still on', async () => {
    const { _setSocialForTest } = await import('../../src/app/lib/social.ts');
    const base = {
      loaded: true,
      requests: [],
      following: [],
      followers: [],
      blocked: [],
      counts: { requests: 0, following: 0, followers: 0 },
    };
    _setSocialForTest({ ...base, me: null });
    expect(await page('')).not.toContain('ntf-feed');
    expect(await page('k')).toContain('id="ntf-feed"');
    _setSocialForTest({ ...base, me: { handle: 'alex_k', name: 'Alex' } });
    expect(await page('')).toContain('id="ntf-feed"');
  });
});

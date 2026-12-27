// The You tab, Strava-style (approved 12 Dec): a profile header (initial, name, "@handle · N workouts", then followers,
// following, the counts opening Friends), Progress | History as underlined tabs with icons, and Activity: workouts,
// study and cardio done, newest first, grouped by week. Made-up names only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { activityWeeks, workoutCount } from '../../src/app/lib/activity.ts';
import { _setSocialForTest, type SocialState } from '../../src/app/lib/social.ts';
import { hashOf, parseHash, setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { CLASS_ID } from '../../src/shared/model/defaults.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const WEEK = addD(MON, 14); // Monday 30 Nov 2026
const TODAY = addD(WEEK, 3); // Thursday 3 Dec
const plan = (c: Cfg): void => {
  c.settings.studyMin = 2;
  c.settings.examName = 'Practice Exam';
  c.settings.name = 'Robin';
};
const lift = (choice: string, sets: Record<string, { w?: number; r?: number }[]>, s?: string, e?: string): Day => ({
  gym: { choice, done: true, sets, ...(s ? { s } : {}), ...(e ? { e } : {}) },
});
const study = (m: number): Day => ({ t: { s: { m, k: 'study', l: 'Study' } } });

/** A week of everything: a workout and study today, a run on Tuesday; last Saturday's workout; a class three weeks
 *  back. */
const DAYS: Record<string, Day> = {
  [TODAY]: {
    ...lift(
      'lowerA',
      {
        squat: [
          { w: 60, r: 5 },
          { w: 60, r: 5 },
        ],
      },
      '18:00',
      '18:52',
    ),
    ...study(60),
  },
  [addD(WEEK, 1)]: { cardio: [{ id: 'x1', act: 'run', type: 'easy', km: 5.2, mins: 31 }] },
  [addD(WEEK, -2)]: lift('upper', { bench: [{ w: 40, r: 8 }] }),
  [addD(WEEK, -19)]: { gym: { choice: CLASS_ID, done: true } },
  // Not done: nothing shows.
  [WEEK]: { gym: { choice: 'lowerB', sets: { squat: [{ w: 50, r: 5 }] } } },
};

type Screen = FunctionComponent;
const V: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  V[name] = m[name] as Screen;
}
const html = (name: string): string => renderToStaticMarkup(createElement(V[name] as Screen));
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, '’')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');

const SOCIAL: SocialState = {
  loaded: true,
  me: { handle: 'robin_k', name: 'Robin' },
  requests: [],
  following: [],
  followers: [],
  blocked: [],
  counts: { requests: 0, following: 2, followers: 1 },
};

beforeAll(async () => {
  await load('views/You.tsx', 'YouTab');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T20:00:00`));
  useDocs(DAYS, plan);
  _setSocialForTest({ ...SOCIAL });
  setUi({ date: TODAY, settings: false, workout: false, morePage: null, tab: 'you', you: 'progress' });
});
afterEach(() => vi.useRealTimers());

describe('Activity: what was done, newest first, by week', () => {
  it('groups this week, last week, then weeks by their dates, each item with its day, name and figures', () => {
    const a = activityWeeks(TODAY, 8);
    expect(a.more).toBe(false);
    expect(a.weeks.map((w) => w.label)).toEqual(['This week', 'Last week', '9–15 Nov']);
    expect(a.weeks[0]?.items).toEqual([
      { d: TODAY, kind: 'gym', key: 'gym', when: 'Today', title: 'Lower A', sub: '52 min · 2 sets' },
      { d: TODAY, kind: 'study', key: 's-p1', when: 'Today', title: 'Study · Practice Exam', sub: '1 h' },
      { d: addD(WEEK, 1), kind: 'cardio', key: 'c-x1', when: 'Tue', title: 'Easy run', sub: '5.2 km · 31 min' },
    ]);
    expect(a.weeks[1]?.items).toEqual([
      { d: addD(WEEK, -2), kind: 'gym', key: 'gym', when: 'Sat 28', title: 'Upper', sub: '1 set' },
    ]);
    expect(a.weeks[2]?.items.map((x) => [x.kind, x.when])).toEqual([['gym', 'Wed 11']]);
  });
  it('yesterday says so; a workout unfinished, a day of nothing and days still to come are not there', () => {
    useDocs({ ...DAYS, [addD(TODAY, -1)]: study(30), [addD(TODAY, 1)]: study(45) }, plan);
    const items = activityWeeks(TODAY, 8).weeks[0]?.items ?? [];
    expect(items.find((x) => x.d === addD(TODAY, -1))?.when).toBe('Yesterday');
    expect(items.some((x) => x.d === WEEK)).toBe(false);
    expect(items.some((x) => x.d > TODAY)).toBe(false);
  });
  it('shows the weeks asked for, and says when there are earlier ones', () => {
    const a = activityWeeks(TODAY, 2);
    expect(a.weeks.map((w) => w.label)).toEqual(['This week', 'Last week']);
    expect(a.more).toBe(true);
  });
  it('nothing done yet: no weeks', () => {
    useDocs({}, plan);
    expect(activityWeeks(TODAY, 8)).toEqual({ weeks: [], more: false });
  });
  it('two runs on one day are two items with their own keys', () => {
    useDocs(
      {
        [TODAY]: {
          cardio: [
            { id: 'r1', act: 'run' },
            { id: 'r2', act: 'run', mins: 20 },
          ],
        },
      },
      plan,
    );
    const items = activityWeeks(TODAY, 8).weeks[0]?.items ?? [];
    expect(items.map((x) => [x.title, x.key, x.sub])).toEqual([
      ['Run', 'c-r1', 'Done'],
      ['Run', 'c-r2', '20 min'],
    ]);
  });
  it('counts every workout and class finished, ever', () => {
    expect(workoutCount()).toBe(3);
  });
});

describe('addresses', () => {
  it('#you/activity (History since 14 Dec) opens You on History, at #you/history', () => {
    expect(parseHash('#you/activity')).toEqual({
      tab: 'you',
      settings: false,
      morePage: null,
      workout: false,
      you: 'activity',
    });
    expect(hashOf({ tab: 'you', settings: false, morePage: null, you: 'activity' })).toBe('#you/history');
  });
});

describe('the header', () => {
  it('the name, "@handle · N workouts", then followers and following, the counts opening Friends', () => {
    const h = html('YouTab'),
      t = text(h);
    expect(t).toContain('Robin');
    expect(t).toContain('@robin_k · 3 workouts');
    expect(h).toMatch(/<button[^>]*>\s*<b[^>]*>1<\/b>\s*follower\s*<\/button>/);
    expect(h).toMatch(/<button[^>]*>\s*<b[^>]*>2<\/b>\s*following\s*<\/button>/);
  });
  it('before a handle is chosen: no counts', () => {
    _setSocialForTest({ ...SOCIAL, me: null });
    const t = text(html('YouTab'));
    expect(t).not.toContain('follower');
    expect(t).not.toContain('@');
    expect(t).toContain('3 workouts');
  });
});

describe('the tabs', () => {
  it('Progress and History: real tabs, each with an icon read as nothing (the Logbook went, 14 Dec)', () => {
    const h = html('YouTab');
    const tabs = [...h.matchAll(/<button[^>]*role="tab"[^>]*>([\s\S]*?)<\/button>/g)];
    expect(tabs.map((m) => text(m[1] ?? '').trim())).toEqual(['Progress', 'History']);
    for (const m of tabs) expect(m[1]).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(h).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*>[\s\S]*?Progress/);
  });
  it('Activity lists the weeks, each item a button to its day', () => {
    setUi({ you: 'activity' });
    const h = html('YouTab'),
      t = text(h);
    expect(t).toContain('This week');
    expect(t).toContain('Last week');
    expect(t).toContain('Study · Practice Exam');
    expect(t).toContain('5.2 km · 31 min');
    // Read out without the dots.
    expect(h).toContain('aria-label="Study, Practice Exam, Today, 1 h"');
    expect(h).toMatch(/<button[^>]*aria-label="Lower A, Today, 52 min, 2 sets"/);
  });
  it('Activity with nothing done yet says what will show there', () => {
    useDocs({}, plan);
    setUi({ you: 'activity' });
    expect(text(html('YouTab'))).toContain('Your workouts, study and cardio will show here');
  });
});

describe('Show earlier', () => {
  /** A workout every Monday for 20 weeks to the week of TODAY. */
  const many = (): Record<string, Day> =>
    Object.fromEntries(
      Array.from({ length: 20 }, (_, i) => [addD(WEEK, -7 * i), lift('lowerA', { squat: [{ w: 60, r: 5 }] })]),
    );
  it('8 weeks first, then 8 more each time, until there are no earlier ones', () => {
    vi.setSystemTime(new Date(`${TODAY}T20:00:00`));
    useDocs(many(), plan);
    setUi({ you: 'activity', youMore: 0 });
    let h = html('YouTab');
    expect(h.match(/class="adot k-gym"/g)).toHaveLength(8);
    expect(text(h)).toContain('Show earlier');
    setUi({ youMore: 1 });
    h = html('YouTab');
    expect(h.match(/class="adot k-gym"/g)).toHaveLength(16);
    setUi({ youMore: 2 });
    h = html('YouTab');
    expect(h.match(/class="adot k-gym"/g)).toHaveLength(20);
    expect(text(h)).not.toContain('Show earlier');
  });
  it('a long history with nothing done long ago: no "Show earlier", and only the weeks with something done', () => {
    const days: Record<string, Day> = { ...DAYS };
    // Five years of days with only a weight logged.
    for (let i = 30; i < 30 + 5 * 365; i++) days[addD(WEEK, -i)] = { w: 70 };
    useDocs(days, plan);
    const a = activityWeeks(TODAY, 8);
    expect(a.more).toBe(false);
    expect(a.weeks).toHaveLength(3);
  });
});

describe('no rewards (26 Dec)', () => {
  /** Twelve workouts over the four weeks to TODAY, every one done: once a 10th workout and good weeks. */
  const busy = (): Record<string, Day> => {
    const days: Record<string, Day> = { ...DAYS };
    for (let i = 1; i <= 12; i++) days[addD(TODAY, -2 * i)] = lift('lowerA', { squat: [{ w: 60, r: 5 }] });
    return days;
  };
  it('in December, with a handle or without: no Advent calendar, no Milestones, no good weeks', () => {
    useDocs(busy(), plan);
    for (const me of [SOCIAL.me, null]) {
      _setSocialForTest({ ...SOCIAL, me });
      const t = text(html('YouTab'));
      expect(t).toContain('workouts');
      expect(t).not.toMatch(/Advent/);
      expect(t).not.toMatch(/Milestones|10th workout/);
      expect(t).not.toMatch(/good week/i);
    }
  });
});

describe('Progress | History (combined review, 14 Dec)', () => {
  it('History: a filter, each week’s totals following it, and a line when nothing matches', () => {
    setUi({ you: 'activity', historyKind: 'all' });
    let t = text(html('YouTab'));
    expect(t).toMatch(/This week · 1 workout · 1 h study · 1 cardio session/);
    setUi({ historyKind: 'study' });
    t = text(html('YouTab'));
    expect(t).toMatch(/This week · 1 h study/);
    expect(t).not.toMatch(/This week · 1 workout/);
    expect(t).not.toContain('Last week');
    useDocs({ [TODAY]: lift('lowerA', { squat: [{ w: 60, r: 5 }] }) }, plan);
    t = text(html('YouTab'));
    expect(t).toContain('No study in these weeks.');
  });
  it('Progress: Goals with the training length', () => {
    const h = html('YouTab');
    expect(h).toContain('>Goals<');
    expect(text(h)).toMatch(/Training \S/);
  });
  it('Week review’s row: this week’s score midweek; last week’s on a Monday, which it opens', () => {
    expect(text(html('YouTab'))).toMatch(/Week review \d+% so far/);
    vi.setSystemTime(new Date(`${addD(WEEK, 7)}T09:00:00`));
    expect(text(html('YouTab'))).toMatch(/Week review (Last week \d+%|Week of)/);
  });
});

// Social, stage 2, in the app: building your weekly card from your own data with the app's dated readers (only
// positives; the study target only once hit; protein as the days hit; the heaviest set of each lift; days gone by as
// they were, whatever changes later), what Friends and a profile show of someone's card, and "What I share". Made-up
// names only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { withHistory } from '../../src/app/lib/history.ts';
import { buildCard, cardRows, summaryLine, weekDates } from '../../src/app/lib/sharecard.ts';
import { _setSocialForTest, type SocialState } from '../../src/app/lib/social.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { type Card, parseCard, SHARE_OFF, type Share } from '../../src/shared/social.ts';
import { MON, useDocs } from '../fixtures.ts';
/** Finished workouts and the week's study target on (the defaults before 17 Dec, now off until chosen). */
const WT = { ...SHARE_OFF, workouts: true, target: true };

const WEEK = addD(MON, 7); // Monday 23 Nov 2026
const TODAY = addD(WEEK, 3); // Thursday
const ALL: Share = { workouts: true, tops: true, target: true, names: true, protein: true };
/** The plan: 2 hours of study a week for a plan called Practice Exam, protein 100 g. */
const plan = (c: Cfg): void => {
  c.settings.studyMin = 2;
  c.settings.examName = 'Practice Exam';
  c.settings.protein = 100;
  // Protein days count with Track macros only (18 Dec).
  c.settings.track.food = 'mfp';
};
const study = (m: number): Day => ({ t: { s: { m, k: 'study', l: 'Study' } } });
const food = (p: number): Day['food'] => [{ n: 'Lunch', kcal: 500, p }];
const lift = (choice: string, sets: Record<string, { w?: number; r?: number }[]>, s?: string, e?: string): Day => ({
  gym: { choice, done: true, sets, ...(s ? { s } : {}), ...(e ? { e } : {}) },
});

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

beforeAll(async () => {
  await load('views/settings/privacy.tsx', 'Privacy');
  await load('components/icons.tsx', 'Gear');
  await load('views/Friends.tsx', 'FriendsPage');
  await load('views/Friends.tsx', 'FriendPage');
  await load('views/settings/index.tsx', 'More');
  await load('components/sheets/social.tsx', 'ShareSheet');
  await load('components/sheets/social.tsx', 'SocialSettingsSheet');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T20:00:00`));
});
afterEach(() => vi.useRealTimers());

describe('building the card: only positives', () => {
  it('nothing done this week: a card with no areas, whatever is switched on', () => {
    useDocs({ [addD(MON, 2)]: lift('lowerA', { squat: [{ w: 60, r: 5 }] }) }, plan);
    expect(buildCard(ALL, TODAY)).toEqual({ week: WEEK });
    expect(buildCard(SHARE_OFF, TODAY)).toEqual({ week: WEEK });
  });
  it('only the areas switched on are built at all', () => {
    useDocs({ [WEEK]: { ...lift('lowerA', {}, '18:00', '18:52'), ...study(150), food: food(120) } }, plan);
    expect(Object.keys(buildCard(WT, TODAY)).sort()).toEqual(['target', 'week', 'workouts']);
    expect(Object.keys(buildCard({ ...SHARE_OFF, protein: true }, TODAY)).sort()).toEqual(['protein', 'week']);
    expect(buildCard(SHARE_OFF, TODAY)).toEqual({ week: WEEK });
  });
  it('finished workouts and classes this week, and the last with its name and length; nothing unfinished', () => {
    useDocs(
      {
        [addD(WEEK, -1)]: lift('upper', {}, '09:00', '10:00'), // last week
        [WEEK]: lift('lowerA', {}, '18:00', '18:52'),
        [addD(WEEK, 1)]: { gym: { choice: 'pilates', done: true } },
        [addD(WEEK, 2)]: { gym: { choice: 'upper', done: false } }, // started, not finished
        [TODAY]: lift('lowerB', {}, '23:40', '00:35'), // past midnight
      },
      plan,
    );
    const c = buildCard(WT, TODAY);
    expect(c.workouts).toEqual({ n: 3, last: { name: 'Lower B', d: TODAY, mins: 55 } });
    // A workout with no times: no length.
    useDocs({ [WEEK]: lift('lowerA', {}) }, plan);
    expect(buildCard(WT, TODAY).workouts).toEqual({ n: 1, last: { name: 'Lower A', d: WEEK } });
    // The class goes by its name.
    useDocs({ [WEEK]: { gym: { choice: 'pilates', done: true } } }, (c2) => {
      plan(c2);
      c2.settings.className = 'Barre';
    });
    expect(buildCard(WT, TODAY).workouts?.last.name).toBe('Barre');
  });
  it('the last workout’s sets, new bests and heaviest set (combined review, 14 Dec); the set only with lifts shared', () => {
    useDocs({}, plan);
    const [a, b] = (cfg().workouts.lowerA?.items ?? []).map((x) => x.id);
    expect(a && b).toBeTruthy();
    useDocs(
      {
        [addD(WEEK, 1)]: lift('lowerA', { [a as string]: [{ w: 40, r: 8 }], [b as string]: [{ w: 20, r: 10 }] }),
        [TODAY]: lift('lowerA', {
          [a as string]: [{ w: 45, r: 8 }, { w: 45, r: 6 }, {}],
          [b as string]: [
            { w: 20, r: 10 },
            { w: 20, r: 12 },
          ],
        }),
      },
      plan,
    );
    const last = buildCard(ALL, TODAY).workouts?.last;
    expect(last?.sets).toBe(4);
    expect(last?.bests).toBeGreaterThanOrEqual(1);
    expect(last?.best).toMatchObject({ w: 45, r: 8 });
    // What I share filters the best set out unless "Heaviest lifts" is on.
    expect(buildCard({ ...ALL, tops: false }, TODAY).workouts?.last.best).toBeUndefined();
    expect(buildCard({ ...ALL, tops: false }, TODAY).workouts?.last.sets).toBe(4);
    // A class has no sets: none of the three.
    useDocs({ [TODAY]: { gym: { choice: 'pilates', done: true } } }, plan);
    expect(Object.keys(buildCard(ALL, TODAY).workouts?.last ?? {}).sort()).toEqual(['d', 'name']);
  });
  it('training not tracked that day: not counted', () => {
    useDocs({ [WEEK]: lift('lowerA', {}) }, (c) => {
      plan(c);
      c.settings.track.train = false;
    });
    expect(buildCard(ALL, TODAY).workouts).toBeUndefined();
  });
});

describe('the study target', () => {
  it('shows only once hit, never as "not hit yet" or as hours', () => {
    useDocs({ [WEEK]: study(60) }, plan);
    const before = buildCard(ALL, TODAY);
    expect(before).toEqual({ week: WEEK });
    expect(JSON.stringify(before)).not.toContain('60');
    useDocs({ [WEEK]: study(60), [addD(WEEK, 1)]: study(60) }, plan);
    const after = buildCard(ALL, TODAY);
    expect(after.target).toBe(true);
    expect(after.names).toEqual({ hit: ['Practice Exam'] });
    expect(JSON.stringify(after)).not.toContain('120');
  });
  it('the plan’s name only with "Finished a plan or an exam" on', () => {
    useDocs({ [WEEK]: study(120) }, plan);
    expect(buildCard(WT, TODAY)).toEqual({ week: WEEK, target: true });
    expect(buildCard({ ...SHARE_OFF, names: true }, TODAY)).toEqual({ week: WEEK });
  });
  it('for any study plan: one hit is enough, and only that plan is named', () => {
    useDocs({ [WEEK]: { t: { s: { m: 120, k: 'study', l: 'Study', p: 'pa' } } } }, (c) => {
      plan(c);
      c.settings.studyPlans = [
        { id: 'pa', name: 'Subject A', shade: 0, target: 'weekly', week: 120, days: [0, 0, 0, 0, 0, 0, 0], exams: [] },
        { id: 'pb', name: 'Subject B', shade: 1, target: 'weekly', week: 120, days: [0, 0, 0, 0, 0, 0, 0], exams: [] },
      ];
      c.settings.studyMin = 4;
    });
    const c = buildCard(ALL, TODAY);
    expect(c.target).toBe(true);
    expect(c.names?.hit).toEqual(['Subject A']);
  });
  it('a finished exam or plan shows only once it happens', () => {
    const exams = (c: Cfg): void => {
      plan(c);
      c.settings.studyPlans = [
        {
          id: 'pa',
          name: 'Practice Exam',
          shade: 0,
          target: 'weekly',
          week: 120,
          days: [0, 0, 0, 0, 0, 0, 0],
          exams: [
            { id: 'ea', name: 'Part A', date: addD(WEEK, 1) },
            { id: 'eb', name: 'Part B', date: addD(WEEK, 5) },
          ],
        },
      ];
    };
    useDocs({}, exams);
    expect(buildCard(ALL, TODAY).names).toEqual({
      done: [{ plan: 'Practice Exam', exam: 'Part A', d: addD(WEEK, 1) }],
    });
    expect(buildCard({ ...SHARE_OFF, target: true }, TODAY).names).toBeUndefined();
    // On the day of the last exam, the plan is finished.
    vi.setSystemTime(new Date(`${addD(WEEK, 5)}T20:00:00`));
    expect(buildCard(ALL, addD(WEEK, 5)).names?.done).toEqual([
      { plan: 'Practice Exam', exam: 'Part A', d: addD(WEEK, 1) },
      { plan: 'Practice Exam', exam: 'Part B', end: true, d: addD(WEEK, 5) },
    ]);
  });
});

describe('protein', () => {
  it('is the count of days hit, never the days missed, grams or meals; nothing until a day is hit', () => {
    useDocs({ [WEEK]: { food: food(60) } }, plan);
    expect(buildCard(ALL, TODAY).protein).toBeUndefined();
    useDocs(
      {
        [WEEK]: { food: food(95) },
        [addD(WEEK, 1)]: { food: food(60) },
        [addD(WEEK, 2)]: { mfp: { kcal: 2000, p: 130, c: null, f: null, fi: null } },
        [TODAY]: { food: food(100) },
      },
      plan,
    );
    const c = buildCard(ALL, TODAY);
    expect(c.protein).toEqual({ days: 3 });
    expect(JSON.stringify(c)).not.toMatch(/Lunch|130|95/);
  });
  it('food not tracked that day: not counted', () => {
    useDocs({ [WEEK]: { food: food(120) } }, (c) => {
      plan(c);
      c.settings.track.food = 'off';
    });
    expect(buildCard(ALL, TODAY).protein).toBeUndefined();
  });
});

describe('top sets', () => {
  it('the heaviest set of each lift this week (then most reps at that weight), in the order first done', () => {
    useDocs(
      {
        [addD(WEEK, -2)]: lift('lowerB', { squat: [{ w: 200, r: 1 }] }), // last week
        [WEEK]: lift('lowerB', {
          squat: [
            { w: 60, r: 8 },
            { w: 70, r: 5 },
          ],
          bulgarian: [{ w: 0, r: 10 }], // no weight: not a top set
        }),
        [addD(WEEK, 2)]: lift('upper', {
          latpull: [{ w: 40, r: 10 }],
          plank: [{ w: 10, r: 60 }], // a timed hold
        }),
        [TODAY]: lift('lowerB', {
          squat: [
            { w: 70, r: 6 },
            { w: 72.5, r: 0 }, // not done
          ],
        }),
      },
      plan,
    );
    expect(buildCard({ ...SHARE_OFF, tops: true }, TODAY).tops).toEqual([
      { name: 'Squat', w: 70, r: 6 },
      { name: 'Lat pulldown', w: 40, r: 10 },
    ]);
  });
  it('at most ten lifts, and names that can’t be shown are left out', () => {
    const sets: Record<string, { w: number; r: number }[]> = {};
    for (let i = 0; i < 12; i++) sets[`x${i}`] = [{ w: 10 + i, r: 5 }];
    useDocs({ [WEEK]: lift('lowerA', sets) }, (c) => {
      plan(c);
      const items = c.workouts.lowerA?.items ?? [];
      for (let i = 0; i < 12; i++)
        items.push({ ...(items[0] as (typeof items)[number]), id: `x${i}`, n: i === 0 ? 'mine@home' : `Lift ${i}` });
    });
    const tops = buildCard({ ...SHARE_OFF, tops: true }, TODAY).tops ?? [];
    expect(tops).toHaveLength(10);
    expect(tops.map((t) => t.name)).not.toContain('mine@home');
  });
});

describe('days gone by stay as they were', () => {
  it('raising the protein target today leaves this week’s earlier days hit', () => {
    useDocs({ [WEEK]: { food: food(95) }, [addD(WEEK, 1)]: { food: food(92) } }, plan);
    expect(buildCard(ALL, TODAY).protein).toEqual({ days: 2 });
    useDocs({ [WEEK]: { food: food(95) }, [addD(WEEK, 1)]: { food: food(92) } }, (c) => {
      plan(c);
      Object.assign(c, withHistory(c, { ...structuredClone(c), settings: { ...c.settings, protein: 150 } }, TODAY));
    });
    expect(cfg().settings.protein).toBe(150);
    expect(buildCard(ALL, TODAY).protein).toEqual({ days: 2 });
  });
  it('raising the study target today never takes away a target already hit this week', () => {
    const days = { [WEEK]: study(60), [addD(WEEK, 1)]: study(60) };
    useDocs(days, plan);
    expect(buildCard(ALL, TODAY).target).toBe(true);
    useDocs(days, (c) => {
      plan(c);
      Object.assign(c, withHistory(c, { ...structuredClone(c), settings: { ...c.settings, studyMin: 10 } }, TODAY));
    });
    expect(cfg().settings.studyMin).toBe(10);
    expect(buildCard(ALL, TODAY).target).toBe(true);
  });
  it('switching training off from today leaves this week’s earlier workouts counted', () => {
    const days = { [WEEK]: lift('lowerA', {}), [addD(WEEK, 1)]: lift('upper', {}) };
    useDocs(days, plan);
    expect(buildCard(ALL, TODAY).workouts?.n).toBe(2);
    useDocs(days, (c) => {
      plan(c);
      const n = structuredClone(c);
      n.settings.track = { ...n.settings.track, train: false };
      Object.assign(c, withHistory(c, n, TODAY));
    });
    expect(buildCard(ALL, TODAY).workouts?.n).toBe(2);
  });
});

describe('the card the app sends', () => {
  it('always passes the server’s own check, and never holds weight, measurements or meals', () => {
    useDocs(
      {
        [WEEK]: {
          ...lift('lowerA', { hipthrust: [{ w: 80, r: 8 }] }, '18:00', '19:00'),
          ...study(120),
          food: food(110),
          w: 71.3,
          meals: { lunch: { id: 'own', n: 'Bean chilli', kcal: 500, p: 40, done: true, own: true } },
        },
      },
      plan,
      { m: [{ d: WEEK, waist: 80 }], photos: [], bloods: [], dismissed: [] } as never,
    );
    const c = buildCard(ALL, TODAY);
    expect(parseCard(JSON.parse(JSON.stringify(c)), WEEK)).toEqual(c);
    expect(JSON.stringify(c)).not.toMatch(/71\.3|waist|Bean chilli|kcal/);
  });
});

/* ---------- what is shown ---------- */
const CARD: Card = {
  week: WEEK,
  workouts: { n: 3, last: { name: 'Lower A', d: TODAY, mins: 52 } },
  tops: [{ name: 'Squat', w: 80, r: 5 }],
  target: true,
  names: { hit: ['Practice Exam'], done: [{ plan: 'Practice Exam', exam: 'Part A', d: addD(WEEK, 1) }] },
  protein: { days: 4 },
};

describe('the summary line on Friends', () => {
  it('a card from last week (still held after Monday midnight) is not “this week” (review leftovers, 13 Dec)', () => {
    const last = { ...CARD, week: addD(WEEK, -7) };
    expect(summaryLine(last)).toBe('Not sharing yet');
    expect(summaryLine(CARD)).toContain('this week');
  });
  it('says what the card has, in a line; or "Not sharing yet"', () => {
    expect(summaryLine({ week: WEEK, workouts: CARD.workouts, target: true })).toBe(
      '3 workouts this week · study target hit',
    );
    expect(summaryLine({ week: WEEK, workouts: { n: 1, last: { name: 'Lower A', d: WEEK } } })).toBe(
      '1 workout this week',
    );
    expect(summaryLine({ week: WEEK, protein: { days: 1 } })).toBe('Protein target hit 1 day');
    expect(summaryLine(CARD)).toBe('3 workouts this week · study target hit · protein target hit 4 days');
    expect(summaryLine({ week: WEEK, tops: CARD.tops })).toBe('Top sets for 1 lift');
    expect(summaryLine({ week: WEEK, names: { done: [{ plan: 'Practice Exam', end: true, d: WEEK }] } })).toBe(
      'Finished Practice Exam',
    );
    expect(summaryLine({ week: WEEK })).toBe('Not sharing yet');
    expect(summaryLine(null)).toBe('Not sharing yet');
  });
});

describe('the rows of a card', () => {
  it('workouts with the last one, the study target with its plan, exams, protein and each lift', () => {
    expect(cardRows(CARD, TODAY)).toEqual([
      { title: '3 workouts', sub: 'Last: Lower A · 52 min, today' },
      { title: 'Top sets', lines: ['Squat · 80 kg × 5'] },
      { title: 'Hit this week’s study target ✓', sub: 'Practice Exam' },
      { title: 'Exam done: Part A', sub: 'Practice Exam, Tuesday' },
      { title: 'Protein target hit', sub: '4 days this week' },
    ]);
    expect(cardRows({ week: WEEK, target: true }, TODAY)).toEqual([{ title: 'Hit this week’s study target ✓' }]);
    expect(cardRows({ week: WEEK, workouts: { n: 1, last: { name: 'Lower A', d: addD(TODAY, -1) } } }, TODAY)).toEqual([
      { title: '1 workout', sub: 'Last: Lower A, yesterday' },
    ]);
    expect(cardRows({ week: WEEK, names: { done: [{ plan: 'Practice Exam', end: true, d: WEEK }] } }, TODAY)).toEqual([
      { title: 'Finished Practice Exam', sub: 'Monday' },
    ]);
    expect(weekDates(WEEK)).toBe('23–29 Nov');
    expect(weekDates('2026-11-30')).toBe('30 Nov – 6 Dec');
  });
});

const NONE: SocialState = {
  loaded: true,
  me: { handle: 'alex_k', name: 'Alex' },
  requests: [],
  following: [
    { handle: 'sam_p', name: 'Sam', since: 1 },
    { handle: 'kim_r', name: 'Kim', since: 2 },
  ],
  followers: [],
  blocked: [],
  counts: { requests: 0, following: 2, followers: 0 },
};

describe('the pages', () => {
  it('Friends: each person you follow with their line, tapping opens their profile', () => {
    _setSocialForTest({ ...NONE, cards: { sam_p: CARD, kim_r: null } });
    setUi({ tab: 'today', settings: true, morePage: 'friends', friendsView: 'following' });
    const h = html('FriendsPage'),
      t = text(h);
    expect(t).toContain('3 workouts this week · study target hit · protein target hit 4 days');
    expect(t).toContain('Not sharing yet');
    expect(h).toContain(
      'aria-label="Sam, @sam_p. 3 workouts this week · study target hit · protein target hit 4 days"',
    );
    expect(h).toContain('aria-label="More for Sam"');
    // Before the cards have come: no line yet, never a wrong one.
    _setSocialForTest(NONE);
    expect(text(html('FriendsPage'))).not.toContain('Not sharing yet');
  });
  it('a profile you follow whose card is from last week (held over Monday midnight): nothing shared this week (review r1)', () => {
    _setSocialForTest({
      ...NONE,
      seen: { handle: 'sam_p', name: 'Sam', state: 'following', card: { ...CARD, week: addD(CARD.week, -7) } },
      seenFor: 'sam_p',
    });
    setUi({ tab: 'today', settings: true, morePage: 'friend', friend: 'sam_p' });
    const t = text(html('FriendPage'));
    expect(t).toContain('Sam isn’t sharing anything yet');
    expect(t).not.toContain('3 workouts');
  });
  it('a profile you follow: ✓ Following, this week’s card, and the note', () => {
    _setSocialForTest({
      ...NONE,
      seen: { handle: 'sam_p', name: 'Sam', state: 'following', card: CARD },
      seenFor: 'sam_p',
    });
    setUi({ tab: 'today', settings: true, morePage: 'friend', friend: 'sam_p' });
    const t = text(html('FriendPage'));
    expect(t).toContain('✓ Following');
    expect(t).toContain('This week');
    expect(t).toContain('23–29 Nov');
    expect(t).toContain('3 workouts');
    expect(t).toContain('Last: Lower A · 52 min, today');
    expect(t).toContain('Hit this week’s study target ✓');
    expect(t).toContain('Protein target hit');
    expect(t).toContain('4 days this week');
    expect(t).not.toContain(' of ');
    expect(t).toContain('Squat · 80 kg × 5');
    expect(t).not.toContain('chooses what to share');
    expect(t).not.toContain('isn’t sharing');
  });
  it('a profile you follow that shares nothing this week', () => {
    _setSocialForTest({
      ...NONE,
      seen: { handle: 'kim_r', name: 'Kim', state: 'following', card: null },
      seenFor: 'kim_r',
    });
    setUi({ tab: 'today', settings: true, morePage: 'friend', friend: 'kim_r' });
    const t = text(html('FriendPage'));
    expect(t).toContain('Kim isn’t sharing anything yet. When Kim turns sharing on, their week shows here.');
    expect(t).not.toContain('This week');
    // A card with nothing on it reads the same: never an empty week.
    _setSocialForTest({
      ...NONE,
      seen: { handle: 'kim_r', name: 'Kim', state: 'following', card: { week: WEEK } },
      seenFor: 'kim_r',
    });
    expect(text(html('FriendPage'))).toContain('Kim isn’t sharing anything yet.');
    expect(text(html('FriendPage'))).not.toContain('This week');
  });
  it('What I share: everything off before saving, "Never shared" for weight, and no search switch (13 Dec)', () => {
    _setSocialForTest({ ...NONE, share: null });
    const h = html('ShareSheet'),
      t = text(h);
    for (const s of [
      'Exercise',
      'Finished workouts',
      'Top sets',
      'Study',
      'Hit the week’s target',
      'Finished a plan or an exam',
      'Nutrition and body',
      'Protein target hit',
      'The days you hit it, never your meals',
      'Weight and measurements',
      'Never shared',
    ])
      expect(t, s).toContain(s);
    expect(t).not.toContain('find me in search');
    const on = [...h.matchAll(/role="switch" aria-checked="(true|false)"[^>]*aria-labelledby="([^"]+)"/g)].map(
      (m) => `${m[2]}:${m[1]}`,
    );
    // Every switch off until chosen (ranked list 12, 17 Dec).
    expect(on).toEqual([
      'sh-workouts-t:false',
      'sh-tops-t:false',
      'sh-target-t:false',
      'sh-names-t:false',
      'sh-protein-t:false',
    ]);
    // Saved: as saved.
    _setSocialForTest({ ...NONE, share: { ...SHARE_OFF, protein: true } });
    expect(html('ShareSheet')).toMatch(/aria-checked="true"[^>]*aria-labelledby="sh-protein-t"/);
    expect(html('ShareSheet')).toMatch(/aria-checked="false"[^>]*aria-labelledby="sh-workouts-t"/);
  });
  it('Friends settings: What I share is a row; search is no longer there', () => {
    _setSocialForTest({ ...NONE, share: null });
    const t = text(html('SocialSettingsSheet'));
    expect(t).toContain('What I share');
    expect(t).not.toContain('Let people find me in search');
  });
});

describe('the privacy page', () => {
  it('says what followers see, that the phone makes the card, and what is never shared', () => {
    const t = text(html('Privacy'));
    for (const bit of [
      'The people you approve as followers also see what you switch on in What I share, and nothing else',
      'a card for the week that your phone makes from your data and sends to the database',
      'The database keeps that card and your switches.',
      'Nothing is shared until you switch it on and save, and your weight, measurements and meals are never shared.',
      'Deleting removes your week’s card at once',
      'removes your handle, name, follows and blocks and what you share with the rest',
    ])
      expect(t, bit).toContain(bit);
    expect(t).not.toContain('nothing else yet');
  });
});

describe('the settings icon', () => {
  it('is a cog (a toothed ring round a circle) in the icons’ 24 × 24 box, not rays like a sun', () => {
    const h = html('Gear');
    expect(h).toContain('viewBox="0 0 24 24"');
    expect(h).toContain('aria-hidden="true"');
    expect(h).toContain('<circle cx="12" cy="12" r="3"></circle>');
    const d = /<path d="([^"]+)"/.exec(h)?.[1] ?? '';
    // The ring: one closed outline drawn with arcs (its teeth), not separate straight rays.
    expect(d.startsWith('M')).toBe(true);
    expect(d.endsWith('z')).toBe(true);
    expect((d.match(/M/g) ?? []).length).toBe(1);
    expect((d.match(/a2 2/g) ?? []).length).toBeGreaterThanOrEqual(16);
    expect(d).not.toContain('M12 2v3');
  });
  it('Friends has no gear (owner, 17 Dec): its settings are a row on Settings, once there is a handle', () => {
    _setSocialForTest({ ...NONE });
    setUi({ tab: 'today', settings: true, morePage: 'friends' });
    expect(html('FriendsPage')).not.toContain('aria-label="Friends settings"');
    // Settings: a Friends row with the handle, opening Friends settings.
    setUi({ tab: 'you', settings: true, morePage: null });
    expect(text(html('More'))).toMatch(/Friends @alex_k/);
    // None before Friends has loaded, without a handle, or while Friends is paused.
    _setSocialForTest({ ...NONE, loaded: false });
    expect(text(html('More'))).not.toMatch(/Friends @/);
    _setSocialForTest({ ...NONE, me: null });
    expect(text(html('More'))).not.toMatch(/Friends @/);
    _setSocialForTest({ ...NONE, paused: { until: Date.now() + 86_400_000 } });
    expect(text(html('More'))).not.toMatch(/Friends @/);
  });
});

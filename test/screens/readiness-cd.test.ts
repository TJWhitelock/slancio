// Readiness review, batches C and D (23 Dec): set-up and Settings consistency, wording and housekeeping. Made-up
// people only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg, _setDocsForTest } from '../../src/app/lib/docs.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { today } from '../../src/shared/model/dates.ts';
import type { Track } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

const V: Record<string, FunctionComponent<Record<string, unknown>>> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, FunctionComponent<Record<string, unknown>>>;
  V[name] = m[name] as FunctionComponent<Record<string, unknown>>;
}
const html = (name: string, p: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(V[name] as FunctionComponent<Record<string, unknown>>, p));
beforeAll(async () => {
  await load('views/settings/index.tsx', 'More');
  await load('components/sheets/settings.tsx', 'SettingSheet');
  await load('views/setup/Page.tsx', 'PageFrame');
  await load('views/setup/Flow.tsx', 'SetupFlow');
  await load('components/sheets/social.tsx', 'SocialHandleSheet');
}, 120_000);
beforeEach(() => {
  setUi({ settings: false, morePage: null, tab: 'today', sheet: null });
});

describe('R2: Your name, Sex and Born on a plan made before About you', () => {
  it('not set: each row opens its one-value sheet', () => {
    useDocs();
    setUi({ settings: true, morePage: null });
    const h = html('More');
    for (const [t, opener] of [
      ['Your name', 'st-name'],
      ['Sex', 'st-sex'],
      ['Born', 'st-born'],
    ])
      expect(h, t).toMatch(new RegExp(`<button[^>]*aria-haspopup="dialog" data-opener="${opener}"[^>]*>.*?>${t}<`));
  });
  it('once set: values to read, with no button', () => {
    useDocs({}, (c) => {
      c.settings.name = 'Robin';
      c.settings.sex = 'female';
      c.settings.born = '1996-03';
    });
    setUi({ settings: true, morePage: null });
    const h = html('More');
    for (const o of ['st-name', 'st-sex', 'st-born']) expect(h, o).not.toContain(`data-opener="${o}"`);
    expect(h).toMatch(/>Sex<\/span><\/span><span class="val num">Female</);
    // Where the focus goes after the set-once Save: the row, now a value to read.
    for (const k of ['name', 'sex', 'born']) expect(h, k).toContain(`id="st-${k}-row"`);
    expect(h).toMatch(/>Born<\/span><\/span><span class="val num">March 1996</);
  });
  it('the Sex sheet offers Female and Male only', () => {
    useDocs();
    const h = html('SettingSheet', { k: 'sex' });
    expect(h).toContain('>Female<');
    expect(h).toContain('>Male<');
    expect(h).not.toContain('Prefer not to say');
  });
  it('the Born sheet asks the month and year, and is set once', () => {
    useDocs();
    const h = html('SettingSheet', { k: 'born' });
    expect(h).toContain('Born');
    expect(h).toContain('Not set');
    expect(cfg().settings.born).toBeUndefined();
  });
});

/** A first run just finished with every area ticked, so the set-up flow opens on Exercise. */
async function fresh(): Promise<void> {
  _setDocsForTest({});
  F._resetFlowForTest();
  await finishFirstRun(
    {
      first: 'Sam',
      last: 'Kerr',
      handle: '',
      sex: 'female',
      born: '1996-03',
      areas: { exercise: true, diet: true, study: true, planner: true },
      planBy: 'days',
      pic: null,
    },
    false,
    { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null },
  );
  F.flowView();
}
const frame = (p: Record<string, unknown>): string =>
  html('PageFrame', {
    area: 'exercise',
    page: 'gym-level',
    q: 'How much have you lifted?',
    back: { label: 'Back', go: () => {} },
    gaps: [
      { q: 'level', label: 'Experience', problem: 'Choose your experience' },
      { q: 'aim', label: 'Aim', problem: 'Choose what you want from training' },
    ],
    said: null,
    tries: 0,
    next: () => {},
    children: null,
    ...p,
  });

describe('R3: the set-up shows the area, with no "n of m" that changes as you go', () => {
  it('no line under the title on any page; no progress bar (owner, 23 Dec)', async () => {
    await fresh();
    for (const [page, d] of [
      ['ex-what', F.exDraft()],
      ['gym-where', { ...F.exDraft(), gym: true }],
      ['cardio-run', { ...F.exDraft(), cardio: true, cardioActs: ['run'] }],
    ] as const) {
      F.keepDraft('exercise', d as never);
      F.goPage('exercise', page);
      const h = html('SetupFlow', { view: 'exercise' });
      expect(h, page).toContain('<h1 id="fl-h" tabindex="-1">Exercise</h1>');
      expect(h, page).not.toContain('id="fl-prog"');
      expect(h, page).not.toMatch(/ \d+ of \d+</);
      expect(h, page).not.toContain('role="progressbar"');
    }
  });
});

describe('R4: what is left is said only after Next is tapped with something missing', () => {
  it('untouched: no "n left" line', async () => {
    await fresh();
    const h = html('SetupFlow', { view: 'exercise' });
    expect(h).toContain('data-page="ex-what"');
    expect(h).not.toContain('id="fl-left"');
    expect(h).not.toContain('1 left');
    expect(frame({})).not.toContain('2 left');
  });
  it('after Next: the line above Next, with the alert', () => {
    const h = frame({ tried: true, said: { q: 'level', label: 'Experience', problem: 'Choose your experience' } });
    expect(h).toContain('<p id="fl-left" class="left">2 left: Experience, Aim</p>');
    expect(h).toMatch(/<button type="button" class="btn" aria-describedby="fl-left">Next<\/button>/);
  });
});

describe('R11: one name for each thing', () => {
  it('Friends calls it a username, as set-up does', async () => {
    useDocs();
    const h = html('SocialHandleSheet');
    expect(h).toContain('Your profile');
    expect(h).toMatch(/<label for="sh-handle">Username</);
    expect(h).not.toMatch(/>[^<]*[Hh]andle[^<]*</);
    const { handleProblem } = await import('../../src/shared/social.ts');
    expect(handleProblem('admin')).toBe('That username is reserved');
    const old = [
      'Choose your @handle',
      'Your handle',
      'That handle',
      'Search by name or @handle',
      'their @handle',
      'their handle.',
      'so your handle',
      'name, @handle and photo',
      'Handle and name',
    ];
    for (const f of [
      'app/views/Friends.tsx',
      'app/components/sheets/social.tsx',
      'app/lib/social.ts',
      'app/views/onboarding/about.tsx',
      'app/views/onboarding/welcome.tsx',
    ]) {
      const t = readFileSync(fileURLToPath(new URL(`../../src/${f}`, import.meta.url)), 'utf8');
      for (const o of old) expect(t, `${f}: ${o}`).not.toContain(o);
    }
    // Privacy says username too (review of R11).
    setUi({ settings: true, morePage: 'privacy' });
    const priv = html('More');
    expect(priv).not.toMatch(/\bhandles?\b/i);
    expect(priv).toContain('username');
  });
  it('What you track calls the planner area Your week', () => {
    useDocs();
    setUi({ settings: true, morePage: 'track' });
    const h = html('More');
    expect(h).toContain('>Your week</b>');
    expect(h).not.toContain('>Planner<');
  });
});

describe('R12: What you track has one Weigh-ins row', () => {
  it('no Weigh-ins switch; the row opens the page and says how often, Never with none', () => {
    useDocs({}, (c) => {
      c.settings.track.weight = false;
    });
    setUi({ settings: true, morePage: 'track' });
    const h = html('More');
    expect(h).not.toContain('id="trk-weight"');
    expect(h).toMatch(/data-opener="page-weighins"[^>]*>.*?>Weigh-ins<.*?>Never</);
    expect(h).not.toMatch(/>Weigh-ins<.*?>Off</);
  });
  it('the page: Never stops the weigh-in days only (weight is still tracked); a day switches tracking on', () => {
    useDocs({}, (c) => {
      c.settings.track.weight = false;
    });
    setUi({ settings: true, morePage: 'weighins' });
    expect(html('More')).toMatch(/aria-checked="true"[^>]*>Never</);
    A.setWeighIns([6], 'weekly');
    expect(cfg().settings.track.weight).toBe(true);
    expect(cfg().settings.weighDays).toEqual([6]);
    A.setWeighIns([], 'never');
    expect(cfg().settings.track.weight).toBe(true);
    expect(cfg().settings.weighDays).toEqual([]);
    setUi({ settings: true, morePage: 'track' });
    expect(html('More')).toMatch(/>Weigh-ins<.*?>Never</);
  });
});

describe('R17: a repeated workout day', () => {
  const day = (name: string) => ({ key: 'x', name, lower: false, items: [] });
  it('lettered days go on with the next letter: Full body C, not Full body A (2)', () => {
    expect(F.ownDays([day('Full body A'), day('Full body B')], 3).map((d) => d.name)).toEqual([
      'Full body A',
      'Full body B',
      'Full body C',
    ]);
    expect(F.ownDays([day('Full body A'), day('Full body B')], 4).map((d) => d.name)).toEqual([
      'Full body A',
      'Full body B',
      'Full body C',
      'Full body D',
    ]);
  });
  it('other names keep their number', () => {
    expect(F.ownDays([day('Push'), day('Pull')], 3).map((d) => d.name)).toEqual(['Push', 'Pull', 'Push (2)']);
  });
});

describe('P1: a count of one is singular', () => {
  it('"0 of 1 habit", "1 of 2 habits", "0 of 1 workout", "0 of 2 workouts"', async () => {
    const { partText } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/Rings.tsx', import.meta.url))
    )) as { partText: (x: { done: number; total: number }, unit: string, t: Track) => string };
    const t = cfg().settings.track;
    expect(partText({ done: 0, total: 1 }, 'habits', t)).toBe('0 of 1 habit');
    expect(partText({ done: 1, total: 2 }, 'habits', t)).toBe('1 of 2 habits');
    expect(partText({ done: 0, total: 1 }, 'workout', t)).toBe('0 of 1 workout');
    expect(partText({ done: 0, total: 2 }, 'workout', t)).toBe('0 of 2 workouts');
    expect(partText({ done: 0, total: 1 }, 'meals', { ...t, food: 'meals' })).toBe('0 of 1 meal');
    expect(partText({ done: 2, total: 3 }, 'done', t)).toBe('2 of 3 done');
  });
});

describe('P2: calories read the same everywhere, with a comma', () => {
  it('the target row and the Nutrition tab both say 2,750 kcal', async () => {
    useDocs({}, (c) => {
      c.settings.kcal = 2750;
      c.settings.track.food = 'mfp';
    });
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/sheets/settings.tsx', import.meta.url))
    )) as { NUMS: Record<string, { v: (n: number) => string }> };
    expect(m.NUMS.kcal?.v(2750)).toBe('2,750 kcal');
    await load('views/Food.tsx', 'Food');
    setUi({ tab: 'food' });
    expect(html('Food')).toContain('of 2,750 kcal');
  });
});

describe('P3: one way to write study time on Study and You', () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  it('"1 h 05", as You and the study figures say it, never "1 h 5 min"', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-17T10:00:00'));
    useDocs({ '2026-11-16': { t: { s: { k: 'study', m: 65, l: 'Study', s: '19:30', e: '20:35' } } } });
    await load('views/Study.tsx', 'Study');
    setUi({ tab: 'study', date: '2026-11-17' });
    const h = html('Study');
    expect(h).toContain('1 h 05');
    expect(h).not.toMatch(/\d h \d+ min/);
  });
  it('History and the study rows the same', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-17T10:00:00'));
    useDocs({
      '2026-11-16': {
        t: { s: { k: 'study', m: 65, l: 'Study', s: '19:30', e: '20:35' } },
        cardio: [{ id: 'c1', act: 'run', mins: 65 }],
      } as never,
    });
    const { activityOn } = await import('../../src/app/lib/activity.ts');
    const subs = activityOn('2026-11-16', '2026-11-17').map((x) => x.sub);
    expect(subs.join(' | ')).toContain('1 h 05');
    expect(subs.join(' | ')).not.toMatch(/\d h \d+ min/);
    const { studyItems } = await import('../../src/app/lib/studyview.ts');
    useDocs({}, (c) => {
      c.schedule[1] = [{ id: 'sx', s: '18:00', e: '19:05', label: 'Study', kind: 'study' }];
    });
    expect(studyItems('2026-11-16').map((x) => x.sub)).toEqual(['1 h 05']);
    const { studiedText } = await import('../../src/app/lib/studylog.ts');
    expect(studiedText(65, '19:30', '20:35')).toBe('Studied 1 h 05 · 19:30–20:35');
  });
  it('Week review and Trends, on You, the same', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-17T10:00:00'));
    useDocs({ '2026-11-16': { t: { s: { k: 'study', m: 65, l: 'Study', s: '19:30', e: '20:35' } } } }, (c) => {
      c.settings.studyMin = 2.5;
    });
    for (const page of ['week', 'trends']) {
      setUi({ tab: 'you', settings: true, morePage: page, date: '2026-11-17' });
      expect(html('More'), page).not.toMatch(/\d h \d+ min/);
    }
  });
});

describe("P11: no festive line on a first day's Start here", () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  it('Start here has no "days to Christmas"; a day with data still has it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-22T10:00:00'));
    useDocs({}, (c) => {
      c.settings.start = '2026-12-21';
    });
    await load('views/today/Hero.tsx', 'Hero');
    setUi({ tab: 'today', date: '2026-12-22' });
    const h = html('Hero', { d: '2026-12-22', rec: {}, hhmm: '10:00', subj: null });
    expect(h).toContain('Start here');
    expect(h).not.toContain('days to Christmas');
    useDocs({ '2026-12-21': { brisk: 20 } }, (c) => {
      c.settings.start = '2026-12-21';
    });
    expect(html('Hero', { d: '2026-12-22', rec: {}, hhmm: '10:00', subj: null })).toContain('3 days to Christmas');
  });
});

describe('P12: Trends with nothing logged', () => {
  it('draws empty axes: no made-up line or bars, no numbers', () => {
    const docs = useDocs;
    for (const weight of [true, false]) {
      docs({}, (c) => {
        c.settings.track.weight = weight;
      });
      setUi({ tab: 'you', settings: true, morePage: 'trends' });
      const h = html('More'),
        art = h.slice(h.indexOf('class="sampleart"'), h.indexOf('</div>', h.indexOf('class="sampleart"')));
      expect(h, String(weight)).toContain('Nothing to chart yet');
      expect(art, String(weight)).toContain('<svg');
      expect(art, String(weight)).not.toMatch(/<polyline|<path|<rect|<text/);
    }
  });
});

describe('P16, P17: Exercise settings words', () => {
  it('no "Blocks come with a dated training goal" footnote with no blocks', () => {
    useDocs();
    setUi({ settings: true, morePage: 'workouts' });
    expect(html('More')).not.toContain('Blocks come with');
  });
});

describe('P18: Plan week with no work pattern', () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  it('one Work pattern link, no seven Off rows, no "· Work Off" on each day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-17T10:00:00'));
    useDocs({}, (c) => {
      for (const d of Object.keys(c.schedule))
        c.schedule[Number(d)] = (c.schedule[Number(d)] ?? []).filter((b) => b.label !== 'Work');
      delete c.settings.work;
    });
    setUi({ settings: true, morePage: 'planweek', week: '2026-11-16', date: '2026-11-17' });
    const h = html('More');
    expect(h).toContain('Work pattern');
    expect(h).not.toContain('data-opener="pw-work-');
    expect(h).not.toContain('· Work Off');
  });
  it('with work, the days and their hours as before', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-17T10:00:00'));
    useDocs();
    setUi({ settings: true, morePage: 'planweek', week: '2026-11-16', date: '2026-11-17' });
    const h = html('More');
    expect(h).toContain('data-opener="pw-work-2026-11-17"');
    expect(h).toContain('· Work ');
  });
});

describe('P20: a sheet opening clears a message already up', () => {
  it('a plain message goes when a sheet opens; one with Undo stays, reachable from the sheet', async () => {
    const U = await import('../../src/app/lib/ui.ts');
    U.toast('Saved');
    U.openSheet({ k: 'plan' });
    expect(U.toastMsg).toBe('');
    U.closeSheet();
    U.toast('Removed', () => undefined);
    U.openSheet({ k: 'plan' });
    expect(U.toastMsg).toBe('Removed');
    U.closeSheet();
    U.closeToast();
  });
});

describe('P21: the Nutrition tab’s meal rows', () => {
  it('show the meal’s name only; "not logged yet" is for screen readers', async () => {
    useDocs({}, (c) => {
      c.settings.track.food = 'meals';
    });
    await load('views/Food.tsx', 'Food');
    setUi({ tab: 'food', date: today() });
    const h = html('Food');
    expect(h).toContain('<span class="what">Lunch<span class="sr"> · not logged yet</span></span>');
    expect(h).not.toMatch(/<span class="what">[A-Za-z]+ · not logged/);
  });
});

describe('P2 (review): calories with a comma in the day’s totals and a logged meal, on Nutrition and Today', () => {
  it('"1,850" and "1,200 kcal · 40 g protein"', async () => {
    const day = today();
    useDocs({ [day]: { mfp: { kcal: 1850, p: 95 } } as never }, (c) => {
      c.settings.track.food = 'mfp';
      delete c.settings.macroBy;
    });
    await load('views/Food.tsx', 'Food');
    setUi({ tab: 'food', date: day });
    // The totals row went (readiness P5): the hero says them.
    expect(html('Food')).toContain('1,850');
    await load('views/today/Timeline.tsx', 'MealRow');
    useDocs({ [day]: { meals: { lunch: { done: true, n: 'Lunch', kcal: 1200, p: 40 } } } as never }, (c) => {
      c.settings.track.food = 'mfp';
      c.settings.macroBy = 'meal';
    });
    expect(html('MealRow', { slot: 'lunch', d: day, part: true })).toContain('1,200 kcal · 40 g protein');
  });
});

describe('R2 (review): set once on this phone too', () => {
  it('Sex and Your name, once set, are not changed by a later set; one never set is', () => {
    useDocs();
    A.setSex('female');
    A.setSex('male');
    expect(cfg().settings.sex).toBe('female');
    A.setName('Robin', 'Kerr');
    A.setName('Sam', 'Hale');
    expect([cfg().settings.name, cfg().settings.lastName]).toEqual(['Robin', 'Kerr']);
    A.setBorn('1996-03');
    A.setBorn('1990-01');
    expect(cfg().settings.born).toBe('1996-03');
  });
});

describe('review: nothing left behind by R14 and P14', () => {
  it('the protein suggestion’s and the habit history’s code went with their screens', async () => {
    const habits = (await import('../../src/app/lib/habits.ts')) as Record<string, unknown>;
    const diet = (await import('../../src/app/lib/diet.ts')) as Record<string, unknown>;
    const nutrition = (await import('../../src/shared/model/nutrition.ts')) as Record<string, unknown>;
    for (const [m, k] of [
      [habits, 'habitLonger'],
      [habits, 'longerText'],
      [diet, 'proteinGuide'],
      [nutrition, 'proteinSuggestion'],
      [nutrition, 'planKind'],
      [nutrition, 'PROTEIN_HIGH_LINE'],
    ] as const)
      expect(k in m, k).toBe(false);
  });
});

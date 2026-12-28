// Habits as a set-up area (owner, 28 Dec), as drawn: the fourth tick, "Which habits?", "Your habits", the habit sheet
// and Settings › Habits. Static markup of the real components. Made-up people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg, putDay, readDay } from '../../src/app/lib/docs.ts';
import { timeline } from '../../src/app/lib/dated.ts';
import { addD, today } from '../../src/shared/model/dates.ts';
import { addAsksFirst } from '../../src/app/lib/habitstarts.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import type { Habit } from '../../src/shared/model/types.ts';
import * as F from '../../src/app/lib/flow.ts';
import { MON, useDocs as docs } from '../fixtures.ts';

type Mod = Record<string, unknown>;
const M: Record<string, Mod> = {};
const load = async (file: string): Promise<Mod> =>
  (await import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url)))) as Mod;
const el = (file: string, name: string, p: Record<string, unknown>) =>
  createElement(M[file]?.[name] as FunctionComponent<Record<string, unknown>>, p);
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const VOID = new Set(['area', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
/** The opening tags of the first element whose tag has `mark`, and of every element it is inside, in static markup. */
function openTagsAround(h: string, mark: string): string[] {
  const open: string[] = [];
  for (const m of h.matchAll(/<\/?([a-zA-Z][\w-]*)[^>]*>/g)) {
    const tag = m[0],
      name = (m[1] ?? '').toLowerCase();
    if (tag.startsWith('</')) {
      open.pop();
      continue;
    }
    if (tag.includes(mark)) return [...open, tag];
    if (!VOID.has(name) && !tag.endsWith('/>')) open.push(tag);
  }
  throw new Error(`no element with ${mark}`);
}
beforeAll(async () => {
  for (const f of [
    'views/onboarding/about.tsx',
    'views/setup/Flow.tsx',
    'components/sheets/habit.tsx',
    'views/settings/look.tsx',
    'views/today/Habits.tsx',
    'views/train/Home.tsx',
  ])
    M[f] = await load(f);
});

describe('What should Slancio plan?', () => {
  it('Habits is a fourth tick, with its line, after Exercise, Nutrition and Study', () => {
    const areas = M['views/onboarding/about.tsx']?.PLAN_AREAS as { name: string; line: string }[];
    expect(areas.map((a) => a.name)).toEqual(['Exercise', 'Nutrition', 'Study', 'Habits']);
    expect(areas[3]?.line).toBe('Small things you want to do regularly');
  });
});

/** A plan part-way through set-up with Habits ticked. */
const habitsDue = (): void => {
  docs({}, (c) => {
    c.habits = [];
    c.settings.track = { ...c.settings.track, habits: true, train: false, study: false, food: 'off' };
    c.settings.setup = { todo: [], planner: false, nudge: true, planBy: 'days', planChosen: 'days', habits: true };
  });
  F._resetFlowForTest();
};
const draw = (): string => renderToStaticMarkup(el('views/setup/Flow.tsx', 'SetupFlow', { view: 'habits' }));

describe('Which habits?', () => {
  beforeEach(habitsDue);
  it('the hint, the two-months line once, four plain headings, nothing picked, + Your own, Next · 0 picked', () => {
    const h = draw(),
      t = text(h);
    expect(h).toMatch(/<h1 id="fl-h" tabindex="-1">Habits<\/h1>/);
    expect(h).toMatch(/<h2 id="fl-q" class="qh" tabindex="-1">Which habits\?<\/h2>/);
    expect(t).toContain('Pick any, or add your own. One to three is a good start.');
    expect(t.split('feel automatic after about two months').length).toBe(2);
    expect(t).toContain(
      'Simple daily habits often feel automatic after about two months. It varies a lot. Bigger ones take longer.',
    );
    for (const g of ['Body', 'Mind', 'Hobbies', 'People']) expect(h).toContain(`>${g}</h3>`);
    for (const x of ['Steps', 'Water', 'Clean between teeth', 'Stretch', 'Up by…', 'Shower', 'Meditate', 'Read'])
      expect(t).toContain(x);
    for (const x of ['Phone on charge', 'Paint or draw', 'Play an instrument', 'Learn a language'])
      expect(t).toContain(x);
    expect(t).toContain('Call a friend or family');
    expect(t).toContain('Volunteer');
    expect(h).not.toContain('aria-pressed="true"');
    expect(t).toContain('+ Your own');
    expect(t).toContain('Next · 0 picked');
    // No number on any chip, no Back when Habits was the only area.
    expect(t).not.toMatch(/\d,?\d{3}|\d+ min/);
    expect(h).not.toContain('aria-label="Back');
  });
  it('picks already saved come back ticked', () => {
    F.savePicks(new Set(['steps', 'read']), new Set());
    F.habitsBack();
    const h = draw();
    expect((h.match(/aria-pressed="true"/g) ?? []).length).toBe(2);
    expect(text(h)).toContain('Next · 2 picked');
  });
});

describe('Your habits', () => {
  beforeEach(habitsDue);
  it('a row per habit, nothing filled in: "Tap to set up" and Set up; one set up reads its details and Edit', () => {
    F.savePicks(new Set(['steps', 'teeth', 'read']), new Set());
    const read = cfg().habits.find((x) => x.start === 'read');
    A.saveHabit(read?.k ?? '', {
      label: 'Read',
      sub: 'In bed',
      t: 'tick',
      goal: null,
      start: 'read',
      when: { times: 3 },
    });
    const h = draw(),
      t = text(h);
    expect(h).toMatch(/<h2 id="fl-q" class="qh" tabindex="-1">Your habits<\/h2>/);
    expect(t).toContain('Steps Tap to set up Set up');
    expect(t).toContain('Clean between teeth Tap to set up Set up');
    expect(t).toContain('Read Tick · 3 times a week · In bed Edit');
    expect(h).toContain('aria-label="Back to Which habits?"');
    // No streaks, no source lines.
    expect(t).not.toMatch(/streak|in a row|NHS|study|source/i);
  });
});

const sheet = (k: string | null, fill?: Record<string, unknown>): string =>
  renderToStaticMarkup(el('components/sheets/habit.tsx', 'HabitSheet', { k, ...(fill ? { fill } : {}) }));
/** The saved habit made from start `s` with nothing filled in, as set-up's Next leaves it. */
const made = (s: string): string => {
  docs({}, (c) => {
    c.habits = [];
  });
  F._resetFlowForTest();
  expect(F.savePicks(new Set([s as never]), new Set())).toBeNull();
  return cfg().habits[0]?.k ?? '';
};
const pressed = (h: string): number => (h.match(/aria-pressed="true"|aria-checked="true"/g) ?? []).length;

describe('the habit sheet', () => {
  it('nothing assumed (Tom’s review, 28 Dec): one of your own opens with no way to log it chosen, and asks for one', () => {
    docs();
    expect(pressed(sheet(null, { label: '', own: true }))).toBe(0);
    expect(pressed(sheet(null))).toBe(0);
  });
  it('Steps: the goal a day empty, its one helper line, the i button; nothing selected anywhere', () => {
    const h = sheet(made('steps')),
      t = text(h);
    expect(h).toContain('>Steps<button');
    expect(h).toContain('aria-label="About steps"');
    expect(h).toMatch(/Goal a day<input type="number"[^>]*placeholder="Steps"[^>]*value=""/);
    expect(t).toContain('Your usual day plus 500 to 1,000 is a good start.');
    for (const x of ['How often', 'Every day', 'Chosen days', 'Times a week', 'When will you do it? (optional)'])
      expect(t, x).toContain(x);
    for (const x of ['After something I already do', 'At a time', 'No set moment', 'Is this new for you?'])
      expect(t, x).toContain(x);
    expect(t).toContain('Most days already');
    expect(pressed(h)).toBe(0);
    // The background is never on the sheet itself, and no slack line until Every day is chosen.
    expect(t).not.toContain('pedometer');
    expect(t).not.toContain('A day or two off');
    expect(t).toContain('Done');
  });
  it('Water: empty, with its own helper line; no i button', () => {
    const h = sheet(made('water'));
    expect(h).toMatch(/Goal a day<input type="number"[^>]*value=""/);
    expect(text(h)).toContain('Your usual day plus 1 or 2 is a good start.');
    expect(h).not.toContain('About steps');
  });
  it('Read, Meditate and Stretch: a tick with size chips, none selected', () => {
    expect(text(sheet(made('read')))).toContain('How long 5 min 10 min 20 min');
    expect(text(sheet(made('meditate')))).toContain('How long 2 min 5 min 10 min');
    const st = sheet(made('stretch'));
    expect(text(st)).toContain('How long 2 min 5 min 10 min');
    expect(pressed(st)).toBe(0);
    expect(st).not.toContain('Goal a day');
  });
  it('Phone on charge: three equal choices, none selected; Up by…: a blank time', () => {
    const p = sheet(made('phone'));
    // The choice is read out as "Which way?"; the title says what it is.
    expect(p).toContain('aria-label="Which way?"');
    expect(text(p)).toContain('Outside the bedroom Across the room On silent');
    expect(text(p)).not.toContain('Which way?');
    expect(pressed(p)).toBe(0);
    const u = sheet(made('upby'));
    expect(text(u)).toContain('Time Not set');
  });
  it('a tick start asks only how often, when and whether it is new', () => {
    const t = text(sheet(made('teeth')));
    expect(t).not.toMatch(/Goal a day|How long|Name|How you log it/);
    expect(t).toContain('How often');
  });
  it('Every day shows the slack line under it, and only then', () => {
    const k = made('teeth');
    A.saveHabit(k, { label: 'Clean between teeth', sub: '', t: 'tick', goal: null, start: 'teeth' });
    expect(text(sheet(k))).toContain('Every day is the aim. A day or two off in a week is part of the plan.');
  });
  it('a times-a-week habit asks "When does this usually fit?"', () => {
    const k = made('read');
    A.saveHabit(k, { label: 'Read', sub: 'After dinner', t: 'tick', goal: null, start: 'read', when: { times: 3 } });
    const t = text(sheet(k));
    expect(t).toContain('When does this usually fit? (optional)');
    expect(t).not.toContain('When will you do it?');
    // The Note read back: what it comes after, written in.
    expect(sheet(k)).toContain('value="dinner"');
  });
  it('adding: the four groups (Yoga too, in Settings) and Your own; nothing picked, nothing else until picked', () => {
    docs({}, (c) => void (c.habits = []));
    const h = sheet(null),
      t = text(h);
    for (const g of ['Body', 'Mind', 'Hobbies', 'People']) expect(h).toContain(`>${g}</h3>`);
    expect(t).toContain('Yoga');
    expect(t).toContain('Your own');
    expect(pressed(h)).toBe(0);
    expect(t).not.toContain('How often');
    expect(h).toMatch(/<button type="button" class="btn text sm hb save" disabled="">Add<\/button>/);
  });
  it('+ Your own: a name, how you log it; no helper lines, no two-months line, nothing pre-filled', () => {
    docs({}, (c) => void (c.habits = []));
    const h = sheet(null, { label: '', own: true }),
      t = text(h);
    expect(t).toContain('Name');
    expect(t).toContain('How you log it');
    expect(t).not.toMatch(/Done or not|like 8 glasses|20 minutes of reading|two months|Start from|Body/);
    // No way to log it chosen yet, so no length is asked (it comes with Tick).
    expect(t).not.toContain('How long');
    expect(h).not.toMatch(/value="\d+"/);
  });
  it('no number is filled in for any start, and nothing says "safe"', () => {
    for (const s of ['steps', 'water', 'teeth', 'stretch', 'upby', 'shower', 'meditate', 'read', 'phone']) {
      const h = sheet(made(s));
      expect(h, s).not.toMatch(/value="\d+"/);
      expect(text(h), s).not.toMatch(/\bsafer?\b|streak|NHS|GP\b/i);
    }
  });
});

describe('Your first week', () => {
  it('a Habits row with the habits and Change, when habits are tracked (Tom’s review, 28 Dec)', () => {
    docs({}, (c) => {
      c.settings.start = addD(MON, -14);
      c.habits = [
        { k: 'a', label: 'Steps', sub: '', start: 'steps', t: 'count', goal: 4500 },
        { k: 'b', label: 'Water', sub: '', start: 'water' },
      ];
    });
    const t = text(renderToStaticMarkup(el('views/setup/Flow.tsx', 'SetupFlow', { view: 'last' })));
    expect(t).toContain('Habits Steps, Water Change');
  });
});

describe('Settings › Habits', () => {
  it('the same rows, Edit or Set up, and + Add a habit', () => {
    docs({}, (c) => {
      c.settings.start = addD(MON, -14);
      c.habits = [
        { k: 'a', label: 'Steps', sub: 'After lunch', start: 'steps', t: 'count', goal: 4500 },
        { k: 'b', label: 'Clean between teeth', sub: '', start: 'teeth', when: { open: true } },
      ];
    });
    const h = renderToStaticMarkup(el('views/settings/look.tsx', 'Look', {})),
      t = text(h);
    expect(t).toContain('Steps 4,500 a day · Every day · After lunch');
    expect(t).toContain('Clean between teeth Tap to set up Set up');
    expect(t).toContain('+ Add a habit');
    expect(t).not.toMatch(/Tick when done/);
    // One Steps (review, 28 Dec): no separate steps switch beside the Steps habit.
    expect(h).not.toContain('set-steps');
    expect(t).not.toMatch(/Steps,? Off/);
  });
  it('at the ceiling (re-review, 28 Dec): one line in place of + Add a habit, and only then', () => {
    for (const n of [49, 50]) {
      docs({}, (c) => {
        c.settings.start = addD(MON, -14);
        c.habits = Array.from({ length: n }, (_, i) => ({ k: `h${i}`, label: `Habit ${i + 1}`, sub: '' }));
      });
      const t = text(renderToStaticMarkup(el('views/settings/look.tsx', 'Look', {})));
      if (n === 49) {
        expect(t).toContain('+ Add a habit');
        expect(t).not.toContain('the most there');
      } else {
        expect(t).not.toContain('+ Add a habit');
        expect(t).toContain('50 habits is the most there’s room for.');
      }
    }
  });
  it('no limit (owner, 28 Dec): + Add a habit with 12 habits, and with 30, never hidden', () => {
    for (const n of [12, 30, 49]) {
      docs({}, (c) => {
        c.settings.start = addD(MON, -14);
        c.habits = Array.from({ length: n }, (_, i) => ({ k: `h${i}`, label: `Habit ${i + 1}`, sub: '' }));
      });
      const h = renderToStaticMarkup(el('views/settings/look.tsx', 'Look', {})),
        t = text(h);
      expect(t, String(n)).toContain('+ Add a habit');
      expect(t, String(n)).not.toMatch(/the most you can have/);
      // Neither the button nor anything round it is hidden (the hidden attribute, or display: none).
      expect(openTagsAround(h, 'data-opener="habit-add"'), String(n)).not.toContainEqual(
        expect.stringMatching(/\shidden(?=[\s=>/])|display:\s*none/),
      );
    }
  });
});

describe('Today', () => {
  const row = (k: string, d: string): string =>
    renderToStaticMarkup(el('views/today/Habits.tsx', 'HabitRow', { k, d, rec: readDay(d) }));
  const tick = (d: string, k: string): void =>
    putDay(d, { ...readDay(d), hab: { ...(readDay(d).hab ?? {}), [k]: true } });
  const TUE = addD(MON, 1);
  const PHONE: Habit = { k: 'ph', label: 'Phone on charge', sub: '', start: 'phone', where: 'across' };
  beforeEach(() => {
    vi.useFakeTimers();
    docs({}, (c) => {
      c.settings.start = addD(MON, -14);
      c.habits = [{ k: 'rd', label: 'Read', sub: 'In bed', start: 'read', size: 10 }, PHONE];
    });
  });
  afterEach(() => vi.useRealTimers());
  it('a tick’s row says its size, its choice and its moment under the name', () => {
    vi.setSystemTime(new Date(`${TUE}T13:10:00`));
    expect(text(row('rd', TUE))).toContain('Read 10 min. In bed');
    expect(text(row('ph', TUE))).toContain('Phone on charge Across the room');
  });
  it('Phone on charge: ticked for last night until midday', () => {
    vi.setSystemTime(new Date(`${TUE}T08:00:00`));
    tick(MON, 'ph');
    const item = (): boolean | undefined =>
      timeline(TUE).find((x): x is Extract<typeof x, { k: 'habit' }> => x.k === 'habit' && x.key === 'ph')?.done;
    expect(item()).toBe(true);
    expect(row('ph', TUE)).toContain('aria-pressed="true"');
    vi.setSystemTime(new Date(`${TUE}T12:00:00`));
    expect(item()).toBe(false);
    expect(row('ph', TUE)).toContain('aria-pressed="false"');
  });
  it('other habits are not ticked for last night', () => {
    vi.setSystemTime(new Date(`${TUE}T08:00:00`));
    tick(MON, 'rd');
    expect(row('rd', TUE)).toContain('aria-pressed="false"');
  });
});

describe('the fourth-new note, before anything is typed', () => {
  it('Settings: + Add a habit asks first when the next one would be the fourth new one this month', () => {
    docs({}, (c) => {
      c.habits = ['A', 'B'].map((label, i) => ({ k: `n${i}`, label, sub: '', added: today() }));
    });
    expect(addAsksFirst()).toBe(false);
    docs({}, (c) => {
      c.habits = ['A', 'B', 'C'].map((label, i) => ({ k: `n${i}`, label, sub: '', added: today() }));
    });
    expect(addAsksFirst()).toBe(true);
  });
  it('set-up: "+ Your own" counts as a pick', () => {
    docs({}, (c) => void (c.habits = []));
    expect(F.fourthAt(new Set(['steps', 'water', 'read']), new Set(), 1)).toBe(true);
    expect(F.fourthAt(new Set(['steps', 'water']), new Set(), 1)).toBe(false);
  });
  it('the sheet itself carries no note', () => {
    docs({}, (c) => {
      c.habits = ['A', 'B', 'C'].map((label, i) => ({ k: `n${i}`, label, sub: '', added: today() }));
    });
    expect(text(sheet(null))).not.toContain('four new ones');
  });
});

describe('"Make a habit for this"', () => {
  it('a daily physio entry keeps Every day; "+ Your own" has none selected', () => {
    docs({}, (c) => void (c.habits = []));
    const daily = sheet(null, { label: 'Single-leg stand' });
    expect(daily).toMatch(/role="radio" aria-checked="true"[^>]*>Every day</);
    const own = sheet(null, { label: '', own: true }),
      often = own.slice(own.indexOf('aria-label="How often"'), own.indexOf('aria-label="How often"') + 1500);
    expect(often).toContain('Every day');
    expect(often).not.toContain('aria-checked="true"');
  });
});

describe('one Steps on Exercise’s This week', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it('the Steps habit from the sheet is counted, with its own goal', () => {
    const TUE = addD(MON, 1);
    vi.setSystemTime(new Date(`${TUE}T13:00:00`));
    docs({ [MON]: { habn: { hs: 5000 } } }, (c) => {
      c.settings.start = addD(MON, -14);
      c.settings.track.habits = true;
      c.habits = [{ k: 'hs', label: 'Steps', sub: '', start: 'steps', t: 'count', goal: 4500 }];
    });
    setUi({ date: TUE, week: MON });
    const t = text(renderToStaticMarkup(el('views/train/Home.tsx', 'Train', {})));
    expect(t.slice(t.indexOf('This week'), t.indexOf('This week') + 300)).toMatch(/Steps 4,500 a day 1 of 2 days/);
  });
});

describe('This week with a Steps habit whose how often was not chosen', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it('says how many days it was done, with no "of" (nothing was owed)', () => {
    const TUE = addD(MON, 1);
    vi.setSystemTime(new Date(`${TUE}T13:00:00`));
    docs({ [MON]: { hab: { hs: true } }, [TUE]: { hab: { hs: true } } }, (c) => {
      c.settings.start = addD(MON, -14);
      c.settings.track.habits = true;
      c.habits = [{ k: 'hs', label: 'Steps', sub: '', start: 'steps', when: { open: true } }];
    });
    setUi({ date: TUE, week: MON });
    const t = text(renderToStaticMarkup(el('views/train/Home.tsx', 'Train', {})));
    const week = t.slice(t.indexOf('This week'), t.indexOf('This week') + 300);
    expect(week).toMatch(/Steps 2 days/);
    expect(week).not.toMatch(/2 of 2/);
  });
});

describe('This week with a Steps habit with no how often and nothing done', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it('shows no Steps row rather than a zero', () => {
    const TUE = addD(MON, 1);
    vi.setSystemTime(new Date(`${TUE}T13:00:00`));
    docs({}, (c) => {
      c.settings.start = addD(MON, -14);
      c.settings.track.habits = true;
      c.habits = [{ k: 'hs', label: 'Steps', sub: '', start: 'steps', when: { open: true } }];
    });
    setUi({ date: TUE, week: MON });
    const t = text(renderToStaticMarkup(el('views/train/Home.tsx', 'Train', {})));
    const week = t.slice(t.indexOf('This week'), t.indexOf('This week') + 300);
    expect(week).not.toContain('Steps');
    expect(week).not.toMatch(/\b0 days\b/);
  });
});

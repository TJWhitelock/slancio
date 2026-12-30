// Habits as a set-up area (owner, 28 Dec), as drawn: the fourth tick, "Which habits?", "Your habits", the habit sheet
// and Settings › Habits. Static markup of the real components. Made-up people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg, putDay, readDay } from '../../src/app/lib/docs.ts';
import { timeline } from '../../src/app/lib/dated.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { setUi } from '../../src/app/lib/ui.ts';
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
  it('the hint; one list of the five researched starts with what each asks for; nothing picked; + Your own', () => {
    const h = draw(),
      t = text(h);
    expect(h).toMatch(/<h1 id="fl-h" tabindex="-1">Habits<\/h1>/);
    expect(h).toMatch(/<h2 id="fl-q" class="qh" tabindex="-1">Which habits\?<\/h2>/);
    expect(t).toContain('Pick any, or add your own. One to three is a good start.');
    // The two-months line and the headings went (Tom's review, 28 Dec).
    expect(t).not.toContain('two months');
    expect(h).not.toMatch(/<h3/);
    expect(t).toContain(
      'Steps A goal a day Water 6 to 8 glasses of fluid a day Stretch 2, 5 or 10 minutes Meditate 2, 5 or 10 minutes Read 5, 10 or 20 minutes + Your own',
    );
    for (const x of [
      'Clean between teeth',
      'Shower',
      'Up by',
      'Phone on charge',
      'Paint or draw',
      'Play an instrument',
      'Learn a language',
      'Call a friend',
      'Volunteer',
      'Yoga',
    ])
      expect(t, x).not.toContain(x);
    // Each row a button pressed or not, named by the start, its line read after it; a ring that ticks.
    expect(h).toContain('role="group" aria-label="Which habits?"');
    expect((h.match(/aria-pressed="false"/g) ?? []).length).toBe(5);
    expect(h).not.toContain('aria-pressed="true"');
    expect((h.match(/class="tick"/g) ?? []).length).toBe(5);
    expect(t).toContain('Next · 0 picked');
    expect(h).not.toContain('aria-label="Back');
  });
  it('picks already saved come back ticked', () => {
    F.savePicks(new Set(['steps', 'read']), new Set());
    F.habitsBack();
    const h = draw();
    expect((h.match(/aria-pressed="true"/g) ?? []).length).toBe(2);
    expect((h.match(/class="tick on"/g) ?? []).length).toBe(2);
    expect(text(h)).toContain('Next · 2 picked');
  });
  it('own habits are in the list too, ticked, with "Your own" under the name', () => {
    A.saveHabit(null, { label: 'Journal', t: 'tick', goal: null });
    const t = text(draw());
    expect(t).toContain('Read 5, 10 or 20 minutes Journal Your own + Your own');
    expect(t).toContain('Next · 1 picked');
  });
});

describe('Your habits', () => {
  beforeEach(habitsDue);
  it('a row per habit, nothing filled in: "Tap to set up" and Set up; one set up reads its details and Edit', () => {
    F.savePicks(new Set(['steps', 'stretch', 'read']), new Set());
    const read = cfg().habits.find((x) => x.start === 'read');
    A.saveHabit(read?.k ?? '', { label: 'Read', t: 'tick', goal: null, start: 'read', size: 10 });
    const h = draw(),
      t = text(h);
    expect(h).toMatch(/<h2 id="fl-q" class="qh" tabindex="-1">Your habits<\/h2>/);
    expect(t).toContain('Steps Tap to set up Set up');
    expect(t).toContain('Stretch Tap to set up Set up');
    expect(t).toContain('Read 10 min Edit');
    expect(h).toContain('aria-label="Back to Which habits?"');
    // No streaks, no source lines.
    expect(t).not.toMatch(/streak|in a row|NHS|study|source/i);
  });
});

const sheet = (k: string | null, fill?: Record<string, unknown>): string =>
  renderToStaticMarkup(el('components/sheets/habit.tsx', 'HabitSheet', { k, ...(fill ? { fill } : {}) }));
/** The saved habit made from start `s` with nothing filled in, as set-up's Next leaves it, drawn after set-up. */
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
  /** What the daily sheets no longer ask (Tom's review, 28 Dec). */
  const GONE = [
    'How often',
    'Every day',
    'Times a week',
    'When will you do it?',
    'After something I already do',
    'No set moment',
    'Is this new for you?',
    'Most days already',
  ];
  const doneOff = (h: string): boolean => /<button type="button" class="btn text sm hb save" disabled="">Done</.test(h);
  it('Steps: the goal a day empty, its one helper line, the i button; nothing else; Done off until a goal', () => {
    const k = made('steps'),
      h = sheet(k),
      t = text(h);
    expect(h).toContain('>Steps<button');
    expect(h).toContain('aria-label="About steps"');
    expect(h).toMatch(/Goal a day<input type="number"[^>]*placeholder="Steps"[^>]*value=""/);
    expect(t).toContain('Your usual day plus 500 to 1,000 is a good start.');
    for (const x of GONE) expect(t, x).not.toContain(x);
    expect(pressed(h)).toBe(0);
    // The background is never on the sheet itself.
    expect(t).not.toContain('pedometer');
    expect(doneOff(h)).toBe(true);
    A.saveHabit(k, { label: 'Steps', t: 'count', goal: 6000, start: 'steps' });
    expect(doneOff(sheet(k))).toBe(false);
  });
  it('Water: a tick each day with the recommended amount and "Tea and coffee count too."; nothing to fill in', () => {
    const h = sheet(made('water')),
      t = text(h);
    expect(t).toContain('A tick each day 6 to 8 glasses of fluid a day (recommended) Tea and coffee count too.');
    expect(h).not.toMatch(/<input/);
    expect(t).not.toContain('Goal a day');
    for (const x of GONE) expect(t, x).not.toContain(x);
    expect(h).not.toContain('About steps');
    expect(t).not.toMatch(/NHS|have to|glasses today/);
    expect(doneOff(h)).toBe(false);
  });
  it('Read, Meditate and Stretch: size chips, none selected, nothing else; Done off until one is picked', () => {
    for (const [s, sizes] of [
      ['read', 'How long 5 min 10 min 20 min'],
      ['meditate', 'How long 2 min 5 min 10 min'],
      ['stretch', 'How long 2 min 5 min 10 min'],
    ]) {
      const k = made(s as string),
        h = sheet(k),
        t = text(h);
      expect(t, s).toContain(sizes as string);
      for (const x of GONE) expect(t, `${s} ${x}`).not.toContain(x);
      expect(pressed(h), s).toBe(0);
      expect(h, s).not.toContain('Goal a day');
      expect(doneOff(h), s).toBe(true);
    }
    expect(text(sheet(made('stretch')))).toContain('Routines');
    expect(text(sheet(made('meditate')))).toContain('Techniques');
  });
  it('in set-up (Tom, 30 Dec): Stretch and Meditate show neither Routines nor Techniques', () => {
    habitsDue();
    expect(F.savePicks(new Set(['stretch', 'meditate']), new Set())).toBeNull();
    expect(F.setupShown()).toBe(true);
    for (const h of cfg().habits) {
      const t = text(sheet(h.k));
      expect(t, h.label).toContain('How long');
      expect(t, h.label).not.toMatch(/Routines|Techniques|for today/);
    }
  });
  it('Yoga (Settings only): a tick that asks how often, and no "When" or "new for you"', () => {
    docs({}, (c) => void (c.habits = []));
    A.saveHabit(null, { label: 'Yoga', t: 'tick', goal: null, start: 'yoga', routine: 'yoga' });
    const t = text(sheet(cfg().habits[0]?.k ?? ''));
    expect(t).not.toMatch(/Goal a day|How long|Name|How you log it/);
    expect(t).toContain('Routines');
    expect(t).toContain('How often');
    expect(t).not.toMatch(/When will you do it|When does this usually fit|Is this new for you/);
  });
  it('Every day shows the slack line under it, and only then', () => {
    docs({}, (c) => void (c.habits = []));
    A.saveHabit(null, { label: 'Yoga', t: 'tick', goal: null, start: 'yoga', routine: 'yoga' });
    expect(text(sheet(cfg().habits[0]?.k ?? ''))).toContain(
      'Every day is the aim. A day or two off in a week is part of the plan.',
    );
  });
  it('one of your own: How you log it and How often, nothing selected; no "When" or "new for you"; Add off until named', () => {
    docs({}, (c) => void (c.habits = []));
    const h = sheet(null, { label: '', own: true }),
      t = text(h);
    expect(t).toContain('How you log it Tick Count Minutes');
    expect(t).toContain('How often Every day Chosen days Times a week');
    expect(pressed(h)).toBe(0);
    expect(t).not.toMatch(/When will you do it|When does this usually fit|Is this new for you|Most days already/);
    expect(h).toMatch(/<button type="button" class="btn text sm hb save" disabled="">Add<\/button>/);
    const named = sheet(null, { label: 'Journal', own: true });
    expect(named).toMatch(/<button type="button" class="btn text sm hb save">Add<\/button>/);
  });
  it('adding: the one list (Yoga too, in Settings) and + Your own; nothing picked, nothing else until picked', () => {
    docs({}, (c) => void (c.habits = []));
    const h = sheet(null),
      t = text(h);
    expect(t).toContain(
      'Steps A goal a day Water 6 to 8 glasses of fluid a day Stretch 2, 5 or 10 minutes Meditate 2, 5 or 10 minutes Read 5, 10 or 20 minutes Yoga Routines to follow + Your own',
    );
    expect(h).not.toMatch(/<h3/);
    expect(t).not.toMatch(/Phone on charge|Up by|Clean between teeth|Shower|Volunteer/);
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
    for (const s of ['steps', 'water', 'stretch', 'meditate', 'read']) {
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
        { k: 'a', label: 'Steps', start: 'steps', t: 'count', goal: 4500 },
        { k: 'b', label: 'Water', start: 'water' },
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
        { k: 'a', label: 'Steps', start: 'steps', t: 'count', goal: 4500 },
        { k: 'b', label: 'Floss', when: { open: true } },
      ];
    });
    const h = renderToStaticMarkup(el('views/settings/look.tsx', 'Look', {})),
      t = text(h);
    expect(t).toContain('Edit Steps 4,500 a day 0 of 7 days Edit');
    expect(t).toContain('Floss Tap to set up Set up');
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
        c.habits = Array.from({ length: n }, (_, i) => ({ k: `h${i}`, label: `Habit ${i + 1}` }));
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
        c.habits = Array.from({ length: n }, (_, i) => ({ k: `h${i}`, label: `Habit ${i + 1}` }));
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
  beforeEach(() => {
    vi.useFakeTimers();
    docs({}, (c) => {
      c.settings.start = addD(MON, -14);
      c.habits = [{ k: 'rd', label: 'Read', start: 'read', size: 10 }];
    });
  });
  afterEach(() => vi.useRealTimers());
  it('a tick’s row says its size under the name, and nothing else', () => {
    vi.setSystemTime(new Date(`${TUE}T13:10:00`));
    expect(text(row('rd', TUE))).toContain('Read 10 min');
    expect(text(row('rd', TUE))).not.toContain('10 min.');
  });
  it('Water: a tick, with the recommended amount under its name (Tom, 28 Dec)', () => {
    vi.setSystemTime(new Date(`${TUE}T13:10:00`));
    docs({}, (c) => {
      c.settings.start = addD(MON, -14);
      c.habits = [{ k: 'wt', label: 'Water', start: 'water' }];
    });
    expect(text(row('wt', TUE))).toContain('Water 6 to 8 glasses of fluid a day (recommended)');
    expect(row('wt', TUE)).toContain('aria-pressed="false"');
    expect(row('wt', TUE)).not.toMatch(/<input/);
    tick(TUE, 'wt');
    expect(row('wt', TUE)).toContain('aria-pressed="true"');
  });
  it('Water with Hide numbers on: the tick, without the amount line', () => {
    vi.setSystemTime(new Date(`${TUE}T13:10:00`));
    docs({}, (c) => {
      c.settings.start = addD(MON, -14);
      c.settings.hideNumbers = true;
      c.habits = [{ k: 'wt', label: 'Water', start: 'water' }];
    });
    const h = row('wt', TUE);
    expect(text(h)).toContain('Water');
    expect(text(h)).not.toContain('glasses');
    expect(h).toContain('aria-pressed="false"');
  });
  it('a habit is not ticked for last night', () => {
    vi.setSystemTime(new Date(`${TUE}T08:00:00`));
    tick(MON, 'rd');
    const item = (): boolean | undefined =>
      timeline(TUE).find((x): x is Extract<typeof x, { k: 'habit' }> => x.k === 'habit' && x.key === 'rd')?.done;
    expect(item()).toBe(false);
    expect(row('rd', TUE)).toContain('aria-pressed="false"');
  });
});

describe('no note at a fourth new habit (Tom’s review, 28 Dec)', () => {
  it('Settings and the sheet carry none, with three habits added today', () => {
    docs({}, (c) => {
      c.settings.start = addD(MON, -14);
      c.habits = ['A', 'B', 'C'].map((label, i) => ({ k: `n${i}`, label }));
    });
    expect(text(renderToStaticMarkup(el('views/settings/look.tsx', 'Look', {})))).not.toContain('four new ones');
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

describe('Health’s This week: no Steps line (Tom’s review, 28 Dec, item 21)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const TUE = addD(MON, 1);
  const week = (): string => {
    const t = text(renderToStaticMarkup(el('views/train/Home.tsx', 'Train', {}))),
      i = t.indexOf('This week');
    return i < 0 ? '' : t.slice(i, i + 300);
  };
  it('a Steps habit counted or ticked is seen on Today and in Settings, not among cardio', () => {
    vi.setSystemTime(new Date(`${TUE}T13:00:00`));
    for (const h of [
      { k: 'hs', label: 'Steps', start: 'steps' as const, t: 'count' as const, goal: 4500 },
      { k: 'hs', label: 'Steps', start: 'steps' as const },
    ]) {
      docs({ [MON]: { habn: { hs: 5000 }, hab: { hs: true } }, [TUE]: { hab: { hs: true } } }, (c) => {
        c.settings.start = addD(MON, -14);
        c.settings.track.habits = true;
        c.habits = [h];
      });
      setUi({ date: TUE, week: MON });
      const w = week();
      expect(w).toContain('This week');
      expect(w).not.toContain('Steps');
      expect(w).not.toMatch(/\d+ of \d+ days|4,500 a day/);
    }
  });
  it('with nothing else to count, no empty This week', () => {
    vi.setSystemTime(new Date(`${TUE}T13:00:00`));
    docs({ [MON]: { hab: { hs: true } } }, (c) => {
      c.settings.start = addD(MON, -14);
      c.settings.track = { ...c.settings.track, habits: true, train: false };
      c.settings.pilates = 0;
      c.habits = [{ k: 'hs', label: 'Steps', start: 'steps' }];
    });
    setUi({ date: TUE, week: MON });
    const h = renderToStaticMarkup(el('views/train/Home.tsx', 'Train', {}));
    expect(text(h)).not.toContain('This week');
    expect(h).not.toContain('thisweek');
  });
});

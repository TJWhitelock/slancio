// Today, after the combined review (the owner, 14 Dec): the date as the title, the notices in one slim row, the hero
// about the next thing only, plan editing out of the day (into "This day" on the top bar), the schedule's anchors as
// thin lines, meal rows without "Idea:" and the part of the day, one tick style, habits named by their target, and a
// first run that doesn't invent a plan. Made-up data only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD, fmtD } from '../../src/shared/model/dates.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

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
    .replace(/\s+/g, ' ')
    .trim();
const src = (f: string): string => readFileSync(fileURLToPath(new URL(`../../src/app/${f}`, import.meta.url)), 'utf8');
const title = (h: string): string => text(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(h)?.[1] ?? '');
const labels = (h: string): string[] =>
  // The shortcuts after the title (Today's title is itself a button that picks a date, 28 Dec).
  [...h.matchAll(/<button(?![^>]*class="tbdate")[^>]*aria-label="([^"]+)"/g)].map((m) => m[1] ?? '');

// A Monday in December, with last week's review due (Monday morning): two notices at once.
const DAY = '2026-12-14';
beforeAll(async () => {
  await load('views/Today.tsx', 'Today');
  await load('components/TopBar.tsx', 'TopBar');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${DAY}T09:00:00`));
  setUi({ date: DAY, settings: false, workout: false, morePage: null, tab: 'today', sheet: null });
});
afterEach(() => vi.useRealTimers());
/** A plan set up a month ago, with something logged, so it isn't a first run. */
function useSettled(days: Record<string, Day> = {}, tweak: (c: Cfg) => void = () => {}): void {
  useDocs({ [addD(DAY, -10)]: { brisk: 20 }, ...days }, (c) => {
    c.settings.start = addD(DAY, -28);
    c.settings.setup = { todo: [], planner: true, nudge: true, planBy: 'times', planChosen: 'times' };
    tweak(c);
  });
}

describe('the top of Today', () => {
  it('is titled with the day on screen, so the month shows', () => {
    useSettled();
    expect(title(html('TopBar'))).toBe(fmtD(DAY));
    setUi({ date: addD(DAY, 2) });
    expect(title(html('TopBar'))).toBe(fmtD(addD(DAY, 2)));
  });
  it('says the year only when the day on screen is in another year (review 3), whatever the date today', () => {
    useSettled();
    // Mid-year, so a few weeks on is still this year.
    vi.setSystemTime(new Date('2027-06-15T09:00:00'));
    setUi({ date: '2027-07-06' });
    expect(title(html('TopBar'))).toBe(fmtD('2027-07-06'));
    setUi({ date: '2028-03-01' });
    expect(title(html('TopBar'))).toBe(`${fmtD('2028-03-01')} 2028`);
    setUi({ date: '2026-11-30' });
    expect(title(html('TopBar'))).toBe(`${fmtD('2026-11-30')} 2026`);
  });
  it('has "This day" beside Plan week: day off, editing the weekday and the period switch live there', () => {
    useSettled();
    expect(labels(html('TopBar'))).toEqual(['This day', 'Plan week', 'Notifications']);
    const h = html('Today');
    expect(h).not.toContain('Edit Mondays');
    expect(text(h)).not.toMatch(/Day off No/);
  });
});

describe('notices', () => {
  it('stack into one slim row: the first, a count of the rest, and Open', () => {
    // A training goal that finished three days ago, as well as last week's review.
    useSettled({}, (c) => {
      c.goals = {
        v: 1,
        training: {
          kind: 'dated',
          start: addD(DAY, -31),
          end: addD(DAY, -3),
          set: addD(DAY, -31),
          phases: { settleIn: 1, lighter: [] },
        },
        study: { kind: 'ongoing' },
        eating: { kind: 'ongoing' },
      };
    });
    const h = html('Today');
    expect(h).toContain('class="notices"');
    // The finished goal leads (it comes first), with the week's review counted behind it.
    expect(text(h)).toMatch(/Your training goal has finished · 1 more Open/);
    // The cards themselves wait until it is opened.
    expect(h).not.toContain('Plan next week');
  });
  it('opens and closes (review r1 H1): the row passes its own state, and open shows the cards and Close', () => {
    useSettled();
    expect(src('views/Today.tsx')).toContain("toggleOpen('td-notices', open)");
    setUi({ open: { 'td-notices': true } });
    const h = html('Today');
    expect(h).toContain('id="td-notice-cards"');
    expect(h).toMatch(/aria-expanded="true" aria-controls="td-notice-cards"/);
    expect(text(h)).toMatch(/review is ready Close/);
    expect(h).toContain('Plan next week');
    setUi({ open: {} });
  });
  it('a finished goal is only in the notices, never a second card above the hero (review r1 H2)', () => {
    expect(src('views/Today.tsx').match(/<FinishCard /g)?.length).toBe(1);
  });
});

describe('the hero and the schedule', () => {
  it('the hero says only the next thing: no exam line', () => {
    useSettled({}, (c) => {
      c.settings.exam = addD(DAY, 60);
    });
    expect(html('Today')).not.toContain('examline');
  });
  it('wake up, work and bed are thin lines; meals drop "Idea:" and the part of the day; one tick style', () => {
    useSettled();
    const h = html('Today');
    expect(h).toMatch(/class="row info k-note anchor/);
    expect(text(h)).not.toContain('Idea:');
    expect(text(h)).not.toMatch(/Breakfast · morning/);
    expect(h).not.toContain('tick dashed');
  });
  it('a habit is named as written (one Steps, 28 Dec: no target put in its name)', () => {
    useSettled({}, (c) => {
      c.habits = [{ k: 'h1', label: 'Walk the dog' }];
    });
    expect(text(html('Today'))).toContain('Walk the dog');
    expect(text(html('Today'))).not.toMatch(/[\d,]+ steps/);
  });
});

function useFresh(): void {
  useDocs({}, (c) => {
    c.settings.start = DAY;
    c.settings.setup = {
      todo: ['exercise', 'study', 'diet'],
      planner: true,
      nudge: true,
      planBy: 'times',
      planChosen: 'times',
    };
  });
}

describe('a first run', () => {
  it('one card: a greeting, one main button for the first area to set up, the others as rows, and Later (14 Dec)', () => {
    useFresh();
    const h = html('Today'),
      t = text(h);
    expect(t).toMatch(/Let’s fill in your day\./);
    expect(h).toMatch(/class="btn"[^>]*>Set up Exercise</);
    for (const a of ['Study', 'Nutrition']) expect(t).toContain(a);
    // No teaching line about the score (28 Dec: no fluff).
    expect(t).not.toContain('A good week is');
    expect(h).toMatch(/>Later</);
    for (const x of ['Set up your plan', 'Finish setting up', 'Start here', '>Hide<']) expect(h, x).not.toContain(x);
  });
  it('no workout to start, no made-up targets or times: an area not set up is one quiet line', () => {
    useFresh();
    const h = html('Today'),
      t = text(h);
    expect(t).not.toContain('Start workout');
    expect(h).not.toContain('class="figs');
    expect(t).toContain('Workouts appear once Exercise is set up');
    expect(t.match(/Workouts appear once Exercise is set up/g)).toHaveLength(1);
    expect(h).not.toContain('tick dashed');
  });
  it('an area once set up leaves the card; the next one is the main button', () => {
    useDocs({}, (c) => {
      c.settings.start = DAY;
      c.settings.setup = { todo: ['study', 'diet'], planner: true, nudge: true, planBy: 'times', planChosen: 'times' };
    });
    const h = html('Today');
    expect(h).toMatch(/class="btn"[^>]*>Set up Study</);
    expect(text(h)).not.toContain('Exercise appear');
  });
  it('meals of a Nutrition not set up: one quiet line, no made-up ideas (review r1 M4)', () => {
    useFresh();
    const t = text(html('Today'));
    expect(t).toContain('Meals appear once Nutrition is set up');
    expect(t.match(/Meals appear once Nutrition is set up/g)).toHaveLength(1);
    expect(t).not.toContain('Idea');
    expect(t).not.toContain('Breakfast');
  });
});

void MON;

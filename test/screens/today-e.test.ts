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
const labels = (h: string): string[] => [...h.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map((m) => m[1] ?? '');

// A Monday in Advent, with last week's review due (Monday morning): two notices at once.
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
    c.settings.setup = { todo: [], planner: true, nudge: true };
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
  it('has "This day" beside Plan week: day off, editing the weekday and the period switch live there', () => {
    useSettled();
    expect(labels(html('TopBar'))).toEqual(['This day', 'Plan week']);
    const h = html('Today');
    expect(h).not.toContain('Edit Mondays');
    expect(text(h)).not.toMatch(/Day off No/);
  });
});

describe('notices', () => {
  it('stack into one slim row: the first, a count of the rest, and Open', () => {
    useSettled();
    const h = html('Today');
    expect(h).toContain('class="notices"');
    // The end-date question leads (it comes first), with the review and Advent counted behind it.
    expect(text(h)).toMatch(/A question about your plan’s end date · 2 more Open/);
    // The cards themselves wait until it is opened.
    expect(h).not.toContain('Plan next week');
    expect(h).not.toContain('door 14 is ready');
  });
  it('opens and closes (review r1 H1): the row passes its own state, and open shows the cards and Close', () => {
    useSettled();
    expect(src('views/Today.tsx')).toContain("toggleOpen('td-notices', open)");
    setUi({ open: { 'td-notices': true } });
    const h = html('Today');
    expect(h).toContain('id="td-notice-cards"');
    expect(h).toMatch(/aria-expanded="true" aria-controls="td-notice-cards"/);
    expect(text(h)).toMatch(/· 2 more Close/);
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
  it('habits are named by their target', () => {
    useSettled({}, (c) => {
      c.settings.steps = 8000;
    });
    expect(text(html('Today'))).toContain('8,000 steps');
  });
  it('a steps habit renamed or counted keeps its own name (review r1 M3)', () => {
    useSettled({}, (c) => {
      c.settings.steps = 8000;
      c.habits = [{ k: 'steps', label: 'Walk the dog', sub: '' }];
    });
    expect(text(html('Today'))).toContain('Walk the dog');
    expect(text(html('Today'))).not.toContain('8,000 steps');
  });
});

function useFresh(): void {
  useDocs({}, (c) => {
    c.settings.start = DAY;
    c.settings.setup = { todo: ['exercise', 'study', 'diet'], planner: true, nudge: true };
  });
}

describe('a first run', () => {
  it('one "Set up your plan" card with the areas as its checklist, in place of the hero and the two lists', () => {
    useFresh();
    const h = html('Today');
    expect(text(h)).toContain('Set up your plan');
    for (const a of ['Exercise', 'Study', 'Nutrition']) expect(text(h)).toContain(a);
    expect(text(h)).not.toContain('Finish setting up');
    expect(text(h)).not.toContain('Start here');
  });
  it('no workout to start, no made-up targets, and areas not set up are placeholders', () => {
    useFresh();
    const h = html('Today');
    expect(text(h)).not.toContain('Start workout');
    expect(h).not.toContain('class="figs');
    expect(text(h)).toContain('Set up Exercise to choose it');
    expect(h).toContain('tick dashed');
  });
  it('once an area is set up, it shows as done on the card', () => {
    useDocs({}, (c) => {
      c.settings.start = DAY;
      c.settings.setup = { todo: ['study', 'diet'], planner: true, nudge: true };
    });
    expect(html('Today')).toContain('Exercise<span class="sr">, set up</span>');
    expect(html('Today')).toContain('Study<span class="sr">, not set up yet</span>');
  });
  it('meals of a Nutrition not set up are placeholders, not hidden (review r1 M4)', () => {
    useFresh();
    const t = text(html('Today'));
    expect(t).toContain('Set up Nutrition to plan it');
    expect(t).not.toContain('Idea');
  });
});

void MON;

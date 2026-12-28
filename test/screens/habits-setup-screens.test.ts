// Habits as a set-up area (owner, 28 Dec), as drawn: the fourth tick, "Which habits?", "Your habits", the habit sheet
// and Settings › Habits. Static markup of the real components. Made-up people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import * as F from '../../src/app/lib/flow.ts';
import { useDocs } from '../fixtures.ts';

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
beforeAll(async () => {
  for (const f of ['views/onboarding/about.tsx', 'views/setup/Flow.tsx']) M[f] = await load(f);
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
  useDocs({}, (c) => {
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

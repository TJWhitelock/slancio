// "My physio's exercises" on screen (owner, 21 Dec; approved mockups 1 and 2): its own list in Exercise below Next up
// with one tick for each go today ("In workouts" for an entry done with gym sessions), "+ Add an exercise", the entry's
// sheet (the instruction read back, the note, "Make a habit for this", Edit, Remove from the list), and the add sheet
// (from the library with its demo and "Go with their version", or a typed name; reps, seconds or both; each side; how
// often; the read-back sentence above Save). Nothing new on Today. Made-up data only.
import { readFileSync } from 'node:fs';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formItem, type PxForm } from '../../src/app/lib/changes/physio.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { PhysioStore } from '../../src/shared/model/physio.ts';
import type { Day } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const TODAY = addD(MON, 30);
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  setUi({ date: TODAY, sheet: null });
});
afterEach(() => vi.useRealTimers());

const LIST: PhysioStore = {
  v: 1,
  items: [
    {
      id: 'p1',
      n: 'Single-leg stand',
      sets: 3,
      u: 'sec',
      hold: 30,
      side: true,
      often: { day: 2 },
      note: 'Eyes open, beside the kitchen worktop.',
    },
    { id: 'p2', n: 'Band ankle turns', sets: 2, u: 'reps', reps: 15, side: true, often: { day: 1 } },
    { id: 'p3', n: 'Single-leg calf raise', lib: 'calf', sets: 3, u: 'reps', reps: 15, side: true, often: 'gym' },
  ],
};
const withList = (days: Record<string, Day> = {}): void =>
  useDocs(days, (c) => {
    c.physio = structuredClone(LIST);
  });
const html = async (path: string, name: string, props: Record<string, unknown> = {}): Promise<string> => {
  const m = (await import(path)) as Record<string, FunctionComponent>;
  return renderToStaticMarkup(createElement(m[name] as FunctionComponent, props));
};
const LIST_VIEW = '../../src/app/views/train/Physio.tsx';
const SHEETS = '../../src/app/components/sheets/physio.tsx';

describe('the list in Exercise (mockup 1)', () => {
  it('each entry with its line and a tick for each go today; “In workouts” for one done with gym sessions', async () => {
    withList({ [TODAY]: { px: { p1: 1 } } });
    const h = await html(LIST_VIEW, 'PhysioList', { d: TODAY });
    expect(h).toContain('My physio’s exercises');
    expect(h).toContain('3 × 30 s each side · twice a day');
    expect(h).toContain('2 × 15 each side · once a day');
    expect(h).toContain('3 × 15 each side · with gym sessions');
    expect(h).toContain('aria-label="Single-leg stand, go 1 of 2" aria-pressed="true"');
    expect(h).toContain('aria-label="Single-leg stand, go 2 of 2" aria-pressed="false"');
    expect(h).toContain('aria-label="Band ankle turns, go 1 of 1" aria-pressed="false"');
    expect(h).not.toContain('Single-leg calf raise, go');
    expect(h).toContain('In workouts');
    expect(h).toContain('Add an exercise');
    // No counts, streaks or percentages (Q8), and never "missed".
    expect(h).not.toMatch(/missed|streak|%|nudge/i);
  });
  it('none on a day other than today', async () => {
    withList();
    expect(await html(LIST_VIEW, 'PhysioList', { d: addD(TODAY, -1) })).toBe('');
  });
  it('on the tab: below Next up and above Cardio; with no entries, only the add row, lower down', async () => {
    withList();
    let h = await html('../../src/app/views/train/Home.tsx', 'Train');
    expect(h.indexOf('id="next-h"')).toBeLessThan(h.indexOf('My physio’s exercises'));
    expect(h.indexOf('My physio’s exercises')).toBeLessThan(h.indexOf('id="tw-h"'));
    useDocs();
    h = await html('../../src/app/views/train/Home.tsx', 'Train');
    expect(h).toContain('Add an exercise');
    expect(h.indexOf('id="tw-h"')).toBeLessThan(h.indexOf('My physio’s exercises'));
  });
  it('still there once the day’s workout is finished', async () => {
    withList({ [TODAY]: { gym: { choice: 'lowerA', done: true, sets: {} } } });
    const h = await html('../../src/app/views/train/Home.tsx', 'Train');
    expect(h).toContain('Workout done');
    expect(h).toContain('My physio’s exercises');
  });
  it('nothing new on Today', async () => {
    withList();
    const h = await html('../../src/app/views/Today.tsx', 'Today');
    expect(h).not.toContain('Single-leg stand');
    expect(h).not.toContain('physio');
  });
});

describe('an entry’s sheet', () => {
  it('reads the instruction back, with the note, and its rows', async () => {
    withList();
    const h = await html(SHEETS, 'PhysioSheet', { id: 'p1' });
    expect(h).toContain('Single-leg stand: 3 × 30 seconds each side, twice a day.');
    expect(h).toContain('Your note: “Eyes open, beside the kitchen worktop.”');
    expect(h).toContain('Start timer');
    expect(h).toContain('Make a habit for this');
    expect(h).toContain('Edit');
    expect(h).toContain('Remove from the list');
  });
  it('reps only: no timer', async () => {
    withList();
    const h = await html(SHEETS, 'PhysioSheet', { id: 'p2' });
    expect(h).toContain('Band ankle turns: 2 × 15 each side, once a day.');
    expect(h).not.toContain('Start timer');
    expect(h).not.toContain('Your note');
  });
  it('“Make a habit for this” opens the habit sheet with the name filled in', async () => {
    withList();
    const { habitFill } = await import(SHEETS);
    expect(habitFill(LIST.items[0])).toEqual({ label: 'Single-leg stand' });
    expect(habitFill({ ...LIST.items[0], often: { week: 3 } })).toEqual({
      label: 'Single-leg stand',
      when: { times: 3 },
    });
    expect(habitFill({ ...LIST.items[0], often: { week: 7 } })).toEqual({ label: 'Single-leg stand' });
    const h = await html('../../src/app/components/sheets/habit.tsx', 'HabitSheet', {
      k: null,
      fill: { label: 'Single-leg stand', when: { times: 3 } },
    });
    expect(h).toContain('value="Single-leg stand"');
    expect(h).toMatch(/aria-checked="true"[^>]*>Times a week|Times a week[^<]*<\/span><\/button>/);
  });
});

/** A new entry's form as the sheet starts it: nothing chosen but what is given. */
const blank = (o: Partial<PxForm> = {}): PxForm => ({
  n: '',
  sets: null,
  u: null,
  reps: null,
  hold: null,
  side: false,
  often: null,
  kit: '',
  note: '',
  ...o,
});
describe('the add sheet (mockup 2)', () => {
  it('a new entry: where it comes from, counted in, each side, how often, Save; no read-back before a name', async () => {
    useDocs();
    const h = await html(SHEETS, 'PhysioEditSheet', { id: null });
    for (const t of ['Add an exercise', 'From the library', 'Type a name', 'Counted in', 'Each side', 'How often'])
      expect(h).toContain(t);
    expect(h).toContain('role="switch" aria-checked="false"');
    expect(h).toContain('>Save<');
    expect(h).not.toContain('class="callout pxread"');
  });
  // The pre-fills found in G3b (31 Dec): a new entry started at 3 sets of 10 reps with a 30-second hold. The sets, the
  // reps and the seconds start unset, and Save asks for them.
  it('a new entry has no sets, reps, seconds, counted in or how often to start with, and Save asks for each', async () => {
    useDocs();
    const h = await html(SHEETS, 'PhysioEditSheet', { id: null }),
      text = h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text).toContain('Sets Choose');
    // Counted in and How often start unset too (31 Dec), so neither's follow-up shows yet.
    expect(h).not.toMatch(/aria-label="Counted in"[^>]*>(?:(?!<\/div>).)*aria-checked="true"/s);
    expect(h).not.toMatch(/aria-label="How often"[^>]*>(?:(?!<\/div>).)*aria-checked="true"/s);
    expect(text).not.toContain('Times a day 1');
    expect(text).not.toContain('Reps Choose');
    expect(formItem(blank({ n: 'Calf raise' }), 'x')).toBe('Choose what it’s counted in');
    expect(formItem(blank({ n: 'Calf raise', u: 'reps' }), 'x')).toBe('Choose the sets');
    expect(formItem(blank({ n: 'Calf raise', u: 'reps', sets: 3 }), 'x')).toBe('Choose the reps');
    expect(formItem(blank({ n: 'Single-leg stand', sets: 3, u: 'sec' }), 'x')).toBe('Enter the seconds');
    const reps = blank({ n: 'Calf raise', u: 'reps', sets: 3, reps: 12 });
    expect(formItem(reps, 'x')).toBe('Choose how often');
    expect(formItem({ ...reps, often: 'day' }, 'x')).toBe('Choose the times a day');
    expect(formItem({ ...reps, often: 'week' }, 'x')).toBe('Choose the days a week');
    expect(typeof formItem({ ...reps, often: { day: 2 } }, 'x')).toBe('object');
  });
  it('changing a library pick: its line about the physio’s version, and the read-back above Save', async () => {
    withList();
    const h = await html(SHEETS, 'PhysioEditSheet', { id: 'p3' });
    expect(h).toContain('Change exercise');
    expect(h).toContain('Your physio may teach this differently. Go with their version.');
    expect(h).toContain('Single-leg calf raise: 3 × 15 each side, with gym sessions.');
    expect(h.indexOf('class="callout pxread"')).toBeLessThan(h.indexOf('>Save<'));
  });
  it('a typed one has no demo line', async () => {
    withList();
    const h = await html(SHEETS, 'PhysioEditSheet', { id: 'p1' });
    expect(h).not.toContain('Go with their version');
    expect(h).toContain('Single-leg stand: 3 × 30 seconds each side, twice a day.');
  });
});

describe('the words', () => {
  it('no claims, no referral, no pushes', () => {
    const src = ['src/app/views/train/Physio.tsx', 'src/app/components/sheets/physio.tsx']
      .map((f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'))
      .join('\n');
    expect(src).not.toMatch(
      /\b(safe|safer|safely|missed|nudges?|injur\w*|rehab|prehab|recovery|heal\w*|pain|treat\w*|prevent\w*|streak)\b/i,
    );
  });
});

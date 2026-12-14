// Health and Study (the owner, 13 Dec): Track splits in two. Health holds Exercise | Nutrition (Diet's new name), and
// is called Health even with one of them on; Study is a tab of its own. A tab shows only if what it holds is on, and
// with nothing on the bar is Home and You. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetArea, healthTab, nextArea, noteArea, setUi, TAB_TITLES } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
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
const tabs = (h: string): string[] =>
  [...h.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => text(m[1] ?? ''));
const segs = (h: string): string[] =>
  [...h.matchAll(/<button[^>]*role="tab"[^>]*aria-selected="(true|false)"[^>]*>([\s\S]*?)<\/button>/g)].map(
    (m) => `${text(m[2] ?? '')}${m[1] === 'true' ? '*' : ''}`,
  );
const current = (h: string): string[] =>
  [...h.matchAll(/<button[^>]*aria-current="page"[^>]*>([\s\S]*?)<\/button>/g)].map((m) => text(m[1] ?? ''));
const title = (h: string): string => text(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(h)?.[1] ?? '');

const TODAY = addD(MON, 30);
/** Only the areas named are on. */
const only = (...on: ('train' | 'study' | 'food')[]) =>
  useDocs({}, (c) => {
    c.settings.track = {
      ...c.settings.track,
      train: on.includes('train'),
      study: on.includes('study'),
      food: on.includes('food') ? c.settings.track.food : 'off',
    };
  });

beforeAll(async () => {
  await load('components/TopBar.tsx', 'TopBar');
  await load('components/Tabs.tsx', 'Tabs');
  await load('components/Segments.tsx', 'Segments');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  useDocs();
  setUi({ date: TODAY, settings: false, workout: false, morePage: null, tab: 'today', you: 'progress' });
});
afterEach(() => {
  vi.useRealTimers();
  forgetArea();
});

describe('the tab bar: a tab only for what is on', () => {
  it('everything on: Home, Health, Study and You', () => {
    expect(tabs(html('Tabs'))).toEqual(['Home', 'Health', 'Study', 'You']);
  });
  it('Health is called Health with only Exercise, or only Nutrition, on', () => {
    only('train');
    expect(tabs(html('Tabs'))).toEqual(['Home', 'Health', 'You']);
    only('food');
    expect(tabs(html('Tabs'))).toEqual(['Home', 'Health', 'You']);
  });
  it('Study alone: Home, Study and You; Exercise and Study: all four', () => {
    only('study');
    expect(tabs(html('Tabs'))).toEqual(['Home', 'Study', 'You']);
    only('train', 'study');
    expect(tabs(html('Tabs'))).toEqual(['Home', 'Health', 'Study', 'You']);
  });
  it('nothing on: just Home and You', () => {
    only();
    expect(tabs(html('Tabs'))).toEqual(['Home', 'You']);
  });
  it('marks Health on Exercise and Nutrition, and Study on Study', () => {
    for (const [tab, on] of [
      ['gym', 'Health'],
      ['food', 'Health'],
      ['study', 'Study'],
    ] as const) {
      setUi({ tab });
      expect(current(html('Tabs')), tab).toEqual([on]);
    }
  });
});

describe('segments and titles', () => {
  it('Health has Exercise | Nutrition, named Health for screen readers; Study has none', () => {
    setUi({ tab: 'food' });
    expect(segs(html('Segments'))).toEqual(['Exercise', 'Nutrition*']);
    expect(html('Segments')).toContain('aria-label="Health"');
    setUi({ tab: 'study' });
    expect(html('Segments')).toBe('');
  });
  it('Today and Feed are words only; Exercise and Nutrition keep their icons (the owner, 13 Dec)', () => {
    setUi({ tab: 'today' });
    expect(html('Segments')).not.toContain('<svg');
    expect(html('Segments')).toContain('segtabs plain');
    setUi({ tab: 'gym' });
    expect(html('Segments').match(/<svg/g)).toHaveLength(2);
  });
  it('no segments in Health with only one of the two on', () => {
    only('train', 'study');
    setUi({ tab: 'gym' });
    expect(html('Segments')).toBe('');
  });
  it('the top bar says Health on Exercise and Nutrition, and Study on Study', () => {
    for (const [tab, t] of [
      ['gym', 'Health'],
      ['food', 'Health'],
      ['study', 'Study'],
    ] as const) {
      setUi({ tab });
      expect(title(html('TopBar')), tab).toBe(t);
    }
  });
  it('Diet is called Nutrition', () => {
    expect(TAB_TITLES.food).toBe('Nutrition');
  });
});

describe('Health reopens where you left it', () => {
  it('on Nutrition after Nutrition, even with Study in between', () => {
    noteArea('food');
    noteArea('study');
    expect(healthTab()).toBe('food');
    noteArea('gym');
    expect(healthTab()).toBe('gym');
  });
  it('on what is on when the one used last is off, and nothing with neither on', () => {
    noteArea('food');
    only('train', 'study');
    expect(healthTab()).toBe('gym');
    only('study');
    expect(healthTab()).toBeNull();
  });
});

describe('where an area switched off goes (App.tsx sends you there)', () => {
  it('Exercise off: Nutrition; both off: Study; Study off: Health’s last; nothing on: nowhere (Today)', () => {
    noteArea('gym');
    only('food', 'study');
    expect(nextArea()).toBe('food');
    only('study');
    expect(nextArea()).toBe('study');
    only('train', 'food');
    noteArea('food');
    expect(nextArea()).toBe('food');
    only();
    expect(nextArea()).toBeNull();
  });
});

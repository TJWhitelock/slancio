// Today, batch C (end-to-end review of 28 Dec, items 17 and 18): the top card on day one is only what's next, with no
// getting-started list; the cards that only taught what the screen shows are gone; the + sheet. Made-up data only.
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setUi, ui } from '../../src/app/lib/ui.ts';
import { MON, useDocs } from '../fixtures.ts';

// A browser that can show notifications, with none switched on: where the old reminder offer showed.
vi.mock('../../src/app/lib/notify.ts', async (orig) => ({
  ...(await orig<typeof import('../../src/app/lib/notify.ts')>()),
  support: () => 'ok',
  savedReminders: () => ({}),
}));

type Screen = FunctionComponent<Record<string, unknown>>;
const V: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(`../../src/app/${file}`)) as Record<string, Screen>;
  V[name] = m[name] as Screen;
}
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(V[name] as Screen, props));
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

beforeAll(async () => {
  await load('views/Today.tsx', 'Today');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  setUi({ date: MON, settings: false, workout: false, morePage: null, tab: 'today', sheet: null });
});
afterEach(() => vi.useRealTimers());

/** Day one of a plan set up in full, with nothing logged yet. */
function useDayOne(): void {
  useDocs({}, (c) => {
    c.settings.start = MON;
  });
}
const hero = (h: string): string => /<section class="card hero todayhero"[\s\S]*?<\/section>/.exec(h)?.[0] ?? '';

describe('#17: the top card on day one', () => {
  it('shows only what is next, with its button and the day ring, as on any other day', () => {
    useDayOne();
    vi.setSystemTime(new Date(`${MON}T17:50:00`));
    const h = hero(html('Today')),
      t = text(h);
    expect(h).not.toBe('');
    expect(t).not.toContain('Start here');
    expect(t).not.toContain('Tick something on your schedule');
    expect(h).not.toContain('class="starter"');
    expect(h).not.toMatch(/steps done/);
    expect(h).toMatch(/<p class="over hl num">Next · 18:00<\/p>/);
    expect(h).toMatch(/<h2 id="day-h" class="daytitle">Lower A<\/h2>/);
    expect(h).toMatch(/>Start workout</);
    expect(h).toContain('class="ringbtn"');
    expect(h).toMatch(/aria-label="0 of \d+ done today"/);
  });
  it('is the same card as on a day with something logged', () => {
    useDayOne();
    vi.setSystemTime(new Date(`${MON}T18:10:00`));
    const first = hero(html('Today'));
    useDocs({ [MON]: { brisk: 20 } }, (c) => {
      c.settings.start = MON;
    });
    // The brisk minutes add to the ring's count only; the card's words are the same.
    const strip = (h: string): string => h.replace(/<button type="button" class="ringbtn"[\s\S]*?<\/button>/, '');
    expect(strip(first)).toBe(strip(hero(html('Today'))));
    expect(text(first)).toContain('Now · 18:00–19:00');
  });
});

describe('#17 audit: the "Getting started" note', () => {
  it('is gone from the notes in the first two weeks, once something is logged', () => {
    const WED = '2026-11-18';
    vi.setSystemTime(new Date(`${WED}T10:00:00`));
    setUi({ date: WED });
    useDocs({ [MON]: { brisk: 20 } }, (c) => {
      c.settings.start = MON;
    });
    const t = text(html('Today'));
    expect(t).not.toContain('Getting started');
    expect(t).not.toContain('Hide this');
    // It was the only note on such a day: no notes at all.
    expect(t).not.toContain('Notes for today');
  });
});

describe('#17 audit: the "Want a reminder before your next workout?" offer', () => {
  it('is never on Today: reminders are offered in Notification settings', () => {
    vi.stubGlobal('Notification', { permission: 'default' });
    const TUE = '2026-11-17';
    vi.setSystemTime(new Date(`${TUE}T10:00:00`));
    setUi({ date: TUE });
    // Something ticked the day before, and workouts with a time coming up.
    useDocs({ [MON]: { brisk: 20 } }, (c) => {
      c.settings.start = MON;
    });
    // The notices row open, so every notice shows as its card.
    ui.open['td-notices'] = true;
    const t = text(html('Today'));
    delete ui.open['td-notices'];
    expect(t).toContain('Check these');
    expect(t).not.toMatch(/reminder before your/i);
    vi.unstubAllGlobals();
  });
});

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
  await load('components/sheets/day.tsx', 'AddSheet');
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
    expect(t).toContain('Schedule');
    expect(t).not.toMatch(/reminder before your/i);
    vi.unstubAllGlobals();
  });
});

/** The + sheet's rows as "Name · line". */
const rows = (h: string): string[] =>
  [...h.matchAll(/<button[^>]*class="row[^"]*"[^>]*>([\s\S]*?)<\/button>/g)].map((m) =>
    text((m[1] ?? '').replace(/<span class="what">([\s\S]*?)<\/span>/, '$1 ·')).replace(/ ·$/, ''),
  );

describe('#18: the + sheet, "Add to today"', () => {
  beforeEach(() => vi.setSystemTime(new Date(`${MON}T10:00:00`)));
  it('has Exercise while workouts are tracked, and a short line on every row', () => {
    useDocs({}, (c) => {
      c.settings.track.body = true;
      c.flags.bloods = true;
    });
    setUi({ date: MON });
    expect(rows(html('AddSheet'))).toEqual([
      'To-do · Just this day, or every week',
      'Exercise · A run, ride, swim or class',
      'Food · A snack, drink or meal out',
      'Weigh-in · Today’s weight',
      'Body log · Measurements and blood results',
      'Study time · Time you’ve already done',
    ]);
  });
  it('closes with Close: there is nothing to finish, so no Done', () => {
    useDocs();
    setUi({ date: MON });
    const h = html('AddSheet');
    expect(h).toMatch(/<h2 id="sheet-title">Add to today<\/h2>/);
    expect(h).toMatch(/<button type="button" class="btn text sm hb[^"]*">Close<\/button>/);
    expect(text(h)).not.toMatch(/\bDone\b|Cancel/);
  });
  it('another day: the day’s weight; each row only while its area is on', () => {
    useDocs({}, (c) => {
      c.settings.track = { ...c.settings.track, train: false, study: false, food: 'mfp', body: true };
    });
    const SAT = '2026-11-14';
    setUi({ date: SAT });
    const h = html('AddSheet');
    expect(text(h)).toContain('Add to Sat 14 Nov');
    expect(rows(h)).toEqual([
      'To-do · Just this day, or every week',
      'Food · The day’s totals',
      'Weigh-in · The day’s weight',
      'Body log · Measurements',
    ]);
  });
  it('a day to come: only To-do (no Exercise: it is logged on the day or after)', () => {
    useDocs();
    setUi({ date: '2026-11-18' });
    expect(rows(html('AddSheet'))).toEqual(['To-do · Just this day, or every week']);
  });
  it('Exercise opens Log something else for the day on screen', async () => {
    useDocs({ [MON]: { cardio: [{ id: 'x1', act: 'run', mins: 20 }] } });
    setUi({ date: MON });
    const sheet = 'sheets/day.tsx',
      { addPaths } = (await import(`../../src/app/components/${sheet}`)) as {
        addPaths: (d: string) => { l: string }[];
      };
    expect(addPaths(MON).find((x) => x.l === 'Exercise')).toMatchObject({ to: { k: 'cardioLog', d: MON, id: 'x2' } });
    // A day holds six sessions at most (as Exercise's own Log something else): then no row.
    useDocs({ [MON]: { cardio: [1, 2, 3, 4, 5, 6].map((n) => ({ id: `x${n}`, act: 'run' as const, mins: 20 })) } });
    expect(addPaths(MON).map((x) => x.l)).not.toContain('Exercise');
  });
});

describe('the "Check these" card', () => {
  it('is gone: a plan with the old starting point in it gets no notice to check it', () => {
    const TUE = '2026-11-17';
    vi.setSystemTime(new Date(`${TUE}T10:00:00`));
    setUi({ date: TUE });
    // The fixture is the old starter plan (vegetarian, 150 brisk minutes, Lower A / Upper / Lower B), made with no
    // set-up flow: where the card showed.
    useDocs({ [MON]: { brisk: 20 } }, (c) => {
      c.settings.start = MON;
    });
    ui.open['td-notices'] = true;
    const t = text(html('Today'));
    delete ui.open['td-notices'];
    expect(t).toContain('Schedule');
    for (const x of ['Check these', 'Check what was filled in for you', 'These are right']) expect(t).not.toContain(x);
  });
});

describe('review: exercise logged on a day off, or on a day gone by', () => {
  const SICK = '2026-11-17';
  beforeEach(() => vi.setSystemTime(new Date(`${SICK}T15:00:00`)));
  it('a day off lists what was logged, done; with nothing logged it still says nothing is planned', () => {
    setUi({ date: SICK });
    useDocs({ [SICK]: { off: 'Sick day', cardio: [{ id: 'x1', act: 'run', mins: 20 }] } });
    const t = text(html('Today'));
    expect(t).not.toContain('Nothing planned on a day off.');
    expect(t).toMatch(/Run\b/);
    expect(t).toContain('20 min');
    useDocs({ [SICK]: { off: 'Sick day' } });
    expect(text(html('Today'))).toContain('Nothing planned on a day off.');
  });
  it('a day gone by: its Exercise row says what was logged, not "Nothing logged"', () => {
    const WED = '2026-11-18';
    vi.setSystemTime(new Date(`${WED}T15:00:00`));
    setUi({ date: MON });
    useDocs({ [MON]: { cardio: [{ id: 'x1', act: 'cycle', mins: 35 }] } });
    const exercise = (): string =>
      text(/<button[^>]*data-opener="day-gym-[^"]*"[^>]*>([\s\S]*?)<\/button>/.exec(html('Today'))?.[1] ?? '');
    expect(exercise()).toBe('Exercise Ride · done');
    useDocs({
      [MON]: {
        cardio: [
          { id: 'x1', act: 'cycle', mins: 35 },
          { id: 'x2', act: 'swim', mins: 20 },
        ],
      },
    });
    expect(exercise()).toBe('Exercise 2 sessions done');
    useDocs({ [MON]: { gym: { choice: 'lowerA', done: true }, cardio: [{ id: 'x1', act: 'class', mins: 45 }] } });
    expect(exercise()).toBe('Exercise Lower A · done · Class');
    useDocs({});
    expect(exercise()).toBe('Exercise Nothing logged');
  });
});

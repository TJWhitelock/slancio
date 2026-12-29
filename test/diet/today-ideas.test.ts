// Food rework PR 4 (owner, 22 Dec 2026) took meal ideas off the screens, and the engine behind them went on 29 Dec.
// An unlogged meal's row on Today (and the timeline's meal row wherever it is drawn) is its name alone, the same with
// meal suggestions on or off: no idea, no "Eating out", no shuffle. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { timeline } from '../../src/app/lib/dated.ts';
import { splitDay } from '../../src/app/lib/today.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  S[name] = m[name] as Screen;
}
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(S[name] as Screen, props));
const WED = addD(MON, 2),
  TUE = addD(MON, 1),
  THU = addD(MON, 3);
const LOGGED = { [TUE]: { meals: { lunch: { done: true, n: 'Tuna jacket potato', kcal: 520, p: 34 } } } as Day };
const plan = (tweak: (c: Cfg) => void = () => {}): void =>
  useDocs(LOGGED, (c) => {
    c.settings.track.food = 'mfp';
    c.settings.track.kcal = true;
    c.settings.macroBy = 'meal';
    c.settings.kcal = 2000;
    c.settings.protein = 100;
    tweak(c);
  });
/** Each stored setting the meal rows don't read. */
const STORED: Record<string, () => void> = {
  'meal suggestions off': () => plan((c) => void (c.settings.show.mealIdeas = false)),
};

/** The schedule's meal rows (the timeline's own `li`s for meals), as markup. */
const mealRows = (h: string): string[] => [...h.matchAll(/<li class="row[^"]*">.*?<\/li>/g)].map((m) => m[0]);
const schedule = (d: string) => splitDay(timeline(d)).schedule;
/** What each place draws a day's meals with: Today itself, the timeline as a list, and the meal row alone. */
function screens(d: string): Record<string, string> {
  setUi({ date: d, tab: 'today', settings: false, morePage: null, workout: false, sheet: null });
  return {
    today: html('Today'),
    timeline: mealRows(html('Timeline', { d, rec: {}, items: schedule(d), now: null, next: null })).join('\n'),
    mealRow: ['breakfast', 'lunch', 'dinner', 'snack']
      .map((slot) => html('MealRow', { slot, d, part: true }))
      .join('\n'),
  };
}

beforeAll(async () => {
  await load('views/Today.tsx', 'Today');
  await load('views/today/Timeline.tsx', 'Timeline');
  await load('views/today/Timeline.tsx', 'MealRow');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${WED}T12:00:00`));
  plan();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Today’s meal rows read no meal suggestions setting', () => {
  for (const d of [WED, THU, TUE])
    for (const [what, store] of Object.entries(STORED))
      it(`${d === WED ? 'today' : d === THU ? 'tomorrow' : 'yesterday'}: the same with ${what} as with nothing stored`, () => {
        const before = screens(d);
        store();
        const after = screens(d);
        expect(after.today).toBe(before.today);
        expect(after.timeline).toBe(before.timeline);
        expect(after.mealRow).toBe(before.mealRow);
        for (const h of Object.values(after)) {
          expect(h).not.toContain('Eating out');
          expect(h).not.toContain('Another idea for');
          expect(h).not.toContain('No idea fits');
        }
      });
  it('an unlogged meal is its name alone, with no idea under it', () => {
    const { timeline: t } = screens(WED);
    expect(t).not.toContain('Idea');
    expect(t).not.toContain('Greek yoghurt');
  });
});

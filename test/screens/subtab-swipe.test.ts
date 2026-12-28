// A sideways swipe moves between a tab's subtabs (the owner, 15 Dec): Today | Feed, Exercise | Nutrition (with both
// on) and You's Progress | History, stopping at the ends. Not on Study (no subtabs), nor over Settings, a workout or a
// sheet. A swipe that starts on a row that swipes is the row's (subtab-swipe e2e). Made-up data only.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  pageSwipeFrom,
  subtabsNow,
  swipeStartOk,
  swipeSubtab,
  YOU_VIEWS,
  zoomedIn,
} from '../../src/app/lib/subtabs.ts';
import { setAreaShown, setUi, ui } from '../../src/app/lib/ui.ts';
import { useDocs } from '../fixtures.ts';

beforeEach(() => {
  useDocs();
  setAreaShown(() => true);
  setUi({ settings: false, workout: false, sheet: null, morePage: null, tab: 'today', you: 'progress' });
});

describe('swiping between subtabs', () => {
  it('Today and Feed: a swipe left goes on, a swipe right comes back, and the ends stay put', () => {
    expect(swipeSubtab(-1)).toBe(false);
    expect(ui.tab).toBe('today');
    expect(swipeSubtab(1)).toBe(true);
    expect(ui.tab).toBe('feed');
    expect(swipeSubtab(1)).toBe(false);
    expect(ui.tab).toBe('feed');
    expect(swipeSubtab(-1)).toBe(true);
    expect(ui.tab).toBe('today');
  });
  it('Exercise and Nutrition, with both on; none with one', () => {
    setUi({ tab: 'gym' });
    expect(swipeSubtab(1)).toBe(true);
    expect(ui.tab).toBe('food');
    setAreaShown((a) => a !== 'food');
    setUi({ tab: 'gym' });
    expect(subtabsNow()).toBeNull();
    expect(swipeSubtab(1)).toBe(false);
    expect(ui.tab).toBe('gym');
  });
  it('You: Progress and History', () => {
    setUi({ tab: 'you' });
    expect(subtabsNow()).toEqual({ list: [...YOU_VIEWS], at: 0 });
    expect(swipeSubtab(1)).toBe(true);
    expect(ui.you).toBe('activity');
    expect(ui.tab).toBe('you');
    expect(swipeSubtab(1)).toBe(false);
  });
  it('not on Study, nor over Settings, a workout or a sheet', () => {
    setUi({ tab: 'study' });
    expect(swipeSubtab(1)).toBe(false);
    for (const over of [{ settings: true }, { workout: true }, { sheet: { k: 'add' } }] as const) {
      setUi({ tab: 'today', settings: false, workout: false, sheet: null, ...over });
      expect(swipeSubtab(1), JSON.stringify(over)).toBe(false);
    }
  });
});

/* Where a swipe may start (review, 15 Dec): made-up elements, as the tests have no browser. */
type Fake = {
  matches: (s: string) => boolean;
  parentElement: Fake | null;
  isContentEditable: boolean;
  scrollWidth: number;
  clientWidth: number;
  st: { touchAction: string; overflowX: string };
};
function el(
  o: { is?: string; touchAction?: string; overflowX?: string; wide?: boolean; edit?: boolean } = {},
  parent: Fake | null = null,
): Fake {
  return {
    matches: (s) => !!o.is && s.split(',').some((x) => x.trim() === o.is),
    parentElement: parent,
    isContentEditable: !!o.edit,
    scrollWidth: o.wide ? 600 : 300,
    clientWidth: 300,
    st: { touchAction: o.touchAction ?? 'auto', overflowX: o.overflowX ?? 'visible' },
  };
}
const from = (start: Fake, root: Fake): boolean =>
  pageSwipeFrom(start as unknown as Element, root as unknown as Element, (e) => (e as unknown as Fake).st);

describe('where a page swipe may start', () => {
  const root = el();
  it('anywhere plain on the page', () => {
    expect(from(el({}, el({}, root)), root)).toBe(true);
    expect(from(el({ touchAction: 'manipulation' }, root), root)).toBe(true);
  });
  it('never on a schedule or habit row, even one with no swipe of its own (a meal, a skipped row): rows win', () => {
    expect(from(el({}, el({ is: 'ul.timeline > li' }, root)), root)).toBe(false);
    expect(from(el({}, el({ is: 'ul.habits > li' }, root)), root)).toBe(false);
  });
  it('never in a box being typed in, on a grabber, or in a strip that scrolls sideways', () => {
    expect(from(el({ is: 'input' }, root), root)).toBe(false);
    expect(from(el({ edit: true }, root), root)).toBe(false);
    expect(from(el({ touchAction: 'none' }, root), root)).toBe(false);
    expect(from(el({}, el({ overflowX: 'auto', wide: true }, root)), root)).toBe(false);
    // A strip that fits (nothing to scroll) is the page's.
    expect(from(el({}, el({ overflowX: 'auto' }, root)), root)).toBe(true);
  });
  it('not from the screen’s edges (the phone’s own back gesture), nor while zoomed in (a drag pans)', () => {
    expect(swipeStartOk(200, 390, 1)).toBe(true);
    expect(swipeStartOk(10, 390, 1)).toBe(false);
    expect(swipeStartOk(380, 390, 1)).toBe(false);
    expect(swipeStartOk(200, 390, 1.5)).toBe(false);
  });
  it('zoomed in is past 1.01, for the page swipe and the week strip’s alike (re-review, 28 Dec)', () => {
    expect([1, 1.01, 1.02, 2].map(zoomedIn)).toEqual([false, false, true, true]);
  });
});

describe('an area’s set-up on show', () => {
  it('takes no page swipe, so its answers are never lost to a stray one', () => {
    useDocs({}, (c) => {
      c.settings.setup = { todo: ['exercise'], planner: true, nudge: true, planBy: 'times', planChosen: 'times' };
    });
    setUi({ tab: 'gym' });
    expect(subtabsNow()).toBeNull();
    expect(swipeSubtab(1)).toBe(false);
  });
});

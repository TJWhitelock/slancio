// Redesign H: the sums behind a row's swipe (where it ends up when the finger lifts) and the Finish summary's count-up.
import { forgetFinished, justFinished, markFinished } from '../../src/app/lib/ui.ts';
import { describe, expect, it } from 'vitest';
import { COUNT_MS, countAt, swipeEnd, TICK_AT } from '../../src/app/lib/motion.ts';

describe('swipeEnd: where a row goes when the finger lifts', () => {
  const W = 240;
  it('ticks past the tick point, or on a quick flick right, but only a row that can be ticked', () => {
    expect(swipeEnd({ x: TICK_AT, v: 0, w: W, open: false, tick: true })).toBe('tick');
    expect(swipeEnd({ x: TICK_AT - 1, v: 0, w: W, open: false, tick: true })).toBe('close');
    expect(swipeEnd({ x: 40, v: 900, w: W, open: false, tick: true })).toBe('tick');
    expect(swipeEnd({ x: 10, v: 900, w: W, open: false, tick: true })).toBe('close');
    expect(swipeEnd({ x: 200, v: 0, w: W, open: false, tick: false })).toBe('close');
  });
  it('opens its actions past half their width, or on a quick flick left, and closes otherwise', () => {
    expect(swipeEnd({ x: -W / 2 - 1, v: 0, w: W, open: false, tick: true })).toBe('open');
    expect(swipeEnd({ x: -W / 2 + 1, v: 0, w: W, open: false, tick: true })).toBe('close');
    expect(swipeEnd({ x: -40, v: -900, w: W, open: false, tick: true })).toBe('open');
    // A row with no actions never opens.
    expect(swipeEnd({ x: -200, v: -900, w: 0, open: false, tick: true })).toBe('close');
  });
  it('keeps an open row open unless it is pushed back past half way or flicked right', () => {
    expect(swipeEnd({ x: -W + 30, v: 0, w: W, open: true, tick: true })).toBe('open');
    expect(swipeEnd({ x: -W / 2 + 10, v: 0, w: W, open: true, tick: true })).toBe('close');
    expect(swipeEnd({ x: -W + 30, v: 900, w: W, open: true, tick: true })).toBe('close');
    // Pushing an open row right never ticks it: that swipe only closes it.
    expect(swipeEnd({ x: TICK_AT + 40, v: 0, w: W, open: true, tick: true })).toBe('close');
  });
});

describe('countAt: the Finish summary counting up', () => {
  it('starts at 0 and ends on the exact figure when the time is up', () => {
    expect(countAt(720, 0)).toBe(0);
    expect(countAt(720, COUNT_MS)).toBe(720);
    expect(countAt(720, COUNT_MS * 2)).toBe(720);
    expect(countAt(1102.5, COUNT_MS)).toBe(1102.5);
    expect(countAt(0, 100)).toBe(0);
  });
  it('climbs in whole numbers, never down, and never shows the figure itself before the end', () => {
    let last = -1;
    for (let t = 0; t < COUNT_MS; t += 7) {
      const v = countAt(1102.5, t);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(last);
      expect(v).toBeLessThan(1102.5);
      last = v;
    }
    expect(countAt(3, COUNT_MS - 1)).toBeLessThan(3);
  });
  it('is quick at first and slows into the figure (ease-out)', () => {
    expect(countAt(1000, COUNT_MS / 2)).toBeGreaterThan(700);
  });
});

describe('the finished workout counts up once (H r1 #8)', () => {
  it('says so however often it is asked while the summary is drawn, and no more once it has been shown', () => {
    markFinished('2026-12-07');
    expect(justFinished('2026-12-07')).toBe(true);
    expect(justFinished('2026-12-07')).toBe(true);
    expect(justFinished('2026-12-08')).toBe(false);
    forgetFinished();
    expect(justFinished('2026-12-07')).toBe(false);
  });
});

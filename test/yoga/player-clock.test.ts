// The routines' player with the phone locked (review, 21 Dec): it counted one second a timer call, so after the phone
// locked mid-position it showed the wrong time and was still counting. Now it shares the physio timer's clock: the
// page going out of view pauses it ("Carry on" on return), and the seconds come from the clock, so a timer the phone
// slows catches up. Made-up data only.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { everySecond } from '../../src/app/components/useEverySecond.ts';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-21T10:00:00'));
});
afterEach(() => vi.useRealTimers());

const fakePage = () => Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState });
const show = (d: ReturnType<typeof fakePage>, v: DocumentVisibilityState): void => {
  d.visibilityState = v;
  d.dispatchEvent(new Event('visibilitychange'));
};
/** The player as it counts a 30 s position: down by the seconds gone, paused when the page goes. */
const player = (d: ReturnType<typeof fakePage>) => {
  const at = { left: 30, paused: false };
  const stop = everySecond(
    (n) => {
      if (!at.paused) at.left = Math.max(0, at.left - n);
    },
    () => {
      at.paused = true;
    },
    d,
  );
  return { at, stop };
};

describe('the routines’ player with the phone locked', () => {
  it('pauses as the page goes; the time stays put while away; coming back changes nothing until Carry on', () => {
    const d = fakePage(),
      { at, stop } = player(d);
    vi.advanceTimersByTime(8000);
    expect(at).toEqual({ left: 22, paused: false });
    show(d, 'hidden');
    vi.advanceTimersByTime(5 * 60_000);
    show(d, 'visible');
    vi.advanceTimersByTime(3000);
    expect(at).toEqual({ left: 22, paused: true });
    stop();
  });
  it('a slowed timer catches up from the clock', () => {
    const d = fakePage(),
      { at, stop } = player(d);
    vi.setSystemTime(Date.now() + 7000);
    vi.advanceTimersByTime(250);
    expect(at.left).toBe(23);
    vi.advanceTimersByTime(2750);
    expect(at.left).toBe(20);
    stop();
  });
  it('the page coming back into view does not pause it', () => {
    const d = fakePage(),
      { at, stop } = player(d);
    show(d, 'visible');
    vi.advanceTimersByTime(1000);
    expect(at).toEqual({ left: 29, paused: false });
    stop();
  });
  it('the player pauses when the page goes, as the physio timer does', () => {
    const src = readFileSync(new URL('../../src/app/components/sheets/routines.tsx', import.meta.url), 'utf8');
    expect(src).toMatch(/useEverySecond\(\s*timed && !paused,[^;]*\(\) => setPaused\(true\),?\s*\);/);
  });
});

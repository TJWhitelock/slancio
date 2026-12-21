// The timer for a hold (owner, 21 Dec; approved mockup 3): a get-ready count of 3, then the countdown on a ring; the
// side said in words above it ("Left side", then "Right side"); Pause always on screen, "Carry on" while paused; each
// set and side listed, "30 s logged" once held. Sound and vibration only when the player's switches are on. Finishing
// ticks one go for today. It counts with the same once-a-second tick as the yoga routines' player. Made-up data only.
import { readFileSync } from 'node:fs';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import {
  type HoldState,
  holdStart,
  holdSteps,
  type PhysioItem,
  READY,
  stepHold,
  holdAway,
} from '../../src/shared/model/physio.ts';
import { MON } from '../fixtures.ts';

const TODAY = addD(MON, 30);
const SHEETS = '../../src/app/components/sheets/physio.tsx';
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  setUi({ date: TODAY, sheet: null });
});
afterEach(() => vi.useRealTimers());

const plank: PhysioItem = { id: 'p1', n: 'Side plank', sets: 2, u: 'sec', hold: 30, side: true, often: 'gym' };
const bridge: PhysioItem = { id: 'p2', n: 'Bridge', sets: 2, u: 'both', reps: 3, hold: 5, often: { day: 1 } };
/** Runs `n` seconds. */
const run = (s: HoldState, it: PhysioItem, n: number): HoldState => {
  const steps = holdSteps(it);
  let x = s;
  for (let i = 0; i < n; i++) x = stepHold(x, steps);
  return x;
};

describe('the steps', () => {
  it('each set, left then right', () => {
    expect(holdSteps(plank)).toEqual([
      { set: 1, side: 'left', secs: 30 },
      { set: 1, side: 'right', secs: 30 },
      { set: 2, side: 'left', secs: 30 },
      { set: 2, side: 'right', secs: 30 },
    ]);
  });
  it('reps with a hold: each set’s reps held in turn; no side, one step a set', () => {
    expect(holdSteps(bridge)).toEqual([
      { set: 1, reps: 3, secs: 5 },
      { set: 2, reps: 3, secs: 5 },
    ]);
  });
});

describe('the count', () => {
  it('get ready 3, then the hold counts down, then the other side gets ready', () => {
    let s = holdStart();
    expect(s).toMatchObject({ i: 0, r: 0, phase: 'ready', left: READY, paused: false, cued: 0 });
    expect(READY).toBe(3);
    s = run(s, plank, 2);
    expect(s).toMatchObject({ phase: 'ready', left: 1 });
    s = run(s, plank, 1);
    expect(s).toMatchObject({ i: 0, phase: 'hold', left: 30 });
    s = run(s, plank, 12);
    expect(s).toMatchObject({ i: 0, phase: 'hold', left: 18 });
    s = run(s, plank, 18);
    expect(s).toMatchObject({ i: 1, phase: 'ready', left: 3, cued: 1 });
  });
  it('paused, nothing moves; carrying on goes on from there', () => {
    let s = run(holdStart(), plank, 10);
    const at = s.left;
    s = run({ ...s, paused: true }, plank, 20);
    expect(s.left).toBe(at);
    s = run({ ...s, paused: false }, plank, 1);
    expect(s.left).toBe(at - 1);
  });
  it('ends after the last side, with one cue for each hold', () => {
    const s = run(holdStart(), plank, 4 * (READY + 30));
    expect(s).toMatchObject({ phase: 'end', cued: 4 });
    expect(run(s, plank, 5)).toEqual(s);
  });
  it('reps with a hold: get ready before each rep, the rep counted', () => {
    let s = run(holdStart(), bridge, READY);
    expect(s).toMatchObject({ i: 0, r: 0, phase: 'hold', left: 5 });
    s = run(s, bridge, 5);
    expect(s).toMatchObject({ i: 0, r: 1, phase: 'ready' });
    s = run(s, bridge, 2 * (READY + 5));
    expect(s).toMatchObject({ i: 1, r: 0, phase: 'ready' });
    expect(run(s, bridge, 3 * (READY + 5))).toMatchObject({ phase: 'end', cued: 6 });
  });
});

describe('on screen (mockup 3)', () => {
  let HoldView: FunctionComponent<Record<string, unknown>>;
  beforeEach(async () => {
    ({ HoldView } = (await import(SHEETS)) as unknown as {
      HoldView: FunctionComponent<Record<string, unknown>>;
    });
  });
  const view = (st: HoldState, it = plank): string =>
    renderToStaticMarkup(
      createElement(HoldView, {
        it,
        st,
        sound: false,
        vib: false,
        setSound: () => {},
        setVib: () => {},
        flip: () => {},
      }),
    );
  it('get ready: the side in words, 3, Pause', () => {
    const h = view(holdStart());
    expect(h).toContain('2 sets · 30 s each side');
    expect(h).toContain('>Left side<');
    expect(h).toContain('>3<');
    expect(h).toContain('Get ready');
    expect(h).toContain('>Pause<');
    expect(h).toContain('Set 1 · Left side');
    expect(h).toContain('Set 1 · Right side');
    expect(h).toContain('Set 2');
    expect(h).toContain('Both sides');
  });
  it('holding: 0:18 of 0:30', () => {
    const h = view(run(holdStart(), plank, READY + 12));
    expect(h).toContain('0:18');
    expect(h).toContain('of 0:30');
    expect(h).toContain('>Pause<');
  });
  it('the other side: Right side, the first side logged', () => {
    const h = view(run(holdStart(), plank, READY + 30 + READY + 6));
    expect(h).toContain('>Right side<');
    expect(h).toContain('0:24');
    expect(h).toContain('30 s logged');
  });
  it('paused: Paused under the time, and Carry on', () => {
    const h = view({ ...run(holdStart(), plank, READY + 30 + READY + 19), paused: true });
    expect(h).toContain('0:11');
    expect(h).toContain('Paused');
    expect(h).toContain('>Carry on<');
    expect(h).not.toContain('>Pause<');
  });
  it('reps with a hold say which rep', () => {
    const h = view(run(holdStart(), bridge, READY + READY + 5 + 1), bridge);
    expect(h).toContain('Rep 2 of 3');
    expect(h).not.toContain('side');
  });
  it('the end: logged', () => {
    const h = view(run(holdStart(), plank, 4 * (READY + 30)));
    expect(h).toContain('Logged');
    expect(h).not.toContain('>Pause<');
  });
  it('a sound switch, off until switched on; no vibration switch where the phone can’t', () => {
    const h = view(holdStart());
    expect(h).toContain('role="switch" aria-checked="false"');
    expect(h).toContain('Sound');
    expect(h).not.toContain('Vibration');
  });
});

describe('the same tick as the routines’ player', () => {
  it('both count with one shared once-a-second hook', () => {
    const read = (f: string): string => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
    for (const f of ['src/app/components/sheets/routines.tsx', 'src/app/components/sheets/physio.tsx'])
      expect(read(f)).toContain('useEverySecond(');
    expect(read('src/app/components/sheets/routines.tsx')).not.toContain('setInterval');
  });
});

// Review (21 Dec): the count went one step a timer call, so a locked phone (its timers slowed or stopped) showed the
// wrong time and still said "Holding". Now the page going out of view pauses the timer ("Carry on" on return, nothing
// logged while away), and the seconds are worked out from the clock, so a slowed timer can't fall behind.
describe('the phone locked mid-hold', () => {
  /** A page that can go out of view, as a locked phone's does. */
  const fakePage = () => Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState });
  const lock = (d: ReturnType<typeof fakePage>): void => {
    d.visibilityState = 'hidden';
    d.dispatchEvent(new Event('visibilitychange'));
  };
  let everySecond: typeof import('../../src/app/components/useEverySecond.ts').everySecond;
  let HoldView: FunctionComponent<Record<string, unknown>>;
  beforeEach(async () => {
    ({ everySecond } = await import('../../src/app/components/useEverySecond.ts'));
    ({ HoldView } = (await import(SHEETS)) as unknown as { HoldView: FunctionComponent<Record<string, unknown>> });
  });
  const view = (st: HoldState): string =>
    renderToStaticMarkup(
      createElement(HoldView, {
        it: plank,
        st,
        sound: false,
        vib: false,
        setSound: () => {},
        setVib: () => {},
        flip: () => {},
      }),
    );
  /** The timer as the sheet runs it: the model's step for the seconds gone, paused when the page goes. */
  const start = (d: ReturnType<typeof fakePage>, it = plank) => {
    const steps = holdSteps(it),
      at = { s: holdStart() };
    const stop = everySecond(
      (n) => {
        at.s = stepHold(at.s, steps, n);
      },
      () => {
        at.s = holdAway(at.s);
      },
      d,
    );
    return { at, stop };
  };
  it('pauses as the page goes; the time stays put while away; Carry on on return; nothing logged', () => {
    const d = fakePage(),
      { at, stop } = start(d);
    vi.advanceTimersByTime((READY + 10) * 1000);
    expect(at.s).toMatchObject({ i: 0, phase: 'hold', left: 20, paused: false });
    lock(d);
    vi.advanceTimersByTime(10 * 60_000);
    expect(at.s).toMatchObject({ i: 0, phase: 'hold', left: 20, paused: true, cued: 0 });
    const h = view(at.s);
    expect(h).toContain('Paused');
    expect(h).toContain('>Carry on<');
    expect(h).not.toContain('Logged');
    stop();
  });
  it('counts from the clock: a timer the phone slows catches up instead of falling behind', () => {
    const d = fakePage(),
      { at, stop } = start(d);
    vi.advanceTimersByTime(READY * 1000);
    expect(at.s).toMatchObject({ phase: 'hold', left: 30 });
    // Nine seconds go by with the timer not called at all, then it is called once.
    vi.setSystemTime(Date.now() + 9000);
    vi.advanceTimersByTime(250);
    expect(at.s).toMatchObject({ phase: 'hold', left: 21 });
    vi.advanceTimersByTime(21_000);
    expect(at.s).toMatchObject({ i: 1, phase: 'ready', left: READY, cued: 1 });
    stop();
  });
  it('stopped, it no longer counts or listens', () => {
    const d = fakePage(),
      { at, stop } = start(d);
    vi.advanceTimersByTime(2000);
    stop();
    const was = at.s;
    vi.advanceTimersByTime(60_000);
    lock(d);
    expect(at.s).toBe(was);
  });
  it('at the end, the page going leaves it as it is', () => {
    const end = stepHold(holdStart(), holdSteps(plank), 4 * (READY + 30));
    expect(end.phase).toBe('end');
    expect(holdAway(end)).toBe(end);
  });
  it('several seconds at once are the same as one at a time', () => {
    const steps = holdSteps(bridge);
    for (const n of [1, 4, 9, 30])
      expect(stepHold(run(holdStart(), bridge, 2), steps, n)).toEqual(run(holdStart(), bridge, 2 + n));
  });
});

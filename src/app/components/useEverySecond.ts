// The players' count (yoga batch A's routines, 19 Dec; the physio list's hold timer, 21 Dec): `fn(n)` with the seconds
// gone while `on`. Each player keeps its own time; this only says how many seconds have gone. Review (21 Dec): the
// seconds come from the clock, not from counting timer calls, since a phone slows or stops a page's timers; and the page
// going out of view (the phone locked, another app) calls `away`, so a player pauses rather than count on unseen.
import { useEffect, useRef } from 'react';

/** What it needs of the page: whether it is in view, and word when that changes. */
export type Viewed = Pick<EventTarget, 'addEventListener' | 'removeEventListener'> & {
  visibilityState: DocumentVisibilityState;
};

/** Calls `fn` with the whole seconds gone since it last did, and `away` when the page goes out of view; until stopped. */
export function everySecond(
  fn: (n: number) => void,
  away: () => void,
  page: Viewed | null = typeof document === 'undefined' ? null : document,
): () => void {
  const from = Date.now();
  let given = 0;
  const tick = (): void => {
    const due = Math.floor((Date.now() - from) / 1000);
    if (due <= given) return;
    const n = due - given;
    given = due;
    fn(n);
  };
  // Checked four times a second, so each second shows within a quarter of a second of its time.
  const t = setInterval(tick, 250);
  const seen = (): void => {
    if (page?.visibilityState !== 'hidden') return;
    tick();
    away();
  };
  page?.addEventListener('visibilitychange', seen);
  return () => {
    clearInterval(t);
    page?.removeEventListener('visibilitychange', seen);
  };
}

export function useEverySecond(on: boolean, fn: (n: number) => void, away: () => void): void {
  const ref = useRef(fn),
    gone = useRef(away);
  ref.current = fn;
  gone.current = away;
  useEffect(() => {
    if (!on) return undefined;
    return everySecond(
      (n) => ref.current(n),
      () => gone.current(),
    );
  }, [on]);
}

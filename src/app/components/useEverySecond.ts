// The players' count (yoga batch A's routines, 19 Dec; the physio list's hold timer, 21 Dec): `fn` once a second while
// `on`. Each player keeps its own time; this only says when a second has gone.
import { useEffect, useRef } from 'react';

export function useEverySecond(on: boolean, fn: () => void): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!on) return undefined;
    const t = setInterval(() => ref.current(), 1000);
    return () => clearInterval(t);
  }, [on]);
}

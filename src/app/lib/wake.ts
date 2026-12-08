// Keeps the screen on during a workout, so the phone doesn't lock mid-rest with the rest timer behind it. Phones
// drop the lock when the app goes to the background (and some drop it on their own, in battery saver), so it is asked
// for again when the app is back in view. Phones without it do nothing. On iPhone it works in a Home Screen app from
// iOS 18.4 (WebKit bug 254545); before that the request quietly does nothing.

type Sentinel = {
  release: () => Promise<void>;
  released?: boolean;
  addEventListener?: (t: 'release', f: () => void) => void;
};
type WakeNav = { wakeLock?: { request: (type: 'screen') => Promise<Sentinel> } };

/** Holds the screen on until the returned function is called. */
export function holdScreen(): () => void {
  const nav = (typeof navigator === 'undefined' ? {} : navigator) as WakeNav;
  if (!nav.wakeLock) return () => undefined;
  const doc = typeof document === 'undefined' ? null : document;
  let lock: Sentinel | null = null,
    asking = false,
    stopped = false;
  const visible = (): boolean => !doc || doc.visibilityState === 'visible';
  const ask = (): void => {
    if (stopped || asking || (lock && !lock.released) || !visible()) return;
    asking = true;
    nav.wakeLock
      ?.request('screen')
      .then((l) => {
        asking = false;
        if (stopped) {
          void l.release().catch(() => undefined);
          return;
        }
        lock = l;
        // Dropped by the system while still in view: ask again.
        l.addEventListener?.('release', () => {
          if (lock === l) lock = null;
          ask();
        });
      })
      .catch(() => {
        asking = false; // refused (battery saver, say): carry on without it
      });
  };
  const back = (): void => {
    if (visible()) ask();
  };
  ask();
  doc?.addEventListener('visibilitychange', back);
  return () => {
    stopped = true;
    doc?.removeEventListener('visibilitychange', back);
    const l = lock;
    lock = null;
    void l?.release().catch(() => undefined);
  };
}

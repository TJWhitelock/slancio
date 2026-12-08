import { useEffect, useRef, useSyncExternalStore, type ReactNode, type TouchEvent } from 'react';
import { addD } from '../shared/model/dates.ts';
import { hasPlan } from './lib/docs.ts';
import { getVersion, subscribe } from './lib/events.ts';
import { booted, checking, confirmed, pull, sync } from './lib/sync.ts';
import { setUi, toast, ui } from './lib/ui.ts';
import { tabShown } from './lib/plan.ts';
import { applyLook } from './lib/theme.ts';
import { TopBar, showDays } from './components/TopBar.tsx';
import { Tabs } from './components/Tabs.tsx';
import { Sheet } from './components/sheets/index.tsx';
import { RestTimer, Toast } from './components/Overlays.tsx';
import { Logo } from './components/Logo.tsx';
import { Study } from './views/Study.tsx';
import { Today } from './views/Today.tsx';
import { Gym } from './views/Gym.tsx';
import { Food } from './views/Food.tsx';
import { Progress } from './views/Progress.tsx';
import { More } from './views/more/index.tsx';
import { Onboarding } from './views/onboarding/index.tsx';

// The tabs keep their old ids (gym, food) so saved links and the last-open tab still work.
const VIEWS = { today: Today, study: Study, gym: Gym, food: Food, progress: Progress, more: More } as const;
const TITLES = {
  study: 'Study',
  today: 'Today',
  gym: 'Train',
  food: 'Eat',
  progress: 'Progress',
  more: 'Settings',
} as const;

export function App(): ReactNode {
  useSyncExternalStore(subscribe, getVersion);
  // A tab for an area that has been switched off (or a saved link to one) lands on Today instead.
  if (booted && hasPlan() && !tabShown(ui.tab)) {
    ui.tab = 'today';
    try {
      history.replaceState(null, '', '#today');
    } catch {
      /* ignore */
    }
  }
  applyLook();
  const touch = useRef({ x: 0, y: 0, t: 0 });
  const title = !booted
    ? 'Loading'
    : !hasPlan()
      ? confirmed
        ? 'Set up'
        : "Can't reach your account"
      : (TITLES[ui.tab] ?? 'Today');
  useEffect(() => {
    document.title = `${title} · Slancio`;
  }, [title]);

  // Until the server has confirmed who is signed in (or there is no signal), show nothing personal.
  if (!booted) {
    return (
      <main className="boot" aria-busy="true">
        <Logo size={56} />
        <p>Loading your account…</p>
        <Toast />
      </main>
    );
  }
  // Set-up only once the server has confirmed there is no plan. Without that, finishing set-up on a phone that
  // can't reach the account would replace the real plan when it next connects.
  if (!hasPlan() && !confirmed) {
    return (
      <main className="boot">
        <Logo size={56} />
        <h1>Can't reach your account yet</h1>
        <p>
          {sync === 'signin'
            ? 'Your sign-in has run out. Reload the page to sign in again.'
            : 'Slancio needs to reach your account once on this phone to load your plan. Check your connection, then try again.'}
        </p>
        {sync === 'signin' ? (
          <button type="button" className="btn" onClick={() => location.reload()}>
            Reload
          </button>
        ) : (
          <button
            type="button"
            className="btn"
            disabled={checking}
            onClick={() =>
              void pull().then(() => {
                if (!confirmed) toast("Still can't reach your account");
              })
            }
          >
            {checking ? 'Trying…' : 'Try again'}
          </button>
        )}
        <Toast />
      </main>
    );
  }
  if (!hasPlan())
    return (
      <>
        <Onboarding />
        <Toast />
      </>
    );

  const View = VIEWS[ui.tab] ?? Today;
  const onStart = (e: TouchEvent): void => {
    const t = e.touches[0];
    if (t) touch.current = { x: t.clientX, y: t.clientY, t: Date.now() };
  };
  const onEnd = (e: TouchEvent): void => {
    // Only the day strip takes a swipe (a week at a time), so nothing else on the page, such as the exercise chips,
    // fights it.
    if (ui.sheet || !showDays()) return;
    const on = (e.target as Element).closest('.daynav');
    if (!on) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - touch.current.x,
      dy = t.clientY - touch.current.y;
    if (Date.now() - touch.current.t < 600 && Math.abs(dx) > 70 && Math.abs(dy) < 40)
      setUi({ date: addD(ui.date, dx < 0 ? 7 : -7), gymStep: 0 });
  };
  const viewKey = `${ui.tab}|${ui.morePage ?? ''}|${ui.progressView}|${showDays() ? ui.date : ''}|${ui.gymStep}`;
  return (
    <>
      <header id="top">
        <TopBar />
      </header>
      <main id="app" className={`enter v-${ui.tab}`} key={viewKey} onTouchStart={onStart} onTouchEnd={onEnd}>
        {ui.tab === 'more' || ui.tab === 'today' ? null : <h1 className="sr">{TITLES[ui.tab]}</h1>}
        <View />
      </main>
      <RestTimer />
      <Tabs />
      <Sheet />
      <Toast />
    </>
  );
}

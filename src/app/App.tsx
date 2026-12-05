import { useEffect, useRef, useSyncExternalStore, type ReactNode, type TouchEvent } from 'react';
import { addD } from '../shared/model/dates.ts';
import { hasPlan } from './lib/docs.ts';
import { getVersion, subscribe } from './lib/events.ts';
import { booted } from './lib/sync.ts';
import { setUi, ui } from './lib/ui.ts';
import { applyAccent } from './lib/theme.ts';
import { TopBar, showDays } from './components/TopBar.tsx';
import { Tabs } from './components/Tabs.tsx';
import { Sheet } from './components/sheets/index.tsx';
import { RestTimer, Toast } from './components/Overlays.tsx';
import { Logo } from './components/Logo.tsx';
import { Today } from './views/Today.tsx';
import { Gym } from './views/Gym.tsx';
import { Food } from './views/Food.tsx';
import { Progress } from './views/Progress.tsx';
import { More } from './views/more/index.tsx';
import { Onboarding } from './views/onboarding/index.tsx';

const VIEWS = { today: Today, gym: Gym, food: Food, progress: Progress, more: More } as const;
const TITLES = { today: 'Today', gym: 'Gym', food: 'Food', progress: 'Progress', more: 'More' } as const;

export function App(): ReactNode {
  useSyncExternalStore(subscribe, getVersion);
  applyAccent();
  const touch = useRef({ x: 0, y: 0, t: 0 });
  const title = !booted ? 'Loading' : !hasPlan() ? 'Set up' : (TITLES[ui.tab] ?? 'Today');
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
    if (ui.sheet || !showDays()) return;
    if ((e.target as Element).closest('.wcs,.scroll,.exnav,.restdock,input,select,textarea,.chart,#tabs,#rest')) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - touch.current.x,
      dy = t.clientY - touch.current.y;
    if (Date.now() - touch.current.t < 600 && Math.abs(dx) > 70 && Math.abs(dy) < 40)
      setUi({ date: addD(ui.date, dx < 0 ? 1 : -1), gymStep: 0 });
  };
  const viewKey = `${ui.tab}|${ui.morePage ?? ''}|${ui.progressView}|${showDays() ? ui.date : ''}|${ui.gymStep}`;
  return (
    <>
      <header id="top">
        <TopBar />
      </header>
      <main id="app" className={`enter v-${ui.tab}`} key={viewKey} onTouchStart={onStart} onTouchEnd={onEnd}>
        {ui.tab === 'more' ? null : <h1 className="sr">{TITLES[ui.tab]}</h1>}
        <View />
      </main>
      <RestTimer />
      <Tabs />
      <Sheet />
      <Toast />
    </>
  );
}

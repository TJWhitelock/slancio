import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { emit } from './lib/events.ts';
import { bootTimeout, loadPhoneCopy, pull, pushAll } from './lib/sync.ts';
import { setUi, type Tab } from './lib/ui.ts';
import { applyLook } from './lib/theme.ts';
import './styles.css';

const TABS: readonly Tab[] = ['today', 'study', 'gym', 'food', 'progress', 'more'];
function fromHash(): void {
  const h = location.hash.replace('#', '');
  if (h === 'body') setUi({ tab: 'progress', progressView: 'body' });
  // Home and Today are one screen now; old links to Home open Today.
  else if (h === 'home') {
    setUi({ tab: 'today' });
    try {
      history.replaceState(null, '', '#today');
    } catch {
      /* ignore */
    }
  } else if ((TABS as readonly string[]).includes(h)) setUi({ tab: h as Tab });
}

if (window.top !== window.self) {
  document.body.textContent = 'This page cannot be shown inside another site.';
} else {
  loadPhoneCopy();
  fromHash();
  const root = document.getElementById('root');
  if (root)
    createRoot(root).render(
      <StrictMode>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </StrictMode>,
    );
  void pull();
  // Keeps reminders coming if the browser has renewed this phone's subscription or the phone has changed time zone.
  setTimeout(() => void import('./lib/notify.ts').then((m) => m.refreshReminders()), 5000);
  // With a signal, "Loading" stays until the server answers (sync.ts gives up after ANSWER_MS).
  if (navigator.onLine === false) bootTimeout();
  window.addEventListener('hashchange', fromHash);
  window.addEventListener('online', () => void pull());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void pushAll(true);
    else void pull();
  });
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', () => {
    applyLook();
    emit();
  });
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      /* the app still works without it */
    });
  }
}

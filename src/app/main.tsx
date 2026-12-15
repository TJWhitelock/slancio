import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { emit } from './lib/events.ts';
import { bootTimeout, loadPhoneCopy, pull, pushAll } from './lib/sync.ts';
import { followHash, hashOf, onPop, startHistory, ui } from './lib/ui.ts';
import { applyLook } from './lib/theme.ts';
import { startSharing } from './lib/sharecard.ts';
import { watchKeyboard } from './lib/keyboard.ts';
import './styles.css';
import './festive/festive.css';

if (window.top !== window.self) {
  document.body.textContent = 'This page cannot be shown inside another site.';
} else {
  loadPhoneCopy();
  startHistory();
  // Sheets above the on-screen keyboard (iPhone Safari and Android Chrome lay it over the page).
  watchKeyboard();
  const root = document.getElementById('root');
  if (root)
    createRoot(root).render(
      <StrictMode>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </StrictMode>,
    );
  // Social, stage 2: your weekly card is sent when it changes (only once "What I share" has been saved).
  startSharing();
  void pull();
  // Keeps reminders coming if the browser has renewed this phone's subscription or the phone has changed time zone.
  setTimeout(() => void import('./lib/notify.ts').then((m) => m.refreshReminders()), 5000);
  // With a signal, "Loading" stays until the server answers (sync.ts gives up after ANSWER_MS).
  if (navigator.onLine === false) bootTimeout();
  window.addEventListener('popstate', onPop);
  // A link or a typed address that changes only the hash: popstate has usually handled it already.
  window.addEventListener('hashchange', () => {
    if (location.hash !== hashOf(ui)) {
      followHash();
      emit();
    }
  });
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

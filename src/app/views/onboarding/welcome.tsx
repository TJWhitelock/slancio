// The first screen: import a profile file, or start answering questions.
import { useRef, useState, type ReactNode } from 'react';
import { account, shownAccount, sync } from '../../lib/sync.ts';
import { go, toast } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { Logo } from '../../components/Logo.tsx';
import { FilePick, RowLink } from '../../components/ui.tsx';
import { MiniRing } from '../../components/Rings.tsx';
import { KeptCard } from '../../components/KeptCard.tsx';

/** The three things a new person gets, each with a small picture. */
const PREVIEW: { t: string; d: string; icon: ReactNode }[] = [
  { t: 'Your day at a glance', d: 'One ring for everything you planned', icon: <MiniRing f={0.7} /> },
  {
    t: 'Everything in order',
    d: 'Gym, meals and study on one plan',
    icon: (
      <svg viewBox="0 0 26 26" aria-hidden="true">
        <path d="M5 7h16M5 13h11M5 19h14" />
      </svg>
    ),
  },
  {
    t: 'See what is changing',
    d: 'Weight trend, lifts and study hours',
    icon: (
      <svg viewBox="0 0 26 26" aria-hidden="true">
        <path d="M4 19l6-6 4 4 8-9" />
      </svg>
    ),
  },
];

export function Welcome({ onStart }: { onStart: () => void }): ReactNode {
  const [importing, setImporting] = useState(false),
    [priv, setPriv] = useState(false);
  return importing ? (
    <ImportBox onBack={() => setImporting(false)} />
  ) : (
    <section className="card welcome">
      <Logo size={64} />
      <h1 tabIndex={-1}>Welcome to Slancio</h1>
      <p className="m0">Your training, food and study in one daily plan.</p>
      {/* After deleting everything, set-up is where the app lands: the old data can be restored from here. */}
      <KeptCard at="welcome" />
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="preview3" role="list">
        {PREVIEW.map((x) => (
          <li key={x.t}>
            <span className="ic">{x.icon}</span>
            <span className="lbl">
              <b>{x.t}</b>
              <small>{x.d}</small>
            </span>
          </li>
        ))}
      </ul>
      {sync === 'offline' ? (
        <small>
          You are offline. You can still set up now and it will save to your account when you are back online.
        </small>
      ) : null}
      <button type="button" className="btn" onClick={onStart}>
        Build my plan
      </button>
      <small className="center">Two quick questions. Each area is set up when you first open it.</small>
      <button type="button" className="btn text sm self-center" onClick={() => setImporting(true)}>
        Import a profile file
      </button>
      <RowLink expanded={priv} onClick={() => setPriv(!priv)}>
        How your data is handled
      </RowLink>
      {priv ? (
        <small>
          Your plan is stored with Cloudflare until you delete it, and this phone keeps a copy so it works offline. You
          can download or delete everything at any time, under Backup and export.
        </small>
      ) : null}
      <small className="center">
        Other people who use Slancio can't see your plan. The person who runs it has admin access to the database for
        support. No adverts or trackers.
      </small>
      {account ? <small className="center">Signed in as {shownAccount()}</small> : null}
    </section>
  );
}

/** After an import: Today from its top, with the focus on its title (Today is already the screen on record behind
    set-up, so nothing else resets the scroll). */
function start(): void {
  window.scrollTo(0, 0);
  go('today');
  requestAnimationFrame(() => document.querySelector<HTMLElement>('#app h1')?.focus({ preventScroll: true }));
}

function ImportBox({ onBack }: { onBack: () => void }): ReactNode {
  const [txt, setTxt] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const run = (): void => {
    const f = file.current?.files?.[0];
    if (f) {
      if (f.size > A.MAX_FILE) {
        toast('That file is too large');
        return;
      }
      f.text().then(
        (t) => {
          if (A.restoreFrom(t)) start();
        },
        () => toast('Could not read that file'),
      );
    } else if (txt.trim()) {
      if (A.restoreFrom(txt)) start();
    } else toast('Choose your profile file or paste its text');
  };
  return (
    <section className="card">
      <h1 className="h2">Import a profile</h1>
      <small>
        Choose the profile file you were sent. It sets up your schedule, workouts, meals and targets. You only do this
        once, and it saves to your account.
      </small>
      <FilePick inputRef={file} accept=".json,application/json,text/plain" label="Profile file" />
      <textarea
        rows={3}
        placeholder="Or paste the profile text here"
        value={txt}
        onChange={(e) => setTxt(e.target.value)}
        aria-label="Profile text"
      />
      <button type="button" className="btn" onClick={run}>
        Import and start
      </button>
      <button type="button" className="btn tonal" onClick={onBack}>
        Back
      </button>
    </section>
  );
}

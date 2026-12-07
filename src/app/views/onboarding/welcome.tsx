// The first screen: import a profile file, or start answering questions.
import { useRef, useState, type ReactNode } from 'react';
import { account, sync } from '../../lib/sync.ts';
import { go, toast } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { Logo } from '../../components/Logo.tsx';
import { FilePick } from '../../components/ui.tsx';

export function Welcome({ onStart }: { onStart: () => void }): ReactNode {
  const [importing, setImporting] = useState(false),
    [priv, setPriv] = useState(false);
  return importing ? (
    <ImportBox onBack={() => setImporting(false)} />
  ) : (
    <>
      <section className="card welcome">
        <Logo size={64} />
        <h1>Welcome to Slancio</h1>
        <p className="m0">
          Your daily plan for training, food and study, all in one place. Let's get your account set up.
        </p>
        <small>
          What you enter is saved to your own account. Other people who use Slancio cannot see it, though the person who
          runs this Slancio can view its database.{' '}
          <button type="button" className="link" onClick={() => setPriv(!priv)} aria-expanded={priv}>
            {priv ? 'Hide details' : 'How your data is handled'}
          </button>
        </small>
        {priv ? (
          <small>
            It is kept at Cloudflare until you delete it, and this phone keeps a copy. There are no adverts or trackers.
            You can download or delete everything at any time in Settings, then Backup and restore.
          </small>
        ) : null}
        {account ? <small>Signed in as {account}</small> : null}
        {sync === 'offline' ? (
          <small>
            You are offline. You can still set up now and it will save to your account when you are back online.
          </small>
        ) : null}
      </section>
      <button type="button" className="opt" onClick={() => setImporting(true)}>
        <span className="lbl">
          <b>Import a profile</b>
          <small>If you were sent a profile file, load it here.</small>
        </span>
      </button>
      <button type="button" className="opt" onClick={onStart}>
        <span className="lbl">
          <b>Set up my plan</b>
          <small>Answer a few questions. It takes about two minutes.</small>
        </span>
      </button>
    </>
  );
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
          if (A.restoreFrom(t)) go('today');
        },
        () => toast('Could not read that file'),
      );
    } else if (txt.trim()) {
      if (A.restoreFrom(txt)) go('today');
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
      <button type="button" className="btn ghost" onClick={onBack}>
        Back
      </button>
    </section>
  );
}

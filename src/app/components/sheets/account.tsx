// Sheets for the account and its data: restore, backup, sign out, delete everything, reset the plan.
import { useRef, useState, type ReactNode } from 'react';
import * as A from '../../lib/actions.ts';
import { resetPlan } from '../../lib/docs.ts';
import { pendingCount } from '../../lib/journal.ts';
import { deleteAccountData, signOut } from '../../lib/sync.ts';
import { closeSheet, fail, toast } from '../../lib/ui.ts';
import { FilePick, Input } from '../ui.tsx';
import { Cancel } from './parts.tsx';

export function RestoreSheet(): ReactNode {
  const [txt, setTxt] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const go = (): void => {
    const f = file.current?.files?.[0];
    if (f) {
      if (f.size > A.MAX_FILE) {
        toast('That file is too large');
        return;
      }
      f.text().then(A.restoreFrom, () => toast('Could not read that file'));
    } else if (txt.trim()) A.restoreFrom(txt);
    else toast('Choose a file or paste the text');
  };
  return (
    <>
      <h2>Restore a backup</h2>
      <small>
        Choose your setup file or a backup file, or paste its text. A setup file changes only your plan. A backup
        replaces everything, on every device you use.
      </small>
      <FilePick inputRef={file} accept=".json,application/json,text/plain" label="Setup or backup file" />
      <textarea
        rows={4}
        placeholder="Or paste backup text here"
        value={txt}
        onChange={(e) => setTxt(e.target.value)}
        aria-label="Backup text"
      />
      <button type="button" className="btn" onClick={go}>
        Restore
      </button>
      <Cancel />
    </>
  );
}

export function BackupSheet({ text }: { text: string }): ReactNode {
  const ta = useRef<HTMLTextAreaElement>(null);
  const copy = (): void => {
    const manual = (): void => {
      ta.current?.select();
      toast('Press and hold to copy');
    };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast('Copied'), manual);
    else manual();
  };
  return (
    <>
      <h2>Your backup</h2>
      <small>Copy this text and keep it somewhere safe, such as a note or an email to yourself.</small>
      <textarea ref={ta} rows={6} readOnly value={text} aria-label="Backup text" />
      <div className="btns fill">
        <button type="button" className="btn" onClick={copy}>
          Copy
        </button>
      </div>
      <Cancel l="Close" />
    </>
  );
}

export function SignOutSheet(): ReactNode {
  return (
    <>
      <h2>Sign out?</h2>
      <small>
        {pendingCount() ? (
          <>
            <b>Some changes have not reached your account yet.</b> Connect to the internet first, or they will be lost.{' '}
          </>
        ) : null}
        This phone's copy is removed. Your account keeps everything.
      </small>
      <button type="button" className="btn" onClick={() => void signOut()}>
        Sign out
      </button>
      <Cancel />
    </>
  );
}

export function DeleteAllSheet(): ReactNode {
  const [word, setWord] = useState(''),
    [busy, setBusy] = useState(false);
  const ok = word.trim().toUpperCase() === 'DELETE';
  const go = async (): Promise<void> => {
    if (!ok || busy) return;
    setBusy(true);
    if (!(await deleteAccountData())) {
      setBusy(false);
      fail('Could not reach your account. Check your connection and try again.');
    }
  };
  return (
    <>
      <h2>Delete all my data?</h2>
      <small>
        This permanently removes your plan, every logged day, your weight, measurements and blood results from your
        account, then signs you out. It can't be undone. If you want a copy, save a backup file first.
      </small>
      <Input label="Type DELETE to confirm" value={word} onChange={setWord} max={10} />
      <button type="button" className="btn danger" disabled={!ok || busy} onClick={() => void go()}>
        {busy ? 'Deleting…' : 'Delete everything'}
      </button>
      <Cancel />
    </>
  );
}

export function ResetPlanSheet(): ReactNode {
  return (
    <>
      <h2>Reset the plan settings?</h2>
      <small>
        Everything goes back to the blank starter plan. Your history stays. Restore your setup file afterwards to get
        your own plan back.
      </small>
      <button
        type="button"
        className="btn"
        onClick={() => {
          resetPlan();
          closeSheet();
          toast('Plan settings reset');
        }}
      >
        Reset
      </button>
      <Cancel />
    </>
  );
}

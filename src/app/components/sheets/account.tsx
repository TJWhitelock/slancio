// Sheets for the account and its data: restore, backup, sign out, delete everything (kept 7 days, or for good), restore
// or erase what was kept, reset the plan.
import { useRef, useState, type ReactNode } from 'react';
import { today } from '../../../shared/model/dates.ts';
import * as A from '../../lib/actions.ts';
import { pendingCount } from '../../lib/journal.ts';
import { deleteAccountData, eraseKept, kept, restoreKept, signOut } from '../../lib/sync.ts';
import { closeSheet, fail, toast } from '../../lib/ui.ts';
import { anythingSince, keptDate } from '../KeptCard.tsx';
import { FilePick, Input } from '../ui.tsx';
import { SheetPage, Step } from './frame.tsx';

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
    <SheetPage title="Restore a backup" save={{ l: 'Restore', on: go }}>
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
    </SheetPage>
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
    <SheetPage title="Your backup" done>
      <small>Copy this text and keep it somewhere safe, such as a note or an email to yourself.</small>
      <textarea ref={ta} rows={6} readOnly value={text} aria-label="Backup text" />
      <button type="button" className="btn" onClick={copy}>
        Copy
      </button>
    </SheetPage>
  );
}

export function SignOutSheet(): ReactNode {
  return (
    <SheetPage title="Sign out">
      <small>
        {pendingCount() ? (
          <>
            <b>Some changes have not reached your account yet.</b> Connect to the internet first, or they will be lost.{' '}
          </>
        ) : null}
        This phone's copy is removed. Your account keeps everything.
      </small>
      <button type="button" className="btn text bad" onClick={() => void signOut()}>
        Sign out
      </button>
    </SheetPage>
  );
}

/** Runs a change to the whole account, showing "busy" on its button until it answers, and the problem beside the form
 *  if it can't be made. A change that works reloads the page (or closes the sheet). */
function useWhole(): [boolean, (go: () => Promise<true | string>) => Promise<void>] {
  const [busy, setBusy] = useState(false);
  const run = async (go: () => Promise<true | string>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    const r = await go();
    if (r !== true) {
      setBusy(false);
      fail(r);
    }
  };
  return [busy, run];
}

/** "Delete for good now": irreversible, so it is confirmed by typing DELETE. */
function ForeverConfirm({ what, go }: { what: ReactNode; go: () => Promise<true | string> }): ReactNode {
  const [word, setWord] = useState(''),
    [busy, run] = useWhole();
  const ok = word.trim().toUpperCase() === 'DELETE';
  return (
    <>
      <small>
        <b>This can't be undone.</b> {what}
      </small>
      <Input label="Type DELETE to confirm" value={word} onChange={setWord} max={10} />
      <button type="button" className="btn text bad" disabled={!ok || busy} onClick={() => void run(go)}>
        {busy ? 'Deleting…' : 'Delete for good'}
      </button>
    </>
  );
}

const saveBackup = (): void => void A.saveFile(`slancio-backup-${today()}.json`, A.backupText());

export function DeleteAllSheet(): ReactNode {
  const [busy, run] = useWhole(),
    [forever, setForever] = useState(false);
  // Deleting again after setting up anew: the newer data is kept, and the older kept copy goes (worker api.ts).
  const older = kept && anythingSince() ? kept : null;
  return (
    <SheetPage title="Delete all data">
      <p className="m0">
        <b>Delete all your data?</b>
      </p>
      <small>
        You'll go back to set-up and start again. You can undo this for 7 days; after that it's gone for good.
      </small>
      {older ? (
        <small>
          The older data you could restore until {keptDate(older.until)} is erased for good, and this is kept in its
          place.
        </small>
      ) : null}
      <button type="button" className="btn tonal" onClick={saveBackup}>
        Download a backup first
      </button>
      <button
        type="button"
        className="btn text bad"
        disabled={busy}
        onClick={() => void run(() => deleteAccountData())}
      >
        {busy ? 'Deleting…' : 'Delete all data'}
      </button>
      <button type="button" className="btn text bad" disabled={busy} onClick={() => setForever(true)}>
        Delete for good now
      </button>
      <Step open={forever} title="Delete for good now" onBack={() => setForever(false)}>
        <ForeverConfirm
          what={
            <>
              Everything is erased now{kept ? ', with the older data you could restore' : ''}, and you go back to
              set-up. Nothing is kept to restore.
            </>
          }
          go={() => deleteAccountData(true)}
        />
      </Step>
    </SheetPage>
  );
}

/** Restore, from the card: puts the kept data back. Says first if it replaces anything set up since. */
export function RestoreKeptSheet(): ReactNode {
  const [busy, run] = useWhole();
  if (!kept)
    return (
      <SheetPage title="Restore your old data" done>
        <small>Your old data is no longer kept, so it can't be restored.</small>
      </SheetPage>
    );
  return (
    <SheetPage title="Restore your old data">
      <small>Your data comes back as it was when you deleted it, on every device you use.</small>
      <small>Notifications don't come back: switch them on again in Settings › Notification settings.</small>
      {anythingSince() ? (
        <small>
          <b>What you've set up since will be replaced.</b> It's kept for 7 days, so you can undo this the same way.
        </small>
      ) : null}
      <button type="button" className="btn" disabled={busy} onClick={() => void run(restoreKept)}>
        {busy ? 'Restoring…' : 'Restore'}
      </button>
    </SheetPage>
  );
}

/** "Delete for good now", from the card: erases the kept data. What there is now stays. */
export function EraseKeptSheet(): ReactNode {
  return (
    <SheetPage title="Delete old data for good">
      <ForeverConfirm
        what={
          kept
            ? `Your old data, kept until ${keptDate(kept.until)}, is erased now and can't be restored. What you have now stays.`
            : 'Your old data is erased now and can’t be restored. What you have now stays.'
        }
        go={async () => {
          const r = await eraseKept();
          if (r === true) {
            closeSheet();
            toast('Your old data has been deleted for good');
          }
          return r;
        }}
      />
    </SheetPage>
  );
}

export function ResetPlanSheet(): ReactNode {
  return (
    <SheetPage title="Reset plan">
      <small>
        Everything goes back to the blank starter plan. Your history stays. Restore your setup file afterwards to get
        your own plan back.
      </small>
      <button type="button" className="btn text bad" onClick={A.resetPlan}>
        Reset
      </button>
    </SheetPage>
  );
}

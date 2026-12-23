// Sheets for the account and its data: sign out, delete everything (at once, for good), reset the plan.
import { useState, type ReactNode } from 'react';
import * as A from '../../lib/actions.ts';
import { pendingCount } from '../../lib/journal.ts';
import { deleteAccountData, signOut } from '../../lib/sync.ts';
import { fail } from '../../lib/ui.ts';
import { SheetPage } from './frame.tsx';

export function SignOutSheet(): ReactNode {
  const [busy, run] = useWhole();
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
      <button type="button" className="btn text bad" disabled={busy} onClick={() => void run(signOut)}>
        {busy ? 'Signing out…' : 'Sign out'}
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

export function DeleteAllSheet(): ReactNode {
  const [busy, run] = useWhole();
  return (
    <SheetPage title="Delete all data">
      <p className="m0">
        <b>Delete all your data?</b>
      </p>
      <small>You'll go back to set-up and start again. This can't be undone.</small>
      <button
        type="button"
        className="btn text bad"
        disabled={busy}
        onClick={() => void run(() => deleteAccountData())}
      >
        {busy ? 'Deleting…' : 'Delete all data'}
      </button>
    </SheetPage>
  );
}

export function ResetPlanSheet(): ReactNode {
  return (
    <SheetPage title="Reset plan">
      <small>Everything goes back to the blank starter plan. Your history stays.</small>
      <button type="button" className="btn text bad" onClick={A.resetPlan}>
        Reset
      </button>
    </SheetPage>
  );
}

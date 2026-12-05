import type { ReactNode } from 'react';
import { pendingCount } from '../lib/journal.ts';
import { sync } from '../lib/sync.ts';

export function SyncBar(): ReactNode {
  if (sync === 'signin') {
    return (
      <div className="note warn" role="status">
        <p>
          <b>Your sign-in has expired.</b> Nothing is lost. Sign in again to keep saving to your account.
        </p>
        <div className="btns">
          <button type="button" className="btn sm" onClick={() => location.reload()}>
            Sign in again
          </button>
        </div>
      </div>
    );
  }
  if (sync === 'error' && pendingCount()) {
    return (
      <div className="note" role="status">
        <p>
          <b>Not saving to your account right now.</b> Your changes are kept on this phone, and Slancio keeps trying.
        </p>
      </div>
    );
  }
  if (sync === 'offline' && pendingCount()) {
    return (
      <div className="note" role="status">
        <p>
          <b>Offline.</b> Your changes are saved on this phone and will go to your account when you are back online.
        </p>
      </div>
    );
  }
  return null;
}

export function SyncNote(): ReactNode {
  const p = pendingCount();
  if (sync === 'ok') {
    return p ? (
      <p className="m0 fs9" id="syncnote">
        <span className="pill w">Saving…</span> Your latest changes are on their way to your account.
      </p>
    ) : (
      <p className="m0 fs9" id="syncnote">
        <span className="pill">Saved to your account</span> Your entries are stored in your account and load on any
        device you sign in on. This phone also keeps a copy for when you have no signal.
      </p>
    );
  }
  if (sync === 'signin')
    return (
      <p className="m0 fs9" id="syncnote">
        <span className="pill w">Signed out</span> Your sign-in has expired. Changes are kept on this phone and save to
        your account once you sign in again.
      </p>
    );
  if (sync === 'error')
    return (
      <p className="m0 fs9" id="syncnote">
        <span className="pill w">Not saving</span> Your account is not accepting changes right now. They are kept on
        this phone and Slancio keeps trying.
      </p>
    );
  if (sync === 'offline')
    return (
      <p className="m0 fs9" id="syncnote">
        <span className="pill w">Offline</span> No connection right now. Changes are kept on this phone and save
        automatically when you are back online.
      </p>
    );
  return (
    <p className="m0 fs9" id="syncnote">
      <span className="pill n">Connecting…</span> Loading your account.
    </p>
  );
}

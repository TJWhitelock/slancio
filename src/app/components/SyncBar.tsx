import type { ReactNode } from 'react';
import { pendingCount } from '../lib/journal.ts';
import { sync } from '../lib/sync.ts';

export function SyncBar(): ReactNode {
  if (sync === 'signin') {
    return (
      <div className="callout warn" role="status">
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
      <div className="callout" role="status">
        <p>
          <b>Not saving to your account right now.</b> Your changes are kept on this phone, and Slancio keeps trying.
        </p>
      </div>
    );
  }
  if (sync === 'offline' && pendingCount()) {
    return (
      <div className="callout" role="status">
        <p>
          <b>Offline.</b> Your changes are saved on this phone and will go to your account when you are back online.
        </p>
      </div>
    );
  }
  return null;
}

/** Where saving to the account stands: one table for the badge (short) and the note under it on Backup and export. */
function status(): { badge: string; line: string; tone: '' | 'warn' | 'accent'; note: string } {
  const p = pendingCount();
  if (sync === 'ok')
    return p
      ? {
          badge: 'Saving…',
          line: 'Saving…',
          tone: 'warn',
          note: 'Your latest changes are on their way to your account.',
        }
      : {
          badge: 'Saved to your account',
          line: 'Saved to your account',
          tone: '',
          note: 'Your entries are stored in your account and load on any device you sign in on. This phone also keeps a copy for when you have no signal.',
        };
  if (sync === 'signin')
    return {
      badge: 'Signed out',
      line: 'Signed out',
      tone: 'warn',
      note: 'Your sign-in has expired. Changes are kept on this phone and save to your account once you sign in again.',
    };
  if (sync === 'error')
    return {
      badge: 'Not saving',
      line: 'Not saving right now',
      tone: 'warn',
      note: 'Your account is not accepting changes right now. They are kept on this phone and Slancio keeps trying.',
    };
  if (sync === 'offline')
    return {
      badge: 'Offline',
      line: 'Offline, kept on this phone',
      tone: 'warn',
      note: 'No connection right now. Changes are kept on this phone and save automatically when you are back online.',
    };
  return { badge: 'Connecting…', line: 'Connecting…', tone: 'accent', note: 'Loading your account.' };
}

/** Backup and export's account note: the badge and a sentence about where your entries are kept. */
export function SyncNote(): ReactNode {
  const st = status();
  return (
    <p className="m0 fs9" id="syncnote">
      <span className={`badge${st.tone ? ` ${st.tone}` : ''}`}>{st.badge}</span> {st.note}
    </p>
  );
}

/** The account card's one line: whether what you log has reached your account. The dot is green only when it has. */
export function SyncLine(): ReactNode {
  const st = status();
  // The hub's line has no "connecting" accent: anything but saved is a warning.
  return <span className={`badge${st.tone ? ' warn' : ''}`}>{st.line}</span>;
}

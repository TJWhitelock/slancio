// Account sync: the server keeps each person's documents; this phone keeps a copy for when there is no signal.
//
//   pull()     loads the account's copy, merging it with anything changed here and not yet sent.
//   pushAll()  sends each changed document with the server version it was based on ("base").
//              If another device saved first, the server answers 409 with its copy, the two are merged
//              (day by day for months) and the merged copy is sent on the next pass.
//
// Nothing is sent until the server has said who is signed in, and every save names that account,
// so a change made for one person can never land in another person's account.
import { MAX_DOC_BYTES, isDocName, type DocName } from '../../shared/limits.ts';
import { mergeDoc } from '../../shared/model/merge.ts';
import { cleanDoc, cleanDocs } from '../../shared/model/validate.ts';
import { docNames, dropDoc, ensure, getDoc, loadLocal, putDoc, wipeLocal } from './docs.ts';
import { emit } from './events.ts';
import {
  changeCount,
  clearPending,
  dirtyDays,
  isPending,
  markPending,
  markSaved,
  onLocalChange,
  pendingCount,
  pendingNames,
  resetJournal,
  serverVersion,
  setServerVersion,
} from './journal.ts';
import { SEEN, WHO, lsClear, lsGet, lsPut } from './storage.ts';
import { toast } from './ui.ts';

/** connecting: first check not finished. offline: no network. error: the server answered with a problem. */
export type SyncState = 'connecting' | 'ok' | 'offline' | 'error' | 'signin';
export let sync: SyncState = 'connecting';
/** True once the first check with the server has finished (or failed because there is no signal). */
export let booted = false;
/** The email this phone's copy belongs to. */
export let account = lsGet(WHO) ?? '';
let confirmed = false; // the server has said who is signed in, during this visit
let pushT: ReturnType<typeof setTimeout> | undefined,
  pushing = false,
  backoff = 0;

/** If the server hasn't confirmed the sign-in for this long, the phone's copy is removed (unless it holds unsaved changes). */
export const STALE_MS = 14 * 86_400_000;

function setSync(v: SyncState): void {
  if (sync !== v) {
    sync = v;
    emit();
  }
}
/** Show the saved copy anyway if the server has not answered in time (for example, a weak signal). */
export function bootTimeout(): void {
  if (!booted) {
    booted = true;
    emit();
  }
}

/* ---------- this phone's copy ---------- */
/** Forgets this phone's copy and everything about the last person (storage, documents, sync bookkeeping). */
function forgetPhoneCopy(): void {
  wipeLocal();
  resetJournal();
  account = '';
}
/** Loads this phone's copy at start-up. A copy that hasn't been confirmed by the server for 14 days is removed,
 *  so a lost or shared phone doesn't keep showing it offline. Unsaved changes are never thrown away this way. */
export function loadPhoneCopy(): void {
  loadLocal();
  const seen = Number(lsGet(SEEN) ?? 0);
  if (seen && Date.now() - seen > STALE_MS && !pendingCount()) forgetPhoneCopy();
}

/** Put this phone's unsaved changes on top of a newer copy from the server. */
function mergeIn(n: DocName, theirs: { t: number; data: unknown }): 'days' | 'mine' {
  const mine = getDoc(n);
  setServerVersion(n, theirs.t);
  if (!mine) {
    putDoc(n, theirs);
    return 'days';
  }
  const m = mergeDoc(n, mine.data, cleanDoc(n, theirs).data, dirtyDays(n));
  putDoc(n, { t: Math.max(mine.t, theirs.t) + 1, data: m.data });
  return m.how;
}

/* ---------- talking to the server ---------- */
class AuthError extends Error {}
class WrongAccount extends Error {}
class NetworkError extends Error {}
async function api(method: 'GET' | 'PUT' | 'DELETE', path: string, payload?: string, keepalive = false) {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (method !== 'GET') headers['X-Slancio-Account'] = account;
  if (payload !== undefined) headers['Content-Type'] = 'application/json';
  const init: RequestInit = {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'manual',
    headers,
    keepalive,
  };
  if (payload !== undefined) init.body = payload;
  let r: Response;
  try {
    r = await fetch(path, init);
  } catch {
    throw new NetworkError('network'); // fetch only fails like this when the request never got an answer
  }
  if (r.type === 'opaqueredirect' || r.status === 401) {
    setSync('signin');
    throw new AuthError('auth');
  }
  const isJson = (r.headers.get('content-type') ?? '').startsWith('application/json');
  if (r.status === 403) {
    const j = isJson ? ((await r.json()) as { error?: unknown }) : null;
    if (j?.error === 'wrong account') throw new WrongAccount('wrong account');
    setSync('signin');
    throw new AuthError('auth');
  }
  if (!isJson) throw new Error(`not JSON (status ${r.status})`);
  return { status: r.status, json: (await r.json()) as unknown };
}
/** No answer means offline. Any other problem is logged (on this phone only) and shown as "not saving". */
function failed(e: unknown): void {
  if (e instanceof AuthError) return;
  if (e instanceof NetworkError) setSync('offline');
  else {
    console.error('Slancio sync problem', e);
    setSync('error');
  }
}

/** Loads the account's copy. */
export async function pull(): Promise<void> {
  try {
    const r = await api('GET', '/api/docs');
    const body = r.json as { docs?: unknown; user?: unknown } | null;
    if (r.status !== 200 || !body || typeof body.docs !== 'object' || body.docs === null)
      throw new Error(`unexpected answer (status ${r.status})`);
    const user = typeof body.user === 'string' ? body.user.slice(0, 254) : '';
    if (user && user !== account) {
      // A different person is signed in on this phone: drop the old copy before showing anything.
      if (account) forgetPhoneCopy();
      account = user;
      lsPut(WHO, user);
    }
    confirmed = true;
    lsPut(SEEN, String(Date.now()));
    const srv = cleanDocs(body.docs);
    let changed = false,
      merged = false;
    for (const n of Object.keys(srv)) {
      const theirs = isDocName(n) ? srv[n] : undefined;
      if (!isDocName(n) || !theirs) continue;
      if (isPending(n)) {
        // Changed here and not saved yet: if the server has moved on, combine the two now.
        if (serverVersion(n) !== theirs.t) {
          mergeIn(n, theirs);
          merged = changed = true;
        }
      } else if (serverVersion(n) !== theirs.t || !getDoc(n)) {
        putDoc(n, theirs);
        setServerVersion(n, theirs.t);
        changed = true;
      }
    }
    for (const n of docNames()) {
      const mine = getDoc(n);
      if (!mine || srv[n]) continue;
      if (serverVersion(n) !== undefined && !isPending(n)) {
        // It was on the server before and has gone (deleted from another device): don't bring it back.
        dropDoc(n);
        setServerVersion(n, undefined);
        changed = true;
      } else if (mine.t > 0) markPending(n); // made here and never sent
    }
    if (changed) ensure();
    if (merged) toast('Combined with changes from your other device');
    sync = 'ok';
    booted = true;
    emit();
    if (pendingCount()) void pushAll();
  } catch (e) {
    booted = true;
    failed(e);
    emit();
  }
}

/** Sends everything changed here. With keepalive, it still finishes if the page is being closed. */
export async function pushAll(keepalive = false): Promise<void> {
  // Nothing is sent until the server has confirmed who is signed in on this phone.
  if (pushing || !pendingCount() || !account || !confirmed) return;
  pushing = true;
  clearTimeout(pushT);
  try {
    for (const n of pendingNames()) {
      const doc = getDoc(n);
      if (!doc) {
        clearPending(n);
        continue;
      }
      const sentAt = changeCount(n);
      // "base" is the server version this change was made on top of; the server refuses it if that has moved on.
      const payload = JSON.stringify({ t: Math.min(doc.t, Date.now()), data: doc.data, base: serverVersion(n) ?? 0 });
      if (payload.length > MAX_DOC_BYTES) {
        clearPending(n);
        toast('That change was too large to save to your account');
        continue;
      }
      const r = await api('PUT', `/api/docs/${n}`, payload, keepalive);
      if (r.status === 200) {
        const t = (r.json as { t?: unknown } | null)?.t;
        if (typeof t === 'number') setServerVersion(n, t);
        markSaved(n, sentAt); // finished only if nothing else changed here while it was being sent
      } else if (r.status === 409) {
        const theirs = (r.json as { doc?: { t?: unknown; data?: unknown } | null } | null)?.doc;
        if (theirs && typeof theirs.t === 'number') {
          const how = mergeIn(n, { t: theirs.t, data: theirs.data });
          ensure();
          emit();
          toast(
            how === 'days'
              ? 'Combined with changes from your other device'
              : 'This was also changed on another device. The changes on this phone were kept.',
          );
          // Still pending: the combined copy is sent on the next pass.
        } else clearPending(n);
      } else if (r.status === 413 || r.status === 507) {
        clearPending(n);
        toast(
          r.status === 413
            ? 'That change was too large to save to your account'
            : 'Your account is full. Delete old data in More.',
        );
      } else throw new Error(`save refused (status ${r.status})`);
    }
    backoff = 0;
    sync = 'ok';
  } catch (e) {
    if (e instanceof WrongAccount) {
      pushing = false;
      confirmed = false;
      void pull();
      return;
    }
    if (!(e instanceof AuthError)) {
      failed(e);
      backoff = Math.min(backoff ? backoff * 2 : 5000, 300000);
      clearTimeout(pushT);
      pushT = setTimeout(() => void pushAll(), backoff);
    }
  }
  pushing = false;
  emit();
  if (pendingCount() && sync === 'ok') schedulePush(800);
}
function schedulePush(ms: number): void {
  clearTimeout(pushT);
  pushT = setTimeout(() => void pushAll(), ms);
}
// A change made here is sent a moment later, so a burst of taps becomes one save.
onLocalChange(() => schedulePush(1200));

/* ---------- deleting everything, and signing out ---------- */
/** Deletes every document for the signed-in person on the server, then signs out (which clears this phone). */
export async function deleteAccountData(): Promise<boolean> {
  if (!account || !confirmed) return false;
  try {
    if ((await api('DELETE', '/api/docs')).status !== 200) return false;
  } catch (e) {
    failed(e);
    return false;
  }
  resetJournal();
  await signOut();
  return true;
}
export async function signOut(): Promise<void> {
  lsClear();
  try {
    for (const k of await caches.keys()) await caches.delete(k);
  } catch {
    /* ignore */
  }
  location.assign('/cdn-cgi/access/logout');
}

// Account sync: the server keeps each person's documents; this phone keeps a copy for when there is no signal.
//
//   pull()     loads the account's copy, merging it with anything changed here and not yet sent.
//   pushAll()  sends each changed document with the server version it was based on ("base").
//              If another device saved first, the server answers 409 with its copy, the two are merged
//              (day by day for months; field by field for the plan, against the copy both started from:
//              base.ts, shared/model/planmerge.ts) and the merged copy is sent on the next pass.
//
// Nothing is sent until the server has said who is signed in, and every save names that account,
// so a change made for one person can never land in another person's account.
//
// Deleting erases the data on the server at once, and gives the account a new name: the same email with the case of
// some letters changed (worker gen.ts). A phone whose copy is from before a delete made elsewhere has its saves refused as "wrong account", loads again, sees the new name, drops its copy (unsaved changes
// included) and reloads, so it can never bring the deleted data back.
import { MAX_DOC_BYTES, isDocName, type DocName, utf8Bytes } from '../../shared/limits.ts';
import { stable } from '../../shared/model/history.ts';
import { mergeDoc, mergePlan, PLAN_PART, WHOLE } from '../../shared/model/merge.ts';
import { mergePlan3, mergeWords } from '../../shared/model/planmerge.ts';
import { today } from '../../shared/model/dates.ts';
import type { Cfg } from '../../shared/model/types.ts';
import { cleanDoc, cleanDocs } from '../../shared/model/validate.ts';
import { baseAt, keepBase, keepBaseJson } from './base.ts';
import { compactPlan, docNames, dropDoc, ensure, getDoc, loadLocal, putDoc, settlePlan, wipeLocal } from './docs.ts';
import { emit } from './events.ts';
import {
  changeCount,
  clearPending,
  dirtyDays,
  isPending,
  markPending,
  markSaved,
  markSynced,
  onLocalChange,
  pendingCount,
  pendingNames,
  resetJournal,
  serverVersion,
  setServerVersion,
} from './journal.ts';
import { SEEN, WHO, freezeStorage, lsClear, lsGet, lsPut } from './storage.ts';
import { toast } from './ui.ts';

/** A save the server would refuse as too large: counted in bytes, as the Worker counts it (security A-6). */
export const payloadTooLarge = (payload: string): boolean => utf8Bytes(payload) > MAX_DOC_BYTES;

/** connecting: first check not finished. offline: no network. error: the server answered with a problem. */
export type SyncState = 'connecting' | 'ok' | 'offline' | 'error' | 'signin';
export let sync: SyncState = 'connecting';
/** True once the first check with the server has finished (or failed because there is no signal). */
export let booted = false;
/** The account name this phone's copy belongs to: the email, its case changed by each delete (above). */
export let account = lsGet(WHO) ?? '';
/** The account's email, to show. */
export const shownAccount = (): string => account.toLowerCase();
/** The server has said who is signed in, during this visit. Set-up is only offered once it has. */
export let confirmed = false;
/** Tests: as if another person signed in on this phone (its copy goes, and everything that listens forgets). */
export function _forgetPhoneCopyForTest(): void {
  forgetPhoneCopy();
}
/** For unit tests: as if the server had (or hadn't) confirmed the account in this visit. */
export function _setConfirmedForTest(v: boolean): void {
  confirmed = v;
}
let pushT: ReturnType<typeof setTimeout> | undefined,
  pushing = false,
  backoff = 0,
  /** Saves refused in a row because another device saved first (409): from the third, the next try waits longer. */
  conflicts = 0,
  /** A save was refused because another device saved first (409), and was combined here, still to send. */
  clashed = false;
/** The save under way (while `pushing`), so a change to the whole account can wait for it to land. */
let saving: Promise<void> = Promise.resolve();

/** Settings and the body log (and a month changed as a whole) are kept whole: when both devices changed one, this
 *  phone's copy wins, and the person is told the other device's changes were replaced rather than combined. */
const keptMine = (n: DocName): string =>
  `${n === 'cfg' ? 'Your plan' : n === 'body' ? 'Your body log' : 'This month'} was also changed on another device. This phone's version was kept and replaced the other one.`;
/** What one merge says: this phone's copy kept whole, the plan's words, or that it was combined. */
const saying = (n: DocName, r: MergedIn): string => (r.how === 'mine' ? keptMine(n) : (r.words ?? mergeWords([])));
/** Several documents' messages as one toast: "Combined…" said once, and only when nothing more is said, since what
 *  names something kept or lost says the plans were combined too. */
function oneToast(said: readonly string[]): string {
  const plain = mergeWords([]),
    rest = [...new Set(said.filter((m) => m !== plain))];
  return rest.length ? rest.join(' ') : plain;
}
/** If the server hasn't confirmed the sign-in for this long, the phone's copy is removed (unless it holds unsaved changes). */
export const STALE_MS = 14 * 86_400_000;
/** How long start-up waits for the server before using the phone's copy. Until then it shows "Loading", never
 *  the copy, because the copy may belong to whoever used the phone last. */
export const ANSWER_MS = 10_000;
/** Once the server has started answering, how long reading the rest of the answer may take. */
const READ_MS = 30_000;

function setSync(v: SyncState): void {
  if (sync !== v) {
    sync = v;
    emit();
  }
}
/** Show the phone's copy straight away, because the phone already knows it has no signal. */
export function bootTimeout(): void {
  if (!booted) {
    booted = true;
    emit();
  }
}

/* ---------- this phone's copy ---------- */
/** What else forgets the last person when the account changes (Friends' lists, social.ts: held only in memory). */
const onAccountChange: (() => void)[] = [];
export function whenAccountChanges(forget: () => void): void {
  onAccountChange.push(forget);
}
/** What runs each time the account's copy has loaded (sharecard.ts: your weekly card is sent if it has changed). */
const onLoaded: (() => void)[] = [];
export function whenLoaded(then: () => void): void {
  onLoaded.push(then);
}
/** Forgets this phone's copy and everything about the last person (storage, documents, sync bookkeeping). */
function forgetPhoneCopy(): void {
  wipeLocal();
  resetJournal();
  conflicts = 0;
  account = '';
  for (const forget of onAccountChange) forget();
}
/** Reloads the page, so nothing on screen or waiting to be undone still holds the copy that has gone. It opens at the
 *  start (set-up, or Today), not on the page that was showing (Settings, where deleting is). */
function reloadApp(): void {
  try {
    history.replaceState(null, '', location.pathname);
  } catch {
    /* no history (tests) */
  }
  try {
    location.reload();
  } catch {
    /* not in a browser (tests) */
  }
}
/** After this phone deleted everything: its copy goes, it takes the account's new name, and reloads into the
 *  account as it now is (set-up after a delete). */
function startAfresh(user: unknown): void {
  forgetPhoneCopy();
  if (typeof user === 'string' && user) {
    account = user.slice(0, 254);
    lsPut(WHO, account);
    lsPut(SEEN, String(Date.now()));
  }
  reloadApp();
}
/** Loads this phone's copy at start-up. A copy that hasn't been confirmed by the server for 14 days is removed,
 *  so a lost or shared phone doesn't keep showing it offline. Unsaved changes are never thrown away this way. */
export function loadPhoneCopy(): void {
  loadLocal();
  // A copy with no recorded owner can't be shown or sent safely: nobody knows whose it is.
  if (!account && docNames().some((n) => (getDoc(n)?.t ?? 0) > 0)) {
    forgetPhoneCopy();
    return;
  }
  const seen = Number(lsGet(SEEN) ?? 0);
  if (seen && Date.now() - seen > STALE_MS && !pendingCount()) forgetPhoneCopy();
}

/** What merging did: combined (`days`), or this phone's copy kept whole (`mine`); for the plan combined field by field,
 *  what to tell the person (`words`). */
interface MergedIn {
  how: 'days' | 'mine';
  words?: string;
}
/** Set-up audit C18: the account's copy brought nothing this phone didn't already have (its own save, sent just before a
 *  reload), so nothing is said: "Combined with changes from your other device" read as if there were one. */
export const nothingNew = (mine: unknown, merged: unknown, clashes: number): boolean =>
  !clashes && stable(merged) === stable(mine);
/** Put this phone's unsaved changes on top of a newer copy from the server. */
function mergeIn(n: DocName, theirs: { t: number; data: unknown }): MergedIn {
  const mine = getDoc(n),
    was = serverVersion(n);
  setServerVersion(n, theirs.t);
  if (!mine) {
    const kept = putDoc(n, theirs);
    if (n === 'cfg') keepBase(theirs.t, kept.data);
    return { how: 'days' };
  }
  const other = cleanDoc(n, theirs).data,
    dirty = dirtyDays(n),
    // The plan changed here (not a reset or a new plan), with the copy it was changed from: combined field by field.
    base = n === 'cfg' && dirty?.includes(PLAN_PART) && !dirty.includes(WHOLE) ? baseAt(was) : undefined;
  let out: MergedIn, data: unknown;
  if (base !== undefined) {
    const r = mergePlan3(base, mine.data, other, today());
    data = r.cfg;
    out = { how: 'days', words: nothingNew(mine.data, data, r.clashes.length) ? '' : mergeWords(r.clashes, r) };
  } else {
    const m = mergeDoc(n, mine.data, other, dirty);
    // The plan kept whole from this phone takes the other device's history, with this phone's plan from today.
    data =
      n === 'cfg' && m.how === 'mine'
        ? mergePlan(mine.data as Cfg, other as Cfg, today(), !!dirty?.includes(WHOLE))
        : m.data;
    out = m.how === 'days' && nothingNew(mine.data, data, 0) ? { how: m.how, words: '' } : { how: m.how };
  }
  putDoc(n, { t: Math.max(mine.t, theirs.t) + 1, data });
  if (n !== 'cfg') return out;
  // What is combined from here on is based on the other device's plan, as the account has it.
  keepBase(theirs.t, other);
  // Past its budget, the history is compacted now (changes/dated.ts), not refused by the account as too large.
  compactPlan();
  // The other device's plan taken (here or on a 409 while sending): set-up's study placed once, as on arrival.
  settlePlan();
  // Combined into exactly the other device's plan: there is nothing to send.
  if (stable(getDoc(n)?.data) === stable(other)) markSynced(n);
  return out;
}

/* ---------- talking to the server ---------- */
class AuthError extends Error {}
class WrongAccount extends Error {}
class NetworkError extends Error {}
/** With waitMs, a request still unanswered after that long is given up and treated as no signal. */
async function api(
  method: 'GET' | 'PUT' | 'POST' | 'DELETE',
  path: string,
  payload?: string,
  keepalive = false,
  waitMs = 0,
) {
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
  const giveUp = waitMs ? new AbortController() : undefined;
  let timer = giveUp ? setTimeout(() => giveUp.abort(), waitMs) : undefined;
  if (giveUp) init.signal = giveUp.signal;
  const stopped = new Promise<never>((_, rej) =>
    giveUp?.signal.addEventListener('abort', () => rej(new NetworkError('network'))),
  );
  stopped.catch(() => {}); // only raced below; never left unhandled
  try {
    let r: Response;
    try {
      r = await fetch(path, init);
    } catch {
      throw new NetworkError('network'); // fetch only fails like this when the request never got an answer
    }
    if (giveUp) {
      // The answer has started: reading it gets a longer limit, so a stalled download can't keep "Loading" up.
      clearTimeout(timer);
      timer = setTimeout(() => giveUp.abort(), READ_MS);
    }
    const read = async (): Promise<unknown> => {
      try {
        return await (giveUp ? Promise.race([r.json() as Promise<unknown>, stopped]) : r.json());
      } catch (e) {
        if (giveUp?.signal.aborted) throw new NetworkError('network');
        throw e;
      }
    };
    if (r.type === 'opaqueredirect' || r.status === 401) {
      setSync('signin');
      throw new AuthError('auth');
    }
    const isJson = (r.headers.get('content-type') ?? '').startsWith('application/json');
    if (r.status === 403) {
      const j = isJson ? ((await read()) as { error?: unknown }) : null;
      if (j?.error === 'wrong account') throw new WrongAccount('wrong account');
      setSync('signin');
      throw new AuthError('auth');
    }
    if (!isJson) throw new Error(`not JSON (status ${r.status})`);
    return { status: r.status, json: await read() };
  } finally {
    clearTimeout(timer);
  }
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

let pulling: Promise<void> | null = null;
/** True while a check with the server is under way (the "Try again" button waits for it). */
export let checking = false;
/** Loads the account's copy. One check at a time: a call while one is under way waits for that one. */
export function pull(): Promise<void> {
  if (!pulling) {
    checking = true;
    emit();
    pulling = load().finally(() => {
      pulling = null;
      checking = false;
      emit();
    });
  }
  return pulling;
}
async function load(): Promise<void> {
  try {
    const r = await api('GET', '/api/docs', undefined, false, ANSWER_MS);
    const body = r.json as { docs?: unknown; user?: unknown } | null;
    if (r.status !== 200 || !body || typeof body.docs !== 'object' || body.docs === null)
      throw new Error(`unexpected answer (status ${r.status})`);
    const user = typeof body.user === 'string' ? body.user.slice(0, 254) : '';
    // The same person under a new account name: their data was deleted on another device, so this copy is
    // from before. It goes like another person's (below), and the page reloads once the account's copy is in.
    const fromBefore = !!user && !!account && user !== account && user.toLowerCase() === account.toLowerCase();
    if (user && user !== account) {
      // A different person is signed in on this phone (or the copy's owner is unknown): drop it before showing anything.
      const was = account;
      forgetPhoneCopy();
      // And the previous person's reminders, so they don't arrive for the new one (not the same person's own).
      if (was && !fromBefore) void import('./notify.ts').then((m) => m.unsubscribeOnly());
      account = user;
      lsPut(WHO, user);
    }
    confirmed = true;
    lsPut(SEEN, String(Date.now()));
    const srv = cleanDocs(body.docs);
    let changed = false;
    const said: string[] = [];
    for (const n of Object.keys(srv)) {
      const theirs = isDocName(n) ? srv[n] : undefined;
      if (!isDocName(n) || !theirs) continue;
      if (isPending(n)) {
        // Changed here and not saved yet: if the server has moved on, combine the two now.
        if (serverVersion(n) !== theirs.t) {
          said.push(saying(n, mergeIn(n, theirs)));
          changed = true;
        }
      } else if (serverVersion(n) !== theirs.t || !getDoc(n)) {
        const kept = putDoc(n, theirs);
        setServerVersion(n, theirs.t);
        if (n === 'cfg') keepBase(theirs.t, kept.data);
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
    // Set-up's study on a workout in a plan that arrived: placed once now (saved, so sent with the rest).
    if (changed) settlePlan();
    if (said.length) toast(oneToast(said));
    // Up to date with the account: clashes in a row start afresh.
    conflicts = 0;
    sync = 'ok';
    booted = true;
    emit();
    if (fromBefore) reloadApp();
    else {
      if (pendingCount()) void pushAll();
      for (const then of onLoaded) then();
    }
  } catch (e) {
    booted = true;
    failed(e);
    emit();
  }
}

/** Sends everything changed here. With keepalive, it still finishes if the page is being closed. */
export function pushAll(keepalive = false): Promise<void> {
  // Nothing is sent until the server has confirmed who is signed in on this phone.
  if (pushing || !pendingCount() || !account || !confirmed) return Promise.resolve();
  pushing = true;
  saving = sendAll(keepalive);
  return saving;
}
async function sendAll(keepalive: boolean): Promise<void> {
  clearTimeout(pushT);
  // What the pass has to tell the person, said once at the end: one toast shows at a time, so a later document's
  // "Combined…" must never take the place of the plan's words about what was kept.
  const said: string[] = [];
  try {
    for (const n of pendingNames()) {
      // A plan too large to save is compacted harder and tried once more before it is given up (review item 29).
      for (let tries = n === 'cfg' ? 2 : 1; tries > 0; tries--) {
        const doc = getDoc(n);
        if (!doc) {
          clearPending(n);
          break;
        }
        const sentAt = changeCount(n),
          sent = JSON.stringify(doc.data);
        // "base" is the server version this change was made on top of; the server refuses it if that has moved on.
        const payload = `{"data":${sent},"base":${serverVersion(n) ?? 0}}`;
        // Too large for the server (counted in bytes, as it counts): as its own refusal would be, without sending it.
        let r: { status: number; json: unknown };
        if (payloadTooLarge(payload)) r = { status: 413, json: null };
        else r = await api('PUT', `/api/docs/${n}`, payload, keepalive);
        if (r.status === 413 && tries > 1) {
          compactPlan(true);
          if (changeCount(n) !== sentAt) continue;
        }
        if (r.status === 200) {
          conflicts = 0;
          const t = (r.json as { t?: unknown } | null)?.t;
          if (typeof t === 'number') {
            setServerVersion(n, t);
            // The plan as sent is now the account's: what any later change here is combined against.
            if (n === 'cfg') keepBaseJson(t, sent);
          }
          markSaved(n, sentAt); // finished only if nothing else changed here while it was being sent
        } else if (r.status === 409) {
          conflicts++;
          const theirs = (r.json as { doc?: { t?: unknown; data?: unknown } | null } | null)?.doc;
          if (theirs && typeof theirs.t === 'number') {
            said.push(saying(n, mergeIn(n, { t: theirs.t, data: theirs.data })));
            clashed = true;
            ensure();
            emit();
            // Still pending (unless it came out as the other device's copy): the combined copy is sent on the next pass.
          } else clearPending(n);
        } else if (r.status === 413 || r.status === 507) {
          clearPending(n);
          said.push(
            r.status === 413
              ? 'That change was too large to save to your account.'
              : "Your account is full, so this change wasn't saved.",
          );
        } else throw new Error(`save refused (status ${r.status})`);
        break;
      }
    }
    backoff = 0;
    sync = 'ok';
  } catch (e) {
    if (e instanceof WrongAccount) {
      pushing = false;
      confirmed = false;
      // A fresh check: if one is already under way it may have started before the account changed, so go after it.
      void (pulling ?? Promise.resolve()).then(() => pull());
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
  if (said.length) toast(oneToast(said));
  emit();
  // Another device keeps saving first: from the third clash in a row, wait 5 seconds, doubling up to 5 minutes.
  if (pendingCount() && sync === 'ok')
    schedulePush(conflicts >= 3 ? Math.min(5000 * 2 ** (conflicts - 3), 300000) : 800);
}
function schedulePush(ms: number): void {
  clearTimeout(pushT);
  pushT = setTimeout(() => void pushAll(), ms);
}
// A change made here is sent a moment later, so a burst of taps becomes one save.
onLocalChange(() => schedulePush(1200));

/* ---------- deleting everything, and signing out ---------- */
const NO_REACH = 'Could not reach your account. Check your connection and try again.';
/** A change still waiting was also made on another device: it has been combined here, and nothing else happened. */
const CLASHED = 'Your data was also changed on another device, so nothing was deleted. Check it, then try again.';
/** A change to the whole account: sends what is waiting first (so it is kept, or replaced and kept, with the rest),
 *  then asks the server. True, or what to tell the person. */
/** A request that got no answer in time (Delete all my data's limit, below). */
const NO_ANSWER = Symbol('no answer');
async function whole(
  method: 'POST' | 'DELETE',
  path: string,
  limitMs = 0,
): Promise<{ status: number; json: unknown } | string | typeof NO_ANSWER> {
  if (!account || !confirmed) return NO_REACH;
  // A save already on its way (tapped just after a change) lands first, then anything still waiting is sent.
  clashed = false;
  while (pushing) await saving;
  await pushAll();
  // Still waiting: no signal, or another device changed it too (combined here, to check before going on), or deleted
  // (the save was refused as from before, and this phone is loading the account again).
  if (pendingCount()) return clashed || !confirmed ? CLASHED : NO_REACH;
  try {
    // The limit starts only now, once everything waiting has been saved, so giving up never loses a change.
    if (!limitMs) return await api(method, path);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        api(method, path),
        new Promise<typeof NO_ANSWER>((ok) => {
          timer = setTimeout(ok, limitMs, NO_ANSWER);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    if (e instanceof WrongAccount) {
      // This phone's copy is from before a delete made elsewhere: loading again puts it right.
      confirmed = false;
      void (pulling ?? Promise.resolve()).then(() => pull());
      return 'Your data was changed on another device. Slancio is loading it again.';
    }
    failed(e);
    return NO_REACH;
  }
}
/** Erases every document for the signed-in person, at once (it can't be undone). This phone stays signed in: its copy
 *  goes and the page reloads into set-up. This phone's reminders went with the data, so they stop here too. */
export async function deleteAccountData(): Promise<true | string> {
  const r = await whole('DELETE', '/api/docs', DELETE_MS);
  // No answer in 20 seconds (hotfix, 14 Dec): everything was saved before it was sent, so this phone's copy can go, and
  // the reload shows the account as it is: set-up if the delete went through, the data if it didn't.
  // Not if something was changed here while waiting (the sheet can be closed meanwhile): that would be lost, so it says
  // it couldn't reach the account instead. Reminders and the picture cache are left as they are: whether the delete
  // landed isn't known.
  if (r === NO_ANSWER) {
    if (pendingCount()) return NO_REACH;
    startAfresh(undefined);
    return true;
  }
  if (typeof r === 'string') return r;
  if (r.status !== 200) return NO_REACH;
  const user = (r.json as { user?: unknown } | null)?.user;
  // Stop this phone's reminders, and clear other people's pictures from this browser's cache, asked apart from the
  // delete (its own answer would wait for the cache to clear). Each gives up after 3 seconds.
  await Promise.race([
    Promise.all([
      import('./notify.ts').then((m) => m.unsubscribeForGood()),
      typeof user === 'string'
        ? fetch('/api/forget', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'X-Slancio-Account': user },
          }).catch(() => undefined)
        : undefined,
    ]),
    new Promise((ok) => setTimeout(ok, 3000)),
  ]).catch(() => undefined);
  startAfresh(user);
  return true;
}
/** How long Delete all my data waits for its answer before reloading anyway. */
const DELETE_MS = 20_000;
/** How long sign-out waits for the site's answer before saying there is no connection. */
const SIGN_OUT_MS = 10_000;
/**
 * Signs out: true once it is leaving for Cloudflare's sign-out page, or what to tell the person. Only Cloudflare's
 * page can end the sign-in (its cookie can't be read here), so with no connection nothing is done and it says so:
 * the account stays signed in, with this phone's copy and reminders as they were. Changes not yet saved are saved first
 * (none is lost by signing out while the account can be reached). Otherwise this phone's reminders stop
 * first (while still signed in), then its copy goes from storage and from memory (nothing still running can write it
 * back), and the browser's caches go.
 */
export async function signOut(): Promise<true | string> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return NO_REACH;
  // Asking the site to clear this browser's cache (other people's pictures) is also the check that it can be reached.
  // Any answer counts, a redirect to Cloudflare's sign-in page included (the sign-in has already ended).
  const stop = new AbortController(),
    timer = setTimeout(() => stop.abort(), SIGN_OUT_MS);
  const reached = await fetch('/api/forget', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'manual',
    headers: account ? { 'X-Slancio-Account': account } : {},
    signal: stop.signal,
  })
    .then(() => true)
    .catch(() => false)
    .finally(() => clearTimeout(timer));
  if (!reached) return NO_REACH;
  // Changes not yet saved are saved first (a copy not confirmed in this visit is loaded first; a clash, combined here,
  // goes on a second pass). If they still can't be, nothing is cleared. Only a sign-in that has already ended goes
  // ahead without them, as the sheet warns: the account can't take them, and the next person couldn't open it.
  for (let pass = 0; pass < 2 && pendingCount() && sync !== 'signin'; pass++) {
    if (!confirmed) await pull();
    while (pushing) await saving;
    await pushAll();
  }
  if (pendingCount() && sync !== 'signin') return NO_REACH;
  // This phone's reminders, before the account is cleared, giving up after a few seconds (notify.ts stops them in the
  // browser first, so none arrives even if the site is slow to forget this phone).
  await Promise.race([
    import('./notify.ts').then((m) => m.forgetThisPhone()),
    new Promise((ok) => setTimeout(ok, 3000)),
  ]).catch(() => undefined);
  clearTimeout(pushT);
  freezeStorage();
  forgetPhoneCopy();
  confirmed = false;
  lsClear();
  try {
    for (const k of await caches.keys()) await caches.delete(k);
  } catch {
    /* ignore */
  }
  // Back to this page from the sign-out page (the browser's back button can bring it back from memory): load afresh.
  try {
    addEventListener('pageshow', (e) => {
      if ((e as PageTransitionEvent).persisted) location.reload();
    });
  } catch {
    /* not in a browser (tests) */
  }
  location.assign('/cdn-cgi/access/logout');
  return true;
}

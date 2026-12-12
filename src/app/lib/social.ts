// Social, stage 1, in the app: your @handle and name, the people you follow and who follow you, finding people, and
// asking, approving and blocking (the server's routes are in src/worker/social.ts). Nothing is shared yet beyond a
// name, @handle and initial. None of this is kept on the phone: it is loaded from the account when needed, so signing
// out or deleting leaves nothing of it behind.
import { looksLikeEmail, searchQuery } from '../../shared/social.ts';
import { emit } from './events.ts';
import { account, confirmed, pull, whenAccountChanges } from './sync.ts';

export interface Person {
  handle: string;
  name: string;
  /** For a follow or request: when it began, as the account said. A change from the list sends it back. */
  since?: number;
}
/** Where you stand with someone: not following, asked and waiting, or following. */
export type Standing = 'none' | 'requested' | 'following';
export interface Found extends Person {
  state: Standing;
}
/** Someone you blocked: by handle and name, or, if they have since left Slancio, only the block's random ref (the
 *  block stays, so they are still blocked if they come back). */
export type BlockedOne = Person | { left: true; ref: string };
/** What a blocked row is called on screen. */
export const LEFT = 'Someone who left Slancio';
export const blockedName = (b: BlockedOne): string => ('left' in b ? LEFT : b.name);
export interface SocialState {
  /** The account has answered at least once in this visit. */
  loaded: boolean;
  me: { handle: string; name: string; findable: boolean } | null;
  /** While deleted data is kept: Friends is paused (hidden from everyone) until then. */
  paused?: { until: number };
  requests: Person[];
  following: Person[];
  followers: Person[];
  blocked: BlockedOne[];
  counts: { requests: number; following: number; followers: number };
  /** The profile on screen (#friends/p/<handle>), once loaded for handle `seenFor`; null when it can't be seen. */
  seen?: Found | null;
  seenFor?: string;
}
const EMPTY: SocialState = {
  loaded: false,
  me: null,
  requests: [],
  following: [],
  followers: [],
  blocked: [],
  counts: { requests: 0, following: 0, followers: 0 },
};
export let social: SocialState = { ...EMPTY };
export function _setSocialForTest(s: SocialState): void {
  social = s;
}

/** Today's Friends button has a dot when there are requests to answer. */
export const friendsDot = (s: SocialState = social): boolean =>
  s.loaded && !!s.me && !s.paused && s.counts.requests > 0;
/** The Friends button's name: "Friends", or "Friends, 1 new request". */
export function friendsLabel(s: SocialState = social): string {
  if (!friendsDot(s)) return 'Friends';
  const n = s.counts.requests;
  return `Friends, ${n} new ${n === 1 ? 'request' : 'requests'}`;
}

/* ---------- talking to the server ---------- */
const NO_REACH = "Can't reach your account. Check your connection and try again.";
type Answer = { status: number; json: Record<string, unknown> };
async function ask(method: 'GET' | 'PUT' | 'POST', path: string, body?: unknown): Promise<Answer | null> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (method !== 'GET') headers['X-Slancio-Account'] = account;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  try {
    const r = await fetch(path, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'manual',
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!(r.headers.get('content-type') ?? '').startsWith('application/json')) return null;
    const json = (await r.json()) as unknown;
    return { status: r.status, json: json && typeof json === 'object' ? (json as Record<string, unknown>) : {} };
  } catch {
    return null;
  }
}
/** Why a change didn't happen, in the app's words. */
function whyNot(a: Answer | null): string {
  if (!a) return NO_REACH;
  const e = a.json.error;
  if (a.status === 429) return 'Too many tries. Wait a minute, then try again.';
  if (e === 'handle taken') return 'That handle is taken';
  if (e === 'bad handle') return 'That handle can’t be used';
  if (e === 'bad name') return 'Enter a name without @';
  if (e === 'paused') return 'Friends is paused while your deleted data is kept';
  if (e === 'not found') return 'That person can’t be found';
  if (e === 'too many') return 'You can follow or ask up to 500 people. Cancel or unfollow someone first.';
  if (e === 'wrong account') {
    // This phone's copy is from before a delete or restore made elsewhere: loading again puts it right.
    void pull();
    return 'Your data was changed on another device. Slancio is loading it again.';
  }
  return NO_REACH;
}
const people = (v: unknown): Person[] =>
  Array.isArray(v)
    ? v
        .filter((x): x is Person => !!x && typeof x.handle === 'string' && typeof x.name === 'string')
        .map((x) =>
          Number.isSafeInteger(x.since)
            ? { handle: x.handle, name: x.name, since: x.since }
            : { handle: x.handle, name: x.name },
        )
    : [];
const blockedOnes = (v: unknown): BlockedOne[] =>
  Array.isArray(v)
    ? v.flatMap((x): BlockedOne[] =>
        x && x.left === true && typeof x.ref === 'string' && /^[0-9a-f]{32}$/.test(x.ref)
          ? [{ left: true, ref: x.ref }]
          : people([x]),
      )
    : [];
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
const standing = (v: unknown): Standing => (v === 'requested' || v === 'following' ? v : 'none');

let loading: Promise<void> | null = null,
  loadedAt = 0;
// Another person signed in on this phone (or this copy is from before a delete or restore): nothing of the last
// person's Friends stays on screen or in Today's dot, and the next look asks the account at once.
whenAccountChanges(() => {
  social = { ...EMPTY };
  loadedAt = 0;
});
/** Loads your profile and lists. One at a time: a call while one is under way waits for that one. */
export function loadSocial(): Promise<void> {
  loading ??= (async () => {
    const a = await ask('GET', '/api/social');
    if (a?.status === 200) {
      const j = a.json,
        me = j.me as Record<string, unknown> | null,
        paused = j.paused as { until?: unknown } | undefined,
        c = (j.counts ?? {}) as Record<string, unknown>;
      const next: SocialState = {
        loaded: true,
        me:
          me && typeof me.handle === 'string' && typeof me.name === 'string'
            ? { handle: me.handle, name: me.name, findable: me.findable !== false }
            : null,
        ...(paused && typeof paused.until === 'number' ? { paused: { until: paused.until } } : {}),
        requests: people(j.requests),
        following: people(j.following),
        followers: people(j.followers),
        blocked: blockedOnes(j.blocked),
        counts: { requests: num(c.requests), following: num(c.following), followers: num(c.followers) },
        ...(social.seenFor !== undefined ? { seen: social.seen ?? null, seenFor: social.seenFor } : {}),
      };
      loadedAt = Date.now();
      // Redrawn only when something changed, so a look that finds the same leaves the screen as it is.
      if (JSON.stringify(next) !== JSON.stringify(social)) {
        social = next;
        emit();
      }
    }
  })().finally(() => {
    loading = null;
  });
  return loading;
}
// Coming back to the app looks again (the next time Today or Friends is drawn).
if (typeof document !== 'undefined')
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') loadedAt = 0;
  });
/** For Today's dot: loads once the account is confirmed, then at most once a minute. */
export function loadSocialSoon(): void {
  if (!confirmed || Date.now() - loadedAt < 60_000 || typeof fetch === 'undefined') return;
  loadedAt = Date.now();
  void loadSocial();
}

/** Chooses or changes your handle, name and search setting. True, or why not. */
export async function saveProfile(handle: string, name: string, findable: boolean): Promise<true | string> {
  const a = await ask('PUT', '/api/social/me', { handle, name, findable });
  if (a?.status !== 200) return whyNot(a);
  await loadSocial();
  return true;
}

/** Up to 20 people matching `q` (two characters at least), or why not. A search the server would refuse, an email
 *  address above all, is never sent. */
export async function findPeople(q: string): Promise<Found[] | string> {
  const query = searchQuery(q);
  if (query === null)
    return looksLikeEmail(q) ? 'Search by name or @handle, not email' : 'Type at least two characters';
  const a = await ask('GET', `/api/social/search?q=${encodeURIComponent(query)}`);
  if (a?.status !== 200) return whyNot(a);
  const list = Array.isArray(a.json.results) ? (a.json.results as Record<string, unknown>[]) : [];
  return people(list).map((p, i) => ({ ...p, state: standing(list[i]?.state) }));
}

/** Loads someone's profile for its page: null if they can't be seen. */
export async function loadFriend(handle: string): Promise<void> {
  const a = await ask('GET', `/api/social/p/${encodeURIComponent(handle)}`);
  if (a?.status === 200) {
    const p = (a.json.profile ?? {}) as Record<string, unknown>;
    social = {
      ...social,
      seenFor: handle,
      seen:
        typeof p.handle === 'string' && typeof p.name === 'string'
          ? { handle: p.handle, name: p.name, state: standing(p.state) }
          : null,
    };
  } else if (a) social = { ...social, seenFor: handle, seen: null };
  emit();
}

/** Unblocks someone in your Blocked list: by handle, or by the block's ref for someone who has left. */
export async function unblock(b: BlockedOne): Promise<true | string> {
  if (!('left' in b)) return socialAct('unblock', b.handle);
  const a = await ask('POST', '/api/social/unblock', { ref: b.ref });
  if (a?.status !== 200) return whyNot(a);
  await loadSocial();
  return true;
}

export type SocialAct = 'request' | 'cancel' | 'approve' | 'decline' | 'unfollow' | 'remove' | 'block' | 'unblock';
/** One change to your follows or blocks, then the lists again. True, or why not. From a list, `since` names the follow
 *  that row showed. */
export async function socialAct(what: SocialAct, handle: string, since?: number): Promise<true | string> {
  const a = await ask('POST', `/api/social/${what}`, since === undefined ? { handle } : { handle, since });
  if (a?.status === 404) {
    // Gone, or no longer the person the list showed: the lists again, so the screen says how things are now.
    void loadSocial();
    return what === 'approve' || what === 'decline' ? 'That request has gone' : whyNot(a);
  }
  if (a?.status !== 200) return whyNot(a);
  if (social.seen && social.seenFor === handle) {
    const state: Standing =
      what === 'request'
        ? standing(a.json.state)
        : what === 'cancel' || what === 'unfollow'
          ? 'none'
          : social.seen.state;
    social = { ...social, seen: { ...social.seen, state } };
  }
  await loadSocial();
  return true;
}

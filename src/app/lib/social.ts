// Social in the app: your @handle and name, the people you follow and who follow you, finding people, and asking,
// approving and blocking (stage 1); what you share and the weekly cards of the people you follow (stage 2; your own
// card is built in sharecard.ts). The server's routes are in src/worker/social.ts. None of this is kept on the phone:
// it is loaded from the account when needed, so signing out or deleting leaves nothing of it behind.
import { type Card, looksLikeEmail, parseCard, parseShare, searchQuery, type Share } from '../../shared/social.ts';
import { emit } from './events.ts';
import { account, confirmed, pull, whenAccountChanges } from './sync.ts';

export interface Person {
  handle: string;
  name: string;
  /** For a follow or request: when it began, as the account said. A change from the list sends it back. */
  since?: number;
  /** Their profile picture's version, when they have one (its address: picUrl). */
  pic?: number;
}
/** The address of someone's profile picture (the version makes a new picture a new address). */
export const picUrl = (handle: string, pic: number): string => `/api/social/pic/${encodeURIComponent(handle)}?v=${pic}`;
const picOf = (v: unknown): { pic?: number } =>
  Number.isSafeInteger(v) && (v as number) > 0 ? { pic: v as number } : {};
/** Where you stand with someone: not following, asked and waiting, or following. */
export type Standing = 'none' | 'requested' | 'following';
export interface Found extends Person {
  state: Standing;
  /** On a profile you follow: their card for this week (null: nothing shared this week). */
  card?: Card | null;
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
  me: { handle: string; name: string; findable: boolean; pic?: number } | null;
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
  /** What you share: undefined until asked in this visit, null before "What I share" has been saved. */
  share?: Share | null;
  /** This week's card of each person you follow, by handle (null: nothing this week), once loaded. */
  cards?: Record<string, Card | null>;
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
async function ask(method: 'GET' | 'PUT' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<Answer | null> {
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
        .map((x) => ({
          handle: x.handle,
          name: x.name,
          ...(Number.isSafeInteger(x.since) ? { since: x.since } : {}),
          ...picOf(x.pic),
        }))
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
            ? { handle: me.handle, name: me.name, findable: me.findable !== false, ...picOf(me.pic) }
            : null,
        ...(paused && typeof paused.until === 'number' ? { paused: { until: paused.until } } : {}),
        requests: people(j.requests),
        following: people(j.following),
        followers: people(j.followers),
        blocked: blockedOnes(j.blocked),
        counts: { requests: num(c.requests), following: num(c.following), followers: num(c.followers) },
        ...(social.seenFor !== undefined ? { seen: social.seen ?? null, seenFor: social.seenFor } : {}),
        ...(social.share !== undefined ? { share: social.share } : {}),
        ...(social.cards ? { cards: social.cards } : {}),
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
/** For Today's dot and You's counts: loads once the account is confirmed, then at most once a minute. */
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
    const state = standing(p.state);
    social = {
      ...social,
      seenFor: handle,
      seen:
        typeof p.handle === 'string' && typeof p.name === 'string'
          ? {
              handle: p.handle,
              name: p.name,
              state,
              ...picOf(p.pic),
              ...(state === 'following' ? { card: cardOf(p.card) } : {}),
            }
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

/* ---------- stage 2: what you share, and the cards of the people you follow ---------- */
/** A card as the account sent it, read as strictly as the account reads it (this week's, or nothing). */
function cardOf(v: unknown): Card | null {
  const week = v && typeof v === 'object' ? (v as { week?: unknown }).week : undefined;
  return typeof week === 'string' ? parseCard(v, week) : null;
}
/** Asks the account what you share (null: not saved yet, or no profile). */
export async function loadShare(): Promise<void> {
  const a = await ask('GET', '/api/social/share');
  if (a?.status === 200) social = { ...social, share: parseShare(a.json.share) };
  else if (a && (a.status === 409 || a.status === 404)) social = { ...social, share: null };
  emit();
}
/** Forgets what you share, so the next look asks the account again. */
export function forgetShare(): void {
  if (social.share === undefined) return;
  const { share: _, ...rest } = social;
  social = rest;
}
/** Saves the switches on "What I share". True, or why not. */
export async function saveShare(s: Share): Promise<true | string> {
  const a = await ask('PUT', '/api/social/share', s);
  if (a?.status !== 200) return whyNot(a);
  social = { ...social, share: parseShare(a.json.share) ?? s };
  emit();
  return true;
}
/** Sends your card for this week (sharecard.ts builds it). True once the account has it. */
export async function sendCard(c: Card): Promise<true | string> {
  const a = await ask('PUT', '/api/social/card', c);
  if (a?.status === 200) return true;
  // Not shared any more, or paused: ask again what is shared next time.
  if (a?.status === 409) forgetShare();
  return whyNot(a);
}
/** This week's card of each person you follow, for Friends' lines. */
export async function loadCards(): Promise<void> {
  const a = await ask('GET', '/api/social/cards');
  if (a?.status !== 200) return;
  const list = Array.isArray(a.json.cards) ? (a.json.cards as Record<string, unknown>[]) : [];
  const cards: Record<string, Card | null> = {};
  for (const x of list) if (typeof x.handle === 'string') cards[x.handle] = cardOf(x.card);
  if (JSON.stringify(cards) !== JSON.stringify(social.cards)) {
    social = { ...social, cards };
    emit();
  }
}

/* ---------- your profile picture ---------- */
/** Sets your profile picture (a small square JPEG as base64, made by pics.ts), or takes it away (null). True, or why
 *  not. */
export async function savePic(img: string | null): Promise<true | string> {
  const a = img === null ? await ask('DELETE', '/api/social/pic', {}) : await ask('PUT', '/api/social/pic', { img });
  if (a?.status !== 200)
    return a?.json.error === 'bad picture'
      ? 'That photo can’t be used. Try another.'
      : a?.status === 409
        ? 'Friends is paused while your deleted data is kept'
        : whyNot(a);
  await loadSocial();
  return true;
}

// Social in the app: your @handle and name, the people you follow and who follow you, finding people, and asking,
// approving and blocking (stage 1); what you share and the weekly cards of the people you follow (stage 2; your own
// card is built in sharecard.ts). The server's routes are in src/worker/social.ts. None of this is kept on the phone:
// it is loaded from the account when needed, so signing out or deleting leaves nothing of it behind.
import {
  type Card,
  COMMENT_MAX,
  checkComment,
  isHandle,
  looksLikeEmail,
  parseCard,
  parseShare,
  searchQuery,
  type Share,
} from '../../shared/social.ts';
import { emit } from './events.ts';
import { forgetArea } from './ui.ts';
import { lsDel, lsGet, lsPut, MYPIC } from './storage.ts';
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
  /** The last look at the account didn't get an answer (offline, or the site failed): Feed says so, with Try again. */
  failed?: true;
  me: { handle: string; name: string; pic?: number } | null;
  /** After a delete from before 21 Dec: Friends is paused (hidden from everyone) until the server removes it. */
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
  /** Stage 3: the feed (newest first), once loaded; `feedMore` when there are older posts to load. */
  feed?: FeedPost[];
  feedMore?: boolean;
  /** The post on screen (#friends/post/<pid>), once loaded for `postFor`; null when it can't be seen. */
  post?: PostPage | null;
  postFor?: string;
  /** The post (by id) the page couldn't ask for (no connection, or the account busy): the page offers to try again. */
  postFailed?: string | undefined;
  /** Stage 4: how many of the bell's items came since it was last opened (the dot on Home and Feed). */
  unseen?: number;
  /** The bell's items (newest first) and when it was last opened before now, once loaded. */
  activity?: { items: BellItem[]; seen: number };
}
/** Something a friend did, in the bell (stage 4): a request waiting, kudos or a comment on one of your posts. */
export interface BellItem extends Person {
  kind: 'r' | 'k' | 'c';
  pid?: string;
  post?: Pick<FeedPost, 'kind' | 'd' | 'data'>;
  text?: string;
  at: number;
}
/** A post in the feed (stage 3): made from someone's weekly card, by kind. */
export interface FeedPost extends Person {
  pid: string;
  /** w: a workout finished; t: the week's study target hit; x: an exam sat or a plan finished. */
  kind: 'w' | 't' | 'x';
  d: string;
  data: {
    name?: string;
    mins?: number;
    sets?: number;
    bests?: number;
    best?: { name: string; w: number; r: number };
    hit?: string[];
    plan?: string;
    exam?: string;
    end?: boolean;
  };
  kudos: number;
  given: boolean;
  comments: number;
  own: boolean;
  /** The latest comment the viewer may see (combined review, 14 Dec). */
  latest?: { name: string; text: string };
}
export interface PostComment extends Person {
  cid: string;
  text: string;
  created: number;
  mine: boolean;
  canDelete: boolean;
}
export interface PostPage {
  post: FeedPost;
  kudos: Person[];
  comments: PostComment[];
}
/** A post's headline and the line under it, in the app's words. */
/** A workout post's numbers worth kudos (combined review, 14 Dec): sets, time and new bests, those it has; and its best
 *  set ("Hip thrust 45 kg × 8"). */
export function postFigures(p: FeedPost): { figs: { v: string; l: string }[]; best: string } {
  const d = p.data;
  if (p.kind !== 'w') return { figs: [], best: '' };
  const best = d.best ? `${d.best.name} ${d.best.w} kg × ${d.best.r}` : '';
  // A class (or a post from an older app) has no sets: its length stays the line under the title.
  if (!d.sets && !d.bests) return { figs: [], best };
  const figs = [
    ...(d.sets ? [{ v: String(d.sets), l: d.sets === 1 ? 'set' : 'sets' }] : []),
    ...(d.mins ? [{ v: String(d.mins), l: 'min' }] : []),
    ...(d.bests ? [{ v: String(d.bests), l: d.bests === 1 ? 'new best' : 'new bests' }] : []),
  ];
  return { figs, best };
}
export function postWords(p: FeedPost): { title: string; sub: string } {
  const d = p.data;
  // With the numbers on the post (combined review, 14 Dec), the length is one of them, not the line under the title.
  if (p.kind === 'w')
    return { title: `Finished ${d.name ?? 'a workout'}`, sub: d.mins && !d.sets && !d.bests ? `${d.mins} min` : '' };
  if (p.kind === 't') return { title: 'Hit this week’s study target', sub: (d.hit ?? []).join(', ') };
  return d.end
    ? { title: `Finished ${d.plan ?? 'a plan'}`, sub: 'Plan finished' }
    : { title: `Finished ${d.exam ?? 'an exam'}`, sub: d.plan ?? '' };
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

/** The Home tab, Feed's segment and the bell have a dot when something came since the bell was last opened (stage 4:
 *  a request, kudos, a comment). Opening the bell clears it. */
export const friendsDot = (s: SocialState = social): boolean => s.loaded && !!s.me && !s.paused && (s.unseen ?? 0) > 0;
/** What is new, in words: "1 new notification", "3 new notifications". */
export function newWords(s: SocialState = social): string {
  const n = s.unseen ?? 0;
  return `${n} new ${n === 1 ? 'notification' : 'notifications'}`;
}

/* ---------- talking to the server ---------- */
const NO_REACH = "Can't reach your account. Check your connection and try again.";
type Answer = { status: number; json: Record<string, unknown> };
/** Counts account changes on this phone: an answer asked for before one is not used (it is the last person's). */
let epoch = 0;
/** The answer to a question asked for the last person: nothing to show or say (not a failure to reach the account). */
const STALE: Answer = { status: -1, json: {} };
async function ask(method: 'GET' | 'PUT' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<Answer | null> {
  const asked = epoch;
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
    if (asked !== epoch) return STALE;
    return { status: r.status, json: json && typeof json === 'object' ? (json as Record<string, unknown>) : {} };
  } catch {
    return null;
  }
}
/** Why a change didn't happen, in the app's words. */
function whyNot(a: Answer | null): string {
  if (!a) return NO_REACH;
  // Asked for the last person on this phone: nothing to say to this one (toast ignores an empty message).
  if (a.status === -1) return '';
  const e = a.json.error;
  if (a.status === 429) return 'Too many tries. Wait a minute, then try again.';
  if (e === 'handle taken') return 'That username is taken';
  if (e === 'bad handle') return 'That username can’t be used';
  if (e === 'bad name') return 'Enter a name without @';
  if (e === 'paused') return 'Friends is paused while your deleted data is removed';
  if (e === 'not found') return 'That person can’t be found';
  if (e === 'too many') return 'You can follow or ask up to 500 people. Cancel or unfollow someone first.';
  if (e === 'wrong account') {
    // This phone's copy is from before a delete made elsewhere: loading again puts it right.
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
// Another person signed in on this phone (or this copy is from before a delete): nothing of the last
// person's Friends stays on screen or in the You tab's dot, and the next look asks the account at once.
whenAccountChanges(() => {
  // Track's last area was the last person's too.
  forgetArea();
  social = { ...EMPTY };
  loadedAt = 0;
  epoch++;
  // A load for the last person is not joined: the next asks afresh.
  loading = null;
});
/** Your picture's address, for the You tab: what Friends says once loaded (none while paused), and before that the
 *  one last seen on this phone, so it shows as the app opens (the owner, 13 Dec). */
export function myPic(): string | null {
  if (!social.loaded) {
    const kept = lsGet(MYPIC);
    return kept && /^\/api\/social\/pic\/[^/?#\\]+\?v=\d+$/.test(kept) ? kept : null;
  }
  const me = social.paused ? null : social.me;
  return me?.pic ? picUrl(me.handle, me.pic) : null;
}
/** Keeps what the account says about your picture for the next opening. */
function keepPic(): void {
  const p = myPic();
  if (p) lsPut(MYPIC, p);
  else lsDel(MYPIC);
}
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
            ? { handle: me.handle, name: me.name, ...picOf(me.pic) }
            : null,
        ...(paused && typeof paused.until === 'number' ? { paused: { until: paused.until } } : {}),
        requests: people(j.requests),
        following: people(j.following),
        followers: people(j.followers),
        blocked: blockedOnes(j.blocked),
        counts: { requests: num(c.requests), following: num(c.following), followers: num(c.followers) },
        unseen: num(j.unseen),
        ...(social.activity ? { activity: social.activity } : {}),
        ...(social.seenFor !== undefined ? { seen: social.seen ?? null, seenFor: social.seenFor } : {}),
        ...(social.share !== undefined ? { share: social.share } : {}),
        ...(social.cards ? { cards: social.cards } : {}),
        ...(social.feed ? { feed: social.feed, feedMore: social.feedMore ?? false } : {}),
        ...(social.postFor !== undefined ? { post: social.post ?? null, postFor: social.postFor } : {}),
      };
      loadedAt = Date.now();
      // Redrawn only when something changed, so a look that finds the same leaves the screen as it is.
      if (JSON.stringify(next) !== JSON.stringify(social)) {
        social = next;
        emit();
      }
      keepPic();
    } else if (a?.status !== -1 && !social.failed) {
      social = { ...social, failed: true };
      emit();
    }
  })();
  const mine = loading;
  // Cleared only if it is still this load (an account change may have started another).
  void mine
    .finally(() => {
      if (loading === mine) loading = null;
    })
    .catch(() => undefined);
  return mine;
}
// Coming back to the app looks again, at once (for the You tab's dot).
if (typeof document !== 'undefined')
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    loadedAt = 0;
    loadSocialSoon();
  });
/** For the You tab's dot and You's counts: loads once the account is confirmed, then at most once a minute. */
/** Try again after no answer: back to "Loading…" at once (so the tap shows), then a fresh look (review r2). */
export function retrySocial(): Promise<void> {
  if (social.failed) {
    const { failed: _gone, ...rest } = social;
    social = rest;
    emit();
  }
  return loadSocial();
}
export function loadSocialSoon(): void {
  if (!confirmed || Date.now() - loadedAt < 60_000 || typeof fetch === 'undefined') return;
  loadedAt = Date.now();
  void loadSocial();
}

/** Chooses or changes your handle and name. True, or why not. */
export async function saveProfile(handle: string, name: string): Promise<true | string> {
  const a = await ask('PUT', '/api/social/me', { handle, name });
  if (a?.status !== 200) return whyNot(a);
  await loadSocial();
  return true;
}

/** Whether a handle is free to take (set-up, 14 Dec), without taking it: true or false, or null when it couldn't be
 *  checked (no connection, too many tries, anything else). Only asked for a handle of the right shape. */
export async function handleFree(h: string): Promise<boolean | null> {
  if (!isHandle(h)) return null;
  const a = await ask('GET', `/api/social/handle?h=${encodeURIComponent(h)}`);
  return a?.status === 200 && typeof a.json.free === 'boolean' ? a.json.free : null;
}

/** Up to 20 people matching `q` (two characters at least), or why not. A search the server would refuse, an email
 *  address above all, is never sent. */
export async function findPeople(q: string): Promise<Found[] | string> {
  const query = searchQuery(q);
  if (query === null)
    return looksLikeEmail(q) ? 'Search by name or username, not email' : 'Type at least two characters';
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
  } else if (a && a.status !== -1) social = { ...social, seenFor: handle, seen: null };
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
        ? 'Friends is paused while your deleted data is removed'
        : whyNot(a);
  await loadSocial();
  return true;
}

/* ---------- stage 3: the feed, kudos and comments ---------- */
const textOr = (v: unknown, max = 300): string | null => (typeof v === 'string' && v.length <= max ? v : null);
const names = (v: unknown): string[] | undefined =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length <= 40).slice(0, 20) : undefined;
/** A post as the account sent it, read carefully (null if it isn't one). */
function postOf(v: unknown): FeedPost | null {
  if (!v || typeof v !== 'object') return null;
  const x = v as Record<string, unknown>;
  const [person] = people([x]);
  if (!person || typeof x.pid !== 'string' || !/^[0-9a-f]{16}$/.test(x.pid)) return null;
  if (x.kind !== 'w' && x.kind !== 't' && x.kind !== 'x') return null;
  const d = (x.data && typeof x.data === 'object' ? x.data : {}) as Record<string, unknown>;
  const data: FeedPost['data'] = {};
  for (const k of ['name', 'plan', 'exam'] as const) {
    const t = textOr(d[k], 40);
    if (t) data[k] = t;
  }
  if (Number.isSafeInteger(d.mins) && (d.mins as number) > 0) data.mins = d.mins as number;
  const hit = names(d.hit);
  if (hit?.length) data.hit = hit;
  if (d.end === true) data.end = true;
  // The numbers worth kudos and the best set (combined review, 14 Dec), each in range.
  const whole = (v: unknown, hi: number): v is number =>
    Number.isSafeInteger(v) && (v as number) >= 1 && (v as number) <= hi;
  if (whole(d.sets, 500)) data.sets = d.sets;
  if (whole(d.bests, 10)) data.bests = d.bests;
  const b = (d.best && typeof d.best === 'object' ? d.best : null) as Record<string, unknown> | null,
    bn = b ? textOr(b.name, 40) : null;
  if (b && bn && typeof b.w === 'number' && Number.isFinite(b.w) && b.w > 0 && b.w <= 1000 && whole(b.r, 100))
    data.best = { name: bn, w: b.w, r: b.r };
  const l = (x.latest && typeof x.latest === 'object' ? x.latest : null) as Record<string, unknown> | null,
    ln = l ? textOr(l.name, 40) : null,
    lt = l ? textOr(l.text, 280) : null;
  return {
    ...(ln && lt ? { latest: { name: ln, text: lt } } : {}),
    ...person,
    pid: x.pid,
    kind: x.kind,
    d: typeof x.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.d) ? x.d : '',
    data,
    kudos: num(x.kudos),
    given: x.given === true,
    comments: num(x.comments),
    own: x.own === true,
  };
}
const posts = (v: unknown): FeedPost[] =>
  Array.isArray(v) ? v.map(postOf).filter((x): x is FeedPost => x !== null) : [];

/** Loads the feed: the newest posts, or (`more`) the next older ones after the last one shown. False if it couldn't. */
/** Goes up each time the feed is loaded afresh: an earlier page asked before that would leave a gap, so it is dropped. */
let feedGen = 0;
export async function loadFeed(more = false): Promise<boolean> {
  if (!more || !social.feed?.length) {
    const a = await ask('GET', '/api/social/feed');
    if (a?.status === -1) return true;
    if (a?.status !== 200) return false;
    const got = posts(a.json.posts);
    feedGen++;
    social = { ...social, feed: got, feedMore: got.length >= 30 };
    emit();
    return true;
  }
  // From the last post shown; if that one has just gone (hidden, or deleted), from the one before it, and so on (at
  // most a few tries), taking the ones that went off the list.
  const gone = new Set<string>(),
    gen = feedGen;
  let list = social.feed;
  for (let tries = 0; tries < 5 && list.length; tries++) {
    const from = list[list.length - 1]?.pid ?? '';
    const a = await ask('GET', `/api/social/feed?before=${from}`);
    if (a?.status === -1) return true;
    // The feed was loaded afresh meanwhile: these come after a post that may not be its last any more.
    if (gen !== feedGen) return true;
    if (a?.status !== 200) return false;
    if (a.json.anchor === false) {
      gone.add(from);
      list = list.slice(0, -1);
      continue;
    }
    // Built on the feed as it is now (a delete, kudos or refresh made while this was loading stays), less the posts
    // that went, plus the earlier ones.
    const got = posts(a.json.posts),
      now = (social.feed ?? []).filter((p) => !gone.has(p.pid));
    social = {
      ...social,
      feed: [...now, ...got.filter((p) => !now.some((q) => q.pid === p.pid))],
      feedMore: got.length >= 30,
    };
    emit();
    return true;
  }
  // Nothing left to start from: the newest again.
  return loadFeed(false);
}

/** The post the page last asked for: an answer for any other (opened before it, answering late) is not used. */
let wanted: string | null = null;
/** Loads a post for its page: null if it can't be seen (the account says not found); `postFailed` if it couldn't be
 *  asked. `quiet`: only the same post in the feed is brought up to date (after a change made from the feed). */
export async function loadPost(pid: string, quiet = false): Promise<void> {
  // A kudos tap on this post after this was asked: its own refresh follows; this answer would undo it for a moment.
  const tapped = taps.get(pid) ?? 0;
  if (!quiet) {
    wanted = pid;
    // Trying again: back to "Loading…" while it asks.
    if (social.postFailed === pid) {
      social = { ...social, postFailed: undefined };
      emit();
    }
  }
  const a = await ask('GET', `/api/social/post/${encodeURIComponent(pid)}`);
  // A kudos tap since this was asked (or still on its way): the answer is drawn, but its kudos (the count, whether you
  // gave it, who did) are the ones already on screen, so it never undoes the tap for a moment (review r2).
  const since = (taps.get(pid) ?? 0) !== tapped || sending.has(pid);
  const shown = social.postFor === pid && social.post ? social.post : null,
    keep = (p: FeedPost | null): FeedPost | null => {
      const cur = shown?.post ?? social.feed?.find((q) => q.pid === pid);
      return p && since && cur ? { ...p, kudos: cur.kudos, given: cur.given } : p;
    };
  if (quiet) {
    const post = a?.status === 200 ? keep(postOf(a.json.post)) : null;
    if (post && social.feed) {
      social = { ...social, feed: social.feed.map((p) => (p.pid === pid ? post : p)) };
      emit();
    }
    return;
  }
  if (wanted !== pid) return;
  if (a?.status === 200) {
    const post = keep(postOf(a.json.post));
    const comments = Array.isArray(a.json.comments)
      ? (a.json.comments as Record<string, unknown>[]).flatMap((c): PostComment[] => {
          const [who] = people([c]);
          const text = textOr(c.text, 1200);
          return who && typeof c.cid === 'string' && /^[0-9a-f]{24}$/.test(c.cid) && text
            ? [
                {
                  ...who,
                  cid: c.cid,
                  text,
                  created: num(c.created),
                  mine: c.mine === true,
                  canDelete: c.canDelete === true,
                },
              ]
            : [];
        })
      : [];
    social = {
      ...social,
      postFor: pid,
      post: post ? { post, kudos: since && shown ? shown.kudos : people(a.json.kudos), comments } : null,
      // The same post in the feed, brought up to date.
      ...(post && social.feed ? { feed: social.feed.map((p) => (p.pid === pid ? post : p)) } : {}),
      postFailed: undefined,
    };
  } else if (a?.status === 404) social = { ...social, postFor: pid, post: null, postFailed: undefined };
  else if (a?.status !== -1) social = { ...social, postFailed: pid };
  emit();
}

/** After a change to a post: that post loaded again (on its page, and in the feed). */
async function againAfter(pid: string): Promise<void> {
  if (social.postFor === pid && wanted === pid) await loadPost(pid);
  else if (social.feed?.some((p) => p.pid === pid)) await loadPost(pid, true);
}
/** A change to a post refused: why, in the app's words. */
function postWhyNot(a: Answer | null): string {
  if (a?.status === 404) return 'This post can’t be seen any more';
  if (a?.json.error === 'post full') return 'This post has as many comments as it can take';
  return whyNot(a);
}
/** Kudos on their way, by post: a second tap meanwhile is ignored. */
const sending = new Set<string>();
/** Kudos taps so far, by post: a post's answer asked before the latest tap is not drawn. */
const taps = new Map<string, number>();
/** Gives kudos to a post, or takes it back. True, or why not. */
export async function giveKudos(pid: string, on: boolean): Promise<true | string> {
  if (sending.has(pid)) return true;
  sending.add(pid);
  taps.set(pid, (taps.get(pid) ?? 0) + 1);
  // Shown at once; only this change undone if the account says no.
  const flip =
    (to: boolean) =>
    (p: FeedPost): FeedPost =>
      p.pid === pid && p.given !== to ? { ...p, given: to, kudos: Math.max(0, p.kudos + (to ? 1 : -1)) } : p;
  const show = (to: boolean): void => {
    social = {
      ...social,
      ...(social.feed ? { feed: social.feed.map(flip(to)) } : {}),
      ...(social.post && social.post.post.pid === pid
        ? { post: { ...social.post, post: flip(to)(social.post.post) } }
        : {}),
    };
    emit();
  };
  show(on);
  const a = await ask('POST', '/api/social/kudos', { pid, on });
  sending.delete(pid);
  if (a?.status !== 200) {
    show(!on);
    return postWhyNot(a);
  }
  await againAfter(pid);
  return true;
}
/** Adds a comment (checked as the account will: shared/social.ts checkComment). True, or why not. */
export async function addComment(pid: string, text: string): Promise<true | string> {
  const c = checkComment(text);
  if (c === 'empty') return 'Write a comment first';
  if (c === 'long') return `Keep it to ${COMMENT_MAX} characters`;
  if (c === 'link') return 'Comments can’t have links or @';
  const a = await ask('POST', '/api/social/comment', { pid, text: c.text });
  if (a?.status !== 200) return postWhyNot(a);
  await againAfter(pid);
  return true;
}
/** Deletes one of your own posts, with its kudos and comments: gone from the feed at once (its page, if open, is left
 *  by the sheet, and says "can't be seen" if opened again). True, or why not. */
export async function deletePost(pid: string): Promise<true | string> {
  const a = await ask('POST', '/api/social/unpost', { pid });
  if (a?.status !== 200) return postWhyNot(a);
  social = {
    ...social,
    ...(social.feed ? { feed: social.feed.filter((p) => p.pid !== pid) } : {}),
    ...(social.postFor === pid ? { postFor: undefined, post: undefined } : {}),
  };
  emit();
  return true;
}
/** Deletes a comment: your own, or one on your own post. True, or why not. */
export async function deleteComment(pid: string, cid: string): Promise<true | string> {
  const a = await ask('POST', '/api/social/uncomment', { cid });
  if (a?.status !== 200) return postWhyNot(a);
  await againAfter(pid);
  return true;
}

/* ---------- the bell (stage 4) ---------- */
const BELL_KINDS = new Set(['r', 'k', 'c']);
const isPid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{16}$/.test(v);
/** The bell's items from the account's answer: only what it should hold, each checked. */
function bellItems(v: unknown): BellItem[] {
  if (!Array.isArray(v)) return [];
  return (v as Record<string, unknown>[]).flatMap((x): BellItem[] => {
    const [who] = people([x]);
    if (!who || typeof x.kind !== 'string' || !BELL_KINDS.has(x.kind)) return [];
    const kind = x.kind as BellItem['kind'];
    if (kind !== 'r' && !isPid(x.pid)) return [];
    const p = x.post as Record<string, unknown> | undefined,
      post: BellItem['post'] =
        p && (p.kind === 'w' || p.kind === 't' || p.kind === 'x')
          ? {
              kind: p.kind,
              d: typeof p.d === 'string' ? p.d : '',
              data: (p.data && typeof p.data === 'object' ? p.data : {}) as FeedPost['data'],
            }
          : undefined;
    const text = kind === 'c' ? (textOr(x.text, 1200) ?? '') : '';
    return [
      {
        ...who,
        kind,
        ...(kind !== 'r' ? { pid: x.pid as string } : {}),
        ...(post ? { post } : {}),
        ...(text ? { text } : {}),
        at: num(x.at),
      },
    ];
  });
}
/** Loads the bell's items. False if they couldn't be asked for. */
export async function loadActivity(): Promise<boolean> {
  const a = await ask('GET', '/api/social/activity');
  if (a?.status === -1) return true;
  if (a?.status !== 200) return false;
  social = { ...social, activity: { items: bellItems(a.json.items), seen: num(a.json.seen) } };
  emit();
  return true;
}
/** The bell was opened: what it showed, up to `upTo` (its newest item's time), is seen. The dot goes at once; the
 *  account is told, and anything that came after the list was loaded stays new there. */
export async function markSeen(upTo: number): Promise<void> {
  // The list kept for the next visit is seen too, so it doesn't flash the old shading (review r1 #4).
  const a = social.activity,
    activity = a && upTo > a.seen ? { activity: { ...a, seen: upTo } } : {};
  if ((social.unseen ?? 0) > 0 || 'activity' in activity) {
    social = { ...social, unseen: 0, ...activity };
    emit();
  }
  await ask('POST', '/api/social/seen', { upTo });
}

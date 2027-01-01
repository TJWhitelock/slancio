// Shopping lists in the app (31 Dec; routes in src/worker/lists.ts, rules in src/shared/lists.ts). Each change shows at
// once and is queued on this phone, so a list works with no signal in the shop; the queue goes to the account when it
// can, one batch (up to 25 changes) at a time, each with an id made here so sending it again changes nothing. An open
// list asks the account for what changed on opening, on coming back to the app and every 5 seconds (ListPage). What is
// shown is the account's copy with this phone's changes still waiting put on top (shared applyOps), so a change
// someone else made meanwhile wins where the rules say it does (an edit beats a delete). The lists, each list opened
// and the queue are kept on this phone (storage.ts LISTS, LISTQ) and go when someone else signs in.
import {
  afterAck,
  applyOps,
  cleanText,
  isItemId,
  isListId,
  type Item,
  type Items,
  listName,
  MAX_ITEMS,
  newId,
  TEXT_MAX,
  type Op,
  OPS_MAX,
} from '../../shared/lists.ts';
import { emit } from './events.ts';
import { social } from './social.ts';
import { LISTQ, LISTRECENT, LISTS, lsDel, lsGet, lsPut, SHOPNAMES } from './storage.ts';
import { account, confirmed, pull, whenAccountChanges, whenLoaded } from './sync.ts';

export interface Member {
  handle: string;
  name: string;
  pic?: number;
  /** On it, invited, or (seen by its owner) an invite declined. */
  status: 'invited' | 'member' | 'declined';
  owner?: boolean;
  /** You (in a list's own copy). */
  me?: boolean;
}
export interface ListMeta {
  id: string;
  name: string;
  /** Yours (you made it): you share it, remove people and delete it. */
  mine: boolean;
  /** Everyone else on it, invites included. */
  members: Member[];
}
export interface Invite {
  id: string;
  name: string;
  from: { handle: string; name: string; pic?: number };
  at: number;
}
/** A list as the account last gave it. */
export interface Snap {
  id: string;
  name: string;
  mine: boolean;
  ver: number;
  /** Everyone on it, you included. */
  members: Member[];
  items: Items;
}
interface State {
  loaded: boolean;
  failed?: boolean;
  lists: ListMeta[];
  invites: Invite[];
  /** Each list's copy, by its id. Maps, not objects, for anything keyed by a list id (CodeQL, 1 Jan): an id is only
   *  ever a value, so none can be `__proto__`. */
  snaps: ReadonlyMap<string, Snap>;
}
interface Waiting {
  ops: Op[];
  /** The batch on its way: its id and how many of `ops` it holds (sent again as it was until taken). */
  sending?: { batch: string; n: number };
  /** Batches the account has taken, by the ver it answered: still shown on top of its copy until a read of the list at
   *  that ver or later comes back (so nothing vanishes for a moment). Kept on the phone with the queue. */
  taken?: { ver: number; ops: Op[] }[];
}

const EMPTY: State = { loaded: false, lists: [], invites: [], snaps: new Map() };
let state: State = { ...EMPTY };
let queue = new Map<string, Waiting>();
/** A list's address on the account. Only ever from an id that is one (16 hex characters; every caller checks first, and
 *  so does this), encoded all the same (CodeQL, 1 Jan). Anything else asks for the overview, which changes nothing. */
function listPath(id: string, rest = ''): string {
  if (/^[0-9a-f]{16}$/.test(id)) return `/api/lists/${encodeURIComponent(id)}${rest}`;
  return '/api/lists';
}
const GONE = 'That list has gone';

/* ---------- this phone's copy ---------- */
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const picOf = (v: unknown): { pic?: number } => (typeof v === 'number' && Number.isSafeInteger(v) ? { pic: v } : {});
const members = (v: unknown): Member[] =>
  Array.isArray(v)
    ? v.filter(isObj).flatMap((m): Member[] =>
        typeof m.handle === 'string' && typeof m.name === 'string'
          ? [
              {
                handle: m.handle,
                name: m.name,
                status: m.status === 'invited' || m.status === 'declined' ? m.status : 'member',
                ...(m.owner === true ? { owner: true } : {}),
                ...(m.me === true ? { me: true } : {}),
                ...picOf(m.pic),
              },
            ]
          : [],
      )
    : [];
const listMetas = (v: unknown): ListMeta[] =>
  Array.isArray(v)
    ? v
        .filter(isObj)
        .filter((l) => isListId(l.id) && typeof l.name === 'string')
        .map((l) => ({ id: str(l.id), name: str(l.name), mine: l.mine === true, members: members(l.members) }))
    : [];
const invites = (v: unknown): Invite[] =>
  Array.isArray(v)
    ? v
        .filter(isObj)
        .filter(
          (i) => isListId(i.id) && typeof i.name === 'string' && isObj(i.from) && typeof i.from.handle === 'string',
        )
        .map((i) => {
          const f = i.from as Record<string, unknown>;
          return {
            id: str(i.id),
            name: str(i.name),
            from: { handle: str(f.handle), name: str(f.name), ...picOf(f.pic) },
            at: typeof i.at === 'number' ? i.at : 0,
          };
        })
    : [];
/** An item as the account sends it (or as kept here); null if it can't be read. */
function itemOf(v: unknown): Item | null {
  if (!isObj(v) || !isItemId(v.id) || typeof v.text !== 'string') return null;
  const n = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
  return {
    id: v.id,
    text: v.text,
    note: str(v.note),
    ticked: v.ticked === true,
    by: typeof v.by === 'string' ? v.by : null,
    added: n(v.added),
    ver: n(v.ver),
    deleted: false,
  };
}
function snapOfKept(v: unknown): Snap | null {
  if (!isObj(v) || !isListId(v.id) || typeof v.name !== 'string' || !isObj(v.items)) return null;
  const items: Items = {};
  for (const x of Object.values(v.items)) {
    const i = itemOf(x);
    if (i) items[i.id] = i;
  }
  return {
    id: v.id,
    name: v.name,
    mine: v.mine === true,
    ver: typeof v.ver === 'number' ? v.ver : 0,
    members: members(v.members),
    items,
  };
}
const opsOf = (v: unknown): Op[] => (Array.isArray(v) ? (v.filter(isObj) as unknown as Op[]) : []);
/** Reads what this phone kept. */
function loadKept(): void {
  try {
    const k = JSON.parse(lsGet(LISTS) ?? 'null') as unknown;
    if (isObj(k)) {
      const snaps = new Map<string, Snap>();
      if (isObj(k.snaps))
        for (const v of Object.values(k.snaps)) {
          const s = snapOfKept(v);
          if (s) snaps.set(s.id, s);
        }
      state = { loaded: false, lists: listMetas(k.lists), invites: invites(k.invites), snaps };
    }
  } catch {
    /* a damaged copy is left: the account has the lists */
  }
  try {
    const q = JSON.parse(lsGet(LISTQ) ?? 'null') as unknown;
    if (isObj(q))
      for (const [id, w] of Object.entries(q))
        if (isListId(id) && isObj(w)) {
          const s = w.sending;
          const taken = Array.isArray(w.taken)
            ? w.taken
                .filter(isObj)
                .flatMap((t) => (typeof t.ver === 'number' ? [{ ver: t.ver, ops: opsOf(t.ops) }] : []))
            : [];
          queue.set(id, {
            ops: opsOf(w.ops),
            ...(isObj(s) && isItemId(s.batch) && typeof s.n === 'number'
              ? { sending: { batch: s.batch, n: s.n } }
              : {}),
            ...(taken.length ? { taken } : {}),
          });
        }
  } catch {
    /* as above */
  }
}
function keep(): void {
  lsPut(LISTS, JSON.stringify({ lists: state.lists, invites: state.invites, snaps: Object.fromEntries(state.snaps) }));
  const q = Object.fromEntries([...queue].filter(([, w]) => w.ops.length || w.taken?.length));
  if (Object.keys(q).length) lsPut(LISTQ, JSON.stringify(q));
  else lsDel(LISTQ);
}
if (typeof localStorage !== 'undefined') loadKept();

/** Counts account changes on this phone: an answer asked for before one is not used (it is the last person's). */
let epoch = 0;
whenAccountChanges(() => {
  state = { ...EMPTY };
  queue = new Map();
  restoring.clear();
  clearVers.clear();
  names = null;
  namesAsked = false;
  epoch++;
  for (const k of [LISTS, LISTQ, LISTRECENT, SHOPNAMES]) lsDel(k);
});

/* ---------- talking to the account ---------- */
type Answer = { status: number; json: Record<string, unknown> };
const NO_REACH = "Can't reach your account. Check your connection and try again.";
async function ask(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<Answer | null> {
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
    const isJson = (r.headers.get('content-type') ?? '').startsWith('application/json');
    // A sign-in to check (a redirect to the sign-in page, 401, or a 403 that isn't the account's): as the rest of the
    // app does, loading the account again asks for it (sync.ts). Not "offline".
    if (r.type === 'opaqueredirect' || r.status === 401 || (r.status === 403 && !isJson)) {
      if (asked === epoch) void pull();
      return { status: -1, json: {} };
    }
    // Any other answer that isn't JSON (the Worker's plain-text 500, a proxy's page) is a server error, as sync.ts
    // treats it: the change waits and the list says offline. Never its own status: a 200 or 404 page would drop the
    // change (final re-check, 1 Jan).
    if (!isJson) return asked === epoch ? { status: Math.max(r.status, 500), json: {} } : { status: -1, json: {} };
    const json = (await r.json()) as unknown;
    if (asked !== epoch) return { status: -1, json: {} };
    return { status: r.status, json: isObj(json) ? json : {} };
  } catch {
    return null;
  }
}
/** Why a change didn't happen, in the app's words ('' for an answer meant for the last person on this phone). */
function whyNot(a: Answer | null): string {
  if (!a) return NO_REACH;
  if (a.status === -1) return '';
  const e = a.json.error;
  if (a.status === 429) return 'Too many tries. Wait a minute, then try again.';
  if (e === 'too many lists') return '20 lists is the most you can have. Delete or leave one first.';
  if (e === 'list full') return '6 people is the most a list can have.';
  if (e === 'their lists are full') return 'They can’t be added to another list right now.';
  if (e === 'bad name') return 'Enter a name of up to 40 characters';
  if (e === 'not found') return 'That person can’t be found';
  if (e === 'wrong account') {
    void pull();
    return 'Your data was changed on another device. Slancio is loading it again.';
  }
  return NO_REACH;
}

/* ---------- what the pages read ---------- */
export const listsState = (): Readonly<State> => state;
export const snapOf = (id: string): Snap | null => (isListId(id) ? (state.snaps.get(id) ?? null) : null);
const myHandle = (): string | null => social.me?.handle ?? null;
/** A list's changes still to show on top of the account's copy: those taken since it was read, then those waiting. */
const onTop = (id: string): Op[] => {
  const w = queue.get(id),
    v = state.snaps.get(id)?.ver ?? 0;
  return [...(w?.taken ?? []).filter((t) => t.ver > v).flatMap((t) => t.ops), ...(w?.ops ?? [])];
};
/** A list's items as shown: the account's copy with this phone's changes on top, a batch's worth at a time as they
 *  will be sent (so many adds waiting keep their order). */
export function itemsOf(id: string): Items {
  if (!isListId(id)) return {};
  const s = state.snaps.get(id);
  let items = s?.items ?? {};
  const ops = onTop(id);
  // Undo of a sent clear (last re-check, 1 Jan): the account's copy no longer has the cleared items, so while their
  // restores are on top they show as they were. Gone once the account's copy has the item again, or has read the
  // restore back (it is no longer on top).
  const back = restoring.get(id);
  if (back) {
    const waiting = new Set(ops.flatMap((o) => (o.k === 'restore' ? [o.id] : [])));
    for (const [i, was] of back) {
      if (items[i] || !waiting.has(i)) back.delete(i);
      else items = { ...items, [i]: was };
    }
    if (!back.size) restoring.delete(id);
  }
  for (let i = 0; i < ops.length; i += OPS_MAX)
    items = applyOps(items, ops.slice(i, i + OPS_MAX), (s?.ver ?? 0) + 1 + i / OPS_MAX, myHandle());
  return items;
}
/** Whether this phone has changes to a list the account hasn't taken yet. */
export const waiting = (id: string): boolean => (queue.get(id)?.ops.length ?? 0) > 0;

/** The list's name and members as last known: its own copy, or the overview's. */
export function listHead(id: string): { name: string; mine: boolean; members: Member[] } | null {
  if (!isListId(id)) return null;
  const s = state.snaps.get(id);
  if (s) return { name: s.name, mine: s.mine, members: s.members.filter((m) => !m.me) };
  const l = state.lists.find((x) => x.id === id);
  return l ? { name: l.name, mine: l.mine, members: l.members } : null;
}

/** A list that has gone for you (deleted, or you were taken off it): forgotten here, changes waiting included. */
/** Why each list went for you, in words, from the account's answer (persona walkthrough, 31 Dec). */
const goneNotes = new Map<string, string>();
/** "You were removed from Weekly shop", "Weekly shop was deleted", or "That list has gone". */
export const goneWords = (id: string): string => goneNotes.get(id) ?? GONE;
function noteGone(id: string, a: Answer): void {
  const name = typeof a.json.name === 'string' ? a.json.name : '';
  goneNotes.set(
    id,
    name && a.json.gone === 'removed'
      ? `You were removed from ${name}`
      : name && a.json.gone === 'deleted'
        ? `${name} was deleted`
        : GONE,
  );
}
function gone(id: string): void {
  offlineFor.delete(id);
  queue.delete(id);
  const snaps = new Map(state.snaps);
  snaps.delete(id);
  state = {
    ...state,
    snaps,
    lists: state.lists.filter((l) => l.id !== id),
    invites: state.invites.filter((i) => i.id !== id),
  };
  keep();
  emit();
}

/** GET /api/lists: your lists and invites. True once loaded. */
export async function loadLists(): Promise<boolean> {
  const a = await ask('GET', '/api/lists');
  if (a?.status !== 200) {
    if (a?.status !== -1 && !state.loaded) {
      state = { ...state, failed: true };
      emit();
    }
    return false;
  }
  const ls = listMetas(a.json.lists);
  const ids = new Set(ls.map((l) => l.id));
  // A list you're no longer on goes from this phone; one still there keeps its copy.
  const snaps = new Map([...state.snaps].filter(([id]) => ids.has(id)));
  for (const id of [...queue.keys()]) if (!ids.has(id)) queue.delete(id);
  const { failed: _f, ...rest } = state;
  state = { ...rest, loaded: true, lists: ls, invites: invites(a.json.invites), snaps };
  keep();
  emit();
  wake();
  return true;
}

/** GET /api/lists/:id[?since]: what changed since this phone last looked. */
export async function pullList(id: string): Promise<'ok' | 'gone' | 'offline'> {
  if (!isListId(id)) return 'gone';
  if (!confirmed) return 'offline';
  const s = state.snaps.get(id);
  const a = await ask('GET', listPath(id, s ? `?since=${s.ver}` : ''));
  if (!a || a.status === -1) return 'offline';
  if (a.status === 404) {
    noteGone(id, a);
    gone(id);
    return 'gone';
  }
  if (a.status !== 200 || !isObj(a.json.list)) return 'offline';
  const l = a.json.list,
    ver = typeof a.json.ver === 'number' ? a.json.ver : 0,
    now = state.snaps.get(id);
  // An answer older than what this phone already has (two asked at once): left.
  if (now && ver < now.ver) return 'ok';
  const items: Items = a.json.full === true || !now ? {} : { ...now.items };
  for (const x of Array.isArray(a.json.items) ? a.json.items : []) {
    if (isObj(x) && x.deleted === true && isItemId(x.id)) delete items[x.id];
    else {
      const i = itemOf(x);
      if (i) items[i.id] = i;
    }
  }
  const snap: Snap = { id, name: str(l.name), mine: l.mine === true, ver, members: members(l.members), items };
  // Taken batches this read holds now leave the top.
  const w = queue.get(id);
  if (w?.taken) w.taken = w.taken.filter((t) => t.ver > ver);
  state = {
    ...state,
    snaps: new Map(state.snaps).set(id, snap),
    lists: state.lists.map((x) =>
      x.id === id ? { ...x, name: snap.name, members: snap.members.filter((m) => !m.me) } : x,
    ),
  };
  keep();
  emit();
  return 'ok';
}

/* ---------- changes ---------- */
/** Lists whose waiting changes couldn't reach the account (no answer at all) the last time they were sent. */
const offlineFor = new Set<string>();
/** Offline with changes waiting: "Offline. Changes will sync when you're back online." */
export const offline = (id: string): boolean => offlineFor.has(id) && waiting(id);
const flushing = new Set<string>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
/** Sends a list's waiting changes, a batch at a time, then asks what changed. Offline, they wait. */
export async function flush(id: string): Promise<'ok' | 'gone' | 'offline'> {
  if (!isListId(id)) return 'gone';
  if (!confirmed || flushing.has(id)) return 'offline';
  const w = queue.get(id);
  if (!w?.ops.length) return 'ok';
  flushing.add(id);
  let sent = false;
  try {
    while (w.ops.length && queue.get(id) === w) {
      if (!w.sending) {
        w.sending = { batch: newId(), n: Math.min(OPS_MAX, w.ops.length) };
        keep();
      }
      const { batch, n } = w.sending;
      const a = await ask('POST', listPath(id, '/ops'), { batch, ops: w.ops.slice(0, n) });
      if (!a || a.status === -1 || a.status === 429 || a.status >= 500) {
        // No signal, or the account failing: said on the list while changes wait (persona walkthrough, 31 Dec).
        if ((!a || a.status >= 500) && !offlineFor.has(id)) {
          offlineFor.add(id);
          emit();
        }
        return 'offline';
      }
      if (offlineFor.delete(id)) emit();
      if (a.status === 404) {
        noteGone(id, a);
        gone(id);
        return 'gone';
      }
      if (a.status === 403 && a.json.error === 'wrong account') {
        void pull();
        return 'offline';
      }
      // Taken (200), or refused as it is (it never can be taken): either way it leaves the queue, so it never sticks.
      const ver = typeof a.json.ver === 'number' ? a.json.ver : null;
      const rest = w.ops.slice(n);
      if (ver !== null) {
        w.taken = [...(w.taken ?? []), { ver, ops: w.ops.slice(0, n) }];
        for (const o of w.ops.slice(0, n)) if (o.k === 'clear') clearVers.set(clearKey(id, o), ver);
      }
      w.ops = ver === null ? rest : afterAck(rest, ver);
      delete w.sending;
      keep();
      sent = true;
    }
  } finally {
    flushing.delete(id);
  }
  return sent ? pullList(id) : 'ok';
}
/** Sends soon, so a few quick taps go as one batch. */
function soon(id: string): void {
  clearTimeout(timers.get(id));
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id);
      void flush(id);
    }, 600),
  );
}
/** One change, shown at once and queued. */
function act(id: string, op: Op): void {
  if (!isListId(id)) return;
  const w = queue.get(id) ?? { ops: [] };
  queue.set(id, w);
  w.ops = [...w.ops, op];
  keep();
  emit();
  soon(id);
}
/** The ver to send as `seen` for an item: -1 ("after my own change") while a change to it waits here; else the newest
 *  ver this phone knows it at (its copy, or a batch of this phone's the account took since). */
function seenFor(id: string, item: string): number {
  const w = queue.get(id),
    hits = (o: Op): boolean => (o.k === 'clear' ? o.items.some((x) => x.id === item) : o.id === item);
  if ((w?.ops ?? []).some(hits)) return -1;
  const vs = [
    state.snaps.get(id)?.items[item]?.ver ?? 0,
    ...(w?.taken ?? []).filter((t) => t.ops.some(hits)).map((t) => t.ver),
  ];
  return Math.max(...vs);
}
const liveCount = (id: string): number => Object.values(itemsOf(id)).filter((i) => !i.deleted).length;

/** Adds an item, at the end of the list. True, or why not. */
export function addItem(id: string, text: string, note = ''): true | string {
  const t = cleanText(text),
    n = cleanText(note);
  if (!isListId(id)) return GONE;
  if (!t) return 'Type what to get';
  if (n === null) return 'Keep the note to 120 characters';
  if (liveCount(id) >= MAX_ITEMS) return `${MAX_ITEMS} items is the most a list can hold. Clear ticked items first.`;
  // At the limit the box has cut what was typed or pasted: one that is then the same as an item there is refused,
  // not added as a copy (persona walkthrough, 31 Dec).
  if (
    [...t].length >= TEXT_MAX &&
    Object.values(itemsOf(id)).some(
      (i) => !i.deleted && i.text.toLocaleLowerCase('en-GB') === t.toLocaleLowerCase('en-GB'),
    )
  )
    return `That’s already on the list. Only the first ${TEXT_MAX} characters are kept.`;
  act(id, { k: 'add', id: newId(), text: t, note: n });
  remember(t);
  return true;
}
export function editItem(id: string, item: string, ch: { text?: string; note?: string }): true | string {
  if (!isListId(id)) return GONE;
  const was = itemsOf(id)[item];
  if (!was) return true;
  const op: Op & { k: 'edit' } = { k: 'edit', id: item };
  if (ch.text !== undefined) {
    const t = cleanText(ch.text);
    if (!t) return 'Type what to get';
    if (t !== was.text) op.text = t;
  }
  if (ch.note !== undefined) {
    const n = cleanText(ch.note);
    if (n === null) return 'Keep the note to 120 characters';
    if (n !== was.note) op.note = n;
  }
  if (op.text === undefined && op.note === undefined) return true;
  act(id, op);
  return true;
}
export function tickItem(id: string, item: string, on: boolean): void {
  act(id, { k: on ? 'tick' : 'untick', id: item });
}
/** Deletes an item; the answer undoes it (an edit brings a deleted item back). */
export function deleteItem(id: string, item: string): () => void {
  if (!isListId(id)) return () => {};
  const was = itemsOf(id)[item];
  act(id, { k: 'delete', id: item, seen: seenFor(id, item) });
  return () => {
    if (was) act(id, { k: 'edit', id: item, text: was.text });
  };
}
/** The ver each clear this phone sent was taken at, for its Undo (kept after a read drops `taken`). This session only:
 *  an Undo never outlives the page. */
const clearVers = new Map<string, number>();
const clearKey = (id: string, o: { items: { id: string }[] }): string => `${id} ${o.items.map((x) => x.id).join(' ')}`;
/** Per list, the items a sent clear took that its Undo is bringing back, as they were (shown by itemsOf). */
const restoring = new Map<string, Map<string, Item>>();
/** Clears the ticked items this phone can see, each at the ver it knows (review, 31 Dec). */
export function clearTicked(id: string): { n: number; undo: () => void } | null {
  if (!isListId(id)) return null;
  const ticked = Object.values(itemsOf(id)).filter((i) => i.ticked && !i.deleted);
  if (!ticked.length) return null;
  const clearedIds = ticked.map((i) => i.id);
  act(id, { k: 'clear', items: ticked.map((i) => ({ id: i.id, seen: seenFor(id, i.id) })) });
  // Undo (final re-check, 1 Jan). Not sent yet: the clear just leaves the queue, and nothing goes to the account.
  // Sent: a restore for each item, which brings it back only if that clear took it and nobody has changed it since
  // (its ver still the clear's: known once taken, else -1 until then, as afterAck does for seen).
  const key = `${id} ${clearedIds.join(' ')}`;
  clearVers.delete(key);
  const same = (o: Op): boolean => o.k === 'clear' && clearKey(id, o) === key;
  return {
    n: ticked.length,
    undo: () => {
      const w = queue.get(id);
      const i = w ? w.ops.findIndex(same) : -1;
      if (w && i >= (w.sending?.n ?? 0)) {
        w.ops = w.ops.filter((_, n) => n !== i);
        keep();
        emit();
        return;
      }
      // Taken: its ver. On its way: -1, rewritten to its ver on the ack. Neither (gone with the list): nothing to undo.
      const ver = clearVers.get(key) ?? (i >= 0 ? -1 : null);
      if (ver === null) return;
      const back = restoring.get(id) ?? new Map<string, Item>();
      for (const i of ticked) back.set(i.id, i);
      restoring.set(id, back);
      for (const i of clearedIds) act(id, { k: 'restore', id: i, at: ver });
    },
  };
}

/* ---------- the list itself, and sharing ---------- */
async function change(method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<Answer | string> {
  const a = await ask(method, path, body);
  return a?.status === 200 ? a : whyNot(a);
}
/** A new list: its id, or why not. */
export async function createList(name: string): Promise<{ id: string } | string> {
  const n = listName(name);
  if (!n) return 'Enter a name of up to 40 characters';
  const a = await change('POST', '/api/lists', { name: n });
  if (typeof a === 'string') return a;
  const id = str(a.json.id);
  if (!isListId(id)) return NO_REACH;
  state = {
    ...state,
    lists: [...state.lists, { id, name: n, mine: true, members: [] }],
    snaps: new Map(state.snaps).set(id, { id, name: n, mine: true, ver: 0, members: [], items: {} }),
  };
  keep();
  emit();
  return { id };
}
export async function renameList(id: string, name: string): Promise<true | string> {
  const n = listName(name);
  if (!isListId(id)) return GONE;
  if (!n) return 'Enter a name of up to 40 characters';
  const a = await change('PATCH', listPath(id), { name: n });
  if (typeof a === 'string') return a;
  const s = state.snaps.get(id);
  state = {
    ...state,
    lists: state.lists.map((l) => (l.id === id ? { ...l, name: n } : l)),
    snaps: s ? new Map(state.snaps).set(id, { ...s, name: n }) : state.snaps,
  };
  keep();
  emit();
  return true;
}
/** Delete (yours) or leave (someone else's). */
export async function dropList(id: string, mine: boolean): Promise<true | string> {
  if (!isListId(id)) return GONE;
  const a = mine ? await change('DELETE', listPath(id)) : await change('POST', listPath(id, '/leave'), {});
  if (typeof a === 'string') return a;
  gone(id);
  return true;
}
export async function invite(id: string, handle: string): Promise<true | string> {
  if (!isListId(id)) return GONE;
  const a = await change('POST', listPath(id, '/invite'), { handle });
  if (typeof a === 'string') return a;
  await pullList(id);
  return true;
}
export async function removeMember(id: string, handle: string): Promise<true | string> {
  if (!isListId(id)) return GONE;
  const a = await change('POST', listPath(id, '/remove'), { handle });
  if (typeof a === 'string') return a;
  await pullList(id);
  return true;
}
/** Accept or decline an invite. */
export async function answerInvite(id: string, yes: boolean): Promise<true | string> {
  if (!isListId(id)) return GONE;
  const a = await change('POST', listPath(id, yes ? '/accept' : '/decline'), {});
  if (typeof a === 'string' && a !== 'That person can’t be found') return a;
  state = { ...state, invites: state.invites.filter((i) => i.id !== id) };
  emit();
  await loadLists();
  return typeof a === 'string' ? GONE : true;
}

/* ---------- the add box's suggestions ---------- */
let names: string[] | null = null,
  namesAsked = false;
const low = (t: string): string => t.toLocaleLowerCase('en-GB');
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
function keptNames(): string[] {
  try {
    const k = JSON.parse(lsGet(SHOPNAMES) ?? 'null') as unknown;
    return isObj(k) ? strings(k.names) : [];
  } catch {
    return [];
  }
}
/** The shop names of the live recipes: once a session from the account, kept for offline. */
export async function loadShopNames(): Promise<void> {
  names ??= keptNames();
  if (namesAsked || !confirmed) return;
  namesAsked = true;
  const a = await ask('GET', '/api/lists/names');
  if (a?.status !== 200 || !Array.isArray(a.json.names)) return;
  names = strings(a.json.names);
  lsPut(SHOPNAMES, JSON.stringify({ import: a.json.import ?? null, names }));
  emit();
}
function recents(): string[] {
  try {
    return strings(JSON.parse(lsGet(LISTRECENT) ?? '[]'));
  } catch {
    return [];
  }
}
/** Keeps an item for the suggestions (the last 50, newest first). */
function remember(t: string): void {
  lsPut(LISTRECENT, JSON.stringify([t, ...recents().filter((r) => low(r) !== low(t))].slice(0, 50)));
}
export interface Suggestion {
  text: string;
  recent: boolean;
  /** Where the typed letters are in `text`. */
  at: number;
}
/** Up to 6 suggestions for what's typed (2 letters or more): things you added before first, then shop names starting
 *  with it, then ones with a word starting with it. Not what's on the list to get already. */
export function suggest(q: string, onList: readonly string[] = []): Suggestion[] {
  const k = low(q.trim());
  if (k.length < 2) return [];
  const skip = new Set(onList.map(low));
  const out: Suggestion[] = [];
  const add = (text: string, recent: boolean): void => {
    const l = low(text);
    if (skip.has(l) || out.length >= 6) return;
    const at = l.startsWith(k) ? 0 : l.indexOf(` ${k}`) + 1;
    if (at === 0 && !l.startsWith(k)) return;
    skip.add(l);
    out.push({ text, recent, at });
  };
  for (const r of recents()
    .filter((x) => low(x).startsWith(k))
    .slice(0, 2))
    add(r, true);
  const ns = names ?? keptNames();
  for (const x of ns) if (low(x).startsWith(k)) add(x, false);
  for (const x of ns) if (low(x).includes(` ${k}`)) add(x, false);
  return out;
}

/* ---------- coming back, and going online ---------- */
/** The list on screen (ListPage), asked again on coming back to the app. */
let onScreen: string | null = null;
export function showing(id: string | null): void {
  onScreen = isListId(id) ? id : null;
}
/** Sends anything waiting, then asks what changed: the open list's 5-second look. 'gone': the list has gone for you. */
export function refresh(id: string): Promise<'ok' | 'gone' | 'offline'> {
  if (!isListId(id)) return Promise.resolve('gone');
  return waiting(id) ? flush(id) : pullList(id);
}
/** Sends every list's waiting changes, and looks at the open one: on going online, coming back to the app, once the
 *  account has answered at the start (review, 31 Dec), and after the lists load. */
function wake(): void {
  for (const [id, w] of queue) if (w.ops.length) void flush(id);
  if (onScreen) void refresh(onScreen);
}
if (typeof window !== 'undefined') window.addEventListener('online', wake);
whenLoaded(wake);
if (typeof document !== 'undefined')
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') wake();
  });

/** For tests: this module's memory as on a fresh start. */
export function _resetListsForTest(): void {
  state = { ...EMPTY };
  queue = new Map();
  names = null;
  namesAsked = false;
  for (const t of timers.values()) clearTimeout(t);
  timers.clear();
  if (typeof localStorage !== 'undefined') loadKept();
}

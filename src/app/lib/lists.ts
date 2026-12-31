// Shopping lists in the app (31 Dec; routes in src/worker/lists.ts, rules in src/shared/lists.ts). Each change shows at
// once and is queued on this phone, so a list works with no signal in the shop; the queue goes to the account when it
// can, one batch (up to 25 changes) at a time, each with an id made here so sending it again changes nothing. An open
// list asks the account for what changed on opening, on coming back to the app and every 5 seconds (ListPage). What is
// shown is the account's copy with this phone's changes still waiting put on top (shared applyOps), so a change
// someone else made meanwhile wins where the rules say it does (an edit beats a delete). The lists, each list opened
// and the queue are kept on this phone (storage.ts LISTS, LISTQ) and go when someone else signs in.
import {
  afterAck,
  type Aisle,
  applyOps,
  cleanText,
  isAisle,
  isItemId,
  isListId,
  type Item,
  type Items,
  listName,
  MAX_ITEMS,
  newId,
  type Op,
  OPS_MAX,
} from '../../shared/lists.ts';
import { emit } from './events.ts';
import { social } from './social.ts';
import { LISTQ, LISTRECENT, LISTS, lsDel, lsGet, lsPut, SHOPNAMES } from './storage.ts';
import { account, confirmed, pull, whenAccountChanges } from './sync.ts';

export interface Member {
  handle: string;
  name: string;
  pic?: number;
  status: 'invited' | 'member';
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
  snaps: Record<string, Snap>;
}
interface Waiting {
  ops: Op[];
  /** The batch on its way: its id and how many of `ops` it holds (sent again as it was until taken). */
  sending?: { batch: string; n: number };
}

const EMPTY: State = { loaded: false, lists: [], invites: [], snaps: {} };
let state: State = { ...EMPTY };
let queue: Record<string, Waiting> = {};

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
                status: m.status === 'invited' ? 'invited' : 'member',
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
    aisle: isAisle(v.aisle) ? v.aisle : 'other',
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
      const snaps: Record<string, Snap> = {};
      if (isObj(k.snaps))
        for (const v of Object.values(k.snaps)) {
          const s = snapOfKept(v);
          if (s) snaps[s.id] = s;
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
          queue[id] = {
            ops: opsOf(w.ops),
            ...(isObj(s) && isItemId(s.batch) && typeof s.n === 'number'
              ? { sending: { batch: s.batch, n: s.n } }
              : {}),
          };
        }
  } catch {
    /* as above */
  }
}
function keep(): void {
  lsPut(LISTS, JSON.stringify({ lists: state.lists, invites: state.invites, snaps: state.snaps }));
  const q = Object.fromEntries(Object.entries(queue).filter(([, w]) => w.ops.length));
  if (Object.keys(q).length) lsPut(LISTQ, JSON.stringify(q));
  else lsDel(LISTQ);
}
if (typeof localStorage !== 'undefined') loadKept();

/** Counts account changes on this phone: an answer asked for before one is not used (it is the last person's). */
let epoch = 0;
whenAccountChanges(() => {
  state = { ...EMPTY };
  queue = {};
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
    if (!(r.headers.get('content-type') ?? '').startsWith('application/json')) return null;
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
  if (e === 'their lists are full') return 'They have 20 lists already.';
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
export const snapOf = (id: string): Snap | null => state.snaps[id] ?? null;
const myHandle = (): string | null => social.me?.handle ?? null;
/** A list's items as shown: the account's copy with this phone's waiting changes on top. */
export function itemsOf(id: string): Items {
  const s = state.snaps[id];
  const ops = queue[id]?.ops ?? [];
  return ops.length ? applyOps(s?.items ?? {}, ops, (s?.ver ?? 0) + 1, myHandle()) : (s?.items ?? {});
}
/** Whether this phone has changes to a list the account hasn't taken yet. */
export const waiting = (id: string): boolean => (queue[id]?.ops.length ?? 0) > 0;

/** The list's name and members as last known: its own copy, or the overview's. */
export function listHead(id: string): { name: string; mine: boolean; members: Member[] } | null {
  const s = state.snaps[id];
  if (s) return { name: s.name, mine: s.mine, members: s.members.filter((m) => !m.me) };
  const l = state.lists.find((x) => x.id === id);
  return l ? { name: l.name, mine: l.mine, members: l.members } : null;
}

/** A list that has gone for you (deleted, or you were taken off it): forgotten here, changes waiting included. */
function gone(id: string): void {
  delete state.snaps[id];
  delete queue[id];
  state = {
    ...state,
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
  const snaps = Object.fromEntries(Object.entries(state.snaps).filter(([id]) => ids.has(id)));
  for (const id of Object.keys(queue)) if (!ids.has(id)) delete queue[id];
  const { failed: _f, ...rest } = state;
  state = { ...rest, loaded: true, lists: ls, invites: invites(a.json.invites), snaps };
  keep();
  emit();
  return true;
}

/** GET /api/lists/:id[?since]: what changed since this phone last looked. */
export async function pullList(id: string): Promise<'ok' | 'gone' | 'offline'> {
  if (!confirmed) return 'offline';
  const s = state.snaps[id];
  const a = await ask('GET', `/api/lists/${id}${s ? `?since=${s.ver}` : ''}`);
  if (!a || a.status === -1) return 'offline';
  if (a.status === 404) {
    gone(id);
    return 'gone';
  }
  if (a.status !== 200 || !isObj(a.json.list)) return 'offline';
  const l = a.json.list,
    ver = typeof a.json.ver === 'number' ? a.json.ver : 0,
    now = state.snaps[id];
  // An answer older than what this phone already has (two asked at once): left.
  if (now && ver < now.ver) return 'ok';
  const items: Items = a.json.full === true || !now ? {} : { ...now.items };
  for (const x of Array.isArray(a.json.items) ? a.json.items : []) {
    if (isObj(x) && x.deleted === true && typeof x.id === 'string') delete items[x.id];
    else {
      const i = itemOf(x);
      if (i) items[i.id] = i;
    }
  }
  const snap: Snap = { id, name: str(l.name), mine: l.mine === true, ver, members: members(l.members), items };
  state = {
    ...state,
    snaps: { ...state.snaps, [id]: snap },
    lists: state.lists.map((x) =>
      x.id === id ? { ...x, name: snap.name, members: snap.members.filter((m) => !m.me) } : x,
    ),
  };
  keep();
  emit();
  return 'ok';
}

/* ---------- changes ---------- */
const flushing = new Set<string>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
/** Sends a list's waiting changes, a batch at a time, then asks what changed. Offline, they wait. */
export async function flush(id: string): Promise<void> {
  if (!confirmed || flushing.has(id)) return;
  const w = queue[id];
  if (!w?.ops.length) return;
  flushing.add(id);
  let sent = false;
  try {
    while (w.ops.length && queue[id] === w) {
      if (!w.sending) {
        w.sending = { batch: newId(), n: Math.min(OPS_MAX, w.ops.length) };
        keep();
      }
      const { batch, n } = w.sending;
      const a = await ask('POST', `/api/lists/${id}/ops`, { batch, ops: w.ops.slice(0, n) });
      if (!a || a.status === -1 || a.status === 429 || a.status >= 500) return;
      if (a.status === 404) {
        gone(id);
        return;
      }
      if (a.status === 403 && a.json.error === 'wrong account') {
        void pull();
        return;
      }
      // Taken (200), or refused as it is (it never can be taken): either way it leaves the queue, so it never sticks.
      const ver = typeof a.json.ver === 'number' ? a.json.ver : null;
      const rest = w.ops.slice(n);
      w.ops = ver === null ? rest : afterAck(rest, ver);
      delete w.sending;
      keep();
      sent = true;
    }
  } finally {
    flushing.delete(id);
  }
  if (sent) await pullList(id);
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
  const w = (queue[id] ??= { ops: [] });
  w.ops = [...w.ops, op];
  keep();
  emit();
  soon(id);
}
/** Whether a change for this item is still waiting here (its `seen` is then "after my own change"). */
const touched = (id: string, item: string): boolean =>
  (queue[id]?.ops ?? []).some((o) => o.k === 'clear' || o.id === item);
const liveCount = (id: string): number => Object.values(itemsOf(id)).filter((i) => !i.deleted).length;

/** Adds an item; its aisle from the shop names or what you added before, else Other. True, or why not. */
export function addItem(id: string, text: string, note = ''): true | string {
  const t = cleanText(text),
    n = cleanText(note);
  if (!t) return 'Type what to get';
  if (n === null) return 'Keep the note to 120 characters';
  if (liveCount(id) >= MAX_ITEMS) return `${MAX_ITEMS} items is the most a list can hold. Clear ticked items first.`;
  const aisle = aisleFor(t);
  act(id, { k: 'add', id: newId(), text: capital(t), note: n, aisle });
  remember(capital(t), aisle);
  return true;
}
export function editItem(id: string, item: string, ch: { text?: string; note?: string; aisle?: Aisle }): true | string {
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
  if (ch.aisle && ch.aisle !== was.aisle) op.aisle = ch.aisle;
  if (op.text === undefined && op.note === undefined && op.aisle === undefined) return true;
  act(id, op);
  if (op.aisle) remember(op.text ?? was.text, op.aisle);
  return true;
}
export function tickItem(id: string, item: string, on: boolean): void {
  act(id, { k: on ? 'tick' : 'untick', id: item });
}
export function deleteItem(id: string, item: string): void {
  const s = state.snaps[id]?.items[item];
  act(id, { k: 'delete', id: item, seen: touched(id, item) || !s ? -1 : s.ver });
}
export function clearTicked(id: string): void {
  act(id, { k: 'clear', seen: (queue[id]?.ops.length ?? 0) > 0 ? -1 : (state.snaps[id]?.ver ?? 0) });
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
    snaps: { ...state.snaps, [id]: { id, name: n, mine: true, ver: 0, members: [], items: {} } },
  };
  keep();
  emit();
  return { id };
}
export async function renameList(id: string, name: string): Promise<true | string> {
  const n = listName(name);
  if (!n) return 'Enter a name of up to 40 characters';
  const a = await change('PATCH', `/api/lists/${id}`, { name: n });
  if (typeof a === 'string') return a;
  const s = state.snaps[id];
  state = {
    ...state,
    lists: state.lists.map((l) => (l.id === id ? { ...l, name: n } : l)),
    snaps: s ? { ...state.snaps, [id]: { ...s, name: n } } : state.snaps,
  };
  keep();
  emit();
  return true;
}
/** Delete (yours) or leave (someone else's). */
export async function dropList(id: string, mine: boolean): Promise<true | string> {
  const a = mine ? await change('DELETE', `/api/lists/${id}`) : await change('POST', `/api/lists/${id}/leave`, {});
  if (typeof a === 'string') return a;
  gone(id);
  return true;
}
export async function invite(id: string, handle: string): Promise<true | string> {
  const a = await change('POST', `/api/lists/${id}/invite`, { handle });
  if (typeof a === 'string') return a;
  await pullList(id);
  return true;
}
export async function removeMember(id: string, handle: string): Promise<true | string> {
  const a = await change('POST', `/api/lists/${id}/remove`, { handle });
  if (typeof a === 'string') return a;
  await pullList(id);
  return true;
}
/** Accept or decline an invite. */
export async function answerInvite(id: string, yes: boolean): Promise<true | string> {
  const a = await change('POST', `/api/lists/${id}/${yes ? 'accept' : 'decline'}`, {});
  if (typeof a === 'string' && a !== 'That person can’t be found') return a;
  state = { ...state, invites: state.invites.filter((i) => i.id !== id) };
  emit();
  await loadLists();
  return typeof a === 'string' ? 'That list has gone' : true;
}

/* ---------- the add box's suggestions ---------- */
type Name = { n: string; a: Aisle };
let names: Name[] | null = null,
  namesAsked = false;
const capital = (t: string): string => (t ? t[0]?.toLocaleUpperCase('en-GB') + t.slice(1) : t);
function keptNames(): Name[] {
  try {
    const k = JSON.parse(lsGet(SHOPNAMES) ?? 'null') as unknown;
    return isObj(k) && Array.isArray(k.names) ? namesOf(k.names) : [];
  } catch {
    return [];
  }
}
const namesOf = (v: unknown[]): Name[] =>
  v.filter(isObj).flatMap((x) => (typeof x.n === 'string' && isAisle(x.a) ? [{ n: x.n, a: x.a }] : []));
/** The shop names of the live recipes: once a session from the account, kept for offline. */
export async function loadShopNames(): Promise<void> {
  names ??= keptNames();
  if (namesAsked || !confirmed) return;
  namesAsked = true;
  const a = await ask('GET', '/api/lists/names');
  if (a?.status !== 200 || !Array.isArray(a.json.names)) return;
  names = namesOf(a.json.names);
  lsPut(SHOPNAMES, JSON.stringify({ import: a.json.import ?? null, names }));
  emit();
}
type Recent = { t: string; a: Aisle };
function recents(): Recent[] {
  try {
    const v = JSON.parse(lsGet(LISTRECENT) ?? '[]') as unknown;
    return Array.isArray(v)
      ? v.filter(isObj).flatMap((x) => (typeof x.t === 'string' && isAisle(x.a) ? [{ t: x.t, a: x.a }] : []))
      : [];
  } catch {
    return [];
  }
}
/** Keeps an item for the suggestions (the last 50, newest first). */
function remember(t: string, a: Aisle): void {
  const k = t.toLocaleLowerCase('en-GB');
  lsPut(
    LISTRECENT,
    JSON.stringify([{ t, a }, ...recents().filter((r) => r.t.toLocaleLowerCase('en-GB') !== k)].slice(0, 50)),
  );
}
/** The aisle for something typed: as you filed it before, or as the recipes file it, else Other. */
export function aisleFor(t: string): Aisle {
  const k = t.trim().toLocaleLowerCase('en-GB');
  const r = recents().find((x) => x.t.toLocaleLowerCase('en-GB') === k);
  if (r) return r.a;
  return (names ?? keptNames()).find((x) => x.n.toLocaleLowerCase('en-GB') === k)?.a ?? 'other';
}
export interface Suggestion {
  text: string;
  aisle: Aisle;
  recent: boolean;
  /** Where the typed letters are in `text`. */
  at: number;
}
/** Up to 6 suggestions for what's typed (2 letters or more): things you added before first, then shop names starting
 *  with it, then ones with a word starting with it. Not what's on the list to get already. */
export function suggest(q: string, onList: readonly string[] = []): Suggestion[] {
  const k = q.trim().toLocaleLowerCase('en-GB');
  if (k.length < 2) return [];
  const skip = new Set(onList.map((t) => t.toLocaleLowerCase('en-GB')));
  const out: Suggestion[] = [];
  const add = (text: string, aisle: Aisle, recent: boolean): void => {
    const low = text.toLocaleLowerCase('en-GB');
    if (skip.has(low) || out.length >= 6) return;
    const at = low.startsWith(k) ? 0 : low.indexOf(` ${k}`) + 1;
    if (at < 0 || (at === 0 && !low.startsWith(k))) return;
    skip.add(low);
    out.push({ text: capital(text), aisle, recent, at });
  };
  const rs = recents();
  for (const r of rs.filter((x) => x.t.toLocaleLowerCase('en-GB').startsWith(k)).slice(0, 2)) add(r.t, r.a, true);
  const ns = names ?? keptNames();
  for (const x of ns) if (x.n.toLocaleLowerCase('en-GB').startsWith(k)) add(x.n, x.a, false);
  for (const x of ns) if (x.n.toLocaleLowerCase('en-GB').includes(` ${k}`)) add(x.n, x.a, false);
  return out;
}

/* ---------- coming back, and going online ---------- */
/** The list on screen (ListPage), asked again on coming back to the app. */
let onScreen: string | null = null;
export function showing(id: string | null): void {
  onScreen = id;
}
/** Sends anything waiting, then asks what changed: the open list's 5-second look. */
export async function refresh(id: string): Promise<void> {
  if (waiting(id)) await flush(id);
  else await pullList(id);
}
function wake(): void {
  for (const id of Object.keys(queue)) if (queue[id]?.ops.length) void flush(id);
  if (onScreen) void refresh(onScreen);
}
if (typeof window !== 'undefined') window.addEventListener('online', wake);
if (typeof document !== 'undefined')
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') wake();
  });

/** For tests: this module's memory as on a fresh start. */
export function _resetListsForTest(): void {
  state = { ...EMPTY };
  queue = {};
  names = null;
  namesAsked = false;
  for (const t of timers.values()) clearTimeout(t);
  timers.clear();
  if (typeof localStorage !== 'undefined') loadKept();
}

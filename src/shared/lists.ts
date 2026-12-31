// Shopping lists (31 Dec): what a list, an item and a change to it may be, and how changes are merged. Shared by the
// app (which shows a change at once and queues it, lib/lists.ts) and the Worker (which applies it, worker/lists.ts), so
// both clean and merge the same way. The Worker applies each change in SQL; `applyOps` here is the same rule in code,
// and a test holds the two together.
//
// The merge, per list, in the order the server takes the changes (one `ver` per batch of changes):
//  * add: makes the item once; the same item id again changes nothing (a batch sent twice is a no-op).
//  * edit: changes only the fields sent, so two people editing different fields both keep theirs; and brings back a
//    deleted item (an edit beats a delete).
//  * tick, untick: on an item that is there.
//  * delete: only if nobody has changed the item since the person deleting last saw it (`seen`, its `ver` then), so an
//    edit or a tick made meanwhile wins, whichever order they arrive in. `seen` -1: "after my own latest change", the
//    batch's own ver once it is sent.
//  * clear: deletes the ticked items, on the same rule, by the list's `ver` the person last saw.

/** The most lists one person can have (their own, ones shared with them and invites waiting). */
export const MAX_LISTS = 20;
/** The most items on a list at once (deleted ones not counted). */
export const MAX_ITEMS = 300;
/** The most people on a list, its owner and invites included. */
export const MAX_MEMBERS = 6;
/** An item's text and its note or amount, in characters. */
export const TEXT_MAX = 120;
/** A list's name, in characters. */
export const NAME_MAX = 40;
/** The most changes in one batch sent to the server. */
export const OPS_MAX = 25;

/** The aisles, in the order a shop is walked: the recipe kitchen's seven (recipes/exportcheck.ts AISLES), then Other. */
export const AISLE_ORDER = ['veg', 'bakery', 'meat', 'dairy', 'chilled', 'cupboard', 'frozen', 'other'] as const;
export type Aisle = (typeof AISLE_ORDER)[number];
export const AISLE_WORDS: Readonly<Record<Aisle, string>> = {
  veg: 'Fruit and veg',
  bakery: 'Bakery',
  meat: 'Meat and fish',
  dairy: 'Dairy and eggs',
  chilled: 'Chilled',
  cupboard: 'Cupboard',
  frozen: 'Frozen',
  other: 'Other',
};
export const isAisle = (v: unknown): v is Aisle =>
  typeof v === 'string' && (AISLE_ORDER as readonly string[]).includes(v);

/** An id made on the phone (an item's, or a batch's): letters, digits, - and _. */
const ID = /^[A-Za-z0-9_-]{16,24}$/;
export const isItemId = (v: unknown): v is string => typeof v === 'string' && ID.test(v);
/** A list's id, made by the server. */
export const isListId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{16}$/.test(v);
/** A new random id for an item or a batch (16 characters). */
export function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return btoa(String.fromCharCode(...b))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** Control characters, and line and paragraph separators. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what this matches
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
/** Text as kept: NFC, no control characters, spaces folded, trimmed. Null if it is too long (in characters) or not a
 *  string; '' if nothing is left. */
export function cleanText(v: unknown, max = TEXT_MAX): string | null {
  if (typeof v !== 'string') return null;
  const s = v.normalize('NFC').replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();
  return [...s].length > max ? null : s;
}
/** A list's name: 1 to 40 characters. */
export function listName(v: unknown): string | null {
  const s = cleanText(v, NAME_MAX);
  return s ? s : null;
}

export type Op =
  | { k: 'add'; id: string; text: string; note: string; aisle: Aisle }
  | { k: 'edit'; id: string; text?: string; note?: string; aisle?: Aisle }
  | { k: 'tick' | 'untick'; id: string }
  | { k: 'delete'; id: string; seen: number }
  | { k: 'clear'; seen: number };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const onlyKeys = (o: Record<string, unknown>, keys: readonly string[]): boolean =>
  Object.keys(o).every((k) => keys.includes(k));
const isSeen = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= -1;

/** One change as sent, checked strictly; null if anything about it is wrong. */
export function parseOp(v: unknown): Op | null {
  if (!isObj(v)) return null;
  switch (v.k) {
    case 'add': {
      if (!onlyKeys(v, ['k', 'id', 'text', 'note', 'aisle']) || !isItemId(v.id)) return null;
      const text = cleanText(v.text),
        note = v.note === undefined ? '' : cleanText(v.note);
      if (!text || note === null) return null;
      const aisle = v.aisle === undefined ? 'other' : v.aisle;
      return isAisle(aisle) ? { k: 'add', id: v.id, text, note, aisle } : null;
    }
    case 'edit': {
      if (!onlyKeys(v, ['k', 'id', 'text', 'note', 'aisle']) || !isItemId(v.id)) return null;
      const op: Op = { k: 'edit', id: v.id };
      if (v.text !== undefined) {
        const t = cleanText(v.text);
        if (!t) return null;
        op.text = t;
      }
      if (v.note !== undefined) {
        const n = cleanText(v.note);
        if (n === null) return null;
        op.note = n;
      }
      if (v.aisle !== undefined) {
        if (!isAisle(v.aisle)) return null;
        op.aisle = v.aisle;
      }
      return op.text === undefined && op.note === undefined && op.aisle === undefined ? null : op;
    }
    case 'tick':
    case 'untick':
      return onlyKeys(v, ['k', 'id']) && isItemId(v.id) ? { k: v.k, id: v.id } : null;
    case 'delete':
      return onlyKeys(v, ['k', 'id', 'seen']) && isItemId(v.id) && isSeen(v.seen)
        ? { k: 'delete', id: v.id, seen: v.seen }
        : null;
    case 'clear':
      return onlyKeys(v, ['k', 'seen']) && isSeen(v.seen) ? { k: 'clear', seen: v.seen } : null;
    default:
      return null;
  }
}
/** A batch as sent: its id and 1 to 25 changes, every one valid; null otherwise. */
export function parseOps(v: unknown): { batch: string; ops: Op[] } | null {
  if (!isObj(v) || !onlyKeys(v, ['batch', 'ops']) || !isItemId(v.batch) || !Array.isArray(v.ops)) return null;
  if (v.ops.length < 1 || v.ops.length > OPS_MAX) return null;
  const ops = v.ops.map(parseOp);
  return ops.every((o): o is Op => o !== null) ? { batch: v.batch, ops } : null;
}

export interface Item {
  id: string;
  text: string;
  note: string;
  aisle: Aisle;
  ticked: boolean;
  /** Who added it (a handle on the phone; the Worker keeps the account), or null. */
  by: string | null;
  /** Its place in its aisle: the list's ver when it was added, times ADDED_STEP, plus its place in that batch. */
  added: number;
  /** The list's ver when it last changed. */
  ver: number;
  deleted: boolean;
}
export type Items = Record<string, Item>;
/** More than OPS_MAX, so the adds of one batch keep their order. */
export const ADDED_STEP = 32;

/** Applies a batch of changes as the server does, stamped `ver`, by `by`. A new object; `items` is not changed. */
export function applyOps(items: Items, ops: readonly Op[], ver: number, by: string | null): Items {
  const out: Items = { ...items };
  const live = (): number => Object.values(out).filter((i) => !i.deleted).length;
  const seenOf = (s: number): number => (s === -1 ? ver : s);
  for (const [n, op] of ops.entries()) {
    if (op.k === 'clear') {
      for (const [id, i] of Object.entries(out))
        if (i.ticked && !i.deleted && i.ver <= seenOf(op.seen)) out[id] = { ...i, deleted: true, ver };
      continue;
    }
    const i = out[op.id];
    if (op.k === 'add') {
      if (!i && live() < MAX_ITEMS)
        out[op.id] = {
          id: op.id,
          text: op.text,
          note: op.note,
          aisle: op.aisle,
          ticked: false,
          by,
          added: ver * ADDED_STEP + n,
          ver,
          deleted: false,
        };
      continue;
    }
    if (!i) continue;
    if (op.k === 'edit') {
      if (i.deleted && live() >= MAX_ITEMS) continue;
      out[op.id] = {
        ...i,
        ...(op.text !== undefined ? { text: op.text } : {}),
        ...(op.note !== undefined ? { note: op.note } : {}),
        ...(op.aisle !== undefined ? { aisle: op.aisle } : {}),
        deleted: false,
        ver,
      };
    } else if (op.k === 'tick' || op.k === 'untick') {
      if (!i.deleted) out[op.id] = { ...i, ticked: op.k === 'tick', ver };
    } else if (op.k === 'delete') {
      if (!i.deleted && i.ver <= seenOf(op.seen)) out[op.id] = { ...i, deleted: true, ver };
    }
  }
  return out;
}

/** The item ids a change touches ('*' for clear, which may touch any ticked item). */
const touches = (op: Op): string => (op.k === 'clear' ? '*' : op.id);
/** After a batch was taken at `ver`: a change still waiting whose `seen` was "after my own latest change" (-1) now
 *  knows that change's ver, unless a change before it that is still waiting touches the same item (then it goes with
 *  that one, and -1 still holds). */
export function afterAck(queue: readonly Op[], ver: number): Op[] {
  return queue.map((op, n) => {
    if ((op.k !== 'delete' && op.k !== 'clear') || op.seen !== -1) return op;
    const t = touches(op),
      earlier = queue.slice(0, n).some((o) => t === '*' || touches(o) === '*' || touches(o) === t);
    return earlier ? op : { ...op, seen: ver };
  });
}

/** How a list is shown: the items to get, by aisle in the shop's order (each aisle in the order added), then the ticked
 *  ones ("In the trolley"). */
export function groupItems(items: Items): { aisles: { aisle: Aisle; items: Item[] }[]; trolley: Item[] } {
  const live = Object.values(items).filter((i) => !i.deleted);
  const order = (a: Item, b: Item): number => a.added - b.added || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const aisles = AISLE_ORDER.map((aisle) => ({
    aisle,
    items: live.filter((i) => !i.ticked && i.aisle === aisle).sort(order),
  })).filter((g) => g.items.length);
  return { aisles, trolley: live.filter((i) => i.ticked).sort(order) };
}

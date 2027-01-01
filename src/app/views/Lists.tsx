// Shopping lists (31 Dec; owner's mockup A): Lists (#you/lists, from You and from Nutrition's basket) with invites
// waiting and your lists, and one list (#you/lists/<id>): an add box with suggestions from the recipes' shop names and
// what you added before, the items to get in the order added (Tom, 31 Dec: one list, not sections by type), and what is
// ticked under "In the trolley". Tap the ring to tick, the
// words to edit, "···" or a swipe to delete; "Clear ticked" in the top bar. On a shared list each item shows who added
// it. The model is lib/lists.ts; the sheets are components/sheets/lists.tsx.
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { groupItems, isListId, type Item, TEXT_MAX } from '../../shared/lists.ts';
import { Face } from '../components/Face.tsx';
import { ChevronRight, Plus } from '../components/icons.tsx';
import { NavBar } from '../components/NavBar.tsx';
import { useSwipe } from '../components/swipe.tsx';
import { MoreIcon, RowBtn, TickBox } from '../components/ui.tsx';
import { initialOf } from '../lib/areas.ts';
import {
  addItem,
  answerInvite,
  clearTicked,
  deleteItem,
  goneWords,
  type Invite,
  itemsOf,
  listHead,
  listsState,
  loadLists,
  loadShopNames,
  offline,
  type Member,
  pullList,
  refresh,
  showing,
  snapOf,
  suggest,
  tickItem,
} from '../lib/lists.ts';
import { loadSocial, social } from '../lib/social.ts';
import { openList, openSheet, say, showLists, toast, ui } from '../lib/ui.ts';
import { ago } from '../components/Bell.tsx';

/** "With Meha", "With Meha and Sam", "Sam invited", "Just you". */
export function withWords(members: readonly Member[]): string {
  const first = (n: string): string => n.trim().split(/\s+/)[0] || n;
  const on = members.filter((m) => m.status === 'member').map((m) => first(m.name)),
    asked = members.filter((m) => m.status === 'invited').map((m) => first(m.name));
  const join = (a: string[]): string => (a.length < 2 ? (a[0] ?? '') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
  const parts = [on.length ? `With ${join(on)}` : '', asked.length ? `${join(asked)} invited` : ''].filter(Boolean);
  return parts.join(' · ') || 'Just you';
}

function InviteRow({ x }: { x: Invite }): ReactNode {
  const [busy, setBusy] = useState(false);
  const answer = (yes: boolean): void => {
    if (busy) return;
    setBusy(true);
    void answerInvite(x.id, yes).then((r) => {
      setBusy(false);
      if (r !== true) return toast(r);
      if (yes) openList(x.id);
      else say(`Declined ${x.name}`);
    });
  };
  return (
    <li>
      <span className="ntrow">
        <Face name={x.from.name} handle={x.from.handle} {...(x.from.pic ? { pic: x.from.pic } : {})} />
        <span className="lbl">
          <b>
            {x.from.name} shared {x.name} with you
          </b>
          <small>
            @{x.from.handle} · {ago(x.at)}
          </small>
        </span>
      </span>
      <span className="frbtns">
        <button
          type="button"
          className="btn tonal sm"
          aria-label={`Decline ${x.name}`}
          disabled={busy}
          onClick={() => answer(false)}
        >
          Decline
        </button>
        <button
          type="button"
          className="btn sm"
          aria-label={`Accept ${x.name}`}
          disabled={busy}
          onClick={() => answer(true)}
        >
          Accept
        </button>
      </span>
    </li>
  );
}

/** Lists: invites waiting, then your lists. */
export function ListsPage(): ReactNode {
  useEffect(() => {
    void loadLists();
    if (!social.loaded) void loadSocial();
  }, []);
  const s = listsState();
  const add = (
    <button
      type="button"
      className="iconbtn"
      aria-label="New list"
      data-opener="ls-new"
      onClick={() => openSheet({ k: 'newList' })}
    >
      <Plus />
    </button>
  );
  return (
    <>
      <NavBar title="Lists" trailing={add} />
      {s.invites.length ? (
        <section aria-labelledby="ls-inv">
          <h2 id="ls-inv" className="nthead">
            Invites
          </h2>
          {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
          <ul role="list" className="ntlist">
            {s.invites.map((x) => (
              <InviteRow key={x.id} x={x} />
            ))}
          </ul>
        </section>
      ) : null}
      {s.lists.length ? (
        <section aria-labelledby="ls-mine">
          <h2 id="ls-mine" className="nthead">
            Your lists
          </h2>
          <div className="group lsgroup">
            {s.lists.map((l) => (
              <RowBtn
                key={l.id}
                title={l.name}
                meta={withWords(l.members)}
                chevron
                opener={`ls-${l.id}`}
                onClick={() => openList(l.id)}
              />
            ))}
          </div>
        </section>
      ) : s.loaded ? (
        <section className="card ntempty">
          <p className="m0">No lists yet.</p>
          <button type="button" className="btn tonal self-center" onClick={() => openSheet({ k: 'newList' })}>
            New list
          </button>
        </section>
      ) : s.failed ? (
        <p className="ntnote">
          Lists couldn’t be loaded.{' '}
          <button type="button" className="textbtn" onClick={() => void loadLists()}>
            Try again
          </button>
        </p>
      ) : (
        <p className="empty" aria-busy="true">
          Loading…
        </p>
      )}
    </>
  );
}

/** One item: the ring ticks it, the words open it to edit, "···" (or a swipe left) deletes it. */
function ItemRow({ list, i, who }: { list: string; i: Item; who: string | null }): ReactNode {
  const sw = useSwipe({
    tick: { on: i.ticked, act: () => tickItem(list, i.id, !i.ticked) },
    acts: [{ l: 'Delete', label: `Delete ${i.text}`, tone: 'bad', on: () => del(list, i) }],
  });
  return (
    <li className={`row lirow${i.ticked ? ' done' : ''}${sw.cls}`} {...sw.li}>
      <button
        type="button"
        className="litick"
        aria-pressed={i.ticked}
        aria-label={i.text}
        onClick={() => tickItem(list, i.id, !i.ticked)}
      >
        <TickBox on={i.ticked} />
      </button>
      <button
        type="button"
        className="rowbtn"
        aria-label={`Edit ${i.text}${i.note ? `, ${i.note}` : ''}`}
        onClick={() => openSheet({ k: 'listItem', list, id: i.id })}
      >
        <span className="lbl">
          <span className="what">{i.text}</span>
          {i.note ? <small>{i.note}</small> : null}
        </span>
      </button>
      {who ? (
        <span className="liwho" title={`Added by ${who}`}>
          <span aria-hidden="true">{initialOf(who, '')}</span>
          <span className="sr">, added by {who}</span>
        </span>
      ) : null}
      {/* The item's options (review, 31 Dec): the edit sheet, with Delete there, never a delete at one tap. */}
      <button
        type="button"
        className="iconbtn dots"
        aria-label={`Options for ${i.text}`}
        aria-haspopup="dialog"
        onClick={() => openSheet({ k: 'listItem', list, id: i.id })}
      >
        <MoreIcon />
      </button>
      {sw.trays}
    </li>
  );
}
/** "105 of 120" under a box near its limit (from 20 short of it, at most 10 for short limits): the box stops at the
 *  limit, and this says so before it does (persona walkthrough, 31 Dec). */
export function Counted({ value, max }: { value: string; max: number }): ReactNode {
  const n = [...value].length;
  return n >= max - Math.min(20, Math.round(max / 4)) ? (
    <small className={`lscount${n >= max ? ' full' : ''}`} aria-live="polite">
      {n} of {max}
    </small>
  ) : null;
}

/** Clears the ticked items, with Undo (persona walkthrough, 31 Dec): they come back onto the list for everyone. */
function clear(id: string): void {
  const c = clearTicked(id);
  if (!c) return;
  toast(`Cleared ${c.n} ${c.n === 1 ? 'item' : 'items'}`, () => {
    c.undo();
    return undefined;
  });
}
/** Deletes an item, with Undo (a swipe, or Delete in its sheet). */
export function del(list: string, i: Item): void {
  const undo = deleteItem(list, i.id);
  toast(`Deleted ${i.text}`, () => {
    undo();
    return undefined;
  });
}

/** The add box: what to get, with suggestions as you type; Enter or Add puts it on the list. */
function AddBox({ list, onList }: { list: string; onList: readonly string[] }): ReactNode {
  const [text, setText] = useState(''),
    box = useRef<HTMLInputElement>(null);
  const put = (t: string): void => {
    const r = addItem(list, t);
    if (r !== true) {
      toast(r);
      return;
    }
    setText('');
    box.current?.focus();
    // The new item, at the end of the list to get, scrolled into view under the add box (persona walkthrough, 31 Dec).
    requestAnimationFrame(() =>
      document.querySelector('.lstoget > li:last-child')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
    );
  };
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (text.trim()) put(text);
  };
  const sugs = suggest(text, onList);
  return (
    <form className="lsadd" onSubmit={submit} aria-label="Add an item">
      <div className="lsaddrow">
        <input
          ref={box}
          type="text"
          enterKeyHint="done"
          autoComplete="off"
          maxLength={TEXT_MAX}
          placeholder="Add an item"
          aria-label="Add an item"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {text.trim() ? (
          <button type="submit" className="btn">
            Add
          </button>
        ) : null}
      </div>
      <Counted value={text} max={TEXT_MAX} />
      {sugs.length ? (
        // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
        <ul className="lssug" role="list" aria-label="Suggestions">
          {sugs.map((g) => (
            <li key={g.text}>
              <button type="button" onClick={() => put(g.text)} aria-label={`Add ${g.text}`}>
                <span className="lbl">
                  {g.text.slice(0, g.at)}
                  <b>{g.text.slice(g.at, g.at + text.trim().length)}</b>
                  {g.text.slice(g.at + text.trim().length)}
                </span>
                {g.recent ? <small>Recent</small> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </form>
  );
}

/** How often an open list asks what changed. */
const LOOK_MS = 5000;
/** One list. */
/** One list (#you/lists/<id>). An id that isn't one (CodeQL, 1 Jan) shows Lists: nothing asked, nothing kept. */
export function ListPage(): ReactNode {
  const id = ui.list;
  return isListId(id) ? <OneList key={id} id={id} /> : <ListsPage />;
}
function OneList({ id }: { id: string }): ReactNode {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    showing(id);
    void loadShopNames();
    if (!social.loaded) void loadSocial();
    // Gone for you, on opening or while open: said, why if the account says ("You were removed from Weekly shop",
    // "Weekly shop was deleted"), then Lists in its place, wherever it was opened from (persona walkthrough, 31 Dec).
    const ended = (r: 'ok' | 'gone' | 'offline'): void => {
      if (r !== 'gone') return;
      setGone(true);
      if (ui.settings && ui.morePage === 'list' && ui.list === id) {
        toast(goneWords(id));
        showLists();
      }
    };
    void pullList(id).then(ended);
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh(id).then(ended);
    }, LOOK_MS);
    return () => {
      clearInterval(t);
      showing(null);
    };
  }, [id]);
  const head = listHead(id),
    snap = snapOf(id);
  if (!head || gone)
    return (
      <>
        <NavBar title="List" />
        {gone || listsState().loaded ? (
          <p className="empty">This list has gone.</p>
        ) : (
          <p className="empty" aria-busy="true">
            Loading…
          </p>
        )}
      </>
    );
  const g = groupItems(itemsOf(id)),
    shared = head.members.some((m) => m.status !== 'declined'),
    // Who added each item, by handle: on a shared list only, and only people still on it.
    names = new Map((snap?.members ?? []).map((m) => [m.handle, m.name]));
  const whoOf = (i: Item): string | null => (shared && i.by ? (names.get(i.by) ?? null) : null);
  const trail = (
    <>
      {g.trolley.length ? (
        <button type="button" className="textbtn" onClick={() => clear(id)}>
          Clear ticked
        </button>
      ) : null}
      <button
        type="button"
        className="iconbtn"
        aria-label="List options"
        data-opener="ls-menu"
        aria-haspopup="dialog"
        onClick={() => openSheet({ k: 'listMenu', list: id })}
      >
        <MoreIcon />
      </button>
    </>
  );
  const onList = g.toGet.map((i) => i.text);
  return (
    <>
      <NavBar title={head.name} trailing={trail} left />
      {offline(id) ? <p className="lsoffline">Offline. Changes will sync when you’re back online.</p> : null}
      <AddBox list={id} onList={onList} />
      {shared ? (
        <button
          type="button"
          className="lswith"
          data-opener="ls-share"
          onClick={() => openSheet({ k: 'listShare', list: id })}
        >
          <span className="ntfaces n2" aria-hidden="true">
            {head.members
              .filter((m) => m.status !== 'declined')
              .slice(0, 2)
              .map((m) => (
                <Face key={m.handle} name={m.name} handle={m.handle} {...(m.pic ? { pic: m.pic } : {})} />
              ))}
          </span>
          <span className="lbl">{withWords(head.members)}</span>
          <ChevronRight />
        </button>
      ) : null}
      {g.toGet.length ? (
        // One list in the order added (Tom, 31 Dec: not sections by type).
        // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
        <ul className="rows group lstoget" role="list" aria-label="To get">
          {g.toGet.map((i) => (
            <ItemRow key={i.id} list={id} i={i} who={whoOf(i)} />
          ))}
        </ul>
      ) : null}
      {g.trolley.length ? (
        <section className="lstrolley" aria-labelledby="ls-trolley">
          <h2 id="ls-trolley" className="over">
            In the trolley
          </h2>
          {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
          <ul className="rows group" role="list">
            {g.trolley.map((i) => (
              <ItemRow key={i.id} list={id} i={i} who={whoOf(i)} />
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

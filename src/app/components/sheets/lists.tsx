// Shopping lists' sheets (31 Dec): a new list (and renaming one), an item to edit, sharing it (People, for someone on it
// who isn't its owner), its "···", taking someone off, and deleting or leaving it. The pages are in views/Lists.tsx; the model in lib/lists.ts.
import { type ReactNode, useState } from 'react';
import { NAME_MAX, TEXT_MAX } from '../../../shared/lists.ts';
import {
  dropList,
  editItem,
  createList,
  invite,
  itemsOf,
  listHead,
  removeMember,
  renameList,
} from '../../lib/lists.ts';
import { social } from '../../lib/social.ts';
import {
  afterHistory,
  closeSheet,
  fail,
  openFriends,
  openList,
  openSheet,
  say,
  showLists,
  toast,
  ui,
} from '../../lib/ui.ts';
import { Counted, del } from '../../views/Lists.tsx';
import { Face } from '../Face.tsx';
import { FormError, Input, RowBtn } from '../ui.tsx';
import { SheetPage } from './frame.tsx';

/** A new list's name, or (with `id`) a new name for one. */
export function NewListSheet({ id }: { id?: string }): ReactNode {
  const [name, setName] = useState(id ? (listHead(id)?.name ?? '') : ''),
    [busy, setBusy] = useState(false);
  const save = (): void => {
    if (busy) return;
    if (!name.trim()) {
      fail('Enter a name for the list');
      return;
    }
    setBusy(true);
    void (id ? renameList(id, name) : createList(name)).then((r) => {
      setBusy(false);
      if (typeof r === 'string') return fail(r);
      closeSheet();
      if (!id && r !== true) afterHistory(() => openList(r.id));
      else say('Renamed');
    });
  };
  return (
    <SheetPage title={id ? 'Rename list' : 'New list'} save={{ l: id ? 'Save' : 'Make list', on: save, off: busy }}>
      <Input label="Name" value={name} onChange={setName} max={NAME_MAX} />
      <Counted value={name} max={NAME_MAX} />
      <FormError />
    </SheetPage>
  );
}

/** An item: what, and its note or amount; or delete it. */
export function ListItemSheet({ list, id }: { list: string; id: string }): ReactNode {
  const was = itemsOf(list)[id],
    [text, setText] = useState(was?.text ?? ''),
    [note, setNote] = useState(was?.note ?? '');
  if (!was || was.deleted)
    return (
      <SheetPage title="Item" done>
        <p className="m0">This item has been deleted.</p>
      </SheetPage>
    );
  const save = (): void => {
    const r = editItem(list, id, { text, note });
    if (r !== true) {
      fail(r);
      return;
    }
    closeSheet();
  };
  return (
    <SheetPage title="Edit item" save={{ l: 'Save', on: save }}>
      <Input label="Item" value={text} onChange={setText} max={TEXT_MAX} />
      <Counted value={text} max={TEXT_MAX} />
      <Input label="Note or amount" value={note} onChange={setNote} max={TEXT_MAX} />
      <Counted value={note} max={TEXT_MAX} />
      <FormError />
      <button
        type="button"
        className="btn text bad self-start"
        onClick={() => {
          closeSheet();
          del(list, was);
        }}
      >
        Delete
      </button>
    </SheetPage>
  );
}

/** Friends, from a sheet: where usernames are chosen and people followed. */
function ToFriends(): ReactNode {
  return (
    <button
      type="button"
      className="btn tonal self-start"
      onClick={() => {
        closeSheet();
        afterHistory(() => openFriends('following'));
      }}
    >
      Go to Friends
    </button>
  );
}

/** Sharing a list (its owner): someone you follow or who follows you, by @handle, and who is on it, with Remove; an
 *  invite declined stays until invited again or dismissed. For anyone else on it: People on it. Deleting and leaving are
 *  in the list's "···" only. */
export function ListShareSheet({ list }: { list: string }): ReactNode {
  const head = listHead(list),
    [q, setQ] = useState(''),
    [busy, setBusy] = useState<string | null>(null);
  if (!head)
    return (
      <SheetPage title="Share" done>
        <p className="m0">This list has gone.</p>
      </SheetPage>
    );
  const on = new Set(head.members.map((m) => m.handle));
  // People you follow or who follow you (approved), each once: nobody else can be asked.
  const people = new Map<string, { handle: string; name: string; pic?: number }>();
  for (const p of [...social.following, ...social.followers]) if (!on.has(p.handle)) people.set(p.handle, p);
  const k = q.trim().replace(/^@/, '').toLowerCase(),
    found = k
      ? [...people.values()].filter((p) => p.handle.includes(k) || p.name.toLowerCase().startsWith(k)).slice(0, 8)
      : [];
  const doing = (h: string, f: () => Promise<true | string>, done: string): void => {
    if (busy) return;
    setBusy(h);
    void f().then((r) => {
      setBusy(null);
      if (r !== true) return toast(r);
      say(done);
      setQ('');
    });
  };
  const nobody = social.following.length + social.followers.length === 0;
  const status = (m: (typeof head.members)[number]): string =>
    m.status === 'invited' ? ' · Invited' : m.owner ? ' · Made this list' : '';
  return (
    <SheetPage title={head.mine ? `Share ${head.name}` : `People on ${head.name}`} done>
      {head.mine ? (
        !social.me ? (
          <>
            <p className="m0">Choose a username in Friends first, so the people you follow can be invited.</p>
            <ToFriends />
          </>
        ) : nobody ? (
          <>
            <p className="m0">You don’t follow anyone yet, and nobody follows you.</p>
            <ToFriends />
          </>
        ) : (
          <>
            <Input label="Their username" value={q} onChange={setQ} max={21} placeholder="@" autoComplete="off" />
            <small className="lshint">People you follow or who follow you</small>
            {k && !found.length ? <p className="m0 muted">No one by that name or username.</p> : null}
            {found.length ? (
              // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
              <ul className="lsppl" role="list">
                {found.map((p) => (
                  <li key={p.handle} className="lsperson">
                    <Face name={p.name} handle={p.handle} {...(p.pic ? { pic: p.pic } : {})} />
                    <span className="lbl">
                      <b>{p.name}</b>
                      <small>@{p.handle}</small>
                    </span>
                    <button
                      type="button"
                      className="btn sm"
                      aria-label={`Invite ${p.name}`}
                      disabled={busy === p.handle}
                      onClick={() => doing(p.handle, () => invite(list, p.handle), `Invited ${p.name}`)}
                    >
                      Invite
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )
      ) : null}
      {head.members.length ? (
        <>
          <h3 className="lshead">On this list</h3>
          {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
          <ul className="lsppl" role="list">
            {head.members
              // A declined invite is its owner's to see (persona walkthrough, 31 Dec).
              .filter((m) => head.mine || m.status !== 'declined')
              .map((m) => (
                <li key={m.handle} className="lsperson">
                  <Face name={m.name} handle={m.handle} {...(m.pic ? { pic: m.pic } : {})} />
                  <span className="lbl">
                    <b>{m.status === 'declined' ? `${m.name} declined` : m.name}</b>
                    <small>
                      @{m.handle}
                      {status(m)}
                    </small>
                  </span>
                  {head.mine && m.status === 'declined' ? (
                    <span className="frbtns">
                      <button
                        type="button"
                        className="btn tonal sm"
                        aria-label={`Dismiss ${m.name}`}
                        disabled={busy === m.handle}
                        onClick={() => doing(m.handle, () => removeMember(list, m.handle), 'Dismissed')}
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        className="btn sm"
                        aria-label={`Invite ${m.name} again`}
                        disabled={busy === m.handle}
                        onClick={() => doing(m.handle, () => invite(list, m.handle), `Invited ${m.name}`)}
                      >
                        Invite again
                      </button>
                    </span>
                  ) : head.mine ? (
                    <button
                      type="button"
                      className="btn tonal sm"
                      aria-label={`Remove ${m.name}`}
                      onClick={() => openSheet({ k: 'listRemove', list, handle: m.handle, name: m.name })}
                    >
                      Remove
                    </button>
                  ) : null}
                </li>
              ))}
          </ul>
        </>
      ) : null}
    </SheetPage>
  );
}

/** Taking someone off a list (or taking back an invite), asked first (persona walkthrough, 31 Dec). */
export function ListRemoveSheet({ list, handle, name }: { list: string; handle: string; name: string }): ReactNode {
  const head = listHead(list),
    [busy, setBusy] = useState(false);
  if (!head) return null;
  const go = (): void => {
    if (busy) return;
    setBusy(true);
    void removeMember(list, handle).then((r) => {
      setBusy(false);
      if (r !== true) return toast(r);
      closeSheet();
      say(`Removed ${name}`);
    });
  };
  return (
    <SheetPage title={`Remove ${name} from ${head.name}?`}>
      <p className="m0">They can be invited again.</p>
      <button type="button" className="btn text bad self-start" disabled={busy} onClick={go}>
        Remove
      </button>
    </SheetPage>
  );
}

/** A list's "···": Share (yours) or People (someone else's), rename, delete (yours) or leave. */
export function ListMenuSheet({ list }: { list: string }): ReactNode {
  const head = listHead(list);
  if (!head) return null;
  return (
    <SheetPage title={head.name}>
      <div className="list">
        <RowBtn title={head.mine ? 'Share' : 'People'} onClick={() => openSheet({ k: 'listShare', list })} />
        <RowBtn title="Rename" onClick={() => openSheet({ k: 'newList', id: list })} />
        <RowBtn
          title={head.mine ? 'Delete list' : 'Leave list'}
          bad
          onClick={() => openSheet({ k: 'listDrop', list })}
        />
      </div>
    </SheetPage>
  );
}

/** Deleting (yours: for everyone on it) or leaving a list. */
export function ListDropSheet({ list }: { list: string }): ReactNode {
  const head = listHead(list),
    [busy, setBusy] = useState(false);
  if (!head) return null;
  const shared = head.members.some((m) => m.status !== 'declined');
  const go = (): void => {
    if (busy) return;
    setBusy(true);
    void dropList(list, head.mine).then((r) => {
      setBusy(false);
      if (r !== true) return toast(r);
      closeSheet();
      // Always to Lists (persona walkthrough, 31 Dec), wherever the list was opened from.
      if (ui.settings && ui.morePage === 'list' && ui.list === list) afterHistory(showLists);
      say(head.mine ? `Deleted ${head.name}` : `Left ${head.name}`);
    });
  };
  return (
    <SheetPage title={head.mine ? `Delete ${head.name}?` : `Leave ${head.name}?`}>
      {head.mine && shared ? <p className="m0">It goes for everyone on it.</p> : null}
      {!head.mine ? <p className="m0">You can be invited again.</p> : null}
      <button type="button" className="btn text bad self-start" disabled={busy} onClick={go}>
        {head.mine ? 'Delete list' : 'Leave list'}
      </button>
    </SheetPage>
  );
}

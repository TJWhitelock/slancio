// The bell on Feed's top bar (stage 4, the owner, 13 Dec): a small box at the top right with what friends did, newest
// first: follow requests waiting (Approve or Decline there), kudos and comments on your posts from the last 2 weeks
// (at most 30). What came since it was last opened is shaded, and opening it marks everything seen (the dot on the
// bell, Feed and Home goes). A tap on a request opens Friends; on kudos or a comment, the post. Escape, the bell again
// or a tap outside closes it, and the focus goes back to the bell.
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import {
  type BellItem,
  friendsDot,
  loadActivity,
  markSeen,
  newWords,
  postWords,
  social,
  socialAct,
} from '../lib/social.ts';
import { go, openPost, toast } from '../lib/ui.ts';
import { Face } from './Face.tsx';
import { Bell as BellIcon } from './icons.tsx';

/** "now", "5 min", "2 h", "3 d": how long ago. */
export function ago(at: number, now = Date.now()): string {
  const m = Math.max(0, Math.floor((now - at) / 60_000));
  if (m < 1) return 'now';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} h` : `${Math.floor(h / 24)} d`;
}
/** What an item says: "Jo wants to follow you", "Sam gave kudos", "Kim commented". */
export function bellWords(x: BellItem): { what: string; sub: string } {
  const post = x.post
    ? postWords({ ...x, pid: x.pid ?? '', kudos: 0, given: false, comments: 0, own: true, ...x.post })
    : null;
  if (x.kind === 'r') return { what: `${x.name} wants to follow you`, sub: '' };
  if (x.kind === 'k') return { what: `${x.name} gave kudos`, sub: post?.title ?? '' };
  return { what: `${x.name} commented`, sub: x.text ? `“${x.text}”` : (post?.title ?? '') };
}

export function Bell(): ReactNode {
  const [open, setOpen] = useState(false),
    [failed, setFailed] = useState(false),
    // When it was last opened before this time: what came after is shaded.
    [before, setBefore] = useState(0),
    btn = useRef<HTMLButtonElement>(null),
    box = useRef<HTMLDivElement>(null),
    // Whether it is still open when the list arrives (closed first: nothing is marked seen; review r2).
    isOpen = useRef(false);
  useEffect(() => {
    isOpen.current = open;
  }, [open]);
  const dot = friendsDot();
  const close = (back = true): void => {
    setOpen(false);
    if (back) btn.current?.focus();
  };
  const show = (): void => {
    setOpen(true);
    setFailed(false);
    void loadActivity().then((ok) => {
      if (!ok) {
        setFailed(true);
        return;
      }
      // Nothing loaded (another person signed in meanwhile): nothing is marked seen (review r1).
      const a = social.activity;
      if (!a || !isOpen.current) return;
      setBefore(a.seen);
      // Up to the newest one shown; with none left to show (kudos taken back, say) the dot still goes (review r2).
      const upTo = a.items[0]?.at ?? ((social.unseen ?? 0) > 0 ? Date.now() : undefined);
      if (upTo !== undefined) void markSeen(upTo);
    });
  };
  // A tap outside closes it (leaving the focus where the tap put it).
  useEffect(() => {
    if (!open) return undefined;
    const away = (e: PointerEvent): void => {
      const t = e.target as Node;
      if (!box.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  // Once open, the focus goes into the box.
  useEffect(() => {
    if (open) box.current?.focus();
  }, [open]);
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };
  // The focus leaving the box or the button (Tab past the last button, Shift+Tab off the button) closes it, as a tap
  // outside does (reviews r1, r2).
  const onBlur = (e: { relatedTarget: EventTarget | null }): void => {
    const to = e.relatedTarget as Node | null;
    if (to && !box.current?.contains(to) && !btn.current?.contains(to)) close(false);
  };
  const items = social.activity?.items;
  const tap = (x: BellItem): void => {
    close(false);
    if (x.kind === 'r') go('more', 'friends');
    else if (x.pid) openPost(x.pid);
  };
  const answer = async (x: BellItem, what: 'approve' | 'decline'): Promise<void> => {
    const r = await socialAct(what, x.handle);
    toast(r === true ? (what === 'approve' ? `${x.name} now follows you` : `Declined ${x.name}`) : r);
    if (r === true) await loadActivity();
    // The buttons went with the request: the focus stays in the box (review r1). If it failed they are still there,
    // and so is the focus (review r2).
    if (!box.current?.contains(document.activeElement)) box.current?.focus();
  };
  return (
    <span className="bellwrap">
      <button
        ref={btn}
        type="button"
        className="iconbtn"
        aria-label={dot ? `Notifications, ${newWords()}` : 'Notifications'}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? 'bellbox' : undefined}
        data-opener="tb-bell"
        onClick={() => (open ? close() : show())}
        onKeyDown={onKey}
        onBlur={open ? onBlur : undefined}
      >
        <BellIcon />
        {dot ? <span className="tbdot" aria-hidden="true" /> : null}
      </button>
      {open ? (
        <div
          ref={box}
          id="bellbox"
          className="bellbox"
          role="dialog"
          aria-label="Notifications"
          tabIndex={-1}
          onKeyDown={onKey}
          onBlur={onBlur}
        >
          {failed ? (
            <p className="bellnone" role="status">
              Can’t reach your account.{' '}
              <button type="button" className="btn tonal sm" onClick={show}>
                Try again
              </button>
            </p>
          ) : !items ? (
            <p className="bellnone" aria-busy="true">
              Loading…
            </p>
          ) : !items.length ? (
            <p className="bellnone">Nothing new yet.</p>
          ) : (
            // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
            <ul role="list">
              {items.map((x) => {
                const w = bellWords(x),
                  fresh = x.at > before;
                return (
                  <li key={`${x.kind}-${x.handle}-${x.pid ?? ''}-${x.at}`} className={fresh ? 'new' : undefined}>
                    <button type="button" className="bellrow" onClick={() => tap(x)}>
                      <Face name={x.name} handle={x.handle} {...(x.pic ? { pic: x.pic } : {})} size="sm" />
                      <span className="lbl">
                        <span className="bellwhat">
                          {w.what}
                          {fresh ? <span className="sr">, new</span> : null}
                        </span>
                        {w.sub || x.kind !== 'r' ? (
                          <small className="clip">
                            {w.sub}
                            {w.sub ? ' · ' : ''}
                            {ago(x.at)}
                          </small>
                        ) : null}
                      </span>
                    </button>
                    {x.kind === 'r' ? (
                      <span className="frbtns">
                        <button
                          type="button"
                          className="btn tonal sm"
                          aria-label={`Decline ${x.name}`}
                          onClick={() => void answer(x, 'decline')}
                        >
                          Decline
                        </button>
                        <button
                          type="button"
                          className="btn sm"
                          aria-label={`Approve ${x.name}`}
                          onClick={() => void answer(x, 'approve')}
                        >
                          Approve
                        </button>
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </span>
  );
}

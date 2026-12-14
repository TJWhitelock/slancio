// Feed's notifications (stage 4; a page of their own since the owner's note, 13 Dec, like Strava's): the bell on Feed's
// top bar opens Notifications, a full page over Feed (#friends/notifications; the page is in views/Friends.tsx). Newest first: follow requests waiting
// (Approve or Decline there), kudos and comments on your posts from the last 2 weeks (at most 30), each with the
// person's face, a bold title, a line and how long ago. What came since the page was last opened is shaded, and
// opening it marks everything seen (the dot on the bell, Feed and Home goes). A tap on a request opens Friends; on
// kudos or a comment, the post.
import type { ReactNode } from 'react';
import { type BellItem, friendsDot, newWords, postWords } from '../lib/social.ts';
import { go } from '../lib/ui.ts';
import { Bell as BellIcon, Search } from './icons.tsx';

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'} ago`;
/** "Just now", "5 minutes ago", "4 hours ago", "11 days ago": how long ago, in words. */
export function ago(at: number, now = Date.now()): string {
  const m = Math.max(0, Math.floor((now - at) / 60_000));
  if (m < 1) return 'Just now';
  if (m < 60) return plural(m, 'minute');
  const h = Math.floor(m / 60);
  return h < 24 ? plural(h, 'hour') : plural(Math.floor(h / 24), 'day');
}
/** What an item says: a bold title and a line under it ("New kudos" / "Sam gave you kudos on Finished Lower A"). */
export function bellWords(x: BellItem): { what: string; sub: string } {
  const post = x.post
    ? postWords({ ...x, pid: x.pid ?? '', kudos: 0, given: false, comments: 0, own: true, ...x.post })
    : null;
  const on = post?.title ? ` on ${post.title}` : '';
  if (x.kind === 'r') return { what: `${x.name} wants to follow you`, sub: `@${x.handle}` };
  if (x.kind === 'k') return { what: 'New kudos', sub: `${x.name} gave you kudos${on}` };
  return { what: 'New comment', sub: x.text ? `${x.name}${on}: “${x.text}”` : `${x.name} commented${on}` };
}

/** Set by Feed's search button: Friends opens with its search box focused, the keyboard up (13 Dec; 14 Dec). */
let typeNext = false;
export function takeTypeNext(): boolean {
  const t = typeNext;
  typeNext = false;
  return t;
}
/** The magnifying glass on Feed's top bar: Friends, with its search ready to type (decision 6A, 14 Dec). */
export function FindButton(): ReactNode {
  return (
    <button
      type="button"
      className="iconbtn"
      aria-label="Search people"
      data-opener="tb-find"
      onClick={() => {
        typeNext = true;
        go('more', 'friends');
      }}
    >
      <Search />
    </button>
  );
}

/** The bell on Feed's top bar: to Notifications, with a dot (and its words) while something is new. */
export function Bell(): ReactNode {
  const dot = friendsDot();
  return (
    <button
      type="button"
      className="iconbtn"
      aria-label={dot ? `Notifications, ${newWords()}` : 'Notifications'}
      data-opener="tb-bell"
      onClick={() => go('more', 'notifications')}
    >
      <BellIcon />
      {dot ? <span className="tbdot" aria-hidden="true" /> : null}
    </button>
  );
}

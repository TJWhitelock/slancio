// The bell (stage 4; a page of its own since 13 Dec, like Strava's; on Today and Feed's top bar since 17 Dec): it opens
// Notifications, a full page over the tab it was opened from (#friends/notifications; the page is in
// views/Friends.tsx). People first (Tom, 28 Dec): follow requests waiting (Approve or Decline there), then what people
// did on your posts in the last 2 weeks (at most 30), kudos grouped per post ("Sam and 2 others gave you kudos"), then
// the reminders sent to this phone (2 days, kind and time only) folded into one row. What people did since the page
// was last opened is shaded, and opening it marks everything seen (the dot on the bell, Feed and Home goes).
import type { ReactNode } from 'react';
import { type BellItem, friendsDot, newWords, postWords } from '../lib/social.ts';
import { go, openFriends } from '../lib/ui.ts';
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
/** A post's title as its owner's Feed shows it ("Finished Lower A"), or "Your post". */
export function postTitle(x: BellItem): string {
  const post = x.post
    ? postWords({ ...x, pid: x.pid ?? '', kudos: 0, given: false, comments: 0, own: true, ...x.post })
    : null;
  return post?.title || 'Your post';
}
/** A first name, as a row about your posts uses it ("Sam" of "Sam Kerr"). */
const firstName = (n: string): string => n.trim().split(/\s+/)[0] || n;
/** One row of "On your posts": a post's kudos, grouped, or one comment. Newest first by its latest item. */
export type PostRow =
  | { k: 'kudos'; pid: string; who: BellItem[]; at: number; post: string }
  | { k: 'comment'; x: BellItem; at: number; post: string };
/** The kudos on each post as one row (the givers newest first), and each comment on its own. */
export function postRows(items: readonly BellItem[]): PostRow[] {
  const rows: PostRow[] = [],
    kudos = new Map<string, Extract<PostRow, { k: 'kudos' }>>();
  for (const x of [...items].sort((a, b) => b.at - a.at)) {
    if (x.kind === 'c') rows.push({ k: 'comment', x, at: x.at, post: postTitle(x) });
    else if (x.kind === 'k' && x.pid) {
      const g = kudos.get(x.pid);
      if (g) g.who.push(x);
      else {
        const row = { k: 'kudos' as const, pid: x.pid, who: [x], at: x.at, post: postTitle(x) };
        kudos.set(x.pid, row);
        rows.push(row);
      }
    }
  }
  return rows;
}
/** "Sam gave you kudos", "Sam and Jo gave you kudos", "Sam and 2 others gave you kudos". */
export function kudosWords(who: readonly { name: string }[]): string {
  const [a, b] = who.map((p) => firstName(p.name));
  if (who.length <= 1) return `${a} gave you kudos`;
  if (who.length === 2) return `${a} and ${b} gave you kudos`;
  return `${a} and ${who.length - 1} others gave you kudos`;
}
/** A comment's row: "Jo: “Strong work”". */
export const commentWords = (x: BellItem): string =>
  x.text ? `${firstName(x.name)}: “${x.text}”` : `${firstName(x.name)} commented`;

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
        openFriends('following');
      }}
    >
      <Search />
    </button>
  );
}

/** The bell on Home's top bar (Today and Feed, the last button, 17 Dec): to Notifications, with a dot (and its words) only while something a person did is
 *  new (a request, kudos, a comment). Reminders already came as notifications. */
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

// Social (the approved designs): Friends, from You's top bar (#friends), with a line for each person you follow from
// their weekly card and a search box (Find people's page went, 14 Dec); and someone's profile (#friends/p/<handle>): before you follow them,
// their name and Request to follow; once they approve you, their week as they choose to share it (stage 2). People
// find each other by name or @handle and ask to follow; each one is approved.
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Face } from '../components/Face.tsx';
import {
  addComment,
  type BellItem,
  type FeedPost,
  type Found,
  findPeople,
  giveKudos,
  loadFeed,
  loadFriend,
  loadActivity,
  loadPost,
  loadSocial,
  markSeen,
  retrySocial,
  type Person,
  postFigures,
  postWords,
  social,
  socialAct,
  type Standing,
} from '../lib/social.ts';
import { cardRows, thisWeeksCard, weekDates } from '../lib/sharecard.ts';
import { addD, dayName, dow, fmtD, today, wkStart } from '../../shared/model/dates.ts';
import type { Card } from '../../shared/social.ts';
import {
  claimFocus,
  type FriendsView,
  go,
  openFriend,
  openFriends,
  openList,
  openPost,
  openSheet,
  say,
  toast,
  ui,
} from '../lib/ui.ts';
import { answerInvite } from '../lib/lists.ts';
import { COMMENT_MAX, looksLikeEmail, searchQuery } from '../../shared/social.ts';
import { NavBar } from '../components/NavBar.tsx';
import { ago, commentWords, kudosWords, postRows, takeTypeNext } from '../components/Bell.tsx';
import { Bubble, ChevronDown, Clock, Gear, Kudos, Search } from '../components/icons.tsx';
import { cachedSent, loadSent, onHere, type SentItem, sentTab, sentWhen } from '../lib/notify.ts';
import { MoreIcon } from '../components/ui.tsx';
import { Group } from './settings/parts.tsx';

/** Asks the account for your profile and lists when the page opens, and again when the app comes back to the front. */
function useSocial(): void {
  useEffect(() => {
    const look = (): void => {
      void loadSocial();
    };
    look();
    const back = (): void => {
      if (document.visibilityState === 'visible') look();
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
}

/** A person in a list: their initial, name and @handle, and what can be done (at the end). */
function PersonRow({ p, children, wrap }: { p: Person; children?: ReactNode; wrap?: boolean }): ReactNode {
  return (
    <div className={wrap ? 'row frrow frwrap' : 'row frrow'}>
      <Face name={p.name} handle={p.handle} {...(p.pic ? { pic: p.pic } : {})} size="sm" />
      <span className="lbl">
        <span className="what clip">{p.name}</span>
        <small className="clip">@{p.handle}</small>
      </span>
      {children}
    </div>
  );
}

/** A change, then a message if it didn't happen. When it did, the row goes, so `done` is only read out. */
async function doing(act: () => Promise<true | string>, done?: string): Promise<void> {
  const r = await act();
  if (r === true) {
    if (done) say(done);
  } else toast(r);
}

/** Before a handle is chosen: what Friends is, and a way to choose one. Opens the sheet itself the first time. */
let asked = false;
function ChooseHandle({ auto = true }: { auto?: boolean }): ReactNode {
  useEffect(() => {
    // Opening Friends the first time asks at once; Home's Feed only offers it (layout D: no sheet popping up on Home).
    if (auto && !asked && social.loaded && !social.me && !ui.sheet) {
      asked = true;
      openSheet({ k: 'socialHandle' });
    }
  }, [auto]);
  return (
    <section className="card" aria-labelledby="fr-choose">
      <h2 id="fr-choose">{auto ? 'Your profile' : 'A small, private feed'}</h2>
      {auto ? null : (
        // What it is before you join (combined review, 14 Dec): what can be shared, what never is, and who sees it.
        <ul className="frwhat">
          <li>Share finished workouts, study targets and exams, only the ones you switch on.</li>
          <li>Never your weight, body, meals or notes.</li>
          <li>Only people you approve see your posts.</li>
        </ul>
      )}
      <button
        type="button"
        className="btn self-start"
        aria-haspopup="dialog"
        data-opener="fr-handle"
        onClick={() => openSheet({ k: 'socialHandle' })}
      >
        Set up your profile
      </button>
    </section>
  );
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** How soon Feed looks again when it is opened again (a Today | Feed switch): the posts and lists, not on every tap. */
const FEED_AGAIN = 10_000;
let feedAt = 0,
  feedLookAt = 0;
/** No answer from the account (offline, or the site failed): says so, with Try again (review r1). */
function Unreachable({ again }: { again: () => void }): ReactNode {
  return (
    <section className="card" aria-labelledby="fd-off">
      <h2 id="fd-off">Can’t reach your account</h2>
      <small>Check your connection, then try again.</small>
      <button type="button" className="btn tonal self-start" onClick={again}>
        Try again
      </button>
    </section>
  );
}

/** Follow requests to answer, with Approve and Decline, on Friends (and in Feed's bell: Bell.tsx). */
function Requests(): ReactNode {
  const s = social;
  return s.requests.length ? (
    <Group id="fr-req" title="Requests">
      {s.requests.map((p) => (
        <PersonRow key={p.handle} p={p} wrap>
          <span className="frbtns">
            <button
              type="button"
              className="btn tonal sm"
              aria-label={`Decline ${p.name}`}
              onClick={() => void doing(() => socialAct('decline', p.handle), `Declined ${p.name}`)}
            >
              Decline
            </button>
            <button
              type="button"
              className="btn sm"
              aria-label={`Approve ${p.name}`}
              onClick={() => void doing(() => socialAct('approve', p.handle), `${p.name} now follows you`)}
            >
              Approve
            </button>
          </span>
        </PersonRow>
      ))}
    </Group>
  ) : null;
}

/**
 * Home's Feed (layout D, the owner, 13 Dec): the posts of the people you follow and your own. The bell (what friends
 * did, requests included: stage 4) and Friends (people, search) are its top bar's buttons. Before a handle is chosen,
 * the card to choose one.
 */
export function FeedTab(): ReactNode {
  useEffect(() => {
    // Not on every Today | Feed switch (review r1): at most every few seconds, and again when the app comes back.
    const look = (): void => {
      if (social.loaded && Date.now() - feedLookAt < FEED_AGAIN) return;
      feedLookAt = Date.now();
      void loadSocial();
    };
    look();
    const back = (): void => {
      if (document.visibilityState === 'visible') look();
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
  const s = social;
  return !s.loaded && s.failed ? (
    <Unreachable again={() => void retrySocial()} />
  ) : !s.loaded ? (
    <p className="empty" aria-busy="true">
      Loading…
    </p>
  ) : !s.me ? (
    <ChooseHandle auto={false} />
  ) : (
    // The posts, with requests waiting at the top so they can be answered here (combined review, 14 Dec); they are in
    // the bell and on Friends too.
    <>
      <Requests />
      <Feed />
    </>
  );
}

/** Friends' two tabs (owner, 17 Dec): real tabs, the arrow keys, Home and End moving between them, as You's do. */
const FRIENDS_VIEWS: { v: FriendsView; l: string }[] = [
  { v: 'following', l: 'Following' },
  { v: 'followers', l: 'Followers' },
];
function FriendsTabs(): ReactNode {
  const at = FRIENDS_VIEWS.findIndex((x) => x.v === ui.friendsView);
  const choose = (v: FriendsView): void => {
    openFriends(v);
    document.getElementById(`frtab-${v}`)?.focus({ preventScroll: true });
  };
  const onKey = (e: KeyboardEvent): void => {
    const n = FRIENDS_VIEWS.length,
      i =
        e.key === 'ArrowRight'
          ? (at + 1) % n
          : e.key === 'ArrowLeft'
            ? (at + n - 1) % n
            : e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? n - 1
                : -1;
    if (i < 0) return;
    e.preventDefault();
    choose(FRIENDS_VIEWS[i]?.v ?? 'following');
  };
  return (
    <div className="frtabs" role="tablist" aria-label="Friends" onKeyDown={onKey}>
      {FRIENDS_VIEWS.map((x) => {
        const on = x.v === ui.friendsView;
        return (
          <button
            type="button"
            key={x.v}
            id={`frtab-${x.v}`}
            role="tab"
            aria-selected={on}
            aria-controls="fr-panel"
            tabIndex={on ? 0 : -1}
            className={on ? 'on' : undefined}
            onClick={() => choose(x.v)}
          >
            {x.l}
          </button>
        );
      })}
    </div>
  );
}

export function FriendsPage(): ReactNode {
  useSocial();
  const s = social,
    me = s.me,
    followers = ui.friendsView === 'followers';
  return (
    <>
      <NavBar
        // No gear here (owner, 17 Dec): Friends settings are a row on Settings.
        title={me && s.loaded ? (followers ? 'Followers' : 'Following') : 'Friends'}
      />
      {!s.loaded && s.failed ? (
        <Unreachable again={() => void retrySocial()} />
      ) : !s.loaded ? (
        <p className="empty" aria-busy="true">
          Loading…
        </p>
      ) : !me ? (
        <ChooseHandle />
      ) : (
        <>
          {/* Following | Followers (owner, 17 Dec, as Strava): search on Following, requests on Followers. */}
          <FriendsTabs />
          <div id="fr-panel" role="tabpanel" aria-labelledby={`frtab-${ui.friendsView}`}>
            {followers ? <Requests /> : <PeopleSearch />}
            <Lists view={ui.friendsView} following={s.following} followers={s.followers} />
          </div>
        </>
      )}
    </>
  );
}

/** When a post's day was: Today, Yesterday, the weekday this week, else the date. */
function dayOf(d: string): string {
  const t = today();
  if (!d || d === t) return 'Today';
  if (d === addD(t, -1)) return 'Yesterday';
  return wkStart(d) === wkStart(t) ? dayName(dow(d)) : fmtD(d);
}

/** The heart and the speech bubble under a post: kudos (pressed when given) and its comments. */
function PostActions({ p, onComments }: { p: FeedPost; onComments?: () => void }): ReactNode {
  return (
    <div className="postacts">
      <button
        type="button"
        className="postact"
        aria-pressed={p.given}
        aria-label={`Kudos, ${p.kudos}`}
        onClick={() => void giveKudos(p.pid, !p.given).then((r) => r !== true && toast(r))}
      >
        <Kudos on={p.given} />
        <span aria-hidden="true">Kudos{p.kudos ? <span className="num"> · {p.kudos}</span> : null}</span>
      </button>
      {onComments ? (
        <button
          type="button"
          className="postact"
          aria-label={`Comment, ${p.comments}`}
          data-opener={`fr-post-${p.pid}`}
          onClick={onComments}
        >
          <Bubble />
          <span aria-hidden="true">Comment{p.comments ? <span className="num"> · {p.comments}</span> : null}</span>
        </button>
      ) : (
        <span className="postact">
          <Bubble />
          <span className="num">{p.comments}</span>
          <span> {p.comments === 1 ? 'comment' : 'comments'}</span>
        </span>
      )}
    </div>
  );
}

/** A post: who, when, what (a workout, the study target, an exam or plan), and its kudos and comments. */
function PostCard({ p, page }: { p: FeedPost; page?: boolean }): ReactNode {
  const w = postWords(p),
    fg = postFigures(p);
  const who = p.own ? 'You' : p.name;
  return (
    <article className="card post" aria-label={`${who}: ${w.title}`}>
      <div className="posthead">
        <Face
          name={p.own ? (social.me?.name ?? p.name) : p.name}
          handle={p.handle}
          {...(p.pic ? { pic: p.pic } : {})}
          size="sm"
        />
        <span className="lbl">
          <b className="clip">{who}</b>
          <small>{dayOf(p.d)}</small>
        </span>
        {p.own ? (
          <button
            type="button"
            className="iconbtn dots"
            aria-label={`Options for your post, ${w.title}`}
            aria-haspopup="dialog"
            data-opener={`fr-pm-${p.pid}`}
            onClick={() => openSheet({ k: 'postMenu', pid: p.pid })}
          >
            <MoreIcon />
          </button>
        ) : null}
      </div>
      <div className="postbody">
        <span className={`adot k-${p.kind === 'w' ? 'gym' : 'study'}`} aria-hidden="true" />
        <span className="lbl">
          <b>{w.title}</b>
          {w.sub ? <small>{w.sub}</small> : null}
        </span>
      </div>
      {fg.figs.length ? (
        // The numbers worth kudos (combined review, 14 Dec): sets, time, new bests.
        <dl className="postfigs">
          {fg.figs.map((x) => (
            <div key={x.l}>
              <dt>{x.l}</dt>
              <dd className="num">{x.v}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {fg.best ? (
        <p className="postbest">
          <b>Best:</b> <span className="num">{fg.best}</span>
        </p>
      ) : null}
      <PostActions p={p} {...(page ? {} : { onComments: () => openPost(p.pid) })} />
      {!page && p.latest ? (
        <p className="postlast">
          <span className="sr">Latest comment: </span>
          <b>{p.latest.name}</b> {p.latest.text}
        </p>
      ) : null}
    </article>
  );
}

/** The feed: your posts and those of people you follow, newest first, by day. */
function Feed(): ReactNode {
  const f = social.feed,
    [more, setMore] = useState(false),
    [failed, setFailed] = useState(false);
  const load = (): void => {
    setFailed(false);
    feedAt = Date.now();
    void loadFeed().then((ok) => {
      if (!ok) setFailed(true);
    });
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: once when Feed opens (load is remade each draw)
  useEffect(() => {
    if (!social.feed || Date.now() - feedAt >= FEED_AGAIN) load();
  }, []);
  if (!f)
    return failed ? (
      <Unreachable again={load} />
    ) : (
      <p className="empty" aria-busy="true">
        Loading…
      </p>
    );
  // Nothing yet: one line, as "None yet." elsewhere (readiness R8: a blank page looked broken).
  if (!f.length) return <p className="empty">No posts yet.</p>;
  // One list, newest first: each post says its own day, so no Today / Earlier headings over them (combined review).
  return (
    <>
      <section className="postgrp" aria-label="Posts">
        {f.map((p) => (
          <PostCard key={p.pid} p={p} />
        ))}
      </section>
      {social.feedMore ? (
        <button
          type="button"
          className="btn tonal"
          disabled={more}
          aria-busy={more}
          onClick={() => {
            setMore(true);
            void loadFeed(true).then((ok) => {
              setMore(false);
              if (!ok) toast('Couldn’t load more. Check your connection.');
            });
          }}
        >
          {more ? 'Loading…' : 'Show earlier'}
        </button>
      ) : null}
    </>
  );
}

/** A post's page (#friends/post/<pid>): the post, who gave kudos, its comments, and a box to add one. */
export function PostPage(): ReactNode {
  const pid = ui.friend ?? '';
  const [text, setText] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!social.loaded) void loadSocial();
    if (pid) void loadPost(pid);
  }, [pid]);
  const pp = social.postFor === pid ? (social.post ?? null) : undefined;
  const send = async (): Promise<void> => {
    setBusy(true);
    const r = await addComment(pid, text);
    setBusy(false);
    if (r === true) {
      setText('');
      say('Comment posted');
    } else toast(r);
  };
  return (
    <>
      <NavBar title={pp ? postWords(pp.post).title : 'Post'} />
      {pp === undefined && social.postFailed === pid ? (
        <section className="card">
          <h2>This post didn’t load</h2>
          <small>Check your connection, then try again.</small>
          <button type="button" className="btn tonal" onClick={() => void loadPost(pid)}>
            Try again
          </button>
        </section>
      ) : pp === undefined ? (
        <p className="empty" aria-busy="true">
          Loading…
        </p>
      ) : pp === null ? (
        <section className="card">
          <h2>This post can’t be seen</h2>
          <small>It may be more than 8 weeks old, or no longer shared.</small>
        </section>
      ) : (
        <>
          <PostCard p={pp.post} page />
          {pp.kudos.length ? (
            <button
              type="button"
              className="linkrow"
              aria-haspopup="dialog"
              data-opener={`fr-kudos-${pid}`}
              onClick={() => openSheet({ k: 'kudos', pid })}
            >
              <b>Kudos</b> from {kudosNames(pp.kudos)}
            </button>
          ) : null}
          <h2 className="over" id="fr-comments">
            Comments
          </h2>
          {pp.comments.length ? (
            <ul className="comments" aria-labelledby="fr-comments">
              {pp.comments.map((c) => (
                <li key={c.cid} className="comment">
                  <Face name={c.name} handle={c.handle} {...(c.pic ? { pic: c.pic } : {})} size="sm" />
                  <span className="lbl">
                    <span>
                      <b>{c.mine ? 'You' : c.name}</b> {c.text}
                    </span>
                    <small>{whenAt(c.created)}</small>
                  </span>
                  {c.canDelete ? (
                    <button
                      type="button"
                      className="iconbtn dots"
                      aria-label={`Options for ${c.mine ? 'your' : `${c.name}’s`} comment`}
                      aria-haspopup="dialog"
                      data-opener={`fr-c-${c.cid}`}
                      onClick={() =>
                        openSheet({
                          k: 'commentMenu',
                          pid,
                          cid: c.cid,
                          handle: c.handle,
                          name: c.name,
                          mine: c.mine,
                          ownPost: pp.post.own,
                        })
                      }
                    >
                      <MoreIcon />
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <small className="foot">No comments yet.</small>
          )}
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <label className="sr" htmlFor="fr-comment">
              Add a comment
            </label>
            <input
              id="fr-comment"
              type="text"
              // Characters as the account counts them (an emoji is one) are checked on Post; this only stops a paste
              // far too long.
              maxLength={COMMENT_MAX * 2}
              placeholder="Add a comment"
              value={text}
              autoComplete="off"
              enterKeyHint="send"
              onChange={(e) => setText(e.currentTarget.value)}
            />
            <button type="submit" className="btn" disabled={busy || !text.trim()}>
              Post
            </button>
          </form>
        </>
      )}
    </>
  );
}

/** "Sam and you", "Sam, Jo and 2 others". */
export function kudosNames(k: Person[]): string {
  const meH = social.me?.handle,
    named = k.filter((x) => x.handle !== meH).map((x) => x.name),
    you = k.some((x) => x.handle === meH);
  const shown = named.slice(0, 2),
    rest = named.length - shown.length,
    parts = [...shown, ...(rest > 0 ? [`${rest} ${rest === 1 ? 'other' : 'others'}`] : []), ...(you ? ['you'] : [])];
  return parts.length <= 1 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}
/** A comment's time: HH:MM today, else the day. */
function whenAt(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms),
    hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
    day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return day === today() ? hhmm : dayOf(day);
}

function Lists({
  view,
  following,
  followers,
}: {
  view: FriendsView;
  following: Person[];
  followers: Person[];
}): ReactNode {
  const menu = (p: Person, list: 'following' | 'followers') => (
    <button
      type="button"
      className="iconbtn dots"
      aria-label={`More for ${p.name}`}
      aria-haspopup="dialog"
      data-opener={`fr-${list}-${p.handle}`}
      onClick={() =>
        openSheet({
          k: 'friendMenu',
          handle: p.handle,
          name: p.name,
          list,
          ...(p.since === undefined ? {} : { since: p.since }),
        })
      }
    >
      <MoreIcon />
    </button>
  );
  return view === 'following' ? (
    <Group id="fr-following" title="People you follow" count={following.length}>
      {following.length ? (
        // No weekly totals side by side (the habits research; Tom, 28 Dec): a person's week is on their profile.
        following.map((p) => {
          return (
            <div className="row frrow" key={p.handle}>
              <button
                type="button"
                className="frwho"
                data-opener={`fr-p-${p.handle}`}
                aria-label={`${p.name}, @${p.handle}`}
                onClick={() => openFriend(p.handle)}
              >
                <Face name={p.name} handle={p.handle} {...(p.pic ? { pic: p.pic } : {})} size="sm" />
                <span className="lbl">
                  <span className="what clip">{p.name}</span>
                  <small className="clip">@{p.handle}</small>
                </span>
              </button>
              {menu(p, 'following')}
            </div>
          );
        })
      ) : (
        <p className="row frnone">You don’t follow anyone yet. Search to find people you know.</p>
      )}
    </Group>
  ) : (
    <Group id="fr-followers" title="People following you" count={followers.length}>
      {followers.length ? (
        followers.map((p) => (
          <PersonRow key={p.handle} p={p}>
            {menu(p, 'followers')}
          </PersonRow>
        ))
      ) : (
        <p className="row frnone">No followers yet.</p>
      )}
    </Group>
  );
}

/** The button for where you stand with someone: Request, Requested (tap to cancel) or Following. */
function StateButton(p: { f: Found; big?: boolean; onState?: (s: Standing) => void }): ReactNode {
  const { f, big } = p,
    [busy, setBusy] = useState(false);
  const run = (what: 'request' | 'cancel', done: string): void => {
    setBusy(true);
    void socialAct(what, f.handle)
      .then((r) => {
        if (r !== true) return toast(r);
        say(done);
        p.onState?.(what === 'request' ? 'requested' : 'none');
      })
      .finally(() => setBusy(false));
  };
  if (f.state === 'following')
    return (
      <span className={`frstate${big ? ' big' : ''}`}>
        <span aria-hidden="true">✓ </span>Following
      </span>
    );
  if (f.state === 'requested')
    return (
      <button
        type="button"
        className={`btn tonal${big ? ' wide' : ' sm'}`}
        aria-label={`Requested. Cancel your request to ${f.name}`}
        disabled={busy}
        onClick={() => run('cancel', `Request to ${f.name} cancelled`)}
      >
        Requested
      </button>
    );
  return (
    <button
      type="button"
      className={`btn${big ? ' wide' : ' sm'}`}
      aria-label={big ? undefined : `Request to follow ${f.name}`}
      disabled={busy}
      onClick={() => run('request', `Asked ${f.name}`)}
    >
      {big ? 'Request to follow' : 'Request'}
    </button>
  );
}

/** Friends' search (decision 6A, 14 Dec: the Find people page went): at least two characters, looked up a moment
 *  after typing stops. Feed's magnifying glass opens Friends with this box focused, so the keyboard is up. */
function PeopleSearch(): ReactNode {
  const [q, setQ] = useState(''),
    [results, setResults] = useState<Found[] | null>(null),
    [why, setWhy] = useState(''),
    seq = useRef(0),
    box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // From Feed's search button: the box has the focus, so the keyboard is up (ui.ts focusAfter leaves it there).
    if (takeTypeNext() && box.current) {
      box.current.focus();
      claimFocus(box.current);
    }
  }, []);
  const query = searchQuery(q);
  useEffect(() => {
    const n = ++seq.current;
    if (query === null) {
      setResults(null);
      setWhy('');
      return undefined;
    }
    const t = setTimeout(() => {
      void findPeople(query).then((r) => {
        if (n !== seq.current) return;
        if (typeof r === 'string') {
          setWhy(r);
          setResults(null);
        } else {
          setWhy('');
          setResults(r);
        }
      });
    }, 350);
    return () => clearTimeout(t);
  }, [query]);
  // Someone approved meanwhile shows as Following.
  const shown = (results ?? []).map((r) =>
    social.following.some((p) => p.handle === r.handle) ? { ...r, state: 'following' as Standing } : r,
  );
  const setState = (handle: string, state: Standing): void =>
    setResults((l) => (l ? l.map((r) => (r.handle === handle ? { ...r, state } : r)) : l));
  const said =
    query === null
      ? ''
      : why ||
        (results === null
          ? ''
          : results.length
            ? plural(results.length, 'person found', 'people found')
            : 'No one found');
  return (
    <>
      <div className="frfind">
        <Search />
        <input
          ref={box}
          type="search"
          aria-label="Search by name or username"
          placeholder="Search by name or username"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="search"
          maxLength={40}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {q.trim() && query === null ? (
        <small className="frhint">
          {looksLikeEmail(q) ? 'Search by name or username, not email' : 'Type at least two characters'}
        </small>
      ) : null}
      <p className="sr" role="status">
        {said}
      </p>
      {why ? <p className="err">{why}</p> : null}
      {shown.length ? (
        <div className="list group frresults">
          {shown.map((f) => (
            <div className="row frrow" key={f.handle}>
              <button
                type="button"
                className="frwho"
                data-opener={`fr-p-${f.handle}`}
                aria-label={`${f.name}, @${f.handle}`}
                onClick={() => openFriend(f.handle)}
              >
                <Face name={f.name} handle={f.handle} {...(f.pic ? { pic: f.pic } : {})} size="sm" />
                <span className="lbl">
                  <span className="what clip">{f.name}</span>
                  <small className="clip">@{f.handle}</small>
                </span>
              </button>
              <StateButton f={f} onState={(st) => setState(f.handle, st)} />
            </div>
          ))}
        </div>
      ) : results && query !== null ? (
        <p className="empty">No one found. Check the spelling, or ask them for their username.</p>
      ) : null}
    </>
  );
}

/** Someone's profile before you follow them: their initial, name and @handle, and Request to follow. */
export function FriendPage(): ReactNode {
  const handle = ui.friend ?? '';
  useEffect(() => {
    if (!social.loaded) void loadSocial();
    if (handle) void loadFriend(handle);
  }, [handle]);
  const f = social.seenFor === handle ? (social.seen ?? null) : undefined;
  return (
    <>
      <NavBar title={f ? f.name : 'Profile'} />
      {f === undefined ? (
        <p className="empty" aria-busy="true">
          Loading…
        </p>
      ) : f === null ? (
        <section className="card">
          <h2>This person can’t be found</h2>
          <small>They may have changed their username.</small>
        </section>
      ) : (
        <>
          <section className="frhead" aria-label={`${f.name}, @${f.handle}`}>
            <Face name={f.name} handle={f.handle} {...(f.pic ? { pic: f.pic } : {})} size="big" />
            <h2 className="clip">{f.name}</h2>
            <span className="clip">@{f.handle}</span>
          </section>
          <StateButton f={f} big />
          {f.state === 'following' ? (
            <WeekCard name={f.name} card={thisWeeksCard(f.card)} />
          ) : (
            // One line, as an empty state (review r1: without it the page is just a name and a button).
            <section className="card frlocked">
              <small>Once {f.name} approves you, you’ll see what they share.</small>
            </section>
          )}
        </>
      )}
    </>
  );
}

/** Someone's week as they share it (stage 2): "This week" with its dates, and a row for each area they share; or, with
 *  nothing this week, that they aren't sharing anything yet. Only ever what they switched on. */
function WeekCard({ name, card }: { name: string; card: Card | null }): ReactNode {
  const now = today(),
    rows = card ? cardRows(card, now) : [];
  if (!card || !rows.length)
    return (
      <section className="card frlocked">
        <small>
          {name} isn’t sharing anything yet. When {name} turns sharing on, their week shows here.
        </small>
      </section>
    );
  return (
    <section className="card frweek" aria-labelledby="fr-week">
      <div className="frweekh">
        <h2 id="fr-week">This week</h2>
        <small>{weekDates(card.week || wkStart(now))}</small>
      </div>
      <ul className="frrows">
        {rows.map((r, i) => (
          <li key={`${i}-${r.title}`}>
            <span className="what">{r.title}</span>
            {r.sub ? <small>{r.sub}</small> : null}
            {r.lines ? (
              <ul className="frtops">
                {r.lines.map((l, j) => (
                  <li key={`${j}-${l}`}>{l}</li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The bell's page (13 Dec, like Strava's): see components/Bell.tsx. People first (Tom, 28 Dec): requests, then what
 *  people did on your posts, then the reminders sent to this phone, folded into one row. */
export function NotificationsPage(): ReactNode {
  // Opened from a link or a reload: your profile first (review r1 #2).
  useEffect(() => {
    if (!social.loaded) void loadSocial();
  }, []);
  const ready = social.loaded && !!social.me;
  const [failed, setFailed] = useState(false),
    // When it was last opened before this visit: what came after is shaded.
    [before, setBefore] = useState<number | null>(null),
    // Reminders sent (phase 2): null while loading or if they couldn't be read (the rest still shows).
    [sentItems, setSent] = useState<SentItem[] | null | undefined>(cachedSent),
    // "Sent to this phone": folded until opened.
    [unfolded, setUnfolded] = useState(false),
    list = useRef<HTMLDivElement>(null),
    here = useRef(true);
  const load = (): void => {
    setFailed(false);
    void loadActivity().then((ok) => {
      if (!here.current) return;
      if (!ok) {
        setFailed(true);
        return;
      }
      // Nothing loaded (another person signed in meanwhile): nothing is marked seen (review r1).
      const a = social.activity;
      if (!a) return;
      setBefore((b) => b ?? a.seen);
      // Up to the newest one shown; with none left to show (kudos taken back, say) the dot still goes (review r2).
      const upTo = a.items[0]?.at ?? ((social.unseen ?? 0) > 0 ? Date.now() : undefined);
      if (upTo !== undefined) void markSeen(upTo);
    });
  };
  useEffect(() => {
    let live = true;
    void loadSent().then((v) => {
      if (live) setSent(v);
    });
    return () => {
      live = false;
    };
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: loaded once, as soon as there is something to load
  useEffect(() => {
    here.current = true;
    if (ready) load();
    return () => {
      here.current = false;
    };
  }, [ready]);
  const friendItems = ready ? social.activity?.items : [],
    seen = before ?? social.activity?.seen ?? 0,
    // Still loading Friends (with a handle) or the reminders sent: the page waits, so "No notifications." never shows
    // before they come (review).
    waiting = (ready && !friendItems && !failed) || (!social.loaded && !social.failed) || sentItems === undefined,
    requests = (friendItems ?? []).filter((x) => x.kind === 'r'),
    // Shopping lists shared with you, waiting for an answer (31 Dec).
    invites = (friendItems ?? []).filter((x) => x.kind === 'l'),
    posts = postRows(friendItems ?? []),
    sent = sentItems ?? [];
  const answer = async (x: BellItem, what: 'approve' | 'decline'): Promise<void> => {
    const r = await socialAct(what, x.handle);
    if (r === true) say(what === 'approve' ? `${x.name} now follows you` : `Declined ${x.name}`);
    else toast(r);
    if (r === true) await loadActivity();
    // The buttons went with the request: the focus goes to the lists, or the page's heading if that was the last one
    // (review r1). If it failed they are still there, and so is the focus.
    if (r !== true) return;
    if (list.current) {
      if (!list.current.contains(document.activeElement)) list.current.focus();
    } else document.querySelector<HTMLElement>('#app .navbar h1')?.focus();
  };
  // A list shared with you: Accept opens it; either way it leaves the bell.
  const answerList = async (x: BellItem, yes: boolean): Promise<void> => {
    const id = x.list ?? '';
    const r = await answerInvite(id, yes);
    if (r !== true) toast(r);
    await loadActivity();
    if (r === true && yes) openList(id);
    else if (r === true) say(`Declined ${x.text ?? 'the list'}`);
  };
  const gear = (
    <button
      type="button"
      className="iconbtn"
      aria-label="Notification settings"
      data-opener="nt-settings"
      onClick={() => go('more', 'notify')}
    >
      <Gear />
    </button>
  );
  return (
    <>
      <NavBar title="Notifications" trailing={gear} />
      {/* No handle: nothing about Friends here (the bell is for reminders too, 16 Dec). */}
      {failed || (!social.loaded && social.failed) ? (
        <p className="ntnote">
          Friends couldn’t be loaded.{' '}
          <button type="button" className="textbtn" onClick={() => (failed ? load() : void retrySocial())}>
            Try again
          </button>
        </p>
      ) : null}
      {sentItems === null && !waiting ? <p className="ntnote">Reminders sent couldn’t be loaded.</p> : null}
      {waiting ? (
        <p className="empty" aria-busy="true">
          Loading…
        </p>
      ) : !requests.length && !invites.length && !posts.length && !sent.length ? (
        sentItems === null ? null : (
          <section className="card ntempty">
            <p className="m0">No notifications.</p>
            {onHere() ? null : (
              <button type="button" className="btn tonal self-center" onClick={() => go('more', 'notify')}>
                Notification settings
              </button>
            )}
          </section>
        )
      ) : (
        <div className="ntlists" ref={list} tabIndex={-1}>
          {requests.length ? (
            <section aria-labelledby="nt-req">
              <h2 id="nt-req" className="nthead">
                Requests
              </h2>
              {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
              <ul role="list" className="ntlist">
                {requests.map((x) => {
                  const fresh = x.at > seen;
                  return (
                    <li key={`r-${x.handle}-${x.at}`} className={fresh ? 'new' : undefined}>
                      <button type="button" className="ntrow" onClick={() => openFriends('followers')}>
                        <Face name={x.name} handle={x.handle} {...(x.pic ? { pic: x.pic } : {})} />
                        <span className="lbl">
                          <b>
                            {x.name} wants to follow you
                            {fresh ? <span className="sr">, unread</span> : null}
                          </b>
                          <small>@{x.handle}</small>
                        </span>
                      </button>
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
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          {invites.length ? (
            <section aria-labelledby="nt-lists">
              <h2 id="nt-lists" className="nthead">
                Lists
              </h2>
              {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
              <ul role="list" className="ntlist">
                {invites.map((x) => {
                  const fresh = x.at > seen;
                  return (
                    <li key={`l-${x.list}`} className={fresh ? 'new' : undefined}>
                      <button type="button" className="ntrow" onClick={() => go('more', 'lists')}>
                        <Face name={x.name} handle={x.handle} {...(x.pic ? { pic: x.pic } : {})} />
                        <span className="lbl">
                          <b>
                            {x.name} shared {x.text} with you
                            {fresh ? <span className="sr">, unread</span> : null}
                          </b>
                          <small>
                            @{x.handle} · {ago(x.at)}
                          </small>
                        </span>
                      </button>
                      <span className="frbtns">
                        <button
                          type="button"
                          className="btn tonal sm"
                          aria-label={`Decline ${x.text}`}
                          onClick={() => void answerList(x, false)}
                        >
                          Decline
                        </button>
                        <button
                          type="button"
                          className="btn sm"
                          aria-label={`Accept ${x.text}`}
                          onClick={() => void answerList(x, true)}
                        >
                          Accept
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          {posts.length ? (
            <section aria-labelledby="nt-posts">
              <h2 id="nt-posts" className="nthead">
                On your posts
              </h2>
              {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
              <ul role="list" className="ntlist">
                {posts.map((r, i) => {
                  const fresh = r.at > seen,
                    who = r.k === 'kudos' ? r.who : [r.x],
                    pid = r.k === 'kudos' ? r.pid : r.x.pid;
                  return (
                    <li
                      // A comment's time is to the minute, so the place in the list keeps two from one person apart.
                      key={r.k === 'kudos' ? `k-${r.pid}` : `c-${r.x.handle}-${r.x.pid ?? ''}-${r.at}-${i}`}
                      className={fresh ? 'new' : undefined}
                    >
                      <button type="button" className="ntrow" onClick={() => (pid ? openPost(pid) : undefined)}>
                        <span className={`ntfaces n${Math.min(3, who.length)}`}>
                          {who.slice(0, 3).map((p) => (
                            <Face key={p.handle} name={p.name} handle={p.handle} {...(p.pic ? { pic: p.pic } : {})} />
                          ))}
                        </span>
                        <span className="lbl">
                          <b>
                            {r.k === 'kudos' ? kudosWords(r.who) : commentWords(r.x)}
                            {fresh ? <span className="sr">, unread</span> : null}
                          </b>
                          <small>
                            {r.post} · {ago(r.at)}
                          </small>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          {sent.length ? (
            // Reminders already came as notifications: never shaded, and they never light the dot.
            <section className="ntsent" aria-label="Sent to this phone">
              <button
                type="button"
                className="ntrow ntfold"
                aria-expanded={unfolded}
                aria-controls="nt-sent"
                onClick={() => setUnfolded((v) => !v)}
              >
                <span className="lbl">
                  <b>Sent to this phone</b>
                  <small>
                    {sent.length} {sent.length === 1 ? 'reminder' : 'reminders'} in the last 2 days
                  </small>
                </span>
                <ChevronDown />
              </button>
              {unfolded ? (
                // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
                <ul role="list" className="ntlist" id="nt-sent">
                  {sent.map((x, idx) => (
                    <li key={`sent-${x.k}-${x.at}-${idx}`} className="sent">
                      <button type="button" className="ntrow" onClick={() => go(sentTab(x.k))}>
                        <span className="av ntic" aria-hidden="true">
                          <Clock />
                        </span>
                        <span className="lbl">
                          <b>{x.title}</b>
                          <small>{sentWhen(x.at)}</small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ) : null}
        </div>
      )}
    </>
  );
}

// Social, stage 1 (the approved design): Friends, from Today's top bar (#friends); Find people (#friends/find); and
// someone's profile before you follow them (#friends/p/<handle>). People find each other by name or @handle and ask to
// follow; each one is approved. Nothing is shared yet beyond a name, @handle and initial.
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { initialOf } from '../lib/areas.ts';
import {
  type Found,
  findPeople,
  loadFriend,
  loadSocial,
  type Person,
  social,
  socialAct,
  type Standing,
} from '../lib/social.ts';
import { go, openFriend, openSheet, toast, ui } from '../lib/ui.ts';
import { looksLikeEmail, searchQuery } from '../../shared/social.ts';
import { NavBar } from '../components/NavBar.tsx';
import { KeptCard, keptDate } from '../components/KeptCard.tsx';
import { Gear, Search } from '../components/icons.tsx';
import { MoreIcon } from '../components/ui.tsx';
import { Group } from './more/parts.tsx';

/** The letter drawn for someone: their name's first, or a dot. */
const initial = (name: string): string => initialOf(name, '') || '·';
const NOTE =
  'People find you by your name or @handle and ask to follow; you approve each one. Nothing is shared until you choose what to share. You can turn off being found in search.';

/** Asks the account for your profile and lists when the page opens, and again when the app comes back to the front. */
function useSocial(): void {
  useEffect(() => {
    void loadSocial();
    const back = (): void => {
      if (document.visibilityState === 'visible') void loadSocial();
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
}

/** A person in a list: their initial, name and @handle, and what can be done (at the end). */
function PersonRow({ p, children, wrap }: { p: Person; children?: ReactNode; wrap?: boolean }): ReactNode {
  return (
    <div className={wrap ? 'row frrow frwrap' : 'row frrow'}>
      <span className="av sm" aria-hidden="true">
        {initial(p.name)}
      </span>
      <span className="lbl">
        <span className="what clip">{p.name}</span>
        <small className="clip">@{p.handle}</small>
      </span>
      {children}
    </div>
  );
}

/** A change, then a message if it didn't happen. */
async function doing(act: () => Promise<true | string>, done?: string): Promise<void> {
  const r = await act();
  if (r === true) {
    if (done) toast(done);
  } else toast(r);
}

/** Before a handle is chosen: what Friends is, and a way to choose one. Opens the sheet itself the first time. */
let asked = false;
function ChooseHandle(): ReactNode {
  useEffect(() => {
    if (!asked && social.loaded && !social.me && !social.paused && !ui.sheet) {
      asked = true;
      openSheet({ k: 'socialHandle' });
    }
  }, []);
  return (
    <section className="card" aria-labelledby="fr-choose">
      <h2 id="fr-choose">Choose your @handle</h2>
      <small>People find you by your name or @handle. Pick a handle to start; you can change it later.</small>
      <button
        type="button"
        className="btn self-start"
        aria-haspopup="dialog"
        data-opener="fr-handle"
        onClick={() => openSheet({ k: 'socialHandle' })}
      >
        Choose a handle
      </button>
    </section>
  );
}

/** While deleted data is kept: nobody can find you or see your follows until you restore it. */
function Paused({ until }: { until: number }): ReactNode {
  return (
    <>
      <section className="card" aria-labelledby="fr-paused">
        <h2 id="fr-paused">Friends is paused</h2>
        <small>
          While your deleted data is kept, nobody can find you or see who you follow. Restore it by {keptDate(until)} to
          bring Friends back as it was. After that, your handle, follows and blocks are removed.
        </small>
      </section>
      <KeptCard at="friends" />
    </>
  );
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export function FriendsPage(): ReactNode {
  useSocial();
  const s = social,
    me = s.me;
  return (
    <>
      <NavBar
        title="Friends"
        trailing={
          me ? (
            <button
              type="button"
              className="iconbtn"
              aria-label="Friends settings"
              aria-haspopup="dialog"
              data-opener="fr-settings"
              onClick={() => openSheet({ k: 'socialSettings' })}
            >
              <Gear />
            </button>
          ) : null
        }
      />
      {!s.loaded ? (
        <p className="empty" aria-busy="true">
          Loading…
        </p>
      ) : s.paused ? (
        <Paused until={s.paused.until} />
      ) : !me ? (
        <ChooseHandle />
      ) : (
        <>
          <section className="youprof frprof" aria-label="Your profile">
            <span className="av" aria-hidden="true">
              {initial(me.name)}
            </span>
            <span className="lbl">
              <b className="clip">{me.name}</b>
              <span className="clip">@{me.handle}</span>
              <span className="num frcounts">
                {s.counts.following} following · {plural(s.counts.followers, 'follower', 'followers')}
              </span>
            </span>
          </section>
          <button type="button" className="frsearch" data-opener="fr-find" onClick={() => go('more', 'findpeople')}>
            <Search />
            <span>Search by name or @handle</span>
          </button>
          {s.requests.length ? (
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
          ) : null}
          <Lists following={s.following} followers={s.followers} />
          <small className="foot frnote">{NOTE}</small>
        </>
      )}
    </>
  );
}

function Lists({ following, followers }: { following: Person[]; followers: Person[] }): ReactNode {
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
  return (
    <>
      <Group id="fr-following" title="Following">
        {following.length ? (
          following.map((p) => (
            <PersonRow key={p.handle} p={p}>
              {menu(p, 'following')}
            </PersonRow>
          ))
        ) : (
          <p className="row frnone">You don’t follow anyone yet. Search to find people you know.</p>
        )}
      </Group>
      <Group id="fr-followers" title="Followers">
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
    </>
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
        toast(done);
        p.onState?.(what === 'request' ? 'requested' : 'none');
      })
      .finally(() => setBusy(false));
  };
  if (f.state === 'following') return <span className={`frstate${big ? ' big' : ''}`}>Following</span>;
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

/** Find people: at least two characters, looked up a moment after typing stops. */
export function FindPeoplePage(): ReactNode {
  const [q, setQ] = useState(''),
    [results, setResults] = useState<Found[] | null>(null),
    [why, setWhy] = useState(''),
    seq = useRef(0);
  useEffect(() => {
    if (!social.loaded) void loadSocial();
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
      <NavBar title="Find people" />
      {social.loaded && !social.me && !social.paused ? (
        <ChooseHandle />
      ) : (
        <>
          <div className="frfind">
            <Search />
            <input
              type="search"
              aria-label="Search by name or @handle"
              placeholder="Search by name or @handle"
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
              {looksLikeEmail(q) ? 'Search by name or @handle, not email' : 'Type at least two characters'}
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
                    <span className="av sm" aria-hidden="true">
                      {initial(f.name)}
                    </span>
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
            <p className="empty">No one found. Check the spelling, or ask them for their @handle.</p>
          ) : null}
          <small className="foot frnote">
            Results show a name, @handle and initial only. Nothing else about anyone until they approve you.
          </small>
        </>
      )}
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
          <small>They may have changed their handle or turned off being found in search.</small>
        </section>
      ) : (
        <>
          <section className="frhead" aria-label={`${f.name}, @${f.handle}`}>
            <span className="av big" aria-hidden="true">
              {initial(f.name)}
            </span>
            <h2 className="clip">{f.name}</h2>
            <span className="clip">@{f.handle}</span>
          </section>
          <StateButton f={f} big />
          <section className="card frlocked">
            {f.state === 'following' ? (
              <small>You follow {f.name}. Nothing is shared yet.</small>
            ) : (
              <small>Approved followers only. Once {f.name} approves you, you’ll see what they share.</small>
            )}
          </section>
        </>
      )}
    </>
  );
}

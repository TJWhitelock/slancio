// Social's sheets: choosing your @handle and display name (the first time Friends opens, and from its settings),
// Friends' settings (What I share, your handle, the people you've blocked), "What I share" (stage 2: what your
// approved followers see of your week), the "···" of someone you follow or who follows you (Unfollow; Remove or
// Block), and the sheets of the feed (who gave kudos; a comment's and your own post's "···").
import { type ReactNode, useEffect, useState } from 'react';
import {
  handleProblem,
  SHARE_DEFAULTS,
  type Share,
  type ShareKey,
  socialName,
  typedHandle,
} from '../../../shared/social.ts';
import { MAX_NAME } from '../../../shared/model/validate.ts';
import { fullName } from '../../lib/areas.ts';
import { publishNow } from '../../lib/sharecard.ts';
import {
  blockedName,
  deleteComment,
  deletePost,
  loadPost,
  loadShare,
  savePic,
  saveProfile,
  saveShare,
  social,
  socialAct,
  unblock,
} from '../../lib/social.ts';
import { makePic } from '../../lib/pics.ts';
import { Face } from '../Face.tsx';
import { afterHistory, back, closeSheet, openSheet, say, toast, ui } from '../../lib/ui.ts';
import { RowBtn } from '../ui.tsx';
import { macrosOnDay } from '../../lib/dated.ts';
import { today } from '../../../shared/model/dates.ts';
import { SheetPage } from './frame.tsx';

/** Choose (or change) your @handle and the name people see. The name starts as your Slancio name. */
export function SocialHandleSheet(): ReactNode {
  const me = social.me,
    [handle, setHandle] = useState(me?.handle ?? ''),
    // The name given in About you, which can't be changed (owner, 16 Dec), as Settings shows it and as Friends keeps it
    // (40 characters). A plan from before About you asked it, or a name Friends can't use, types one here as before.
    given = socialName(fullName(undefined, me?.name)) ?? '',
    [name, setName] = useState(given || (me?.name ?? '')),
    [err, setErr] = useState<{ at: 'handle' | 'name'; msg: string } | null>(null),
    [busy, setBusy] = useState(false);
  const save = (): void => {
    const h = typedHandle(handle),
      n = name.trim();
    const bad = handleProblem(h);
    const wrong: { at: 'handle' | 'name'; msg: string } | null = bad
      ? { at: 'handle', msg: bad }
      : !n
        ? { at: 'name', msg: 'Enter the name people will see' }
        : n.includes('@')
          ? { at: 'name', msg: 'Enter a name without @' }
          : null;
    if (wrong) {
      setErr(wrong);
      return;
    }
    setBusy(true);
    void saveProfile(h, n).then((r) => {
      setBusy(false);
      if (r === true) {
        closeSheet();
        say(me ? 'Saved' : `You're @${h}`);
      } else if (r === 'That username is taken' || r === 'That username can’t be used')
        setErr({ at: 'handle', msg: r });
      else if (r === 'Enter a name without @') setErr({ at: 'name', msg: r });
      else toast(r);
    });
  };
  const hErr = err?.at === 'handle' ? err.msg : '',
    nErr = err?.at === 'name' ? err.msg : '';
  return (
    <SheetPage title={me ? 'Your username' : 'Choose your username'} save={{ l: 'Save', on: save, off: busy }}>
      <label className="f">
        Username
        <span className="athandle">
          <span aria-hidden="true">@</span>
          <input
            type="text"
            value={handle}
            maxLength={25}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={hErr ? true : undefined}
            aria-describedby={hErr ? 'sh-herr' : undefined}
            onChange={(e) => {
              setHandle(typedHandle(e.target.value));
              if (err?.at === 'handle') setErr(null);
            }}
          />
        </span>
      </label>
      {hErr ? (
        <p className="err" id="sh-herr" role="alert">
          {hErr}
        </p>
      ) : null}
      {given ? (
        <p className="m0">
          <small>Shown as</small> <b>{given}</b>
        </p>
      ) : (
        <label className="f">
          Display name
          <input
            type="text"
            value={name}
            maxLength={MAX_NAME}
            autoComplete="nickname"
            aria-invalid={nErr ? true : undefined}
            aria-describedby={nErr ? 'sh-nerr' : undefined}
            onChange={(e) => {
              setName(e.target.value);
              if (err?.at === 'name') setErr(null);
            }}
          />
        </label>
      )}
      {nErr ? (
        <p className="err" id="sh-nerr" role="alert">
          {nErr}
        </p>
      ) : null}
    </SheetPage>
  );
}

/** Friends' settings: What I share, your handle and name, your picture, and anyone you've blocked. */
export function SocialSettingsSheet(): ReactNode {
  const me = social.me;
  if (!me)
    return (
      <SheetPage title="Friends settings" done>
        <small>Choose your username first.</small>
      </SheetPage>
    );
  return (
    <SheetPage title="Friends settings" done>
      <div className="list">
        <RowBtn
          title="What I share"
          meta="What your followers see of your week"
          chevron
          haspopup
          onClick={() => openSheet({ k: 'socialShare' })}
        />
        <RowBtn
          title="Username and name"
          value={`@${me.handle}`}
          chevron
          haspopup
          onClick={() => openSheet({ k: 'socialHandle' })}
        />
      </div>
      <PicRow />
      {social.blocked.length ? (
        <>
          <h3>Blocked</h3>
          <div className="list">
            {social.blocked.map((p) => (
              <div className="row frrow" key={'left' in p ? p.ref : p.handle}>
                <span className="lbl">
                  <span className="what clip">{blockedName(p)}</span>
                  {'left' in p ? null : <small className="clip">@{p.handle}</small>}
                </span>
                <button
                  type="button"
                  className="btn tonal sm"
                  aria-label={`Unblock ${blockedName(p)}`}
                  onClick={() =>
                    void unblock(p).then((r) => (r === true ? say(`Unblocked ${blockedName(p)}`) : toast(r)))
                  }
                >
                  Unblock
                </button>
              </div>
            ))}
          </div>
        </>
      ) : null}
    </SheetPage>
  );
}

/** Your profile picture: choose a photo (made small and square on this phone, nothing else from it sent), or remove
 *  it. Anyone who can see your profile sees it. */
function PicRow({ head = true }: { head?: boolean }): ReactNode {
  const me = social.me,
    [busy, setBusy] = useState(false);
  if (!me) return null;
  const run = async (img: Promise<string | null> | null): Promise<void> => {
    setBusy(true);
    const made = img === null ? null : await img;
    if (img !== null && made === null) {
      setBusy(false);
      toast('That photo can’t be used. Try another.');
      return;
    }
    const r = await savePic(made);
    setBusy(false);
    if (r === true) say(made === null ? 'Profile picture removed' : 'Profile picture saved');
    else toast(r);
  };
  return (
    <>
      {head ? <h3>Profile picture</h3> : null}
      <div className="picrow">
        <Face name={me.name} handle={me.handle} {...(me.pic ? { pic: me.pic } : {})} size="big" />
        <div className="acts">
          <label className={busy ? 'btn tonal busy' : 'btn tonal'}>
            {me.pic ? 'Change photo' : 'Choose a photo'}
            <input
              type="file"
              accept="image/*"
              disabled={busy}
              onChange={(e) => {
                const f = e.currentTarget.files?.[0];
                e.currentTarget.value = '';
                if (f) void run(makePic(f));
              }}
            />
          </label>
          {me.pic ? (
            <button type="button" className="btn tonal" disabled={busy} onClick={() => void run(null)}>
              Remove
            </button>
          ) : null}
        </div>
      </div>
    </>
  );
}

/** A switch row: its name, what it means, and on or off. */
function Switch(p: {
  id: string;
  title: string;
  desc: string;
  on: boolean;
  flip: () => void;
  off?: boolean;
}): ReactNode {
  return (
    <button
      type="button"
      className="row rowb"
      role="switch"
      aria-checked={p.on}
      aria-labelledby={`${p.id}-t`}
      aria-describedby={`${p.id}-d`}
      disabled={p.off}
      onClick={p.flip}
    >
      <span className="lbl">
        <span className="what" id={`${p.id}-t`}>
          {p.title}
        </span>
        <small id={`${p.id}-d`}>{p.desc}</small>
      </span>
      <span className={`switch${p.on ? ' on' : ''}`} aria-hidden="true" />
    </button>
  );
}

/** "What I share" (the approved design): the same for every follower, nothing until saved, then exactly what is
 *  switched on. The first time, every switch starts off (ranked list 12, 17 Dec); nothing is shared until Save. Weight and measurements are never shared, and have no switch. (There is no switch
 *  for being found in search: since 13 Dec everyone can be found by name or @handle.) */
/** Your profile picture on its own (the owner, 13 Dec): opened by tapping your picture at the top of You. */
export function SocialPicSheet(): ReactNode {
  return (
    <SheetPage title="Profile picture" done>
      <PicRow head={false} />
    </SheetPage>
  );
}

export function ShareSheet(): ReactNode {
  const me = social.me,
    known = social.share !== undefined,
    // The switches as changed here; until then, as the account has them (or the defaults, never saved).
    [edits, setEdits] = useState<Share | null>(null),
    on = edits ?? social.share ?? SHARE_DEFAULTS,
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!known) void loadShare();
  }, [known]);
  if (!me)
    return (
      <SheetPage title="What I share" done>
        <small>Choose your username first.</small>
      </SheetPage>
    );
  const flip = (k: ShareKey) => (): void => setEdits({ ...on, [k]: !on[k] });
  const save = (): void => {
    setBusy(true);
    void (async () => {
      // Save is choosing the switches as shown, even with nothing changed (the first time, the defaults).
      const r = await saveShare(on);
      // The card goes as soon as the switches are saved.
      if (r === true) publishNow();
      setBusy(false);
      if (r !== true) return toast(r);
      closeSheet();
      say('Saved');
    })();
  };
  const row = (k: ShareKey, title: string, desc: string): ReactNode => (
    <Switch id={`sh-${k}`} title={title} desc={desc} on={on[k]} flip={flip(k)} off={busy || !known} />
  );
  return (
    <SheetPage title="What I share" save={{ l: 'Save', on: save, off: busy || !known }}>
      <h3>Exercise</h3>
      <div className="list">
        {row('workouts', 'Finished workouts', 'Name, length, sets and new bests, e.g. Lower A · 52 min · 18 sets')}
        {row('tops', 'Top sets', 'Your heaviest set for each lift, and on each workout')}
      </div>
      <h3>Study</h3>
      <div className="list">
        {row('target', 'Hit the week’s target', 'For any study plan, once it’s hit')}
        {row('names', 'Finished a plan or an exam', 'Plan and exam names')}
      </div>
      <h3>Nutrition and body</h3>
      <div className="list">
        {/* Tick it's done has no protein target (18 Dec). */}
        {macrosOnDay(today()) ? row('protein', 'Protein target hit', 'The days you hit it, never your meals') : null}
        <div className="row">
          <span className="lbl">
            <span className="what">Weight and measurements</span>
          </span>
          <span className="val">Never shared</span>
        </div>
      </div>
    </SheetPage>
  );
}

/** The "···" of someone you follow (Unfollow) or who follows you (Remove, Block). Each names the follow the list
 *  showed (`since`), so a handle that has changed hands meanwhile isn't acted on by mistake. */
export function FriendMenuSheet(p: {
  handle: string;
  name: string;
  list: 'following' | 'followers';
  since?: number | undefined;
}): ReactNode {
  const run = (what: 'unfollow' | 'remove' | 'block', done: string): void => {
    void socialAct(what, p.handle, p.since).then((r) => {
      if (r === true) {
        closeSheet();
        say(done);
      } else toast(r);
    });
  };
  return (
    <SheetPage title={p.name}>
      <small>@{p.handle}</small>
      {p.list === 'following' ? (
        <div className="list">
          <RowBtn title="Unfollow" bad onClick={() => run('unfollow', `You no longer follow ${p.name}`)} />
        </div>
      ) : (
        <div className="list">
          <RowBtn
            title="Remove follower"
            meta="They can ask to follow you again."
            onClick={() => run('remove', `${p.name} no longer follows you`)}
          />
          <RowBtn
            title="Block"
            bad
            meta="They aren’t told. Neither of you can find the other or ask to follow."
            onClick={() => run('block', `Blocked ${p.name}`)}
          />
        </div>
      )}
    </SheetPage>
  );
}

/** Who gave kudos to a post (stage 3): as the post's page has them. */
export function KudosSheet(p: { pid: string }): ReactNode {
  const list = social.postFor === p.pid ? (social.post?.kudos ?? []) : [];
  return (
    <SheetPage title={`Kudos · ${list.length}`} done>
      <div className="list">
        {list.map((k) => (
          <div className="row frrow" key={k.handle}>
            <Face name={k.name} handle={k.handle} {...(k.pic ? { pic: k.pic } : {})} size="sm" />
            <span className="lbl">
              <span className="what clip">{k.handle === social.me?.handle ? 'You' : k.name}</span>
              <small className="clip">@{k.handle}</small>
            </span>
          </div>
        ))}
      </div>
    </SheetPage>
  );
}

/** Your own post's "···": Delete post (with its kudos and comments). From its page, back to where you were. */
export function PostMenuSheet({ pid }: { pid: string }): ReactNode {
  const [busy, setBusy] = useState(false);
  return (
    <SheetPage title="Your post">
      <div className="list">
        <RowBtn
          title="Delete post"
          bad
          meta="It goes for everyone, with its kudos and comments."
          onClick={() => {
            if (busy) return;
            setBusy(true);
            const onPage = ui.morePage === 'friendpost' && ui.friend === pid;
            void deletePost(pid).then((r) => {
              setBusy(false);
              if (r !== true) return toast(r);
              closeSheet();
              // Off its page too, once the sheet's own step back has landed.
              if (onPage) afterHistory(back);
              say('Post deleted');
            });
          }}
        />
      </div>
    </SheetPage>
  );
}

/** A comment's options (stage 3): delete it (yours, or any on your own post); on your own post, remove its author. */
export function CommentMenuSheet(p: {
  pid: string;
  cid: string;
  handle: string;
  name: string;
  mine: boolean;
  ownPost: boolean;
}): ReactNode {
  // One at a time: a second tap while the first is on its way would only say "can't be seen".
  const [busy, setBusy] = useState(false);
  const once = (f: () => Promise<void>) => (): void => {
    if (busy) return;
    setBusy(true);
    void f().finally(() => setBusy(false));
  };
  const done = (r: true | string, msg: string): void => {
    if (r === true) {
      closeSheet();
      say(msg);
    } else toast(r);
  };
  return (
    <SheetPage title={p.mine ? 'Your comment' : `${p.name}’s comment`}>
      <div className="list">
        <RowBtn
          title="Delete comment"
          bad
          meta={p.mine ? 'It goes for everyone.' : `It goes for everyone. ${p.name} isn’t told.`}
          onClick={once(() => deleteComment(p.pid, p.cid).then((r) => done(r, 'Comment deleted')))}
        />
        {p.ownPost && !p.mine ? (
          <RowBtn
            title={`Remove ${p.name} as a follower`}
            meta="Their comments on your posts go too. They can ask to follow you again."
            onClick={once(() =>
              socialAct('remove', p.handle).then(async (r) => {
                if (r === true) await loadPost(p.pid);
                done(r, `${p.name} no longer follows you`);
              }),
            )}
          />
        ) : null}
      </div>
    </SheetPage>
  );
}

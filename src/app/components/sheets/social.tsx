// Social's sheets: choosing your @handle and display name (the first time Friends opens, and from its settings),
// Friends' settings (What I share, your handle, the people you've blocked), "What I share" (stage 2: what your
// approved followers see of your week), the "···" of someone you follow or who follows you (Unfollow; Remove or
// Block), and the sheets of the feed (who gave kudos; a comment's and your own post's "···").
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import {
  handleProblem,
  SHARE_DEFAULTS,
  type Share,
  type ShareKey,
  socialName,
  typedHandle,
} from '../../../shared/social.ts';
import { MAX_NAME } from '../../../shared/model/validate.ts';
import { fullName, initialOf } from '../../lib/areas.ts';
import { cfg } from '../../lib/docs.ts';
import { suggestHandle } from '../../lib/firstrun.ts';
import { Preview, statusOf, useHandleCheck } from '../ProfileParts.tsx';
import { Camera } from '../icons.tsx';
import { buildCard, cardRows, publishNow } from '../../lib/sharecard.ts';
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
import { SheetPage } from './frame.tsx';

/**
 * Your profile (owner, 23 Dec: moved out of set-up, mockup r8): the photo with a camera badge, the username checked as it
 * is typed (suggested from your names the first time), and the name shown to friends. Opened the first time Friends
 * opens, and from Friends settings. The photo is saved once the profile is.
 */
export function SocialHandleSheet(): ReactNode {
  const me = social.me,
    c = cfg(),
    // The name given in About you, which can't be changed (owner, 16 Dec), as Settings shows it and as Friends keeps it
    // (40 characters). With no name in the plan, or one Friends can’t use, one is typed here.
    given = socialName(fullName()) ?? '',
    [handle, setHandle] = useState(me?.handle ?? suggestHandle(c.settings.name ?? '', c.settings.lastName ?? '')),
    [edited, setEdited] = useState(!!me),
    [name, setName] = useState(given || (me?.name ?? '')),
    [pic, setPic] = useState<Blob | null>(null),
    [err, setErr] = useState<{ at: 'handle' | 'name'; msg: string } | null>(null),
    [busy, setBusy] = useState(false),
    // Checked while typing, but not your own username as it is; a suggestion that is taken moves on (robin_kerr2).
    check = useHandleCheck(handle, !!handle && handle !== me?.handle, !edited, setHandle),
    typed = handle ? handleProblem(handle) : null;
  const dropPic = useCallback(() => {
    setPic(null);
    toast('That photo can’t be used. Try another.');
  }, []);
  const save = (): void => {
    const h = typedHandle(handle),
      n = name.trim();
    const bad = !h ? 'Choose a username' : (handleProblem(h) ?? (check === 'taken' ? 'That username is taken' : null));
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
    const same = !!me && me.handle === h && me.name === n;
    void (same ? Promise.resolve(true as const) : saveProfile(h, n)).then(async (r) => {
      if (r === true) {
        // The photo, once there is a profile: one that can't be used or saved never stops the profile.
        // The photo, once there is a profile. Not saved (or not usable): said, with the profile saved all the same.
        let picDone: true | string = true;
        if (pic) {
          const img = await makePic(pic);
          picDone = img ? await savePic(img) : 'That photo can’t be used. Try another.';
        }
        setBusy(false);
        closeSheet();
        if (picDone !== true) toast(`${me ? 'Saved' : `You're @${h}`}. The photo wasn’t saved: ${picDone}`);
        else say(me ? 'Saved' : `You're @${h}`);
        return;
      }
      setBusy(false);
      if (r === 'That username is taken' || r === 'That username can’t be used') setErr({ at: 'handle', msg: r });
      else if (r === 'Enter a name without @') setErr({ at: 'name', msg: r });
      else toast(r);
    });
  };
  const hErr = err?.at === 'handle' ? err.msg : '',
    nErr = err?.at === 'name' ? err.msg : '',
    hBad = !!hErr || !!typed || check === 'taken',
    status = hErr || statusOf(typed, check);
  return (
    <SheetPage title="Your profile" save={{ l: 'Save', on: save, off: busy }}>
      {/* The photo and its words are one label: a tap on either opens the picker. */}
      <label className="profpic">
        <span className="profav">
          {pic ? (
            <span className="av big" aria-hidden="true">
              {initialOf(given || name, '')}
              <Preview file={pic} failed={dropPic} />
            </span>
          ) : (
            <Face
              name={given || name || handle}
              {...(me ? { handle: me.handle } : {})}
              {...(me?.pic ? { pic: me.pic } : {})}
              size="big"
            />
          )}
          <span className="cam" aria-hidden="true">
            <Camera />
          </span>
        </span>
        <span className="textbtn">{pic || me?.pic ? 'Change photo' : 'Add a photo'}</span>
        <input
          type="file"
          accept="image/*"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (f) setPic(f);
          }}
        />
      </label>
      <div className="f uname">
        <label htmlFor="sh-handle">Username</label>
        <span className="athandle">
          <span aria-hidden="true">@</span>
          <input
            id="sh-handle"
            type="text"
            value={handle}
            maxLength={25}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={hBad ? true : undefined}
            aria-describedby="sh-herr"
            onChange={(e) => {
              setEdited(true);
              setHandle(typedHandle(e.target.value));
              if (err?.at === 'handle') setErr(null);
            }}
          />
        </span>
        {/* What Save found wrong is an alert; the check as it is typed is quiet, and only a taken one is read out. */}
        <small id="sh-herr" className={hBad ? 'err' : check === 'free' ? 'ok' : ''} role={hErr ? 'alert' : undefined}>
          {status || 'How friends find you. You can change it.'}
        </small>
        <span className="sr" role="status">
          {!hErr && check === 'taken' ? 'That username is taken' : ''}
        </span>
      </div>
      {given ? (
        <div className="f">
          <span className="flab">Name shown to friends</span>
          <b>{given}</b>
        </div>
      ) : (
        <label className="f">
          Name shown to friends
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
      <FollowersSee on={on} name={me.name} handle={me.handle} {...(me.pic ? { pic: me.pic } : {})} />
      <h3>Posts</h3>
      <p className="shrule">
        A post is made when you finish a workout, hit the week’s study target, or finish an exam or plan you share.
      </p>
      <p className="shrule">
        <b>Never shared:</b> weight, measurements, meals, habits, physio.
      </p>
    </SheetPage>
  );
}

/** "What followers see" (Tom, 28 Dec): this week's card as the switches stand now, drawn as a follower's "This week";
 *  it changes as they are switched. With none on, nothing is shared. */
function FollowersSee(p: { on: Share; name: string; handle: string; pic?: number }): ReactNode {
  const any = Object.values(p.on).some(Boolean),
    rows = any ? cardRows(buildCard(p.on)) : [];
  return (
    <section className="card shsee" aria-labelledby="sh-see" aria-live="polite">
      <h3 id="sh-see" className="over">
        What followers see
      </h3>
      <div className="shseeh">
        <Face name={p.name} handle={p.handle} {...(p.pic ? { pic: p.pic } : {})} size="sm" />
        <b>This week</b>
      </div>
      {rows.length ? (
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
      ) : (
        <small>{any ? 'Nothing yet this week.' : 'Nothing is shared.'}</small>
      )}
    </section>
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

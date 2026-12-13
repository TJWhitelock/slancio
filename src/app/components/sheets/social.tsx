// Social's sheets: choosing your @handle and display name (the first time Friends opens, and from its settings),
// Friends' settings (What I share, your handle, the people you've blocked), "What I share" (stage 2: what your
// approved followers see of your week, and being found in search), and the "···" of someone you follow or who follows
// you (Unfollow; Remove or Block).
import { type ReactNode, useEffect, useState } from 'react';
import {
  handleProblem,
  SHARE_DEFAULTS,
  SHARE_KEYS,
  type Share,
  type ShareKey,
  typedHandle,
} from '../../../shared/social.ts';
import { MAX_NAME } from '../../../shared/model/validate.ts';
import { displayName } from '../../lib/areas.ts';
import { publishNow } from '../../lib/sharecard.ts';
import {
  blockedName,
  deleteComment,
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
import { closeSheet, openSheet, toast } from '../../lib/ui.ts';
import { RowBtn } from '../ui.tsx';
import { SheetPage } from './frame.tsx';

/** Choose (or change) your @handle and the name people see. The name starts as your Slancio name. */
export function SocialHandleSheet(): ReactNode {
  const me = social.me,
    [handle, setHandle] = useState(me?.handle ?? ''),
    [name, setName] = useState(me?.name ?? displayName()),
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
    void saveProfile(h, n, me?.findable ?? true).then((r) => {
      setBusy(false);
      if (r === true) {
        closeSheet();
        toast(me ? 'Saved' : `You're @${h}`);
      } else if (r === 'That handle is taken' || r === 'That handle can’t be used') setErr({ at: 'handle', msg: r });
      else if (r === 'Enter a name without @') setErr({ at: 'name', msg: r });
      else toast(r);
    });
  };
  const hErr = err?.at === 'handle' ? err.msg : '',
    nErr = err?.at === 'name' ? err.msg : '';
  return (
    <SheetPage title={me ? 'Your handle' : 'Choose your handle'} save={{ l: 'Save', on: save, off: busy }}>
      <label className="f">
        Handle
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
            aria-describedby={hErr ? 'sh-herr sh-hint' : 'sh-hint'}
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
      <small id="sh-hint">
        3 to 20 lowercase letters, numbers or _, starting with a letter. You can change it later in Friends settings.
      </small>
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
      {nErr ? (
        <p className="err" id="sh-nerr" role="alert">
          {nErr}
        </p>
      ) : null}
      <small>
        People see your name, @handle and initial. Your followers see only what you switch on in What I share.
      </small>
    </SheetPage>
  );
}

/** Friends' settings: What I share (which has being found in search too), your handle and name, and anyone you've
 *  blocked. */
export function SocialSettingsSheet(): ReactNode {
  const me = social.me;
  if (!me)
    return (
      <SheetPage title="Friends settings" done>
        <small>Choose your @handle first.</small>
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
          title="Handle and name"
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
                  onClick={() => void unblock(p).then((r) => toast(r === true ? `Unblocked ${blockedName(p)}` : r))}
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
function PicRow(): ReactNode {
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
    toast(r === true ? (made === null ? 'Profile picture removed' : 'Profile picture saved') : r);
  };
  return (
    <>
      <h3>Profile picture</h3>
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
      <small>
        Anyone who can see your profile sees your picture. Only the picture is sent: not where or when it was taken.
      </small>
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
 *  switched on. The first time, the switches start at the defaults (finished workouts and the week's study target);
 *  nothing is shared until Save. Weight and measurements are never shared, and have no switch. Being found in search
 *  is here too. */
export function ShareSheet(): ReactNode {
  const me = social.me,
    known = social.share !== undefined,
    // The switches as changed here; until then, as the account has them (or the defaults, never saved).
    [edits, setEdits] = useState<Share | null>(null),
    on = edits ?? social.share ?? SHARE_DEFAULTS,
    [findable, setFindable] = useState(me?.findable ?? true),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!known) void loadShare();
  }, [known]);
  if (!me)
    return (
      <SheetPage title="What I share" done>
        <small>Choose your @handle first.</small>
      </SheetPage>
    );
  const flip = (k: ShareKey) => (): void => setEdits({ ...on, [k]: !on[k] });
  const save = (): void => {
    setBusy(true);
    void (async () => {
      // A change to search alone saves only that: turning search off must never start sharing the defaults.
      // Save with nothing changed at all is choosing the switches as shown, so that does share.
      // (Switches flipped and flipped back count as unchanged.)
      const shown = social.share ?? SHARE_DEFAULTS,
        touched = edits !== null && SHARE_KEYS.some((k) => edits[k] !== shown[k]),
        shareToo = touched || findable === me.findable;
      const r = shareToo ? await saveShare(on) : true;
      // The card goes as soon as the switches are saved, even if the search change after them fails.
      if (r === true && shareToo) publishNow();
      const f = r === true && findable !== me.findable ? await saveProfile(me.handle, me.name, findable) : r;
      setBusy(false);
      if (f !== true) return toast(f);
      closeSheet();
      toast('Saved');
    })();
  };
  const row = (k: ShareKey, title: string, desc: string): ReactNode => (
    <Switch id={`sh-${k}`} title={title} desc={desc} on={on[k]} flip={flip(k)} off={busy || !known} />
  );
  return (
    <SheetPage title="What I share" save={{ l: 'Save', on: save, off: busy || !known }}>
      <small>The same for all your followers. Nothing is shared until you switch it on and save.</small>
      <h3>Exercise</h3>
      <div className="list">
        {row('workouts', 'Finished workouts', 'Name and length, e.g. Lower A · 52 min')}
        {row('tops', 'Top sets', 'Your heaviest set for each lift')}
      </div>
      <h3>Study</h3>
      <div className="list">
        {row('target', 'Hit the week’s target', 'For any study plan, once it’s hit')}
        {row('names', 'Finished a plan or an exam', 'Plan and exam names')}
      </div>
      <h3>Diet and body</h3>
      <div className="list">
        {row('protein', 'Protein target hit', 'The days you hit it, never your meals')}
        <div className="row">
          <span className="lbl">
            <span className="what">Weight and measurements</span>
          </span>
          <span className="val">Never shared</span>
        </div>
      </div>
      <h3>Search</h3>
      <div className="list">
        <Switch
          id="sh-find"
          title="Let people find me in search"
          desc={
            findable
              ? 'People can find you by your name or @handle.'
              : 'Only people who already follow you or have asked can see you.'
          }
          on={findable}
          flip={() => setFindable((x) => !x)}
          off={busy}
        />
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
        toast(done);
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

/** A comment's options (stage 3): delete it (yours, or any on your own post); on your own post, remove its author. */
export function CommentMenuSheet(p: {
  pid: string;
  cid: string;
  handle: string;
  name: string;
  mine: boolean;
  ownPost: boolean;
}): ReactNode {
  const done = (r: true | string, msg: string): void => {
    if (r === true) {
      closeSheet();
      toast(msg);
    } else toast(r);
  };
  return (
    <SheetPage title={p.mine ? 'Your comment' : `${p.name}’s comment`}>
      <div className="list">
        <RowBtn
          title="Delete comment"
          bad
          meta={p.mine ? 'It goes for everyone.' : `It goes for everyone. ${p.name} isn’t told.`}
          onClick={() => void deleteComment(p.pid, p.cid).then((r) => done(r, 'Comment deleted'))}
        />
        {p.ownPost && !p.mine ? (
          <RowBtn
            title={`Remove ${p.name} as a follower`}
            meta="Their comments on your posts go too. They can ask to follow you again."
            onClick={() =>
              void socialAct('remove', p.handle).then(async (r) => {
                if (r === true) await loadPost(p.pid);
                done(r, `${p.name} no longer follows you`);
              })
            }
          />
        ) : null}
      </div>
    </SheetPage>
  );
}

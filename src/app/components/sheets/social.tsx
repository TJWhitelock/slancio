// Social, stage 1's sheets: choosing your @handle and display name (the first time Friends opens, and from its
// settings), Friends' settings (being found in search, your handle, the people you've blocked), and the "···" of
// someone you follow or who follows you (Unfollow; Remove or Block).
import { type ReactNode, useState } from 'react';
import { handleProblem, typedHandle } from '../../../shared/social.ts';
import { MAX_NAME } from '../../../shared/model/validate.ts';
import { displayName } from '../../lib/areas.ts';
import { blockedName, saveProfile, social, socialAct, unblock } from '../../lib/social.ts';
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
      <small>People see only your name, @handle and initial. Nothing else is shared.</small>
    </SheetPage>
  );
}

/** Friends' settings: being found in search (on by default), your handle and name, and anyone you've blocked. */
export function SocialSettingsSheet(): ReactNode {
  const me = social.me,
    [busy, setBusy] = useState(false);
  if (!me)
    return (
      <SheetPage title="Friends settings" done>
        <small>Choose your @handle first.</small>
      </SheetPage>
    );
  const flip = (): void => {
    setBusy(true);
    void saveProfile(me.handle, me.name, !me.findable).then((r) => {
      setBusy(false);
      if (r !== true) toast(r);
    });
  };
  return (
    <SheetPage title="Friends settings" done>
      <div className="list">
        <button
          type="button"
          className="row rowb"
          role="switch"
          aria-checked={me.findable}
          aria-labelledby="ss-find-t"
          aria-describedby="ss-find-d"
          disabled={busy}
          onClick={flip}
        >
          <span className="lbl">
            <span className="what" id="ss-find-t">
              Let people find me in search
            </span>
            <small id="ss-find-d">
              {me.findable
                ? 'People can find you by your name or @handle.'
                : 'Only people who already follow you or have asked can see you.'}
            </small>
          </span>
          <span className={`switch${me.findable ? ' on' : ''}`} aria-hidden="true" />
        </button>
        <RowBtn
          title="Handle and name"
          value={`@${me.handle}`}
          chevron
          haspopup
          onClick={() => openSheet({ k: 'socialHandle' })}
        />
      </div>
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

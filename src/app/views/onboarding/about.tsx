// The first run's one screen after Welcome (14 Dec): About you (a photo if wanted; first name, last name, sex, month
// and year of birth (17 Dec) and @handle, all needed, so Friends is ready from the start) and what Slancio should plan (none ticked to start).
// lib/firstrun.ts makes the profile, then the plan.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { HANDLE_MAX, handleProblem, typedHandle } from '../../../shared/social.ts';
import type { SetupArea } from '../../../shared/model/types.ts';
import {
  FIRST_MAX,
  finishFirstRun,
  firstRunProblem,
  LAST_MAX,
  suggestHandle,
  type FirstRun,
  type Problem,
} from '../../lib/firstrun.ts';
import { handleFree, loadSocial, savePic, saveProfile, social } from '../../lib/social.ts';
import { makePic } from '../../lib/pics.ts';
import { account, shownAccount, signOut, sync, whenAccountChanges } from '../../lib/sync.ts';
import { go, toast } from '../../lib/ui.ts';
import { initialOf } from '../../lib/areas.ts';
import { RadioGrid } from '../../components/ui.tsx';
import { BornField } from '../../components/pickers.tsx';
import { aboutProgress } from '../../lib/pages.ts';
import { Progress } from '../setup/Page.tsx';

/** The areas, in the order the tabs are: each with its own colour and what it covers. */
const AREAS: { k: SetupArea; name: string; line: string; cls: string }[] = [
  { k: 'exercise', name: 'Exercise', line: 'Workouts, cardio, steps', cls: 's-train' },
  { k: 'diet', name: 'Nutrition', line: 'Meals and protein', cls: 's-eat' },
  { k: 'study', name: 'Study', line: 'Hours and exams', cls: 's-study' },
  { k: 'planner', name: 'Your week', line: 'Work, sleep and training days', cls: 's-move' },
];
// Female or male only (owner, 16 Dec): the calorie formulas are exact for each. "unsaid" stays readable in older data.
const SEXES: { v: 'female' | 'male'; l: string }[] = [
  { v: 'female', l: 'Female' },
  { v: 'male', l: 'Male' },
];
const NONE: Record<SetupArea, boolean> = { exercise: false, diet: false, study: false, planner: false };
type Check = 'idle' | 'checking' | 'free' | 'taken';
/** What was typed and picked, kept when Back goes to Welcome, so Get started comes back to it. */
type Draft = {
  first: string;
  last: string;
  handle: string;
  edited: boolean;
  sex: FirstRun['sex'];
  born: string;
  areas: Record<SetupArea, boolean>;
  pic: Blob | null;
};
let draft: Draft | null = null;
// Someone else signing in on this phone never sees what was typed (review, 14 Dec).
whenAccountChanges(() => {
  draft = null;
});

/** The photo chosen, drawn here (the page may only show pictures from the site itself, so not as an image). */
function Preview({ file, failed }: { file: Blob; failed: () => void }): ReactNode {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let gone = false;
    void createImageBitmap(file, { imageOrientation: 'from-image' })
      .then((img) => {
        const c = ref.current,
          g = c?.getContext('2d'),
          side = Math.min(img.width, img.height);
        if (!gone && c && g && side) {
          g.imageSmoothingQuality = 'high';
          g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, c.width, c.height);
        }
        img.close();
      })
      .catch(() => {
        if (!gone) failed();
      });
    return () => {
      gone = true;
    };
  }, [file, failed]);
  return <canvas ref={ref} width={128} height={128} />;
}

export function AboutYou({ onBack }: { onBack: () => void }): ReactNode {
  const [first, setFirst] = useState(draft?.first ?? ''),
    [last, setLast] = useState(draft?.last ?? ''),
    [handle, setHandle] = useState(draft?.handle ?? ''),
    [edited, setEdited] = useState(draft?.edited ?? false),
    [check, setCheck] = useState<Check>('idle'),
    [sex, setSex] = useState<FirstRun['sex']>(draft?.sex ?? ''),
    [born, setBorn] = useState(draft?.born ?? ''),
    [areas, setAreas] = useState(draft?.areas ?? NONE),
    [pic, setPic] = useState<Blob | null>(draft?.pic ?? null),
    [err, setErr] = useState<Problem | null>(null),
    [busy, setBusy] = useState(false),
    seq = useRef(0);
  useEffect(() => {
    if (!social.loaded) void loadSocial();
  }, []);
  // Friends paused after a delete, or no answer from the account: the username is chosen later, on Friends.
  const paused = social.loaded && !!social.paused,
    offline = sync === 'offline' || (!social.loaded && !!social.failed),
    needHandle = !paused && !offline,
    me = social.loaded && !social.paused ? social.me : null;
  // Already on Friends (a second phone, or after Restore): the profile as it is.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the profile arrives
  useEffect(() => {
    if (!me) return;
    const [f = '', ...rest] = me.name.split(' ');
    setFirst((v) => v || f.slice(0, FIRST_MAX));
    setLast((v) => v || rest.join(' ').slice(0, LAST_MAX));
    // Their handle, not one suggested from names typed before it loaded.
    if (!edited) setHandle(me.handle);
    setEdited(true);
  }, [me]);
  // Whether the handle is free, a moment after typing stops; only the latest answer counts.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `edited` is read at the answer, not a reason to check again
  useEffect(() => {
    const n = ++seq.current;
    if (!needHandle || handleProblem(handle)) {
      setCheck('idle');
      return undefined;
    }
    setCheck('checking');
    const t = setTimeout(() => {
      void handleFree(handle).then((r) => {
        if (n !== seq.current) return;
        // A suggestion that is taken: the next one (robin_kerr2, 3…), at most a few tries.
        const m = /^(.*?)(\d?)$/.exec(handle),
          tries = Number(m?.[2] || 1);
        if (r === false && !edited && m && tries < 4) {
          setHandle(`${(m[1] ?? '').slice(0, HANDLE_MAX - 1)}${tries + 1}`);
          return;
        }
        setCheck(r === true ? 'free' : r === false ? 'taken' : 'idle');
      });
    }, 500);
    return () => clearTimeout(t);
  }, [handle, needHandle]);

  const names = (f: string, l: string): void => {
    if (f !== first) fix('first');
    if (l !== last) fix('last');
    setFirst(f);
    setLast(l);
    if (!edited) setHandle(suggestHandle(f, l));
  };
  const f = { first, last, handle: needHandle ? handle : '', sex, born, areas, pic };
  const problem: Problem | null =
    firstRunProblem(f, needHandle) ??
    (needHandle && check === 'taken' ? { field: 'handle', why: 'That handle is taken' } : null);
  // The field takes the focus once it says what's wrong, so a screen reader reads both (review, 14 Dec).
  const say = (p: Problem): void => {
    setErr(p);
    // Sex: the radio group's choice takes the focus (a screen reader reads the group, its name and the error).
    requestAnimationFrame(() =>
      (p.field === 'sex'
        ? document.querySelector<HTMLElement>('#fr-sex [role="radio"][tabindex="0"]')
        : p.field === 'born'
          ? document.querySelector<HTMLElement>('#fr-born .pickbtn')
          : document.getElementById(`fr-${p.field}`)
      )?.focus(),
    );
  };
  const dropPic = useCallback(() => {
    setPic(null);
    toast('That photo can’t be used. Try another.');
  }, []);
  const create = async (): Promise<void> => {
    if (busy) return;
    if (problem) {
      say(problem);
      return;
    }
    setBusy(true);
    const r = await finishFirstRun(f, needHandle, { saveProfile, savePic, makePic, me });
    if (r === true) {
      draft = null;
      // Today from its top, with the focus on its title (as before).
      window.scrollTo(0, 0);
      go('today');
      requestAnimationFrame(() => document.querySelector<HTMLElement>('#app h1')?.focus({ preventScroll: true }));
      // No answer from Friends (or too many tries): the plan is made; the username waits for Friends.
      if (needHandle && !social.me) toast('Choose your username on Friends');
      return;
    }
    setBusy(false);
    if (r.field === 'handle' && r.why === 'That handle is taken') setCheck('taken');
    say(r);
  };
  const errOn = (k: Problem['field']): boolean => err?.field === k;
  const errLine = (k: Problem['field']): ReactNode =>
    errOn(k) ? (
      <small className="err" id={`fr-${k}-e`}>
        {err?.why}
      </small>
    ) : null;
  /** A change to a field clears what was said about it. */
  const fix = (k: Problem['field']): void => setErr((e) => (e?.field === k ? null : e));
  const typedProblem = handle && edited ? handleProblem(handle) : null,
    status =
      typedProblem ??
      (check === 'checking'
        ? 'Checking…'
        : check === 'free'
          ? 'Available'
          : check === 'taken'
            ? 'That handle is taken'
            : '');

  return (
    <section className="about flowstep">
      <h1 tabIndex={-1}>About you</h1>
      {/* Progress (Fable's review M4, 20 Dec): the parts from the areas ticked, all of them until one is. */}
      <Progress p={aboutProgress(areas)} />
      <div className="aboutpic">
        <span className="av big" aria-hidden="true">
          {initialOf(first, '')}
          {pic ? <Preview file={pic} failed={dropPic} /> : null}
        </span>
        <label className="textbtn">
          {pic ? 'Change photo' : 'Add a photo'}
          <input
            type="file"
            accept="image/*"
            disabled={busy}
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = '';
              if (file) setPic(file);
            }}
          />
        </label>
      </div>
      {/* One surface split by hairlines, as Settings and the rest of set-up (owner, 17 Dec). */}
      <div className="fsec">
        <h2 className="over">You</h2>
        <div className="group fgroup">
          <div className="f">
            <label htmlFor="fr-first">First name</label>
            <input
              id="fr-first"
              type="text"
              value={first}
              maxLength={FIRST_MAX}
              autoComplete="given-name"
              autoCapitalize="words"
              aria-invalid={errOn('first') || undefined}
              aria-describedby={errOn('first') ? 'fr-first-e' : undefined}
              onChange={(e) => names(e.target.value, last)}
            />
            {errLine('first')}
          </div>
          <div className="f">
            <label htmlFor="fr-last">Last name</label>
            <input
              id="fr-last"
              type="text"
              value={last}
              maxLength={LAST_MAX}
              autoComplete="family-name"
              autoCapitalize="words"
              aria-invalid={errOn('last') || undefined}
              aria-describedby={errOn('last') ? 'fr-last-e' : undefined}
              onChange={(e) => names(first, e.target.value)}
            />
            {errLine('last')}
          </div>
          {/* Sex (owner, 15 Dec): one tap, required, no helper text. Used by the calorie calculator and its floors. */}
          <div className="f" id="fr-sex">
            <span aria-hidden="true">Sex</span>
            <RadioGrid
              items={SEXES}
              value={sex || null}
              onPick={(v) => {
                fix('sex');
                setSex(v);
              }}
              label="Sex"
              wrap
              describedBy={errOn('sex') ? 'fr-sex-e' : undefined}
            />
            {errLine('sex')}
          </div>
          {/* Month and year of birth (owner, 17 Dec): set once, like the name and sex. The age comes from it. */}
          <div id="fr-born" className="fwrap">
            <BornField
              label="Born"
              value={born}
              onChange={(v) => {
                fix('born');
                setBorn(v);
              }}
            />
            {errLine('born')}
          </div>
          {needHandle ? (
            <div className="f uname">
              <label htmlFor="fr-handle">Username</label>
              <span className="athandle">
                <span aria-hidden="true">@</span>
                <input
                  id="fr-handle"
                  type="text"
                  value={handle}
                  maxLength={25}
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  aria-invalid={errOn('handle') || check === 'taken' || !!typedProblem || undefined}
                  aria-describedby="fr-handle-s"
                  onChange={(e) => {
                    const v = typedHandle(e.target.value);
                    fix('handle');
                    setHandle(v);
                    // Cleared: it follows the names again.
                    setEdited(v !== '');
                  }}
                />
              </span>
              {/* Shown as it changes; only a taken handle is read out (not each check while typing the names). */}
              <small
                id="fr-handle-s"
                className={errOn('handle') || typedProblem || check === 'taken' ? 'err' : check === 'free' ? 'ok' : ''}
              >
                {errOn('handle') ? err?.why : status}
              </small>
              <span className="sr" role="status">
                {check === 'taken' ? 'That handle is taken' : ''}
              </span>
            </div>
          ) : (
            <p className="m0 small">
              {paused
                ? 'Friends is paused while your deleted data is kept.'
                : 'Choose a username when you’re back online.'}
            </p>
          )}
        </div>
      </div>
      <h2 id="fr-areas-h">What should Slancio plan?</h2>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="areapick" role="list" aria-labelledby="fr-areas-h">
        {AREAS.map((x, i) => (
          <li key={x.k}>
            <button
              type="button"
              role="checkbox"
              id={i === 0 ? 'fr-areas' : undefined}
              aria-checked={areas[x.k]}
              aria-describedby={errOn('areas') ? 'fr-areas-e' : undefined}
              className={`${x.cls}${areas[x.k] ? ' on' : ''}`}
              onClick={() => {
                fix('areas');
                setAreas((o) => ({ ...o, [x.k]: !o[x.k] }));
              }}
            >
              <span className="lbl">
                <b>{x.name}</b>
                <small>{x.line}</small>
              </span>
              <span className="box" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {errLine('areas')}
      <button
        type="button"
        className="btn"
        aria-disabled={busy || undefined}
        aria-busy={busy}
        onClick={() => void create()}
      >
        {busy ? 'Creating…' : 'Create my plan'}
      </button>
      <button
        type="button"
        className="btn text sm self-center"
        disabled={busy}
        onClick={() => {
          draft = { first, last, handle, edited, sex, born, areas, pic };
          onBack();
        }}
      >
        Back
      </button>
      {account ? (
        <div className="signedin">
          <small>Signed in as {shownAccount()}</small>
          <button type="button" className="textbtn sm" disabled={busy} onClick={() => void signOut()}>
            Not you? Sign out
          </button>
        </div>
      ) : null}
    </section>
  );
}

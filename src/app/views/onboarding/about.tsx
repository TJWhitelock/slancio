// The first run after Welcome (14 Dec; split in two, onboarding redesign, 20 Dec): About you (first name, last name if
// wanted, sex, month and year of birth (17 Dec), and the @handle and a photo for Friends in a sheet), then what Slancio
// should plan (none ticked to start). lib/firstrun.ts makes the profile, then the plan.
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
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
import { closeSheet, fail, go, openSheet, toast } from '../../lib/ui.ts';
import { initialOf } from '../../lib/areas.ts';
import { RadioGrid } from '../../components/ui.tsx';
import { BornField, usePageSheet } from '../../components/pickers.tsx';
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
  page: 1 | 2;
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

/** Whether a handle is free, a moment after typing stops; only the latest answer counts. `follow`: a suggestion that
 *  is taken moves on to the next (robin_kerr2, 3…), at most a few tries. */
function useHandleCheck(handle: string, on: boolean, follow: boolean, next: (h: string) => void): Check {
  const [check, setCheck] = useState<Check>('idle'),
    seq = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `follow` is read at the answer, not a reason to check again
  useEffect(() => {
    const n = ++seq.current;
    if (!on || handleProblem(handle)) {
      setCheck('idle');
      return undefined;
    }
    setCheck('checking');
    const t = setTimeout(() => {
      void handleFree(handle).then((r) => {
        if (n !== seq.current) return;
        const m = /^(.*?)(\d?)$/.exec(handle),
          tries = Number(m?.[2] || 1);
        if (r === false && follow && m && tries < 4) {
          next(`${(m[1] ?? '').slice(0, HANDLE_MAX - 1)}${tries + 1}`);
          return;
        }
        setCheck(r === true ? 'free' : r === false ? 'taken' : 'idle');
      });
    }, 500);
    return () => clearTimeout(t);
  }, [handle, on]);
  return check;
}
const statusOf = (typed: string | null, check: Check): string =>
  typed ??
  (check === 'checking'
    ? 'Checking…'
    : check === 'free'
      ? 'Available'
      : check === 'taken'
        ? 'That username is taken'
        : '');

/** What the sheet hands back on Done: the handle and photo, or the problem it shows. */
type FriendsPick = () => { handle: string; pic: Blob | null } | null;
/**
 * The username and photo, for Friends (onboarding redesign, 20 Dec; Fable's review S1; mockup 1): one sheet, one level,
 * with the photo picker and the username checked as it is typed. Done keeps them; Cancel leaves them as they were.
 */
function FriendsSheet(p: {
  first: string;
  handle: string;
  pic: Blob | null;
  /** What was wrong when Create (or Next) opened it: shown, with the focus on the username. */
  err: string | null;
  pick: { current: FriendsPick };
}): ReactNode {
  const [h, setH] = useState(p.handle),
    [pic, setPic] = useState(p.pic),
    [err, setErr] = useState(p.err),
    check = useHandleCheck(h, true, false, setH),
    typed = h ? handleProblem(h) : null,
    input = useRef<HTMLInputElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, as the sheet opens
  useEffect(() => {
    if (p.err) requestAnimationFrame(() => input.current?.focus());
  }, []);
  const dropPic = useCallback(() => {
    setPic(null);
    toast('That photo can’t be used. Try another.');
  }, []);
  p.pick.current = () => {
    const problem = !h ? 'Choose a username' : (typed ?? (check === 'taken' ? 'That username is taken' : null));
    if (problem) {
      setErr(problem);
      input.current?.focus();
      return null;
    }
    return { handle: h, pic };
  };
  const bad = !!err || !!typed || check === 'taken';
  return (
    <div className="sheetform">
      <div className="aboutpic">
        <span className="av big" aria-hidden="true">
          {initialOf(p.first, '')}
          {pic ? <Preview file={pic} failed={dropPic} /> : null}
        </span>
        <label className="textbtn">
          {pic ? 'Change photo' : 'Add a photo'}
          <input
            type="file"
            accept="image/*"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = '';
              if (file) setPic(file);
            }}
          />
        </label>
      </div>
      <div className="f uname">
        <label htmlFor="fr-handle">Username</label>
        <span className="athandle">
          <span aria-hidden="true">@</span>
          <input
            ref={input}
            id="fr-handle"
            type="text"
            value={h}
            maxLength={25}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            aria-invalid={bad || undefined}
            aria-describedby="fr-handle-s"
            onChange={(e) => {
              setErr(null);
              setH(typedHandle(e.target.value));
            }}
          />
        </span>
        {/* Shown as it changes; only a taken handle is read out (not each check while typing). */}
        <small id="fr-handle-s" className={bad ? 'err' : check === 'free' ? 'ok' : ''}>
          {err ?? statusOf(typed, check)}
        </small>
        <span className="sr" role="status">
          {check === 'taken' ? 'That username is taken' : ''}
        </span>
      </div>
    </div>
  );
}

/**
 * About you (onboarding redesign, 20 Dec; Fable's review S1; mockup 1), two pages. 1 of 2: first name, last name
 * (optional), sex and born with why they are asked, and one quiet row for the username and photo (for Friends), which
 * open a sheet. 2 of 2: what Slancio should plan, then Create my plan. Back in the header: page 1, then Welcome.
 */
export function AboutYou({ onBack }: { onBack: () => void }): ReactNode {
  const [page, setPage] = useState<1 | 2>(draft?.page ?? 1),
    [first, setFirst] = useState(draft?.first ?? ''),
    [last, setLast] = useState(draft?.last ?? ''),
    [handle, setHandle] = useState(draft?.handle ?? ''),
    [edited, setEdited] = useState(draft?.edited ?? false),
    [sex, setSex] = useState<FirstRun['sex']>(draft?.sex ?? ''),
    [born, setBorn] = useState(draft?.born ?? ''),
    [areas, setAreas] = useState(draft?.areas ?? NONE),
    [pic, setPic] = useState<Blob | null>(draft?.pic ?? null),
    [err, setErr] = useState<Problem | null>(null),
    [busy, setBusy] = useState(false),
    // The sheet: each opening draws it afresh, with what was wrong (if anything).
    sheetId = useId(),
    [opened, setOpened] = useState(0),
    [sheetErr, setSheetErr] = useState<string | null>(null),
    pick = useRef<FriendsPick>(() => null);
  useEffect(() => {
    if (!social.loaded) void loadSocial();
  }, []);
  // Friends paused after a delete, or no answer from the account: the username is chosen later, on Friends.
  const paused = social.loaded && !!social.paused,
    offline = sync === 'offline' || (!social.loaded && !!social.failed),
    needHandle = !paused && !offline,
    me = social.loaded && !social.paused ? social.me : null;
  // Already on Friends (a second phone): the profile as it is.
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
  const check = useHandleCheck(handle, needHandle, !edited, setHandle);
  usePageSheet(sheetId, {
    // Short, so the sheet's header never breaks a word at 320px with large text.
    title: 'For Friends',
    body: <FriendsSheet key={opened} first={first} handle={handle} pic={pic} err={sheetErr} pick={pick} />,
    set: () => {
      const got = pick.current();
      if (!got) return;
      fix('handle');
      if (got.handle !== handle) {
        setHandle(got.handle);
        setEdited(true);
      }
      setPic(got.pic);
      closeSheet();
    },
    setLabel: 'Done',
  });
  useEffect(() => {
    if (opened) openSheet({ k: 'pick', id: sheetId });
  }, [opened, sheetId]);
  const openFriends = (why: string | null): void => {
    setSheetErr(why);
    setOpened((n) => n + 1);
  };
  // On a new page: back to the top, the focus on its heading (as a new screen does).
  const shown = useRef(page);
  useEffect(() => {
    if (shown.current === page) return;
    shown.current = page;
    window.scrollTo(0, 0);
    document.getElementById('fl-h')?.focus({ preventScroll: true });
  }, [page]);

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
    (needHandle && check === 'taken' ? { field: 'handle', why: 'That username is taken' } : null);
  // The field takes the focus once it says what's wrong, so a screen reader reads both (review, 14 Dec). The username
  // is in its sheet, which opens with what is wrong.
  const say = (p: Problem): void => {
    if (p.field === 'handle') {
      setErr(null);
      openFriends(p.why);
      return;
    }
    setErr(p);
    if (p.field !== 'areas') setPage(1);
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
  /** Next on page 1: what it is missing (names, sex, born, the username), else page 2. */
  const next = (): void => {
    if (problem && problem.field !== 'areas') {
      say(problem);
      return;
    }
    setErr(null);
    setPage(2);
  };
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
      // The next screen from its top, with the focus on its heading: the first set-up page's question (as the set-up
      // flow's own screens), else Today's title.
      window.scrollTo(0, 0);
      go('today');
      requestAnimationFrame(() =>
        (document.querySelector<HTMLElement>('#fl-q') ?? document.querySelector<HTMLElement>('#app h1'))?.focus({
          preventScroll: true,
        }),
      );
      // No answer from Friends (or too many tries): the plan is made; the username waits for Friends.
      if (needHandle && !social.me) toast('Choose your username on Friends');
      return;
    }
    setBusy(false);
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
  const back = (): void => {
    if (page === 2) {
      setPage(1);
      return;
    }
    draft = { page: 1, first, last, handle, edited, sex, born, areas, pic };
    onBack();
  };
  const taken = needHandle && check === 'taken';

  return (
    <section className="about flowstep" aria-labelledby="fl-h">
      <div className="flowtop">
        <button
          type="button"
          className="iconbtn"
          aria-label={page === 2 ? 'Back' : 'Back to Welcome'}
          disabled={busy}
          onClick={back}
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <h1 id="fl-h" tabIndex={-1}>
          {page === 1 ? 'About you' : 'What should Slancio plan?'}
        </h1>
      </div>
      {/* Progress (Fable's review M4, 20 Dec): the parts from the areas ticked, all of them until one is. The title and
          the bar only, no "1 of 2" (readiness R3's rule, as the areas' pages). */}
      <Progress p={aboutProgress(areas, page)} />
      {page === 1 ? (
        <>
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
                <label htmlFor="fr-last">Last name (optional)</label>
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
              {/* Sex (owner, 15 Dec): one tap, required. Used by the calorie calculator and its floors. */}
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
                  describedBy={[errOn('sex') ? 'fr-sex-e' : '', 'fr-why'].filter(Boolean).join(' ')}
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
              {/* Why sex and born are asked (Fable's review S1, mockup 1). */}
              <small id="fr-why" className="fhelp">
                Used to work out calories. Other people never see them.
              </small>
            </div>
          </div>
          {needHandle ? (
            <div className="list group">
              <button
                type="button"
                className="row rowb friendsrow"
                aria-haspopup="dialog"
                onClick={() => openFriends(null)}
              >
                <span className="av sm" aria-hidden="true">
                  {initialOf(first, '')}
                  {pic ? <Preview file={pic} failed={dropPic} /> : null}
                </span>
                <span className="lbl">
                  <span className="what">{handle ? `@${handle}` : 'Username'}</span>
                  <small className={taken ? 'err' : undefined}>
                    {taken ? 'That username is taken' : 'And a photo, for Friends'}
                  </small>
                </span>
                <span className="accent">Change</span>
              </button>
            </div>
          ) : (
            <p className="m0 small">
              {paused
                ? 'Friends is paused while your deleted data is removed.'
                : 'Choose a username when you’re back online.'}
            </p>
          )}
          <button type="button" className="btn" onClick={next}>
            Next
          </button>
          {account ? (
            <div className="signedin">
              <small>Signed in as {shownAccount()}</small>
              <button
                type="button"
                className="textbtn sm"
                onClick={() => void signOut().then((r) => r === true || fail(r))}
              >
                Not you? Sign out
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <p className="m0 muted">Pick any. You can add or remove one later in Settings.</p>
          {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
          <ul className="areapick" role="list" aria-labelledby="fl-h">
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
          <button type="button" className="btn" aria-busy={busy} onClick={() => void create()}>
            {busy ? 'Creating…' : 'Create my plan'}
          </button>
        </>
      )}
    </section>
  );
}

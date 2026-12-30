// The first run after Welcome (14 Dec; split in two, onboarding redesign, 20 Dec; slimmed, owner 23 Dec): About you
// (first name, last name if wanted, sex, month and year of birth), then what Slancio should plan: Exercise, Nutrition
// or Study, each with one line, as Welcome names them (none ticked to start). Your week is no longer picked here: a
// new plan leaves it off (so Today is as it would have been without it), and it can be switched on in Settings. The
// username and photo moved to Friends (its profile sheet, the first time Friends opens). lib/firstrun.ts makes the
// plan.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { SetupArea } from '../../../shared/model/types.ts';
import {
  FIRST_MAX,
  finishFirstRun,
  firstRunProblem,
  LAST_MAX,
  type FirstRun,
  type PlanBy,
  planByAsked,
  type Problem,
} from '../../lib/firstrun.ts';
import { loadSocial, savePic, saveProfile, social } from '../../lib/social.ts';
import { makePic } from '../../lib/pics.ts';
import { account, shownAccount, signOut, whenAccountChanges } from '../../lib/sync.ts';
import { fail, go } from '../../lib/ui.ts';
import { endQuick, startQuick } from '../../lib/flow.ts';
import { OptionList, RadioGrid } from '../../components/ui.tsx';
import { PLAN_BY } from '../setup/parts.tsx';
import { BornField } from '../../components/pickers.tsx';

/** The areas, in the order the tabs are: each with its own colour and what Slancio plans for it (as Welcome says).
 *  Habits (28 Dec) is the fourth, none ticked. */
export const PLAN_AREAS: { k: PlanArea; name: string; line: string; cls: string }[] = [
  {
    k: 'exercise',
    name: 'Exercise',
    line: 'Weight training and cardio, placed on the days you could train',
    cls: 's-train',
  },
  { k: 'diet', name: 'Nutrition', line: 'Calories and protein from your weight aim, with recipes', cls: 's-eat' },
  { k: 'study', name: 'Study', line: 'Study blocks and exams, fitted round your week', cls: 's-study' },
  { k: 'habits', name: 'Habits', line: 'Small things you want to do regularly', cls: 's-move' },
];
type PlanArea = Exclude<SetupArea, 'planner'> | 'habits';
// Female or male only (owner, 16 Dec): the calorie formulas are exact for each. "unsaid" stays readable in older data.
const SEXES: { v: 'female' | 'male'; l: string }[] = [
  { v: 'female', l: 'Female' },
  { v: 'male', l: 'Male' },
];
/** Nothing ticked; Your week stays off (switched on later in Settings, 23 Dec). */
const NONE: FirstRun['areas'] = { exercise: false, diet: false, study: false, planner: false, habits: false };
/** What was typed and picked, kept when Back goes to Welcome, so Get started comes back to it. */
type Draft = {
  page: 1 | 2;
  first: string;
  last: string;
  sex: FirstRun['sex'];
  born: string;
  areas: FirstRun['areas'];
  planBy: PlanBy | null;
};
let draft: Draft | null = null;
// Someone else signing in on this phone never sees what was typed (review, 14 Dec).
whenAccountChanges(() => {
  draft = null;
});

/**
 * About you, two pages. 1 of 2: first name, last name (optional), sex and born with why they are asked. 2 of 2: what
 * Slancio should plan, then Create my plan. Back in the header: page 1, then Welcome. No progress bar (owner, 23 Dec).
 */
export function AboutYou({ onBack }: { onBack: () => void }): ReactNode {
  const [page, setPage] = useState<1 | 2>(draft?.page ?? 1),
    [first, setFirst] = useState(draft?.first ?? ''),
    [last, setLast] = useState(draft?.last ?? ''),
    [sex, setSex] = useState<FirstRun['sex']>(draft?.sex ?? ''),
    [born, setBorn] = useState(draft?.born ?? ''),
    [areas, setAreas] = useState(draft?.areas ?? NONE),
    [planBy, setPlanBy] = useState<PlanBy | null>(draft?.planBy ?? null),
    [err, setErr] = useState<Problem | null>(null),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!social.loaded) void loadSocial();
  }, []);
  const me = social.loaded ? social.me : null;
  // Already on Friends (a second phone): the names as the profile has them.
  useEffect(() => {
    if (!me) return;
    const [f = '', ...rest] = me.name.split(' ');
    setFirst((v) => v || f.slice(0, FIRST_MAX));
    setLast((v) => v || rest.join(' ').slice(0, LAST_MAX));
  }, [me]);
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
  };
  // The username is chosen on Friends now: never needed here.
  const f: FirstRun = { first, last, handle: '', sex, born, areas: { ...areas, planner: false }, planBy, pic: null };
  const problem: Problem | null = firstRunProblem(f, false);
  // The field takes the focus once it says what's wrong, so a screen reader reads both (review, 14 Dec).
  const say = (p: Problem): void => {
    setErr(p);
    if (p.field !== 'areas' && p.field !== 'planBy') setPage(1);
    // Sex: the radio group's choice takes the focus (a screen reader reads the group, its name and the error).
    requestAnimationFrame(() =>
      (p.field === 'sex'
        ? document.querySelector<HTMLElement>('#fr-sex [role="radio"][tabindex="0"]')
        : p.field === 'born'
          ? document.querySelector<HTMLElement>('#fr-born .pickbtn')
          : p.field === 'planBy'
            ? document.querySelector<HTMLElement>('#fr-planBy button')
            : document.getElementById(`fr-${p.field}`)
      )?.focus(),
    );
  };
  /** Next on page 1: what it is missing (names, sex, born), else page 2. */
  const next = (): void => {
    if (problem && problem.field !== 'areas' && problem.field !== 'planBy') {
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
    // The slim first run (owner, 23 Dec): its short pages, then Your first week.
    startQuick();
    const r = await finishFirstRun(f, false, { saveProfile, savePic, makePic, me });
    if (r === true) {
      draft = null;
      // The next screen from its top, with the focus on its heading: the first set-up page's question.
      window.scrollTo(0, 0);
      go('today');
      requestAnimationFrame(() =>
        (document.querySelector<HTMLElement>('#fl-q') ?? document.querySelector<HTMLElement>('#app h1'))?.focus({
          preventScroll: true,
        }),
      );
      return;
    }
    endQuick();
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
    draft = { page: 1, first, last, sex, born, areas, planBy };
    onBack();
  };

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
            {PLAN_AREAS.map((x, i) => (
              <li key={x.k}>
                <button
                  type="button"
                  role="checkbox"
                  id={i === 0 ? 'fr-areas' : undefined}
                  aria-checked={!!areas[x.k]}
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
          {/* Days and times turns on Your week with its usual wake and bed, no work (changeable in Settings), and asks only
              the gym, session and study times; Just the days asks no time (owner, 26 Dec). Only with Exercise or Study
              (M8): nutrition and habits have nothing to time. */}
          {planByAsked(areas) ? (
            <div className="fsec" id="fr-planBy">
              <h2 className="over" id="fr-planBy-h">
                How should it plan your days?
              </h2>
              <OptionList
                labelledBy="fr-planBy-h"
                items={PLAN_BY}
                value={planBy}
                onPick={(v) => {
                  fix('planBy');
                  setPlanBy(v);
                }}
              />
            </div>
          ) : null}
          {planByAsked(areas) ? errLine('planBy') : null}
          <button type="button" className="btn" aria-busy={busy} onClick={() => void create()}>
            {busy ? 'Creating…' : 'Next'}
          </button>
        </>
      )}
    </section>
  );
}

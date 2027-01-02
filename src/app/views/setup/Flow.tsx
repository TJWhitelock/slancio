// First run phase 1 (15 Dec): the set-up flow after About you, one area per screen (lib/flow.ts), then the last look.
// Every question starts unanswered; Next says what is missing. No Later, no toasts inside the flow.
import { ChangeRow, dietLabel, NAME } from './parts.tsx';
import { DietStep } from './DietStep.tsx';
import { StudyStep } from './StudyStep.tsx';
import { WeekStep } from './WeekStep.tsx';
import { QuickFood, QuickTargets, QuickTraining } from './QuickSteps.tsx';
import { CardioStep, CardioWeek, ExPlan, LiftWeek, WeekPreview } from './YourWeek.tsx';
import { GoalStep } from './GoalStep.tsx';
import { useEffect, useId, useState, type ReactNode } from 'react';
import type { SetupArea } from '../../../shared/model/types.ts';
import { addD, DN, dow, fmtS } from '../../../shared/model/dates.ts';
import { cfg } from '../../lib/docs.ts';
import * as F from '../../lib/flow.ts';
import { studyPlans } from '../../lib/studyplans.ts';
import { planWords } from '../../lib/studyview.ts';
import { usePageSheet } from '../../components/pickers.tsx';
import { closeSheet, openSheet } from '../../lib/ui.ts';
import { kcalInUse } from '../../lib/kcalfloor.ts';
import { pickOf, pickWord, showsTargets } from '../../lib/foodlog.ts';
import { PageFrame } from './Page.tsx';
import { HabitsStep } from './HabitsSetup.tsx';
import { AreasAgain } from './AreasAgain.tsx';
import { ctxNow, type Gap, pageGaps, pagesOf, qOf } from '../../lib/pages.ts';
import { lookStart, weekRows } from '../../lib/lastlook.ts';
import { answersNow } from '../../lib/diet.ts';
import { ALLERGEN_NAME } from '../../../shared/model/prefs.ts';
import { isBedNote, isWakeNote } from '../../../shared/model/work.ts';

/** The slim first run's Nutrition pages (QuickSteps.tsx). */
const QUICK = new Set(['food-what', 'food-targets']);
/** One page of an area (lib/pages.ts): its question, what is missing, Next (none on a one-question page not answered
 *  yet: a tap moves on), and "Don't plan {area}" on its first page. `tab`: Exercise switched on later, set up in place
 *  on its tab with the same pages (Your week, D9): no area before it and no "Don't plan". */
export function AreaStep({ area, tab = false }: { area: SetupArea; tab?: boolean }): ReactNode {
  const [d, setD] = useState(() => F.draftOf(area)),
    // Opened at a page with its gap to say (G5 follow-up: Your week sent to a blank list of days): said from the start.
    [opened] = useState(() => F.takeOpenGap(area)),
    [said, setSaid] = useState<Gap | null>(opened?.gap ?? null),
    [tries, setTries] = useState(0),
    // The page where Next was tapped with something missing (readiness R4: what is left is said only from then).
    [triedOn, setTriedOn] = useState<string | null>(opened?.page ?? null),
    x = ctxNow(),
    ps = pagesOf(area, d, x),
    key = F.pageOf(area, d),
    at = Math.max(
      0,
      ps.findIndex((p) => p.key === key),
    ),
    page = ps[at],
    gaps = page ? pageGaps(page, d, x) : [],
    to = F.backOf(area, d),
    // From Your first week or Settings: nothing after this page left to answer, so this page's button saves.
    // A Change row's walk (review R1): Next until its last page.
    saveHere =
      (F.fromLast(area) || !!F.fineFrom()) &&
      !tab &&
      !F.changeWalking(area, d) &&
      ps.slice(at + 1).every((p) => pageGaps(p, d, x).length === 0),
    oneSave = F.oneSave(area, d),
    set = (n: typeof d): void => {
      setSaid(null);
      setD(n);
      F.keepDraft(area, n as never);
    },
    tap = (g: Gap | null): void => {
      setTries((n) => n + 1);
      setSaid(g);
      if (g) setTriedOn(key);
    };
  useEffect(() => F.pinPage(area, key), [area, key]);
  return (
    <PageFrame
      area={area}
      page={key}
      q={page ? qOf(page, d, x) : undefined}
      // Your week showing next week's usual week, not this one (persona round 2, item 4).
      qNote={key === 'ex-preview' ? F.usualFrom() : null}
      back={
        !to || (tab && (to.k === 'area' || to.k === 'areas'))
          ? null
          : to.k === 'areas'
            ? { label: 'Back to What should Slancio plan?', go: F.openAreas }
            : to.k === 'page'
              ? { label: 'Back', go: () => F.goPage(area, to.key) }
              : to.k === 'close'
                ? { label: `Back to ${F.closeTo()}`, go: F.closeFine }
                : to.k === 'look'
                  ? { label: 'Back to Your first week', go: F.backToLook }
                  : { label: `Back to ${NAME[to.area]}`, go: () => F.openArea(to.area, 'last') }
      }
      gaps={gaps}
      said={said}
      tries={tries}
      tried={triedOn === key}
      // Exercise from a Settings row (item 5, 31 Dec): one button, Save, on every page (it opens the page of anything
      // missing). Nutrition's Fine-tune keeps Next and Save (review M3). From Your first week: the last page's Next
      // saves, so it says so, as the other pages' second button does.
      next={() => tap(oneSave || saveHere ? F.saveAndSee(area, d) : tab ? F.tabNext(area, d) : F.nextFrom(area, d))}
      // One way to end (walkthrough N11): from a Change row or Settings, one button, Save, which saves and goes back;
      // Next only while a page after this one still needs answering (adding Cardio), until the last, which is Save.
      nextLabel={oneSave || saveHere ? 'Save' : undefined}
      progress={tab ? null : F.progressNow()}
      foot={
        said?.q === 'replace' ? (
          // Fine-tune from Settings would rebuild workouts the person changed: Cancel keeps them, Replace saves.
          <div className="btns eq">
            <button type="button" className="btn tonal" onClick={() => setSaid(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn tonal"
              onClick={() => {
                F.okReplace();
                tap(F.saveAndSee(area, d));
              }}
            >
              Replace
            </button>
          </div>
        ) : !tab && F.canDrop(area) && at === 0 && !F.fineFrom() ? (
          <button type="button" className="btn text sm self-center" onClick={() => F.dropArea(area)}>
            {/* Fable's review S10 (mockup 1, "Gym or cardio"): it says the area can come back. */}
            Don’t plan {NAME[area]}. You can add it later in Settings.
          </button>
        ) : null
      }
    >
      {key === 'ex-plan' ? <ExPlan d={d as F.ExDraft} set={set as never} /> : null}
      {key === 'ex-training' ? <QuickTraining d={d as F.ExDraft} set={set as never} /> : null}
      {key === 'ex-lift-week' ? <LiftWeek d={d as F.ExDraft} set={set as never} /> : null}
      {key === 'ex-cardio' ? <CardioStep d={d as F.ExDraft} set={set as never} /> : null}
      {key === 'ex-goal' ? <GoalStep d={d as F.ExDraft} set={set as never} /> : null}
      {key === 'ex-cardio-week' ? <CardioWeek d={d as F.ExDraft} set={set as never} /> : null}
      {key === 'ex-preview' ? <WeekPreview d={d as F.ExDraft} set={set as never} /> : null}
      {key === 'food-what' ? <QuickFood d={d as F.DietDraft} set={set as never} /> : null}
      {key === 'food-targets' ? <QuickTargets d={d as F.DietDraft} set={set as never} /> : null}
      {area === 'diet' && !QUICK.has(key) ? (
        <DietStep key={key} page={key} d={d as F.DietDraft} set={set as never} />
      ) : null}
      {area === 'study' ? <StudyStep d={d as F.StudyDraft} set={set as never} /> : null}
      {area === 'planner' ? <WeekStep d={d as F.WeekDraft} set={set as never} /> : null}
    </PageFrame>
  );
}

/** Nutrition in a line, for the last look: the diet, the allergies (batch D, frame f), how food is tracked (batch E)
 *  and, with targets shown, the targets ("No limits · No allergies · targets only · 3,250 kcal · 125 g protein";
 *  "No limits · Milk · tick meals"). */
export function dietSummary(): string {
  const s = cfg().settings,
    pick = pickOf(s.track.food, s.macroBy === 'meal'),
    // A target under the floor is kept but not in use (calorie floors, 17 Dec), so it isn't shown as one.
    kcal = s.track.kcal ? kcalInUse(s.kcal, s.sex) : 0,
    targets = !showsTargets(s.track)
      ? ''
      : kcal || s.protein
        ? `${kcal ? `${kcal.toLocaleString('en-GB')} kcal · ` : ''}${s.protein} g protein`
        : 'No targets';
  const al = answersNow(cfg()).allergens,
    allergies = al.length ? al.map((a) => ALLERGEN_NAME[a]).join(', ') : 'No allergies';
  return [dietLabel(s.diet ?? 'any'), allergies, pick ? pickWord(pick) : '', targets].filter(Boolean).join(' · ');
}
/** What an area was set up with, in a line, for the last look. */
function summary(area: SetupArea): string {
  const s = cfg().settings;
  // C15: the split (its name says its days) and the cardio.
  if (area === 'exercise') return F.exerciseLine();
  if (area === 'diet') return dietSummary();
  if (area === 'study') {
    // A paused plan says so, as Study and Settings do (review 4).
    const paused = s.pausedPlans ?? [];
    return studyPlans()
      .map((p) => `${p.name} · ${paused.includes(p.id) ? 'Paused' : planWords(p)}`)
      .join('; ');
  }
  // The gym's days and time are Exercise's now (onboarding redesign, 20 Dec; mockup 18).
  return 'Wake-up, bedtime and work';
}

/** Your day's row on Your first week (C16): Monday's wake-up and bedtime, as set. */
function dayLine(): string {
  const mon = cfg().schedule[1] ?? [],
    up = mon.find(isWakeNote)?.s,
    bed = mon.find(isBedNote)?.s;
  // The work hours too (review: Tom's row showed none).
  const l = [up ? `Up ${up}` : '', bed ? `bed ${bed}` : '', F.dayWorkWords()].filter(Boolean).join(' · ');
  return l ? l.charAt(0).toUpperCase() + l.slice(1) : 'Not set';
}
/** One day of Your first week: its training and study; with nothing, "Nothing more today" on the start day (set-up
 *  audit C16), Rest with exercise planned, else "Nothing planned" (M9: no Rest for someone with no exercise). */
function WeekDay({ date, today, exercise }: { date: string; today: boolean; exercise: boolean }): ReactNode {
  const rows = weekRows(date, 3),
    day = dow(date);
  return (
    <li className="fwday">
      <b className="fwdname">
        {DN[day]}
        <small className="fwdate">{fmtS(date)}</small>
      </b>
      {rows.length ? (
        <span className="fwrows">
          {rows.map((r, i) => (
            <span key={`${r.at}${r.label}${i}`} className={`fwrow ${r.cls}`}>
              <span>
                <i aria-hidden="true" />
                {r.label}
              </span>
              {/* Any time that day has none (point 8). */}
              {r.at ? <small className="num">{r.at}</small> : null}
            </span>
          ))}
        </span>
      ) : (
        <span className="fwrest">{today ? 'Nothing more today' : exercise ? 'Rest' : 'Nothing planned'}</span>
      )}
    </li>
  );
}

/**
 * Your first week (owner, 23 Dec: "plan first, fine-tune later"; it was the last look): the plan's first seven days,
 * dated, from the day it starts (first-week fix, 31 Dec), from the same timeline as Today; a Change row for the workouts, their times, the food and study, each opening that
 * area's full pages (Fine-tune); then Start.
 */
function LastLook(): ReactNode {
  const [err, setErr] = useState<string | null>(null),
    first = lookStart(),
    areas = F.flowAreas(),
    usual = areas.includes('exercise') ? F.usualWeekLines() : [],
    parts = F.exerciseParts(),
    // Exercise or Study: something to place on the days (M8).
    timed = areas.includes('exercise') || areas.includes('study'),
    lifts = F.liftsNow(),
    times = F.timesNow(),
    timesId = useId(),
    // Where the times are changed: the gym's time or the set sessions', planned cardio's (on the Cardio page, 29 Dec)
    // and Study's; two or more: which, in a sheet.
    targets = F.timesTargets(),
    // As a Change row (walkthrough N11): the page, Save, and Back to Your first week.
    openTimes = (a: F.TimesTarget): void =>
      a === 'exercise'
        ? F.openFromLook('exercise', lifts ? 'ex-lift-week' : 'ex-cardio-week')
        : a === 'cardio'
          ? F.openFromLook('exercise', 'ex-cardio-week')
          : F.openFromLook('study', 'study'),
    timesAt = (): void => {
      const [one, two] = targets;
      if (two) openSheet({ k: 'pick', id: timesId });
      else if (one) openTimes(one);
    },
    // The gym's time and the set sessions' own ("football Sat 10:00"), as the Times row lists them.
    gymAt = lifts ? F.gymTimesWords() : '',
    exAt = ((t) => t.charAt(0).toUpperCase() + t.slice(1))(
      [gymAt ? `Gym ${gymAt}` : '', ...F.setTimesNow()].filter(Boolean).join(' · '),
    ),
    cardioAt = F.cardioTimes(),
    studyAt = F.studyTimesWords(),
    unplaced = F.studyNoRoom(),
    row = (a: F.TimesTarget, what: string, line: string): ReactNode => (
      <ChangeRow
        key={a}
        what={what}
        line={line || 'Not set'}
        value={line ? 'Change' : 'Add'}
        open={() => {
          closeSheet();
          openTimes(a);
        }}
      />
    );
  usePageSheet(timesId, {
    title: 'Times',
    body: (
      <div className="list group">
        {targets.includes('exercise') ? row('exercise', lifts ? 'Gym and sessions' : 'Sessions', exAt) : null}
        {targets.includes('cardio') ? row('cardio', 'Cardio', cardioAt) : null}
        {targets.includes('study') ? row('study', 'Study', studyAt) : null}
      </div>
    ),
  });
  return (
    <section className="about flowstep" aria-labelledby="fl-h">
      {/* Set-up audit C16 (1 Jan; mockup firstweek.png): a Back, and the week as what is left of it. */}
      <div className="flowtop">
        <button type="button" className="iconbtn" aria-label="Back" onClick={F.backFromLook}>
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <h1 id="fl-h" tabIndex={-1}>
          Your first week
        </h1>
      </div>
      <p className="m0 muted qlead">{F.weekLead()}</p>
      {/* The week only with something to place on it (M8): nutrition and habits alone would list seven Rest days. */}
      {timed ? (
        // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
        <ul className="group fweek" role="list" aria-label="Your first week">
          {/* This week only, the days left from the start (C16); the usual week is summed up under it. */}
          {Array.from({ length: 7 - ((dow(first) + 6) % 7) }, (_, i) => addD(first, i)).map((d) => (
            <WeekDay key={d} date={d} today={d === first} exercise={areas.includes('exercise')} />
          ))}
        </ul>
      ) : null}
      {/* Why the first week has fewer workouts than usual, or none (persona round 2, item 2). */}
      {timed && F.firstWeekWhy() ? <p className="m0 muted fwwhy">{F.firstWeekWhy()}</p> : null}
      {/* A run on another day than usual, because its day had gone (review R2). */}
      {timed && F.firstCardioWhy() ? <p className="m0 muted fwwhy">{F.firstCardioWhy()}</p> : null}
      {/* A session moved from its time by a shift (review R3). */}
      {timed
        ? F.firstShiftNotes().map((n) => (
            <p key={n} className="m0 muted fwwhy">
              {n}
            </p>
          ))
        : null}
      {/* From Monday, every week (C16): the usual week in a few lines, and Your week behind See it. */}
      {usual.length && dow(first) !== 1 ? (
        <section className="sgroup" aria-labelledby="fw-usual">
          <h2 className="sect" id="fw-usual">
            From Monday, every week
          </h2>
          <div className="list group">
            <div className="row fwusual">
              <span className="lbl">
                {usual.map((l) => (
                  <span key={l} className="what">
                    {l}
                  </span>
                ))}
              </span>
              <button
                type="button"
                className="btn text sm"
                aria-label="See it: Your week"
                onClick={() => F.openFromLook('exercise', 'ex-preview')}
              >
                See it
              </button>
            </div>
          </div>
        </section>
      ) : null}
      <h2 className="sect" id="fw-answers">
        Your answers
      </h2>
      {/* Each Change opens the page its label names (C16): Weights its training week; Cardio walks its pages, Cardio,
          Your cardio goal and Your cardio week, and Food What you eat and Your targets (review R1). */}
      <div className="list group" role="group" aria-labelledby="fw-answers">
        {areas.includes('exercise') && parts.gym ? (
          <ChangeRow what="Weights" line={parts.gym} open={() => F.openFromLook('exercise', 'ex-lift-week')} />
        ) : null}
        {areas.includes('exercise') && parts.cardio ? (
          <ChangeRow
            what="Cardio"
            line={parts.cardio.charAt(0).toUpperCase() + parts.cardio.slice(1)}
            open={F.changeCardio}
          />
        ) : null}
        {areas.includes('exercise') && !parts.gym && !parts.cardio ? (
          <ChangeRow what="Workouts" line={summary('exercise')} open={() => F.openFromLook('exercise', 'ex-plan')} />
        ) : null}
        {/* Whenever something can be timed, with Add before any time is set. */}
        {targets.length ? (
          <ChangeRow
            what="Times"
            line={times || 'Not set'}
            value={times ? 'Change' : 'Add'}
            {...(targets.length > 1 ? { haspopup: true } : {})}
            open={timesAt}
          />
        ) : null}
        {/* Your day gets its own row (C16): wake-up and bedtime, and Change opens its page. */}
        {areas.includes('planner') ? (
          <ChangeRow what="Your day" line={dayLine()} open={() => F.openFromLook('planner', 'week')} />
        ) : null}
        {areas.includes('diet') ? <ChangeRow what="Food" line={summary('diet')} open={F.changeFood} /> : null}
        {areas.includes('study') ? (
          <ChangeRow what="Study" line={summary('study')} open={() => F.openFromLook('study', 'study')} />
        ) : null}
        {/* Habits, the fourth area (Tom's review, 28 Dec): their names, and Change opens Your habits again. */}
        {cfg().settings.track.habits ? (
          <ChangeRow
            what="Habits"
            line={
              cfg()
                .habits.map((h) => h.label)
                .join(', ') || 'None yet'
            }
            open={F.openHabitsAgain}
          />
        ) : null}
      </div>
      {/* A subject with no room on a day isn't planned that day (final walk N1): said, subject by subject. */}
      {unplaced.map((l) => (
        <p key={l} className="m0 muted">
          {l}
        </p>
      ))}
      {/* C15 (Fable's M14): new to both, running can start two weeks after lifting; both choices equal. */}
      {F.newToBoth() ? (
        <div className="callout" role="group" aria-label="New to running and lifting">
          <p className="m0">New to running and lifting: start lifting first and running two weeks later?</p>
          {err ? (
            <p className="err m0" role="alert">
              {err}
            </p>
          ) : null}
          <div className="btns eq">
            <button type="button" className="btn tonal sm" onClick={() => setErr(F.startRunsLater())}>
              Start running in two weeks
            </button>
            <button type="button" className="btn tonal sm" onClick={F.startBothNow}>
              Start both now
            </button>
          </div>
        </div>
      ) : null}
      <button type="button" className="btn" onClick={F.finishFlow}>
        Start
      </button>
    </section>
  );
}

/** The flow's screen: the area to set up, the habits, or the last look. */
export function SetupFlow({ view }: { view: SetupArea | 'habits' | 'last' | 'areas' }): ReactNode {
  // A new screen: back to the top, with the focus on its heading so a screen reader starts there.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on each new screen, though it does not read it
  useEffect(() => {
    window.scrollTo(0, 0);
    (document.querySelector<HTMLElement>('#fl-q') ?? document.querySelector<HTMLElement>('#fl-h'))?.focus({
      preventScroll: true,
    });
  }, [view]);
  return (
    <main id="app" className="onboard">
      {view === 'last' ? (
        <LastLook />
      ) : view === 'habits' ? (
        <HabitsStep />
      ) : view === 'areas' ? (
        <AreasAgain />
      ) : (
        <AreaStep key={view} area={view} />
      )}
    </main>
  );
}

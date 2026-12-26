// First run phase 1 (15 Dec): the set-up flow after About you, one area per screen (lib/flow.ts), then the last look.
// Every question starts unanswered; Next says what is missing. No Later, no toasts inside the flow.
import { ChangeRow, dietLabel, Grp, NAME, PLAN_BY, Seg } from './parts.tsx';
import { ExerciseStep } from './ExerciseStep.tsx';
import { DietStep } from './DietStep.tsx';
import { StudyStep } from './StudyStep.tsx';
import { WeekStep } from './WeekStep.tsx';
import { QuickFood, QuickTargets, QuickTraining, QuickWeek, Stepper } from './QuickSteps.tsx';
import { useEffect, useId, useState, type ReactNode } from 'react';
import type { SetupArea } from '../../../shared/model/types.ts';
import { addD, DN, dow, today } from '../../../shared/model/dates.ts';
import { cfg } from '../../lib/docs.ts';
import * as F from '../../lib/flow.ts';
import { studyPlans } from '../../lib/studyplans.ts';
import { targetText } from '../../lib/studyview.ts';
import { DurationField, usePageSheet } from '../../components/pickers.tsx';
import { OptionList } from '../../components/ui.tsx';
import { timesMode } from '../../lib/areas.ts';
import { closeSheet, openSheet } from '../../lib/ui.ts';
import { ageFrom } from '../../lib/born.ts';
import { kcalInUse } from '../../lib/kcalfloor.ts';
import { PageFrame } from './Page.tsx';
import { ctxNow, type Gap, pageGaps, pagesOf, qOf } from '../../lib/pages.ts';
import { lookMonday, weekRows } from '../../lib/lastlook.ts';

/** The slim first run's own pages (QuickSteps.tsx). */
const QUICK = new Set(['ex-training', 'ex-week', 'food-what', 'food-targets']);
/** One page of an area (lib/pages.ts): its question, what is missing, Next (none on a one-question page not answered
 *  yet: a tap moves on), and "Don't plan {area}" on its first page. */
function AreaStep({ area }: { area: SetupArea }): ReactNode {
  const [d, setD] = useState(() => F.draftOf(area)),
    [said, setSaid] = useState<Gap | null>(null),
    [tries, setTries] = useState(0),
    // The page where Next was tapped with something missing (readiness R4: what is left is said only from then).
    [triedOn, setTriedOn] = useState<string | null>(null),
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
    set = (n: typeof d): void => {
      setSaid(null);
      setD(n);
      F.keepDraft(area, n as never);
    },
    tap = (g: Gap | null): void => {
      setTries((n) => n + 1);
      setSaid(g);
      if (g) setTriedOn(key);
    },
    // Next on every page (owner, 23 Dec): a tap on an answer never moves on by itself (F.advanceFrom stays for the
    // pages' own tests).
    advance = (_n: typeof d): void => {};
  useEffect(() => F.pinPage(area, key), [area, key]);
  return (
    <PageFrame
      area={area}
      page={key}
      q={page ? qOf(page, d, x) : undefined}
      back={
        !to
          ? null
          : to.k === 'page'
            ? { label: 'Back', go: () => F.goPage(area, to.key) }
            : to.k === 'close'
              ? { label: 'Back to Settings', go: F.closeFine }
              : { label: `Back to ${NAME[to.area]}`, go: () => F.openArea(to.area, 'last') }
      }
      gaps={gaps}
      said={said}
      tries={tries}
      tried={triedOn === key}
      next={() => tap(F.nextFrom(area, d))}
      nextLabel={at === ps.length - 1 && F.fineFrom() ? 'Save' : page?.next}
      saveAndSee={F.fromLast(area) && at < ps.length - 1 ? () => tap(F.saveAndSee(area, d)) : undefined}
      saveLabel={F.fineFrom() ? 'Save' : undefined}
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
        ) : F.canDrop() && at === 0 && !F.fineFrom() ? (
          <button type="button" className="btn text sm self-center" onClick={() => F.dropArea(area)}>
            {/* Fable's review S10 (mockup 1, "Gym or cardio"): it says the area can come back. */}
            Don’t plan {NAME[area]}. You can add it later in Settings.
          </button>
        ) : key === 'cardio-week' ? (
          // Your week (Fable's review section 5, page 6): back to Cardio's first page, the answers kept.
          <button type="button" className="btn text sm self-center" onClick={() => F.goPage(area, 'cardio-acts')}>
            Change my answers
          </button>
        ) : null
      }
    >
      {key === 'ex-training' ? <QuickTraining d={d as F.ExDraft} set={set as never} /> : null}
      {key === 'ex-week' ? <QuickWeek d={d as F.ExDraft} set={set as never} /> : null}
      {key === 'food-what' ? <QuickFood d={d as F.DietDraft} set={set as never} /> : null}
      {key === 'food-targets' ? <QuickTargets d={d as F.DietDraft} set={set as never} /> : null}
      {area === 'exercise' && !QUICK.has(key) ? (
        <ExerciseStep key={key} page={key} d={d as F.ExDraft} set={set as never} advance={advance as never} />
      ) : null}
      {area === 'diet' && !QUICK.has(key) ? (
        <DietStep key={key} page={key} d={d as F.DietDraft} set={set as never} />
      ) : null}
      {area === 'study' ? <StudyStep d={d as F.StudyDraft} set={set as never} /> : null}
      {area === 'planner' ? <WeekStep d={d as F.WeekDraft} set={set as never} /> : null}
    </PageFrame>
  );
}

/** What an area was set up with, in a line, for the last look. */
function summary(area: SetupArea): string {
  const s = cfg().settings;
  // C15: the split (its name says its days) and the cardio.
  if (area === 'exercise') return F.exerciseLine();
  if (area === 'diet') {
    // A target under the floor is kept but not in use (calorie floors, 17 Dec), so it isn't shown as one.
    const kcal = kcalInUse(s.kcal, s.sex);
    return `${dietLabel(s.diet ?? 'any')} · ${kcal || s.protein ? `${kcal ? `${kcal.toLocaleString('en-GB')} kcal · ` : ''}${s.protein} g protein` : 'No targets'}`;
  }
  if (area === 'study')
    return studyPlans()
      .map((p) => `${p.name} · ${targetText(p)}`)
      .join('; ');
  // The gym's days and time are Exercise's now (onboarding redesign, 20 Dec; mockup 18).
  return 'Wake-up, bedtime and work';
}

/** One day of Your first week: its training and study, or Rest. */
function WeekDay({ date }: { date: string }): ReactNode {
  const rows = weekRows(date, 3),
    day = dow(date);
  return (
    <li className="fwday">
      <b className="fwd">{DN[day]}</b>
      {rows.length ? (
        <span className="fwrows">
          {rows.map((r, i) => (
            <span key={`${r.at}${r.label}${i}`} className={`fwrow ${r.cls}`}>
              <span>
                <i aria-hidden="true" />
                {r.label}
              </span>
              {/* Just the days has none: the timeline leaves them out (dated.ts plannedTimes). */}
              {r.at ? <small className="num">{r.at}</small> : null}
            </span>
          ))}
        </span>
      ) : (
        <span className="fwrest">Rest</span>
      )}
    </li>
  );
}

/**
 * Your first week (owner, 23 Dec: "plan first, fine-tune later"; it was the last look): the coming week, Monday first,
 * from the same timeline as Today; a Change row for the workouts, their times, the food and study, each opening that
 * area's full pages (Fine-tune); then Start.
 */
function LastLook(): ReactNode {
  const [err, setErr] = useState<string | null>(null),
    mon = lookMonday(),
    areas = F.flowAreas(),
    lifts = cfg().settings.lifts > 0,
    // Plan by (owner, 26 Dec): Days and times is Your week on.
    byTimes = timesMode(),
    times = F.timesNow(),
    planId = useId(),
    timesId = useId(),
    // Where the times are changed: the gym's days and time or the set sessions, and Study; both: which, in a sheet.
    targets = F.timesTargets(),
    openTimes = (a: 'exercise' | 'study'): void =>
      a === 'exercise' ? F.openArea('exercise', lifts ? 'gym-days' : 'cardio-set') : F.openArea('study'),
    timesAt = (): void => {
      const [one, two] = targets;
      if (two) openSheet({ k: 'pick', id: timesId });
      else if (one) openTimes(one);
    },
    gymAt = lifts ? F.plannedGymTime() : '',
    studyAt = F.studyTimeNow(),
    unplaced = F.studyUnplaced();
  usePageSheet(timesId, {
    title: 'Times',
    body: (
      <div className="list group">
        <ChangeRow
          what={lifts ? 'Gym and sessions' : 'Sessions'}
          line={gymAt ? `Gym ${gymAt}` : ''}
          open={() => {
            closeSheet();
            openTimes('exercise');
          }}
        />
        <ChangeRow
          what="Study"
          line={studyAt || 'Not set'}
          value={studyAt ? 'Change' : 'Add'}
          open={() => {
            closeSheet();
            openTimes('study');
          }}
        />
      </div>
    ),
  });
  usePageSheet(planId, {
    title: 'Plan by',
    body: (
      <OptionList
        items={PLAN_BY}
        value={byTimes ? 'times' : 'days'}
        onPick={(v) => F.setPlanBy(v)}
        onDone={() => closeSheet()}
      />
    ),
  });
  return (
    <section className="about flowstep" aria-labelledby="fl-h">
      <h1 id="fl-h" tabIndex={-1}>
        Your first week
      </h1>
      <p className="m0 muted qlead">Everything here can be changed later.</p>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="group fweek" role="list" aria-label="Your first week">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <WeekDay key={i} date={addD(mon, i)} />
        ))}
      </ul>
      <div className="list group">
        {areas.includes('exercise') ? (
          <ChangeRow what="Workouts" line={summary('exercise')} open={() => F.openArea('exercise', 'gym-split')} />
        ) : null}
        {/* Days and times: whenever something can be timed, with Add before any time is set. */}
        {byTimes && targets.length ? (
          <ChangeRow
            what="Times"
            line={times || 'Not set'}
            value={times ? 'Change' : 'Add'}
            {...(targets.length > 1 ? { haspopup: true } : {})}
            open={timesAt}
          />
        ) : null}
        {areas.includes('diet') ? (
          <ChangeRow what="Food" line={summary('diet')} open={() => F.openArea('diet')} />
        ) : null}
        {areas.includes('study') ? (
          <ChangeRow what="Study" line={summary('study')} open={() => F.openArea('study')} />
        ) : null}
        <ChangeRow
          what="Plan by"
          line={byTimes ? 'Days and times' : 'Just the days'}
          haspopup
          open={() => openSheet({ k: 'pick', id: planId })}
        />
      </div>
      {/* Study that can't go round the workouts before bed has no time those days (review S2): said, not made up. */}
      {byTimes && unplaced.length ? (
        <p className="m0 muted">
          Study has no set time on {unplaced.map((d) => DN[d]).join(', ')}: no room around the workouts before bed.
        </p>
      ) : null}
      {/* C15 (Fable's Q3): Train for something stays out of set-up; one link, opened after Today. */}
      {areas.includes('exercise') ? (
        <button type="button" className="btn text sm self-start lastlink" onClick={F.trainForEvent}>
          Training for an event?
        </button>
      ) : null}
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

/**
 * Habits (owner, 17 Dec; reworked 18 Dec), for everyone, before the last look: nothing picked, "One to three is a good
 * start". A pick shows its suggestion, ready to change: Steps from a usual day (plus 1,000, never above the ceilings),
 * Water from sex (6 or 8 glasses), Read and Meditate as minutes on the wheels. No time of day.
 */
function HabitsStep(): ReactNode {
  const last = F.flowAreas().at(-1),
    offered = F.habitsOffered(),
    age = cfg().settings.born ? ageFrom(cfg().settings.born ?? '', today()) : null,
    [picks, setPicks] = useState<F.HabitPick[]>([]),
    [err, setErr] = useState<string | null>(null),
    put = (p: F.HabitPick): void => {
      setErr(null);
      setPicks((all) => all.map((x) => (x.name === p.name ? p : x)));
    };
  return (
    <section className="about flowstep" aria-labelledby="fl-h">
      <div className="flowtop">
        {/* Back to the last area (owner, 18 Dec: every step after the first can go back). */}
        {last ? (
          <button
            type="button"
            className="iconbtn"
            aria-label={`Back to ${NAME[last]}`}
            onClick={() => F.openArea(last, 'last')}
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
        ) : null}
        <h1 id="fl-h" tabIndex={-1}>
          Habits
        </h1>
      </div>
      <p className="m0">
        Anything you’d like to do most days? One to three is a good start. You can add more any time.
      </p>
      <div className="chips" role="group" aria-label="Habits">
        {offered.map((h) => {
          const on = picks.some((p) => p.name === h);
          return (
            <button
              key={h}
              type="button"
              className={`chip${on ? ' on' : ''}`}
              aria-pressed={on}
              onClick={() => {
                setErr(null);
                setPicks((all) => (on ? all.filter((p) => p.name !== h) : [...all, F.habitPick(h)]));
              }}
            >
              {on ? <span aria-hidden="true">✓ </span> : null}
              {h}
            </button>
          );
        })}
      </div>
      {picks.map((p) => (
        <Grp key={p.name} title={p.name}>
          {p.name === 'Steps' ? (
            <>
              <Seg
                label="A usual day for you"
                wrap
                items={F.USUAL_STEPS.map((x) => ({ v: x.v, l: x.l }))}
                value={p.usual ?? null}
                onPick={(v: number) => put({ ...p, usual: v, amount: F.stepSuggestion(v, age) })}
              />
              {p.usual ? (
                <Stepper
                  label="Steps a day"
                  value={p.amount}
                  step={500}
                  min={500}
                  max={30000}
                  onChange={(n) => put({ ...p, amount: n })}
                />
              ) : (
                <small className="fhelp">Your phone’s health app shows a usual day.</small>
              )}
            </>
          ) : p.name === 'Water' ? (
            <Stepper
              label="Glasses a day"
              value={p.amount}
              step={1}
              min={1}
              max={20}
              onChange={(n) => put({ ...p, amount: n })}
            />
          ) : (
            <DurationField
              label="How long"
              mins={p.amount}
              maxH={3}
              start={p.amount}
              onChange={(m) => put({ ...p, amount: m })}
            />
          )}
          {p.name === 'Water' ? <small className="fhelp">Tea, coffee and milk count.</small> : null}
        </Grp>
      ))}
      {err ? (
        <p className="err" role="alert">
          {err}
        </p>
      ) : null}
      <button
        type="button"
        className="btn"
        onClick={() => (picks.length ? setErr(F.saveHabits(picks)) : setErr('Pick a habit, or Not now'))}
      >
        See my plan
      </button>
      <button type="button" className="btn text self-center" onClick={F.skipHabits}>
        Not now
      </button>
    </section>
  );
}

/** The flow's screen: the area to set up, the habits, or the last look. */
export function SetupFlow({ view }: { view: SetupArea | 'habits' | 'last' }): ReactNode {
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
      {view === 'last' ? <LastLook /> : view === 'habits' ? <HabitsStep /> : <AreaStep key={view} area={view} />}
    </main>
  );
}

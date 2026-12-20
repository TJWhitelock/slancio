// First run phase 1 (15 Dec): the set-up flow after About you, one area per screen (lib/flow.ts), then the last look.
// Every question starts unanswered; Next says what is missing. No Later, no toasts inside the flow.
import { dietLabel, Grp, NAME, Seg } from './parts.tsx';
import { ExerciseStep } from './ExerciseStep.tsx';
import { DietStep } from './DietStep.tsx';
import { StudyStep } from './StudyStep.tsx';
import { WeekStep } from './WeekStep.tsx';
import { useEffect, useId, useState, type ReactNode } from 'react';
import type { SetupArea } from '../../../shared/model/types.ts';
import { dayFull, today } from '../../../shared/model/dates.ts';
import { cfg } from '../../lib/docs.ts';
import * as F from '../../lib/flow.ts';
import { studyPlans } from '../../lib/studyplans.ts';
import { targetText } from '../../lib/studyview.ts';
import { DurationField } from '../../components/pickers.tsx';
import { Minus, Plus } from '../../components/icons.tsx';
import { ageFrom } from '../../lib/born.ts';
import { kcalInUse } from '../../lib/kcalfloor.ts';
import * as HW from '../../lib/healthwords.ts';
import { HealthStep } from './Health.tsx';
import { PageFrame, Progress } from './Page.tsx';
import { ctxNow, type Gap, pageGaps, pagesOf, progressOf, qOf, subOf } from '../../lib/pages.ts';
import { WeekGrid } from './AreaSetup.tsx';
import { DayCard } from '../../components/DayCard.tsx';
import { dayRows, lookMonday, weekLook } from '../../lib/lastlook.ts';

/** One page of an area (lib/pages.ts): its question, what is missing, Next (none on a one-question page not answered
 *  yet: a tap moves on), and "Don't plan {area}" on its first page. */
function AreaStep({ area }: { area: SetupArea }): ReactNode {
  const [d, setD] = useState(() => F.draftOf(area)),
    [said, setSaid] = useState<Gap | null>(null),
    [tries, setTries] = useState(0),
    x = ctxNow(),
    ps = pagesOf(area, d, x),
    key = F.pageOf(area, d),
    at = Math.max(
      0,
      ps.findIndex((p) => p.key === key),
    ),
    page = ps[at],
    gaps = page ? pageGaps(page, d, x) : [],
    sub = subOf(ps, key),
    to = F.backOf(area, d),
    set = (n: typeof d): void => {
      setSaid(null);
      setD(n);
      F.keepDraft(area, n as never);
    },
    tap = (g: Gap | null): void => {
      setTries((n) => n + 1);
      setSaid(g);
    },
    // A one-question page answered: on to the next page, from the new answers (unless the answer opened a follow-up
    // on the page: then it stays, with Next). Only from this page: Back before the move on stays back.
    advance = (n: typeof d): void => {
      if (page?.follow?.(n as never)) return;
      const g = F.advanceFrom(area, key, n);
      if (g !== undefined) tap(g);
    };
  useEffect(() => F.pinPage(area, key), [area, key]);
  return (
    <PageFrame
      area={area}
      page={key}
      at={at + 1}
      of={ps.length}
      line={sub.of > 1 ? `${sub.sub} · ${sub.at} of ${sub.of}` : null}
      q={page ? qOf(page, d, x) : undefined}
      back={
        !to
          ? null
          : to.k === 'page'
            ? { label: 'Back', go: () => F.goPage(area, to.key) }
            : to.k === 'area'
              ? { label: `Back to ${NAME[to.area]}`, go: () => F.openArea(to.area, 'last') }
              : // Your health (20 Dec): Back from the first area opens it again, with its answers.
                { label: `Back to ${HW.TITLE}`, go: F.openHealth }
      }
      progress={<Progress p={progressOf(area, { i: at + 1, n: ps.length })} />}
      gaps={gaps}
      said={said}
      tries={tries}
      noNext={page?.kind === 'one' && gaps.length > 0 && !page.follow?.(d as never)}
      next={() => tap(F.nextFrom(area, d))}
      nextLabel={page?.next}
      saveAndSee={F.fromLast(area) && at < ps.length - 1 ? () => tap(F.saveAndSee(area, d)) : undefined}
      foot={
        F.canDrop() && at === 0 ? (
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
      {area === 'exercise' ? (
        <ExerciseStep key={key} page={key} d={d as F.ExDraft} set={set as never} advance={advance as never} />
      ) : null}
      {area === 'diet' ? <DietStep key={key} page={key} d={d as F.DietDraft} set={set as never} /> : null}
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

/** The last look: the week the answers made, a row per area that opens it again, then Today. */
function LastLook(): ReactNode {
  const [err, setErr] = useState<string | null>(null),
    // The coming week from the same timeline as Today (Fable's review M6): cardio, walks and study, not only the
    // weekly blocks; and Your Monday (S9) in Welcome's card.
    mon = lookMonday(),
    wk = weekLook(mon),
    drawn = Object.values(wk.schedule).some((l) => l.some((b) => !!b.e)),
    rows = dayRows(mon);
  return (
    <section className="about flowstep" aria-labelledby="fl-h">
      <h1 id="fl-h" tabIndex={-1}>
        Your plan
      </h1>
      <Progress p={progressOf('plan', null)} />
      {drawn ? (
        <WeekGrid
          schedule={wk.schedule}
          text={wk.text}
          {...(wk.cardio ? { train: wk.walk ? 'Training, cardio and walks' : 'Training and cardio' } : {})}
        />
      ) : null}
      {rows.length ? <DayCard title={`Your ${dayFull(1)}`} rows={rows} className="lastday" /> : null}
      <div className="list group">
        {F.flowAreas().map((a) => (
          <button key={a} type="button" className="row rowb" onClick={() => F.openArea(a)}>
            <span className="lbl">
              <span className="what">{NAME[a]}</span>
              <small>{summary(a)}</small>
            </span>
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
        ))}
      </div>
      {/* C15 (Fable's Q3): Train for something stays out of set-up; one link, opened after Today. */}
      {F.flowAreas().includes('exercise') ? (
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
        Go to Today
      </button>
    </section>
  );
}

/** A number with minus and plus (44px each), for a suggested amount the person can change. */
function Stepper(p: {
  label: string;
  value: number;
  step: number;
  min: number;
  max: number;
  show?: (n: number) => string;
  onChange: (n: number) => void;
}): ReactNode {
  const show = p.show ?? ((n: number) => n.toLocaleString('en-GB')),
    // An id without spaces: aria-labelledby reads a space as a list of ids.
    lab = useId();
  return (
    <div className="f stepper">
      <span className="flab" id={lab}>
        {p.label}
      </span>
      <div className="stepbtns" role="group" aria-labelledby={lab}>
        <button
          type="button"
          className="iconbtn"
          aria-label={`Fewer, ${p.label.toLowerCase()}`}
          disabled={p.value - p.step < p.min}
          onClick={() => p.onChange(Math.max(p.min, p.value - p.step))}
        >
          <Minus />
        </button>
        <output className="num" aria-live="polite">
          {show(p.value)}
        </output>
        <button
          type="button"
          className="iconbtn"
          aria-label={`More, ${p.label.toLowerCase()}`}
          disabled={p.value + p.step > p.max}
          onClick={() => p.onChange(Math.min(p.max, p.value + p.step))}
        >
          <Plus />
        </button>
      </div>
    </div>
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
      <Progress p={progressOf('habits', null)} />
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
export function SetupFlow({ view }: { view: SetupArea | 'health' | 'habits' | 'last' }): ReactNode {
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
      ) : view === 'health' ? (
        <HealthStep />
      ) : (
        <AreaStep key={view} area={view} />
      )}
    </main>
  );
}

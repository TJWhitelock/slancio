// Phase L4, the cardio plan (owner's design, Cardio.png): Exercise → Your plan → Cardio plan. It is ongoing, with no end
// date: what it is in one line, this week's sessions (fixed ones pinned, the rest suggested), the coach's cards for
// clashes ("Saturday and Sunday are both hard sessions": move it, make it easy, or not now), and its set-up (activities,
// sessions a week, fixed sessions, the legs rules). Sessions are ticked off on Exercise and the day pages (CardioTicks),
// with an optional time or distance: runs live in Strava, so nothing is timed here. Every change applies from today,
// with Undo; days gone by keep the sessions they had (exerciseplan.ts cardioWeek).
import { fmtDist, inDist } from '../../lib/units.ts';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { dayFull, DN, dow, fmtD, fmtS, today, wkStart } from '../../../shared/model/dates.ts';
import type { Card } from '../../../shared/model/coach.ts';
import {
  type Activity,
  type CardioPlan,
  type CardioSession,
  cardioNotes,
  COOL_DOWN,
  defaultCardio,
  isSport,
  MAX_EXTRA_SESSIONS,
  nextExtraId,
  eventsLater,
  type Planned,
  runWalkStarter,
  type Sport,
  sessionName,
  startRunsNow,
  toOwn,
  toSuggested,
  totalsBy,
  WARM_UP,
} from '../../../shared/model/cardio.ts';
import { bigJump, splitBackOffer } from '../../../shared/model/cardiocards.ts';
import {
  cardioCalendar,
  cardioCardsNow,
  cardioDone,
  cardioPlannedOn,
  cardioWeekOf,
  exercisePlan,
  exercisePlanOn,
  longestFor,
  movableOn,
  runWalkDays,
} from '../../lib/exercise.ts';
import { legsInWeek } from '../../../shared/model/exerciseplan.ts';
import { hardSteps, lighterWords, logDist, rowSplit, runsStartText } from '../../lib/cardiowords.ts';
import { dayLocked } from '../../lib/dated.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import { closeSheet, go, openSheet } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { RadioGrid, RowBtn, TickRow } from '../../components/ui.tsx';
import { usePageSheet } from '../../components/pickers.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { Pin } from '../../components/icons.tsx';
import { CardList } from '../../components/Coach.tsx';
import {
  activityLine,
  extraMeta,
  extraTitle,
  ownMeta,
  ownTitle,
  totalsLines,
  weekWords,
} from '../../lib/cardiowords.ts';
import {
  buildGoal,
  GOAL_WORDS,
  type Goal,
  goalAct,
  goalWeekAt,
  LADDER,
  ladderSteps,
  lastLegsDay,
  lighterStep,
  legsOut,
  racePhase,
  ratioOf,
  recentOk,
  recentWords,
  WALK_RATIOS,
  walksOn,
  walkFlip,
  eventWord,
} from '../../../shared/model/goalplan.ts';
import { blockText, clampStage, doneOnStage, LAST_STAGE, stageName, toStage } from '../../../shared/model/runwalk.ts';
import { crossHelp, doneAs, doneByLine, floorAnswer, floorNote, SWAP_ONE } from '../../lib/crosstrain.ts';

export { activityLine, ownMeta, ownTitle };

/** What each activity is called, as a noun ("Running") and its sessions ("runs"). */
export const ACT_WORDS: Record<Exclude<Activity, 'class'>, { n: string; one: string; many: string }> = {
  run: { n: 'Running', one: 'run', many: 'runs' },
  cycle: { n: 'Cycling', one: 'ride', many: 'rides' },
  swim: { n: 'Swimming', one: 'swim', many: 'swims' },
  row: { n: 'Rowing', one: 'row', many: 'rows' },
  walk: { n: 'Walking', one: 'walk', many: 'walks' },
  other: { n: 'Other', one: 'session', many: 'sessions' },
};
const lower = (s: string): string => (s === 'HIIT class' ? s : s.charAt(0).toLowerCase() + s.slice(1));
/** The plan's own activities (classes come only from fixed sessions). */
const actsOf = (p: CardioPlan): Sport[] => p.acts.filter(isSport);
/** "runs" for a running plan, "sessions" for a mix. */
function sessionsWord(p: CardioPlan, n: number): string {
  const acts = actsOf(p),
    // The run/walk start's walking stage (readiness R5): "2 walks a week".
    one = acts.length === 1 && acts[0] === 'run' && p.rw && clampStage(p.rw.stage) === 0 ? 'walk' : acts[0],
    w = acts.length === 1 && one ? ACT_WORDS[one] : null;
  return w ? (n === 1 ? w.one : w.many) : n === 1 ? 'session' : 'sessions';
}
/** A session's name with its distance when it has one: "10 km long run", "Intervals", "Spin class". */
export function sessionTitle(s: Pick<CardioSession, 'act' | 'type' | 'cls' | 'km'>): string {
  const n = sessionName(s);
  if (!s.km || s.act === 'class') return n;
  // A swim or row by the metre, as its plan sets it ("300 m easy swim"), never "0.3 km".
  return `${s.act === 'swim' || s.act === 'row' ? `${Math.round(s.km * 1000)} m` : fmtDist(s.km)} ${lower(n)}`;
}
/** A planned session's name: the race is "Race day"; a goal plan's runs ("g" ids) and suggested sessions by their
 *  kind ("Long run"); your own week's by what they are ("Run 10 km"). */
export function plannedTitle(
  s: Pick<CardioSession, 'id' | 'act' | 'type' | 'cls' | 'km' | 'mins' | 'rw'>,
  own: boolean,
): string {
  if (s.id === 'race') return s.act === 'run' ? 'Race day' : 'Event day';
  return own && s.id[0] !== 'g' ? ownTitle(s) : sessionTitle(s);
}
/** "3 runs a week, plus spin": the plan in one line (fixed classes said apart). */
export function planTitle(p: CardioPlan): string {
  if (p.goal) return [GOAL_WORDS[p.goal.dist], goalLine(p.goal, today())].filter(Boolean).join(' · ');
  // Your own week: each activity in one line (running batch 1).
  if (p.own) return p.fixed.length ? activityLine(p) : 'No sessions yet';
  const cls = p.fixed.filter((x) => x.act === 'class'),
    n = Math.max(0, p.perWeek - cls.length),
    plus = cls.map((x) => (x.cls === 'hiit' ? 'HIIT' : x.cls && x.cls !== 'other' ? x.cls : 'a class'));
  const main = n ? `${n} ${sessionsWord(p, n)} a week` : '';
  return [main, plus.length ? `${main ? 'plus ' : ''}${[...new Set(plus)].join(' and ')}` : '']
    .filter(Boolean)
    .join(', ');
}
/** The set-up row's value for the fixed sessions: "Sat 10 km, Sun intervals". */
export function fixedText(p: CardioPlan): string {
  if (!p.fixed.length) return 'None';
  const order = (d: number): number => (d + 6) % 7;
  return (
    [...p.fixed]
      .sort((a, b) => order(a.day) - order(b.day))
      // Re-review S6: a swim or row set session by the metre ("Sat 300 m").
      .map(
        (s) =>
          `${DN[s.day]} ${s.km && s.act !== 'class' ? (s.act === 'swim' || s.act === 'row' ? `${Math.round(s.km * 1000)} m` : fmtDist(s.km)) : lower(sessionName(s))}`,
      )
      .join(', ')
  );
}

/** The usual next step for a fixed session past the cap: its distance (runs and rides in the person's unit), else
 *  its minutes. */
function overText(s: Planned): string {
  const o = s.over ?? {};
  if (o.km != null) return s.act === 'swim' || s.act === 'row' ? `${Math.round(o.km * 1000)} m` : fmtDist(o.km);
  return `${o.mins ?? 0} min`;
}
/** A planned session's second line: what to do, then fixed or suggested, the big-jump and same-day notes. In your own
 *  week: any day or not, and the rest. */
function sessionSub(s: Planned, done: boolean, own = false, goal = false): string {
  // Batch G: a goal session done as a ride, swim or row says so (it is logged as that activity).
  const as = done && goal ? doneAs(s) : null;
  return [
    inDist(s.desc),
    goal ? '' : own ? (s.any ? 'any day' : '') : s.fixed ? 'your fixed day' : 'suggested',
    s.easier ? 'easier week' : '',
    as && as !== 'class' && as !== 'walk' && as !== 'other' ? `done as ${SWAP_ONE[as]}` : done ? 'done' : '',
    s.sameDayLegs ? 'keep 3 hours from legs' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** This week's sessions, Monday to Sunday, keyed by date and id (ids can repeat across a mid-week change). */
function WeekList({
  sessions,
  own = false,
  goal = false,
}: {
  sessions: Planned[];
  own?: boolean;
  /** A goal plan's week: the plan's runs need no "fixed" mark, and your other sessions read as your own week's. */
  goal?: boolean;
}): ReactNode {
  if (!sessions.length) return <p className="m0 hsub">No sessions planned this week.</p>;
  return (
    // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
    <ul className="rows group cwk" role="list">
      {sessions.map((s) => {
        const done = cardioDone(s.date, s.id);
        return (
          <li key={`${s.date}:${s.id}`} className={`row${done ? ' done' : ''}`}>
            <span className="cday num" aria-hidden="true">
              {DN[s.day]}
            </span>
            <span className="dot a-move" aria-hidden="true" />
            <span className="lbl">
              <span className="sr">{`${dayFull(s.day)}: `}</span>
              <span className="what">{plannedTitle(s, own || goal)}</span>
              <small>{sessionSub(s, done, own, goal)}</small>
              {/* Your own week says it in a card, size only (Q11). */}
              {s.over && !own ? <small>{bigJump(overText(s))}</small> : null}
            </span>
            {s.fixed && !own && !goal ? (
              <span className="pin" role="img" aria-label="Fixed">
                <Pin />
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** What the week says about itself (G5's notes, 31 Dec loose ends), under its list, as Your week's preview says it. */
function WeekNotes({ week }: { week: Parameters<typeof cardioNotes>[0] }): ReactNode {
  return cardioNotes(week).map((n, i) => <small key={`${n.day}-${i}`}>{n.text}</small>);
}

/** C8: the plan's walks and Others as rows, each opening its sheet. */
function ExtraRows({ p }: { p: CardioPlan }): ReactNode {
  if (!p.extra?.length) return null;
  return (
    <div className="list group">
      {p.extra.map((x) => (
        <RowBtn
          key={x.id}
          title={extraTitle(x)}
          meta={extraMeta(x)}
          chevron
          haspopup
          onClick={() => openSheet({ k: 'cardioFixed', id: x.id })}
        />
      ))}
    </div>
  );
}
/** C8: adds a walk or an Other (outside the fixed sessions and their limits). */
function AddExtra({ p }: { p: CardioPlan }): ReactNode {
  return (
    <button
      type="button"
      className="btn tonal"
      aria-haspopup="dialog"
      disabled={(p.extra?.length ?? 0) >= MAX_EXTRA_SESSIONS}
      onClick={() => openSheet({ k: 'cardioFixed', id: 'e' })}
    >
      Add a walk or other
    </button>
  );
}
/** A switch row in the set-up group. */
function SwitchRow({
  on,
  title,
  meta,
  flip,
}: {
  on: boolean;
  title: string;
  meta?: string;
  flip: () => void;
}): ReactNode {
  return (
    <button type="button" className="row rowb" role="switch" aria-checked={on} onClick={flip}>
      <span className="lbl">
        <span className="what">{title}</span>
        {meta ? <small>{meta}</small> : null}
      </span>
      <span className={`switch${on ? ' on' : ''}`} aria-hidden="true" />
    </button>
  );
}

/**
 * Running batch 2: the run/walk start on the cardio plan. The stage, what it is and how many times it's been done,
 * with a move either way at any time (the stage menu; Q1), and "Beeps at each change" (Q2: off until switched on).
 */
function RunWalkSection({
  p,
  save,
}: {
  p: CardioPlan;
  save: (next: CardioPlan, msg: string, undo?: boolean) => void;
}): ReactNode {
  const rw = p.rw;
  if (!rw) return null;
  const t = today(),
    done = doneOnStage(rw, runWalkDays(t), t),
    move = (to: number): void =>
      save({ ...p, rw: toStage(rw, to, t) }, to === 0 ? 'Back to brisk walking' : `Now on stage ${to}`);
  return (
    <section className="sgroup" aria-labelledby="cp-rw">
      <h2 className="sect" id="cp-rw">
        Run/walk start
      </h2>
      <div className="group rwcard">
        <p className="m0">
          <b>{rw.stage ? `Stage ${rw.stage} of ${LAST_STAGE}` : stageName(0)}</b>
        </p>
        <small>{`${blockText(rw.stage).charAt(0).toUpperCase()}${blockText(rw.stage).slice(1)} · ${done === 0 ? 'not done yet' : `done ${done === 1 ? 'once' : done === 2 ? 'twice' : `${done} times`}`}`}</small>
        <div className="btns fill mt">
          <button type="button" className="btn tonal sm" disabled={rw.stage <= 0} onClick={() => move(rw.stage - 1)}>
            Back a stage
          </button>
          <button
            type="button"
            className="btn tonal sm"
            disabled={rw.stage >= LAST_STAGE}
            onClick={() => move(rw.stage + 1)}
          >
            Next stage
          </button>
        </div>
      </div>
      <div className="list group">
        <SwitchRow
          on={!!rw.beeps}
          title="Beeps at each change"
          flip={() => {
            const { beeps: _b, ...rest } = rw;
            save({ ...p, rw: rw.beeps ? rest : { ...rest, beeps: true } }, rw.beeps ? 'Beeps off' : 'Beeps on');
          }}
        />
      </div>
    </section>
  );
}

/** Batch G: "done as a ride" for a goal session ticked as done in another activity. */
function asWords(s: Planned): string {
  const as = doneAs(s);
  return as && as !== 'class' && as !== 'walk' && as !== 'other' ? `done as ${SWAP_ONE[as]}` : '';
}
/** "Week 6 of 14 · 2 of 3 done", or "Week 6 · 2 of 3 done" with no date. */
export function goalLine(g: Goal, d: string, n?: { n: number; of: number }): string {
  const w = goalWeekAt(g, d);
  return [
    w && w.kind !== 'after' ? (w.of ? `Week ${w.no} of ${w.of}` : `Week ${w.no}`) : '',
    n?.of ? `${n.n} of ${n.of} done` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Running batch 2, #17: a goal plan on the cardio plan page. What for and when, the week of the plan and what's done,
 * this week, the trainer's cards, the whole plan as a list, your other sessions, and changing or stopping the plan.
 */
function GoalPlanPage({
  p,
  g,
  save,
  cards,
}: {
  p: CardioPlan;
  g: Goal;
  save: (next: CardioPlan, msg: string, undo?: boolean) => void;
  cards: Card[];
}): ReactNode {
  const t = today(),
    week = cardioWeekOf(t),
    all = week?.sessions ?? [],
    done = all.filter((s) => cardioDone(s.date, s.id)).length,
    doneBy = doneByLine(all),
    floor = floorNote(t),
    answerFloor = (): void => floorAnswer(g, t),
    gw = goalWeekAt(g, t),
    weeks = buildGoal(g).weeks,
    others = p.fixed.filter((x) => x.act !== goalAct(g.dist)),
    // Race plans 6a, C (mockup 3): in the last three weeks, the last leg session's day while it's still to come.
    phase = racePhase(g, t),
    legsAt = lastLegsDay(
      g,
      legsInWeek(cfg(), t, exercisePlan().plan).map((l) => l.day),
    ),
    lastLegs = (phase === 'eased' || legsOut(phase)) && legsAt && legsAt >= t ? legsAt : null,
    // D2 (mockup 5): the heavy-week ladder, one step at a time, never below 2 runs and 1 gym session.
    gymDays = exercisePlan().plan?.split?.weekdays.length ?? 0,
    // 6b: the ladder's words are a run plan's, so a ride or swim plan has none.
    steps = goalAct(g.dist) === 'run' ? ladderSteps(g, t, { split: gymDays > 0, days: gymDays }) : [],
    step = lighterStep(g, t),
    more = steps.find((x) => x > step),
    back = [...steps].reverse().find((x) => x < step) ?? 0,
    // Review: stopping a plan that switched the split asks Back to Push, pull, legs? as the plan's end does.
    offer = splitBackOffer(exercisePlan().plan, g),
    [asking, setAsking] = useState(false),
    askAt = useRef<HTMLHeadingElement>(null),
    stop = (back: boolean): void => {
      const { goal: _g, ...rest } = p;
      A.stopGoalPlan({ ...rest, own: true, perWeek: Math.max(1, p.fixed.length) }, back);
    },
    toStep = (n: number, msg: string): void => {
      const { lighter: _l, ...rest } = g,
        lighter = { ...(g.lighter ?? {}) };
      if (n) lighter[wkStart(t)] = n;
      else delete lighter[wkStart(t)];
      // The week's sessions change below the card, away from the button: Undo.
      save({ ...p, goal: Object.keys(lighter).length ? { ...rest, lighter } : rest }, msg, true);
    };
  useEffect(() => {
    if (asking) askAt.current?.focus();
  }, [asking]);
  return (
    <>
      <NavBar title="Cardio plan" />
      <section className="card hero cphero" aria-labelledby="cp-h">
        <p className="over hl-move">Training for</p>
        <h2 id="cp-h" className="exn">
          {`${GOAL_WORDS[g.dist]} · ${g.date ? fmtD(g.date) : 'no date'}`}
        </h2>
        <p className="hsub">
          {goalLine(g, t, { n: done, of: all.length })}
          {gw?.kind === 'easier' ? ' This is an easier week.' : ''}
          {gw?.kind === 'taper' || gw?.kind === 'race'
            ? goalAct(g.dist) === 'run'
              ? ' Running eases off before the day. That is part of the plan.'
              : ' Training eases off before the day. That is part of the plan.'
            : ''}
          {gw?.kind === 'after'
            ? goalAct(g.dist) === 'run'
              ? ' Easy running after the race.'
              : ' Easy sessions after the event.'
            : ''}
        </p>
        {lastLegs ? (
          <p className="m0 lastlegs">{`Last leg session before your ${eventWord(g)}: ${dayFull(dow(lastLegs))} ${fmtS(lastLegs)}.`}</p>
        ) : null}
        {/* Batch G (research rule 5): what's done, by the activity done, so a swapped session is on its own line. */}
        {doneBy ? <p className="m0 hsub doneby">{`Done: ${doneBy}.`}</p> : null}
      </section>
      {floor ? (
        // Batch G (exercise 2.7.5; research change 4): one line after two weeks of swaps below two goal sessions, two
        // equal answers, either of which puts it away.
        <section className="card coachcard floornote" aria-label="Your plan">
          <p className="m0">{floor.line}</p>
          <div className="btns fill mt">
            <button type="button" className="btn tonal sm" onClick={() => answerFloor()}>
              {floor.keep}
            </button>
            <button type="button" className="btn tonal sm" onClick={() => answerFloor()}>
              {floor.both}
            </button>
          </div>
        </section>
      ) : null}
      <section className="sgroup" aria-labelledby="cp-week">
        <h2 className="sect" id="cp-week">
          This week
        </h2>
        {week?.changed ? <small>{`Your plan changed on ${dayFull(dow(week.changed))}.`}</small> : null}
        <WeekList sessions={all} goal />
        <WeekNotes week={week} />
        {/* Batch G (research change 7): what stays, what can be done as something else, and what can't. */}
        <small className="crosshelp">{crossHelp(g)}</small>
      </section>
      {step ? (
        <section className="card coachcard lighter" aria-labelledby="cp-light">
          <h3 id="cp-light">{`Lighter this week · step ${step} of ${LADDER}`}</h3>
          <p className="m0">{lighterWords(g, t, step, gymDays)}</p>
          <div className="btns">
            {more ? (
              <button type="button" className="btn tonal sm" onClick={() => toStep(more, 'Lighter this week')}>
                Cut more
              </button>
            ) : null}
            <button
              type="button"
              className="btn tonal sm"
              onClick={() => toStep(back, back ? 'Back a step' : 'This week as planned')}
            >
              Undo
            </button>
          </div>
        </section>
      ) : null}
      {cards.length ? (
        <section className="coach" aria-labelledby="cp-cards">
          <h2 className="sect" id="cp-cards">
            From your trainer
          </h2>
          <CardList all={cards} first={3} after="cp-plan" />
        </section>
      ) : null}
      <section className="sgroup" aria-labelledby="cp-plan">
        <h2 className="sect" id="cp-plan">
          The whole plan
        </h2>
        {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
        <ul className="rows group goalweeks" role="list">
          {weeks.map((w) => (
            <li key={w.monday} className={`row${gw?.monday === w.monday ? ' now' : ''}`}>
              <span className="lbl">
                <span className="what">{`Week ${w.no} · ${fmtD(w.monday)}`}</span>
                <small>{weekWords(w, g)}</small>
              </span>
              {gw?.monday === w.monday ? <span className="sr">, this week</span> : null}
            </li>
          ))}
        </ul>
        {!g.date ? <small>After that, the plan holds there, with an easier week after every four.</small> : null}
      </section>
      <section className="sgroup" aria-labelledby="cp-others">
        <h2 className="sect" id="cp-others">
          Your other sessions
        </h2>
        {others.length ? (
          <div className="list group">
            {others.map((s) => (
              <RowBtn
                key={s.id}
                title={ownTitle(s)}
                meta={ownMeta(s)}
                chevron
                haspopup
                onClick={() => openSheet({ k: 'cardioFixed', id: s.id })}
              />
            ))}
          </div>
        ) : null}
        <ExtraRows p={p} />
        <button
          type="button"
          className="btn tonal"
          aria-haspopup="dialog"
          disabled={p.fixed.length >= 7}
          onClick={() => openSheet({ k: 'cardioFixed', id: null })}
        >
          {/* 6b: a ride or swim plan's own sessions come from the plan. */}
          {
            {
              run: 'Add a ride, swim, row or class',
              cycle: 'Add a run, swim, row or class',
              swim: 'Add a run, ride, row or class',
              row: 'Add a run, ride, swim or class',
            }[goalAct(g.dist)]
          }
        </button>
        <AddExtra p={p} />
      </section>
      {/* F3 (mockup 6): a 10k or half plan's recent time, read back as an "about" line; none on a marathon (Q7). */}
      {recentOk(g) ? (
        <div className="list group">
          <RowBtn
            title={g.recent ? 'Recent time' : 'Add a recent time'}
            {...(g.recent ? { meta: recentWords(g.recent, g.dist) } : {})}
            chevron
            haspopup
            onClick={() => openSheet({ k: 'recent' })}
          />
        </div>
      ) : null}
      {weeks.some((w) => w.hard) ? <StepsSection p={p} save={save} /> : null}
      {goalAct(g.dist) === 'run' ? <WalkBreaks p={p} g={g} save={save} /> : null}
      {weeks.some((w) => w.hard) || goalAct(g.dist) !== 'run' ? null : (
        <div className="list group">
          <SwitchRow
            on={!!g.pickups}
            title="Pick-ups"
            flip={() => {
              const { pickups: _p, ...rest } = g;
              save(
                { ...p, goal: g.pickups ? rest : { ...rest, pickups: true } },
                g.pickups ? 'Pick-ups off' : 'Pick-ups on: 3 short, relaxed bursts after one easy run a week',
              );
            }}
          />
        </div>
      )}
      <div className="list group">
        {!step && steps.length ? (
          <RowBtn title="Make this week lighter" onClick={() => toStep(steps[0] ?? 1, 'Lighter this week')} />
        ) : null}
        <RowBtn title="Change the plan" chevron haspopup onClick={() => openSheet({ k: 'goal' })} />
        <RowBtn title="Stop training for this" bad onClick={() => (offer ? setAsking(true) : stop(false))} />
      </div>
      {asking && offer ? (
        <section className="card coachcard" aria-labelledby="cp-back">
          <h3 id="cp-back" ref={askAt} tabIndex={-1}>
            {offer.title}
          </h3>
          <p className="m0">{offer.body}</p>
          <div className="btns">
            <button type="button" className="btn tonal sm" onClick={() => stop(true)}>
              Switch back
            </button>
            <button type="button" className="btn tonal sm" onClick={() => stop(false)}>
              {offer.keep}
            </button>
          </div>
        </section>
      ) : null}
    </>
  );
}

/** Review of 6b: whether a suggested or own week has a hard session that lists its steps (the switches show only
 *  then; a goal plan asks the same of its weeks). */
const stepsIn = (ss: readonly Planned[] | undefined): boolean => !!ss?.some((s) => hardSteps(s, undefined) != null);
/**
 * Race plans 6b, G (mockup 8, Recommended): "Steps in hard sessions", two switches (both on to start) that hide the
 * easy start with its pick-ups, or the easy minutes after, on a hard session's sheet.
 */
function StepsSection({
  p,
  save,
}: {
  p: CardioPlan;
  save: (next: CardioPlan, msg: string, undo?: boolean) => void;
}): ReactNode {
  const st = p.steps ?? {},
    flip = (k: 'noStart' | 'noAfter', msg: string): void => {
      const { [k]: was, ...rest } = st,
        next = was ? rest : { ...rest, [k]: true as const },
        { steps: _s, ...plan } = p;
      save(Object.keys(next).length ? { ...plan, steps: next } : plan, msg);
    };
  return (
    <section className="sgroup" aria-labelledby="cp-steps">
      <h2 className="sect" id="cp-steps">
        Steps in hard sessions
      </h2>
      <div className="list group">
        <SwitchRow
          on={!st.noStart}
          title="Easy start and pick-ups"
          meta={`${WARM_UP} min easy, then 3 pick-ups`}
          flip={() => flip('noStart', st.noStart ? 'Easy start and pick-ups on' : 'Easy start and pick-ups off')}
        />
        <SwitchRow
          on={!st.noAfter}
          title="Easy minutes after"
          meta={`${COOL_DOWN} min, if you like`}
          flip={() => flip('noAfter', st.noAfter ? 'Easy minutes after on' : 'Easy minutes after off')}
        />
      </div>
    </section>
  );
}
/** "9 min, 1 min": a walk-break ratio as the plan page shows it. */
const ratioWords = (r: readonly [number, number]): string => `${r[0]} min, ${r[1]} min`;
/**
 * Race plans 6b, F2 (mockup 7, Recommended): "Walk breaks in long runs", a switch on any run plan, with its run and
 * walk minutes (9 and 1 to start) on a row that opens the choices. Off takes away a finish plan's walk breaks too.
 */
function WalkBreaks({
  p,
  g,
  save,
}: {
  p: CardioPlan;
  g: Goal;
  save: (next: CardioPlan, msg: string, undo?: boolean) => void;
}): ReactNode {
  const id = useId(),
    on = walksOn(g),
    r = ratioOf(g),
    pick = (x: readonly [number, number]): void => {
      closeSheet();
      if (x[0] !== r[0] || x[1] !== r[1])
        save({ ...p, goal: { ...g, wr: x } }, `Long runs: run ${x[0]} min, walk ${x[1]} min`);
    };
  usePageSheet(id, {
    title: 'Run and walk',
    body: (
      <div className="pick choice">
        <RadioGrid
          items={WALK_RATIOS.map((x) => ({ v: x.join(':'), l: ratioWords(x) }))}
          value={r.join(':')}
          onPick={(v) => pick(WALK_RATIOS.find((x) => x.join(':') === v) ?? [9, 1])}
          label="Run and walk"
          cols={1}
          className="optlist"
        />
      </div>
    ),
  });
  return (
    <div className="list group">
      <SwitchRow
        on={on}
        title="Walk breaks in long runs"
        // Review of 6b: off on a walk-break finish plan keeps it without hard sessions (walkFlip).
        flip={() => save({ ...p, goal: walkFlip(g) }, on ? 'Walk breaks off' : 'Walk breaks on')}
      />
      {on ? (
        <RowBtn
          title="Run and walk"
          value={ratioWords(r)}
          chevron
          haspopup
          onClick={() => openSheet({ k: 'pick', id })}
        />
      ) : null}
    </div>
  );
}

/** Review of C12–C16: while running waits ("Start running in two weeks" on the last look), when it starts, with
 *  Start now to undo it. On the cardio plan only, never on Today. */
function RunsStart({
  p,
  save,
}: {
  p: CardioPlan;
  save: (next: CardioPlan, msg: string, undo?: boolean) => void;
}): ReactNode {
  const line = runsStartText(p, today());
  if (!line) return null;
  return (
    <div className="callout runsstart">
      <p className="m0">{line}</p>
      <button
        type="button"
        className="btn tonal sm self-start"
        onClick={() => save(startRunsNow(p, today()), 'Runs start today')}
      >
        Start now
      </button>
    </div>
  );
}

/** Train for something's row: what can be picked (review of H2: a run/walk starter who rides, swims or rows can't pick a
 *  run plan yet). */
const trainMeta = (p: CardioPlan): string =>
  `A ${runWalkStarter(p) ? '' : 'run, '}ride, pool swim or row, with or without a date`;
/** Exercise → Your plan → Cardio plan. */
export function CardioPlanPage(): ReactNode {
  const { plan } = exercisePlan(),
    p = plan?.cardio,
    t = today();
  if (!p)
    return (
      <>
        <NavBar title="Cardio plan" />
        <section className="card hero cphero" aria-labelledby="cp-none">
          <h2 id="cp-none" className="exn">
            No cardio plan yet
          </h2>
          <button
            type="button"
            className="btn"
            onClick={() => A.saveCardioPlan(defaultCardio(t), 'Cardio plan started')}
          >
            Start a cardio plan
          </button>
          <button type="button" className="btn tonal" aria-haspopup="dialog" onClick={() => openSheet({ k: 'goal' })}>
            Train for something
          </button>
        </section>
      </>
    );
  const cal = plan ? cardioCalendar(plan) : null,
    week = cardioWeekOf(t),
    cards = cardioCardsNow(t),
    totals = totalsLines(totalsBy(week?.sessions ?? []));
  const save = (next: CardioPlan, msg: string, undo = false): void => {
    A.saveCardioPlan(next, msg, undo);
  };
  if (p.goal) return <GoalPlanPage p={p} g={p.goal} save={save} cards={cards} />;
  if (p.own) {
    const all = week?.sessions ?? [],
      done = all.filter((s) => cardioDone(s.date, s.id)).length;
    return (
      <>
        <NavBar title="Cardio plan" />
        <section className="card hero cphero" aria-labelledby="cp-h">
          <p className="over hl-move">Your own week · ongoing</p>
          <h2 id="cp-h" className="exn">
            {p.fixed.length ? activityLine(p, { n: done, of: all.length }) : 'No sessions yet'}
          </h2>
          <p className="hsub">
            {`${cal?.cadence ?? p.cadence} weeks building, then 1 easier week, and repeat.`}
            {week?.easier ? ' This is an easier week.' : ''}
          </p>
        </section>
        <RunsStart p={p} save={save} />
        <section className="sgroup" aria-labelledby="cp-week">
          <h2 className="sect" id="cp-week">
            This week
          </h2>
          {week?.changed ? <small>{`Your plan changed on ${dayFull(dow(week.changed))}.`}</small> : null}
          <WeekList sessions={all} own />
          <WeekNotes week={week} />
        </section>
        {p.rw && p.fixed.some((x) => x.rw) ? <RunWalkSection p={p} save={save} /> : null}
        {cards.length ? (
          <section className="coach" aria-labelledby="cp-cards">
            <h2 className="sect" id="cp-cards">
              From your trainer
            </h2>
            <CardList all={cards} first={3} after="cp-list" />
          </section>
        ) : null}
        <section className="sgroup" aria-labelledby="cp-list">
          <h2 className="sect" id="cp-list">
            Your cardio week
          </h2>
          {p.fixed.length ? (
            <div className="list group">
              {[...p.fixed]
                .sort((a, b) => (a.any ? 7 : (a.day + 6) % 7) - (b.any ? 7 : (b.day + 6) % 7))
                .map((s) => (
                  <RowBtn
                    key={s.id}
                    title={ownTitle(s)}
                    meta={ownMeta(s)}
                    chevron
                    haspopup
                    onClick={() => openSheet({ k: 'cardioFixed', id: s.id })}
                  />
                ))}
            </div>
          ) : null}
          <ExtraRows p={p} />
          <button
            type="button"
            className="btn tonal"
            aria-haspopup="dialog"
            disabled={p.fixed.length >= 7 && (p.extra?.length ?? 0) >= MAX_EXTRA_SESSIONS}
            onClick={() => openSheet({ k: 'cardioFixed', id: null })}
          >
            Add a session
          </button>
        </section>
        {/* Review of 6b: your own week's hard sessions list their steps too, so it has the switches. */}
        {stepsIn(all) ? <StepsSection p={p} save={save} /> : null}
        <section className="sgroup" aria-labelledby="cp-setup">
          <h2 className="sect" id="cp-setup">
            Set-up
          </h2>
          <div className="list group">
            <SwitchRow
              on={p.noHardBeforeLegs}
              title="No hard session the day before legs"
              flip={() =>
                save(
                  { ...p, noHardBeforeLegs: !p.noHardBeforeLegs },
                  p.noHardBeforeLegs
                    ? 'Hard sessions the day before legs allowed'
                    : 'No hard session the day before legs',
                )
              }
            />
            <SwitchRow
              on={p.noHardAfterLegs}
              title="No hard session the day after legs"
              flip={() =>
                save(
                  { ...p, noHardAfterLegs: !p.noHardAfterLegs },
                  p.noHardAfterLegs ? 'Hard sessions the day after legs allowed' : 'No hard session the day after legs',
                )
              }
            />
            {/* H2: not for a run/walk starter with only runs: a run plan starts from a 20-minute run (a card says when). */}
            {eventsLater(p) ? null : (
              <RowBtn
                title="Train for something"
                meta={trainMeta(p)}
                chevron
                haspopup
                onClick={() => openSheet({ k: 'goal' })}
              />
            )}
            <RowBtn
              title="Suggest a week for me"
              meta="Cardio sessions a week and lengths; your set sessions stay"
              onClick={() => save(toSuggested(p), 'The app suggests your week', true)}
            />
          </div>
          <small className="foot">
            Any-day sessions go where they break no rule: no two hard days in a row, nor next to heavy legs. Build
            sessions grow by about a tenth after each block. General guidance, not medical advice.
          </small>
        </section>
        <div className="list group">
          <RowBtn
            title="Stop the cardio plan"
            bad
            onClick={() => A.saveCardioPlan(null, 'Cardio plan stopped', true)}
          />
        </div>
      </>
    );
  }
  return (
    <>
      <NavBar title="Cardio plan" />
      <section className="card hero cphero" aria-labelledby="cp-h">
        <p className="over hl-move">Ongoing · no end date</p>
        <h2 id="cp-h" className="exn">
          {planTitle(p)}
        </h2>
        <p className="hsub">
          {`${cal?.cadence ?? p.cadence} weeks building, then 1 easier week, and repeat.`}
          {week?.easier ? ' This is an easier week.' : ''}
          {/* C11 (R3): one figure per activity, never added across activities. */}
          {totals.length ? ` This week: ${totals.join(', ')}.` : ''}
        </p>
      </section>
      {/* Item 6 (1 Jan): Train for something right under the title, where it is found (it was at the foot of Set-up).
          H2: not for a run/walk starter with only runs: a run plan starts from a 20-minute run (a card says when). */}
      {eventsLater(p) ? null : (
        <div className="list group">
          <RowBtn
            title="Train for something"
            meta={trainMeta(p)}
            chevron
            haspopup
            onClick={() => openSheet({ k: 'goal' })}
          />
        </div>
      )}
      <RunsStart p={p} save={save} />
      <section className="sgroup" aria-labelledby="cp-week">
        <h2 className="sect" id="cp-week">
          This week
        </h2>
        {week?.changed ? <small>{`Your plan changed on ${dayFull(dow(week.changed))}.`}</small> : null}
        <WeekList sessions={week?.sessions ?? []} />
        <WeekNotes week={week} />
      </section>
      {p.rw && p.acts.includes('run') ? <RunWalkSection p={p} save={save} /> : null}
      {cards.length ? (
        <section className="coach" aria-labelledby="cp-cards">
          <h2 className="sect" id="cp-cards">
            From your trainer
          </h2>
          <CardList all={cards} first={3} after="cp-setup" />
        </section>
      ) : null}
      {!stepsIn(week?.sessions) ? null : <StepsSection p={p} save={save} />}
      <section className="sgroup" aria-labelledby="cp-setup">
        <h2 className="sect" id="cp-setup">
          Set-up
        </h2>
        <div className="list group">
          <RowBtn
            title="Activities"
            value={actsOf(p)
              .map((a) => ACT_WORDS[a].n)
              .join(', ')}
            chevron
            haspopup
            onClick={() => openSheet({ k: 'cardioActs' })}
          />
          <RowBtn
            title="Cardio sessions a week"
            value={String(Math.max(1, p.perWeek - p.fixed.length))}
            chevron
            haspopup
            onClick={() => openSheet({ k: 'cardioCount' })}
          />
          <RowBtn
            title="Set sessions"
            value={<span className="clip">{fixedText(p)}</span>}
            chevron
            opener="page-cardiofixed"
            onClick={() => go('more', 'cardiofixed')}
          />
          <RowBtn
            title="Make your own week"
            meta="List your sessions instead"
            onClick={() => {
              // C12 (owner, 19 Dec): your own week starts with this week's sessions, each one to change.
              const own = toOwn({
                plan: cal ?? p,
                date: t,
                legs: legsInWeek(cfg(), t, plan ?? null),
                longest: longestFor(t),
              });
              save({ ...own, from: p.from, cadence: p.cadence }, 'Your own week: this week’s sessions, to change');
            }}
          />
          <SwitchRow
            on={p.noHardBeforeLegs}
            title="No hard run the day before legs"
            flip={() =>
              save(
                { ...p, noHardBeforeLegs: !p.noHardBeforeLegs },
                p.noHardBeforeLegs ? 'Hard runs the day before legs allowed' : 'No hard run the day before legs',
              )
            }
          />
          <SwitchRow
            on={p.noHardAfterLegs}
            title="No hard run the day after legs"
            flip={() =>
              save(
                { ...p, noHardAfterLegs: !p.noHardAfterLegs },
                p.noHardAfterLegs ? 'Hard runs the day after legs allowed' : 'No hard run the day after legs',
              )
            }
          />
        </div>
        <small className="foot">
          {/* The day asked for the longer one beats the legs switches (F3, H3), so they say so: only where this week
              has it on that day, and a legs day is the day before or after it (F3 re-check and its review). */}
          {p.longDay != null &&
          legsInWeek(cfg(), t, plan ?? null).some(
            (l) => l.day === ((p.longDay ?? 0) + 1) % 7 || l.day === ((p.longDay ?? 0) + 6) % 7,
          ) &&
          (week?.sessions ?? []).some((s) => !s.fixed && s.act !== 'class' && s.type === 'long' && s.day === p.longDay)
            ? `The long session stays on ${dayFull(p.longDay)}, as you chose, even next to legs. `
            : ''}
          A common approach: about four in five sessions easy, no two hard days in a row, and the long session growing
          by about a tenth after each block. General guidance, not medical advice.
        </small>
      </section>
      <div className="list group">
        <RowBtn title="Stop the cardio plan" bad onClick={() => A.saveCardioPlan(null, 'Cardio plan stopped', true)} />
      </div>
    </>
  );
}

/** Exercise → Cardio plan → Set sessions: each session set to a day, to change or remove, and one to add. */
export function CardioFixedPage(): ReactNode {
  const { plan } = exercisePlan(),
    p = plan?.cardio,
    order = (d: number): number => (d + 6) % 7;
  return (
    <>
      <NavBar title="Set sessions" />
      {p ? (
        <>
          {p.fixed.length ? (
            <div className="list group">
              {[...p.fixed]
                .sort((a, b) => order(a.day) - order(b.day))
                .map((s) => (
                  <RowBtn
                    key={s.id}
                    title={sessionTitle(s)}
                    // The time it is at, when it has one.
                    meta={[dayFull(s.day), s.mins ? `${s.mins} min` : '', s.at ?? ''].filter(Boolean).join(' · ')}
                    chevron
                    haspopup
                    onClick={() => openSheet({ k: 'cardioFixed', id: s.id })}
                  />
                ))}
            </div>
          ) : (
            <p className="m0 hsub">None yet.</p>
          )}
          <button
            type="button"
            className="btn tonal"
            aria-haspopup="dialog"
            disabled={p.fixed.length >= 7}
            onClick={() => openSheet({ k: 'cardioFixed', id: null })}
          >
            Add a set session
          </button>
          <ExtraRows p={p} />
          <AddExtra p={p} />
        </>
      ) : (
        // Reached by its address with no cardio plan yet: never a blank page (combined review, 14 Dec).
        <p className="m0 hsub">No cardio plan yet. Set one up in Cardio plan.</p>
      )}
    </>
  );
}

/**
 * The cardio sessions planned on a day, each ticked off with one tap (Day.cardio), with "···" for its time and
 * distance. Ticked on the day or after it, never before; a day saved as it was only shows what was ticked.
 */
export function CardioTicks({ d }: { d: string }): ReactNode {
  const planned = cardioPlannedOn(d),
    own = !!exercisePlanOn(d)?.cardio?.own,
    logs = readDay(d).cardio ?? [],
    // A day saved as it was, or before the plan's start (Tom, 30 Dec): only what was ticked.
    frozen = dayLocked(d),
    later = d > today();
  // With nothing planned or logged, only "Log something else", and only where there's a cardio plan (batch 1 review).
  if (!planned.length && !logs.length && (frozen || later || !exercisePlanOn(d)?.cardio)) return null;
  // Logged sessions not in the plan (an older plan's, or one added another way) show too.
  const extra = logs.filter((l) => !planned.some((s) => s.id === l.id)),
    xid = nextExtraId(logs),
    // O5: what Move… just this week can move on a day to come, worked out once for the day.
    movable = later && !frozen ? movableOn(d) : new Set<string>();
  // What was logged: minutes, distance and when it was done (as Today shows it). Never the Planner's suggested time:
  // this is no timeline, and a plan shown here would read as what happened. Cardio extras: a row's own split, and a
  // ride to work.
  const logText = (id: string): string => {
    const l = logs.find((x) => x.id === id);
    return l
      ? [
          l.mins ? `${l.mins} min` : '',
          logDist(l),
          rowSplit(l) ?? '',
          l.work ? 'to work' : '',
          l.at ? `at ${l.at}` : '',
        ]
          .filter(Boolean)
          .join(', ')
      : '';
  };
  return (
    <section className="sgroup" aria-labelledby={`ct-${d}`}>
      <h2 className="sect" id={`ct-${d}`}>
        Cardio
      </h2>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="rows group" role="list">
        {planned.map((s) => {
          const on = logs.some((l) => l.id === s.id),
            got = logText(s.id),
            name = plannedTitle(s, own);
          const meta = [inDist(s.desc), got, on ? 'done' : later ? 'planned' : 'not ticked']
            .filter(Boolean)
            .join(' · ');
          // O5: a set session or class on a day to come opens its sheet, for Move… just this week.
          return movable.has(s.id) ? (
            <li key={`${s.date}:${s.id}`} className="row">
              <button
                type="button"
                className="rowbtn"
                aria-haspopup="dialog"
                onClick={() => openSheet({ k: 'cardioLog', d, id: s.id })}
              >
                <span className="lbl">
                  <span className="what">{name}</span>
                  <small>{meta}</small>
                </span>
              </button>
            </li>
          ) : frozen || later ? (
            <li key={`${s.date}:${s.id}`} className={`row${on ? ' done' : ''}`}>
              <span className="lbl">
                <span className="what">{name}</span>
                <small>{meta}</small>
              </span>
            </li>
          ) : (
            <TickRow
              key={`${s.date}:${s.id}`}
              on={on}
              label={name}
              sub={[inDist(s.desc), asWords(s), got].filter(Boolean).join(' · ')}
              onTap={() => A.toggleCardio(d, { id: s.id, act: s.act, type: s.type })}
              onMenu={() => openSheet({ k: 'cardioLog', d, id: s.id })}
              menuLabel={`Time and distance: ${name}`}
            />
          );
        })}
        {extra.map((l) =>
          frozen ? (
            <li key={`${d}:${l.id}`} className="row done">
              <span className="lbl">
                <span className="what">
                  {sessionName({ act: l.act, type: l.type ?? 'easy', ...(l.name ? { name: l.name } : {}) })}
                </span>
                <small>{[logText(l.id), 'done'].filter(Boolean).join(' · ')}</small>
              </span>
            </li>
          ) : (
            <li key={`${d}:${l.id}`} className="row done">
              <button
                type="button"
                className="rowbtn"
                aria-haspopup="dialog"
                onClick={() => openSheet({ k: 'cardioLog', d, id: l.id })}
              >
                <span className="lbl">
                  <span className="what">
                    {sessionName({ act: l.act, type: l.type ?? 'easy', ...(l.name ? { name: l.name } : {}) })}
                  </span>
                  <small>{[logText(l.id), 'done'].filter(Boolean).join(' · ')}</small>
                </span>
              </button>
            </li>
          ),
        )}
      </ul>
      {/* The cardio week's notes for this day (G5; 31 Dec loose ends), as the Cardio plan says them; not on a day saved as
          it was. */}
      {frozen
        ? null
        : cardioNotes(cardioWeekOf(d), { on: dow(d), today: d === today() })
            .filter((n) => n.day === dow(d))
            .map((n, i) => <small key={`${n.day}-${i}`}>{n.text}</small>)}
      {/* Running batch 1, item 6: something done that wasn't planned. */}
      {frozen || later || !xid ? null : (
        <button
          type="button"
          className="btn text self-start"
          aria-haspopup="dialog"
          onClick={() => openSheet({ k: 'cardioLog', d, id: xid })}
        >
          Log something else
        </button>
      )}
    </section>
  );
}

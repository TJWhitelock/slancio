// Phase L4, the cardio plan's sheets: a session's time and distance (it is ticked off, not timed), a fixed session
// (its day, what it is, how long), the plan's activities, and its sessions a week. Nothing changes until Save; each
// change applies from today with Undo (actions.ts saveCardioPlan).
import { distIn, distWord, fmtDist, inDist, kmFrom, unitsNow } from '../../lib/units.ts';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  type AbilityAct,
  type AbilityAnswer,
  type Activity,
  type CardioExtra,
  type CardioSession,
  type ClassKind,
  type ExtraAct,
  isExtraAct,
  type MoveDay,
  MAX_EXTRA_NAME,
  MAX_ROUTE_NAME,
  perOf,
  removeExtra,
  removeFixed,
  setExtra,
  sessionName,
  type SessionType,
  type Sport,
  setFixed,
  withRunAnswer,
} from '../../../shared/model/cardio.ts';
import { dayFull, DN, fmtD, num, today } from '../../../shared/model/dates.ts';
import { DayChip, DayChips } from '../DayChips.tsx';
import * as A from '../../lib/actions.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import { cardioPlannedOn, exercisePlan, exercisePlanOn, keptPlanOn, moveOffer } from '../../lib/exercise.ts';
import {
  type ActAnswer,
  actsAnswerGap,
  actsToAsk,
  cardioActs,
  cardioActsWords,
  cardioCount,
  cardioCountLine,
  cardioCountMost,
  cardioCounts,
  withActAnswers,
} from '../../lib/flow.ts';
import { PerActRows } from '../PerActRows.tsx';
import { holdScreen } from '../../lib/wake.ts';
import { closeSheet, fail, openSheet } from '../../lib/ui.ts';
import { beforeStart, dayLocked, isFrozen, startsLine } from '../../lib/dated.ts';
import { placeDay } from '../../lib/planner.ts';
import { ACT_WORDS, ownTitle, plannedTitle, sessionTitle } from '../../views/train/Cardio.tsx';
import {
  easyLines,
  extraTitle,
  hardSteps,
  keyRunLine,
  logDist,
  rowSplit,
  runMeta,
  howLine,
  ABILITY_FOR_Q,
  ABILITY_Q,
  ABILITY_WORDS,
  abilityMeta,
} from '../../lib/cardiowords.ts';
import { gymPlannedOn } from '../../lib/plan.ts';
import { ChoiceRows, Input, RadioGrid, RowBtn } from '../ui.tsx';
import {
  type Part,
  parts,
  RUN_ANSWERS,
  RUN_FOR,
  RUN_FOR_QUESTION,
  RUN_QUESTION,
  type RunAnswer,
  type RunFor,
  sessionWords,
  stageFor,
  stageName,
  walkParts,
  whereIn,
} from '../../../shared/model/runwalk.ts';
import { ratioOf, swapActs, walksOn } from '../../../shared/model/goalplan.ts';
import { canSwap, lastStepFor, SWAP_NAME, SWAP_ONE, swapMins } from '../../lib/crosstrain.ts';
import { DurationField, TimeField } from '../pickers.tsx';
import { Gone } from './parts.tsx';
import { SheetPage, Step } from './frame.tsx';
import { stretchSize } from '../../lib/stretch.ts';
import { StretchStep } from './stretch.tsx';

const SPORTS: Sport[] = ['run', 'cycle', 'swim', 'row'];
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const TYPES: { v: SessionType; l: string }[] = [
  { v: 'easy', l: 'Easy' },
  { v: 'long', l: 'Long' },
  { v: 'tempo', l: 'Tempo' },
  { v: 'intervals', l: 'Intervals' },
  { v: 'hills', l: 'Hills' },
  { v: 'recovery', l: 'Recovery' },
];
const CLASSES: { v: ClassKind; l: string }[] = [
  { v: 'spin', l: 'Spin' },
  { v: 'hiit', l: 'HIIT' },
  { v: 'circuits', l: 'Circuits' },
  { v: 'yoga', l: 'Yoga' },
  { v: 'pilates', l: 'Pilates' },
  { v: 'other', l: 'Other' },
];
/** A box's number, or null when left blank. */
const optNum = (v: string): number | null => (v.trim() === '' ? null : num(v));

/**
 * A cardio session on day `d` (Phase L4 with L3): Save ticks it off with its minutes, distance and when you went, each
 * optional (runs can stay in Strava). Once ticked, "Not done after all" unticks it with Undo. The time is what really
 * happened (log = actual): it starts empty unless one was logged, with the planned time (when it has one) only as a
 * hint, and is saved only when given; until then the row stays at its planned time, or any time that day. With none
 * planned, Add a time gives it one for that day (point 7, 30 Dec). A day saved as it was, or a day still to come, is
 * shown read-only. Opened from Today, the Exercise tab and day pages.
 */
export function CardioLogSheet({ d, id }: { d: string; id: string }): ReactNode {
  const planned = cardioPlannedOn(d).find((x) => x.id === id),
    l = readDay(d).cardio?.find((x) => x.id === id),
    placed = placeDay(d).find((x) => x.key === `c${id}`),
    [mins, setMins] = useState(l?.mins != null ? String(l.mins) : ''),
    // Review of cardio extras: a row by the metre, as the row goal (kept in km, so a day gone by reads the same).
    // Re-review S6: a swim by the metre too, as its plan and its name are.
    seedKm = l?.km != null ? (metres(l.act) ? String(Math.round(l.km * 1000)) : String(distIn(l.km))) : '',
    [km, setKm] = useState(seedKm),
    [at, setAt] = useState(l?.at ?? ''),
    // Cardio extras (running list #30): a saved route's name, and a ride to work.
    [route, setRoute] = useState(''),
    [work, setWork] = useState(!!l?.work),
    // F4, L4: what something else was, as a set session of it is named.
    [xname, setXname] = useState(l?.name ?? ''),
    // Running batch 1, item 6: one tap for "Done as planned"; the boxes for "Did part of it" or something else.
    extra = !planned && !l && /^x\d{1,2}$/.test(id),
    [part, setPart] = useState(!!l || extra || !planned),
    [xact, setXact] = useState<Activity | null>(null),
    // Running batch 2: a run/walk session shows the whole session in words first, with the timer if wanted (Q2).
    // O5: on a day kept as it was by a change saved that day, the plan its sessions came from.
    dated = keptPlanOn(d) ?? exercisePlanOn(d)?.cardio,
    // A run/walk session, in your own week or (C9) a suggested one.
    rw = planned?.rw ? dated?.rw : undefined,
    // F2: a goal plan's long run with walk breaks, and its run and walk minutes.
    walkLong =
      planned &&
      !planned.rw &&
      planned.act === 'run' &&
      planned.type === 'long' &&
      /^g\d$/.test(planned.id) &&
      dated?.goal &&
      walksOn(dated.goal)
        ? ratioOf(dated.goal)
        : null,
    [timing, setTiming] = useState<{ ctx: AudioContext | null } | null>(null),
    // Batch G (the cross-training research, change 2): "Do it as…" on an easy goal-plan session, nothing picked; the
    // minutes are the session's own, and can be changed.
    [as, setAs] = useState<'cycle' | 'swim' | 'row' | null>(null),
    // A swim or row plan's sessions are by the metre: the plan's easy-session minutes then (swapMins).
    [asMins, setAsMins] = useState(planned ? String(swapMins(planned, dated)) : '');
  if (!planned && !l && !extra) return <Gone />;
  // A session ticked as done in another activity (a swap) is that activity's: its log says which.
  const s = {
      id,
      act: (l ?? planned)?.act ?? xact ?? 'run',
      ...((l ?? planned)?.type ? { type: (l ?? planned)?.type } : {}),
    },
    swap = !l && planned && canSwap(d, planned) ? swapActs(dated?.goal ?? { dist: 'half' }) : [],
    swappedAs = l && planned && l.act !== planned.act ? l.act : null,
    title = extra
      ? 'Log something else'
      : planned
        ? plannedTitle(planned, !!dated?.own)
        : sessionName({ act: s.act, type: s.type ?? 'easy', ...(l?.name ? { name: l.name } : {}) }),
    later = d > today(),
    // A day before the plan's start (Tom, 30 Dec) can't change either, and says when the plan starts.
    before = beforeStart(d) && !isFrozen(d),
    locked = later || dayLocked(d),
    // The last step follows the activity picked under "Do it as…", before it is saved (open point 2).
    stepAfter = lastStepFor({ act: s.act, ...(planned?.cls ? { cls: planned.cls } : {}) }, as),
    // Review of 6b: a ride says rides, a swim swims (a ride or swim plan's sessions); a class, or something not yet
    // said, sessions; a run as before.
    many = s.act === 'class' || (extra && !xact) ? 'sessions' : ACT_WORDS[s.act].many,
    got = l
      ? [l.mins ? `${l.mins} min` : '', logDist(l), rowSplit(l) ?? '', l.work ? 'to work' : '', l.at ?? '']
          .filter(Boolean)
          .join(' · ')
      : '',
    // Cardio extras: saved routes on a run, ride or walk (rows and swims are by the metre), once it says what it was;
    // "To work" on a ride that isn't a planned session (never planned, never traded for one).
    onRoute = !['swim', 'row', 'class', 'other'].includes(s.act) && (!extra || !!xact),
    routes = onRoute ? (cfg().settings.routes ?? []) : [],
    toWork = s.act === 'cycle' && !planned,
    // Something else not planned (Log something else, or one logged that way): its name, as a set session's.
    named = s.act === 'other' && !planned;
  return (
    <SheetPage
      title={title}
      done={locked}
      save={
        locked
          ? undefined
          : !part
            ? undefined
            : {
                l: 'Save',
                on: () => {
                  if (extra && !xact) {
                    fail('Choose what you did.');
                    return;
                  }
                  const m = optNum(mins),
                    // Typed in km or miles (Settings → Units, 16 Dec), kept in km.
                    // Unchanged, it keeps the km stored (no drift through miles and back; units review #2).
                    k =
                      km === seedKm && l?.km != null
                        ? l.km
                        : metres(s.act)
                          ? optNum(km) == null
                            ? null
                            : (optNum(km) ?? 0) / 1000
                          : kmFrom(unitsNow().d, optNum(km));
                  if ((mins.trim() && m == null) || (km.trim() && k == null)) {
                    fail('Enter numbers, or leave a box blank.');
                    return;
                  }
                  A.logCardio(d, s, {
                    mins: m,
                    km: s.act === 'class' || s.act === 'other' ? null : k,
                    at: at || null,
                    work: toWork && work,
                    route: onRoute && route.trim() ? route.trim() : null,
                    ...(named ? { name: xname.trim() || null } : {}),
                  });
                },
              }
      }
    >
      <p className="m0 hsub">{[fmtD(d), planned?.desc ? inDist(planned.desc) : ''].filter(Boolean).join(' · ')}</p>
      {swappedAs && swappedAs !== 'class' && swappedAs !== 'walk' && swappedAs !== 'other' ? (
        <p className="m0 hsub">{`Done as ${SWAP_ONE[swappedAs as keyof typeof SWAP_ONE]}.`}</p>
      ) : null}
      {/* Any time that day (point 7, 30 Dec): a time for that day only, from Plan week's sheet. */}
      {planned && !l && placed && !placed.s && d >= today() && !dayLocked(d) ? (
        <div className="list">
          <RowBtn title="Add a time" chevron haspopup onClick={() => openSheet({ k: 'planAt', d, key: placed.key })} />
        </div>
      ) : null}
      {planned && !l ? <MoveThisWeek d={d} id={id} /> : null}
      {locked ? (
        <small>
          {before
            ? `${l ? `Done${got ? `: ${got}` : ''}. ` : ''}${startsLine()}.`
            : later
              ? 'You can tick it off on the day.'
              : `${l ? `Done${got ? `: ${got}` : ''}.` : 'Not ticked off.'} This day is saved as it was.`}
        </small>
      ) : !part && planned && (rw || walkLong) && timing ? (
        <RunWalkTimer
          ps={rw ? parts(rw.stage) : walkParts(planned.mins ?? 0, walkLong ?? [9, 1])}
          ctx={timing.ctx}
          stop={() => setTiming(null)}
          done={() => A.logCardio(d, s, { mins: planned.mins ?? null, km: null, at: null })}
        />
      ) : !part && planned ? (
        <div className="btns col">
          {/* G (mockup 8): a hard session's steps, the last one "if you like"; never a gate. */}
          {hardSteps(planned, dated?.steps) ? (
            <div className="hardsteps">
              <p className="over m0">Steps</p>
              <p className="m0">{inDist(hardSteps(planned, dated?.steps) ?? '')}</p>
            </div>
          ) : null}
          {keyRunLine(planned, gymPlannedOn(d)) ? <p className="m0">{keyRunLine(planned, gymPlannedOn(d))}</p> : null}
          {easyLines(planned).length ? (
            <ul className="easylines">
              {easyLines(planned).map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          ) : null}
          {rw ? (
            <>
              <p className="m0">
                <b>{stageName(rw.stage)}</b>
              </p>
              <p className="m0">{sessionWords(rw.stage)}</p>
              {d === today() ? (
                <button
                  type="button"
                  className="btn tonal wide"
                  onClick={() => setTiming({ ctx: rw.beeps ? soundOn() : null })}
                >
                  Start the timer
                </button>
              ) : null}
            </>
          ) : null}
          {/* F2 (mockup 7): a goal plan's long run with walk breaks has the run/walk timer too, today. */}
          {walkLong && d === today() ? (
            // Review of 6b: the run/walk timer's beeps, when "Beeps at each change" is on for the run/walk start.
            <button
              type="button"
              className="btn tonal wide"
              onClick={() => setTiming({ ctx: dated?.rw?.beeps ? soundOn() : null })}
            >
              Start the timer
            </button>
          ) : null}
          {swap.length ? (
            <div className="f swapas">
              <span className="flab" id={`swp-${id}`}>
                Do it as… (optional)
              </span>
              <div className="chips tap" role="group" aria-labelledby={`swp-${id}`}>
                {swap.map((a) => (
                  <button
                    key={a}
                    type="button"
                    className={`chip${as === a ? ' on' : ''}`}
                    aria-pressed={as === a}
                    onClick={() => setAs(as === a ? null : a)}
                  >
                    {as === a ? <span aria-hidden="true">✓ </span> : null}
                    {SWAP_NAME[a]}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {as ? (
            <>
              <Input
                type="number"
                label="Minutes"
                value={asMins}
                onChange={setAsMins}
                mode="numeric"
                step="1"
                describedBy={`swp-${id}-l`}
              />
              <small id={`swp-${id}-l`}>{`Logged as ${SWAP_ONE[as]}.`}</small>
              <button
                type="button"
                className="btn wide"
                onClick={() => {
                  const m = optNum(asMins);
                  if (asMins.trim() && m == null) {
                    fail('Enter the minutes, or leave the box blank.');
                    return;
                  }
                  A.logSwap(d, { id }, as, m);
                }}
              >
                {`Save as ${SWAP_ONE[as]}`}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn wide"
                onClick={() => A.logCardio(d, s, { mins: planned.mins ?? null, km: planned.km ?? null, at: null })}
              >
                Done as planned
              </button>
              <button type="button" className="btn tonal wide" onClick={() => setPart(true)}>
                Did part of it
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          {extra ? (
            <div className="f">
              <span aria-hidden="true">What you did</span>
              <RadioGrid
                label="What you did"
                // F4, L4: what set sessions offer (a walk, and something else: a match, a hike).
                items={[
                  ...SPORTS.map((a) => ({ v: a as Activity, l: ACT_WORDS[a].n })),
                  { v: 'class' as Activity, l: 'A class' },
                  { v: 'walk' as Activity, l: ACT_WORDS.walk.n },
                  { v: 'other' as Activity, l: 'Something else' },
                ]}
                value={xact}
                onPick={(a) => {
                  // Metres and km don't carry over.
                  if (metres(a) !== metres(xact)) setKm('');
                  setXact(a);
                }}
                wrap
                // 44px chips, as the set session sheet's.
                className="chips tap"
              />
            </div>
          ) : null}
          {named ? (
            <Input label="Name" value={xname} onChange={setXname} max={MAX_EXTRA_NAME} placeholder="Football" />
          ) : null}
          {toWork ? (
            <div className="chips tap workchip">
              <button
                type="button"
                className={`chip${work ? ' on' : ''}`}
                aria-pressed={work}
                onClick={() => setWork(!work)}
              >
                {work ? <span aria-hidden="true">✓ </span> : null}
                To work
              </button>
            </div>
          ) : null}
          {routes.length ? (
            <div className="chips tap routechips" role="group" aria-label="Saved routes">
              {routes.map((r) => (
                <button
                  key={r.n}
                  type="button"
                  className={`chip${route.trim().toLowerCase() === r.n.toLowerCase() ? ' on' : ''}`}
                  aria-pressed={route.trim().toLowerCase() === r.n.toLowerCase()}
                  onClick={() => {
                    setRoute(r.n);
                    setKm(String(distIn(r.km)));
                  }}
                >
                  {`${r.n} · ${fmtDist(r.km)}`}
                </button>
              ))}
            </div>
          ) : null}
          <div className="grid2">
            <Input type="number" label="Minutes (optional)" value={mins} onChange={setMins} mode="numeric" step="1" />
            {s.act === 'class' || s.act === 'other' ? null : (
              <Input
                type="number"
                label={`Distance in ${metres(s.act) ? 'metres' : distWord()} (optional)`}
                value={km}
                onChange={setKm}
                step={metres(s.act) ? '50' : '0.1'}
              />
            )}
          </div>
          {onRoute ? (
            <Input label="Route name (optional)" value={route} onChange={setRoute} max={MAX_ROUTE_NAME} />
          ) : null}
          <TimeField label="When did you go?" value={at} onChange={setAt} optional />
          {!at && placed?.s ? <small>Planned for {placed.s}. Leave it blank to keep it there.</small> : null}
          <small>Saving ticks it off. Your {many} can stay in Strava: this is only for the plan's next steps.</small>
          {l ? (
            <button
              type="button"
              className="btn text bad self-start"
              onClick={() => {
                closeSheet();
                A.untickCardio(d, id);
              }}
            >
              Not done after all
            </button>
          ) : null}
        </>
      )}
      {/* Yoga batch C (item 17): the optional last step, today, once a size is chosen; none after a yoga or pilates
          class, or while the run/walk timer runs, or before "Log something else" says what it was. */}
      {!locked && d === today() && !timing && stretchSize() && (!extra || xact) && stepAfter !== 'none' ? (
        <>
          <h2 className="sect">Last step</h2>
          <StretchStep after={stepAfter} />
        </>
      ) : null}
    </SheetPage>
  );
}

/** A session's name in the middle of a line ("long run", "HIIT class"). */
const mid = (s: Parameters<typeof sessionName>[0]): string =>
  sessionName(s).replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
/** Why a day can't take a moved session, or the rule it breaks there (said, never refused). */
function moveWhy(m: MoveDay): string | undefined {
  if (m.taken) return `${sessionName(m.taken)} planned`;
  if (m.note === 'day-before' && m.next) return `Day before ${mid(m.next)}`;
  if (m.note === 'day-after' && m.next) return `Day after ${mid(m.next)}`;
  if (m.note === 'before-legs') return 'Day before legs';
  if (m.note === 'after-legs') return 'Day after legs';
  if (m.note === 'legs-same-day') return 'Legs that day';
  return undefined;
}
/**
 * O5 (30 Dec), "Move… just this week" on a set session's or class's sheet (from Today, the Exercise tab and Plan week):
 * a day from today to Sunday; one with a session is shown with it and can't be picked (never two in a day); one next
 * to a hard session or legs says so and can still be picked (the timetable decides). Once moved, "Back to Friday".
 */
export function MoveThisWeek({ d, id }: { d: string; id: string }): ReactNode {
  const [open, setOpen] = useState(false),
    o = moveOffer(d, id);
  // Every day offered taken: nothing to pick, so no Move… (Back to … may still be there).
  const free = !!o?.days.some((x) => !x.taken);
  if (!o || (!free && !o.back)) return null;
  const t = today();
  return (
    <>
      <div className="list">
        {free ? (
          <RowBtn title="Move… just this week" chevron opener={`mv-${d}-${id}`} onClick={() => setOpen(true)} />
        ) : null}
        {o.back ? <RowBtn title={`Back to ${dayFull(o.usual)}`} onClick={() => A.moveCardioWeek(d, id, null)} /> : null}
      </div>
      <Step open={open} title="Just this week, to" onBack={() => setOpen(false)}>
        <div className="list">
          {o.days.map((m) => (
            <RowBtn
              key={m.date}
              title={m.date === t ? `Today, ${fmtD(m.date)}` : fmtD(m.date)}
              meta={moveWhy(m)}
              disabled={!!m.taken}
              onClick={() => {
                if (!m.taken) A.moveCardioWeek(d, id, m.date);
              }}
            />
          ))}
        </div>
      </Step>
    </>
  );
}

/** Sound for the beeps, made on the tap that starts the timer: phones only play sound started by a tap (review #3). */
function soundOn(): AudioContext | null {
  try {
    const W = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
    if (!W) return null;
    const ctx = new W();
    void ctx.resume().catch(() => undefined);
    return ctx;
  } catch {
    return null;
  }
}
/** A short tone at each change (Q2: only when "Beeps at each change" is on). Phones without Web Audio stay quiet. */
function beep(ctx: AudioContext): void {
  try {
    const o = ctx.createOscillator(),
      g = ctx.createGain();
    o.frequency.value = 880;
    g.gain.value = 0.2;
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.25);
  } catch {
    // no sound: the screen still says what to do
  }
}
const mmss = (sec: number): string => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

/**
 * The run/walk timer (running batch 2, Q2): what to do now in big words, the time left in this part, what's next,
 * and "Halfway" at half time. The screen stays on; beeps only when switched on. Closing the sheet stops it.
 */
function RunWalkTimer({
  ps,
  ctx,
  stop,
  done,
}: {
  /** The session's parts: the ladder's stage, or a long run with walk breaks (F2). */
  ps: readonly Part[];
  /** Sound for the beeps, or null when they're off. */
  ctx: AudioContext | null;
  stop: () => void;
  done: () => void;
}): ReactNode {
  const [start, setStart] = useState(() => Date.now()),
    [paused, setPaused] = useState<number | null>(null),
    [now, setNow] = useState(() => Date.now()),
    last = useRef(0);
  useEffect(() => holdScreen(), []);
  useEffect(() => () => void ctx?.close().catch(() => undefined), [ctx]);
  useEffect(() => {
    if (paused != null) return;
    const h = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(h);
  }, [paused]);
  const el = Math.floor(((paused ?? now) - start) / 1000),
    w = whereIn(ps, el),
    next = ps[w.at + 1];
  useEffect(() => {
    if (w.at !== last.current) {
      last.current = w.at;
      if (ctx) beep(ctx);
    }
  }, [w.at, ctx]);
  if (w.done)
    return (
      <div className="btns col rwtimer">
        <p className="rwnow">Done</p>
        <button type="button" className="btn wide" onClick={done}>
          Tick it off
        </button>
        <button type="button" className="btn text self-start" onClick={stop}>
          Back
        </button>
      </div>
    );
  const word = w.part?.k === 'run' ? 'Run' : 'Walk';
  return (
    <div className="btns col rwtimer">
      {/* Read out when the part changes, and at halfway; never the seconds (review #4). */}
      <p className="rwnow" aria-live="polite">
        {word}
        {w.half ? <span className="sr">, halfway</span> : null}
      </p>
      <p className="rwleft">
        {mmss(w.left)}
        <span className="sr"> left</span>
      </p>
      <small>
        {[next ? `Then ${next.k} ${next.m} min` : 'Then you’re done', w.half ? 'Halfway' : '']
          .filter(Boolean)
          .join(' · ')}
      </small>
      <button
        type="button"
        className="btn tonal wide"
        onClick={() => {
          if (paused == null) setPaused(Date.now());
          else {
            setStart(start + (Date.now() - paused));
            setNow(Date.now());
            setPaused(null);
          }
        }}
      >
        {paused == null ? 'Pause' : 'Carry on'}
      </button>
      <button type="button" className="btn text self-start" onClick={stop}>
        Stop the timer
      </button>
    </div>
  );
}

/** A fixed session: its day, the sport (or a class), what kind, and how long or how far. Your own week (running
 *  batch 1) has its own sheet. */
export function CardioFixedSheet({ id }: { id: string | null }): ReactNode {
  const own = !!exercisePlan().plan?.cardio?.own,
    // C8: a walk or an Other ("e" ids; "e" alone adds one), in either kind of week.
    extra = !!id && /^e\d*$/.test(id);
  return own || extra ? (
    <OwnSessionSheet id={id === 'e' ? null : id} onlyExtras={!own} />
  ) : (
    <FixedSessionSheet id={id} />
  );
}

type Measure = 'time' | 'dist' | 'tick';
type How = 'easy' | 'long' | 'tempo';
const ANY = -1;
const HOWS: { v: How; l: string }[] = [
  { v: 'easy', l: 'Easy' },
  { v: 'long', l: 'Long' },
  { v: 'tempo', l: 'Hard effort' },
];
/** Swims and rows by the metre; runs and rides in km (or miles). */
const metres = (a: Activity | null): boolean => a === 'swim' || a === 'row';
/** A distance kept in km as its box shows it: metres for a swim or a row, else in the units set. */
export const distBox = (a: Activity | null, km: number | null | undefined): string =>
  km == null ? '' : metres(a) ? String(Math.round(km * 1000)) : String(distIn(km));
/** What is typed in a distance box, in km: metres for a swim or a row, else the units set; null for blank or not a
 *  number. */
export function kmOfBox(a: Activity | null, text: string): number | null {
  const n = optNum(text);
  if (n == null) return null;
  return metres(a) ? n / 1000 : kmFrom(unitsNow().d, n);
}
/** What the session editor hands back: the session to store (its id, if any, kept), a walk or an Other (C8), or
 *  what's missing. */
export type SessionPick = () =>
  | { ok: true; s: Omit<CardioSession, 'id'> & { id?: string }; ans?: RunAnswer; rf?: RunFor }
  | { ok: true; x: Omit<CardioExtra, 'id'> & { id?: string } }
  | { ok: false; problem: string };
/** C8: "Hard" as an Other's choice says what it means. */
const OTHER_HOWS: { v: CardioExtra['type']; l: string; meta?: string }[] = [
  { v: 'easy', l: 'Easy', meta: 'Suggested' },
  { v: 'tempo', l: 'Hard (a match, a hard class)' },
];
/** The set-up's lighter sheet (onboarding redesign, 20 Dec; Fable's review section 5): short activity names. */
const LIGHT_ACTS: { v: Activity; l: string }[] = [
  { v: 'run', l: 'Run' },
  { v: 'cycle', l: 'Cycle' },
  { v: 'swim', l: 'Swim' },
  { v: 'row', l: 'Row' },
  { v: 'class', l: 'A class' },
];
const LIGHT_HOWS: { v: How; l: string }[] = [
  { v: 'easy', l: 'Easy' },
  { v: 'long', l: 'Long' },
  { v: 'tempo', l: 'Hard' },
];
/** Set-up's activities (batch D, Tom's review item 11): the cardio picked on the Cardio page first, under "Your
 *  cardio", then the rest under "Others" (nothing picked for the person). Walk isn't offered, as on "Cardio you like"
 *  (a walking group is Something else), unless it is the walk being changed. */
function lightActs(
  mine: readonly Activity[],
  extras: boolean,
  walk: boolean,
): { v: Activity; l: string; head?: string }[] {
  const all = [
      ...LIGHT_ACTS,
      ...(extras
        ? [...(walk ? [{ v: 'walk' as Activity, l: 'Walk' }] : []), { v: 'other' as Activity, l: 'Something else' }]
        : []),
    ],
    first = all.filter((a) => mine.includes(a.v)),
    rest = all.filter((a) => !mine.includes(a.v));
  if (!first.length) return all;
  return [
    ...first.map((a, i) => (i ? a : { ...a, head: 'Your cardio' })),
    ...rest.map((a, i) => (i ? a : { ...a, head: 'Others' })),
  ];
}
/**
 * A session in your own week (running batch 1, owner 18 Dec): what it is, which day or any day, how it's measured
 * (time, distance, or just a tick), how much, how it's done, and "Keep the same" or "Build". Nothing is picked for a
 * new one; saving names what's missing. Shared by the cardio plan's sheet and set-up.
 *
 * `light` (set-up only, onboarding redesign 20 Dec; Fable's review section 5): what it is (the cardio picked first,
 * batch D), the day (letters, no Any day) and how hard, each choice saying what it does to the week (batch D); "Track
 * by" and "Each week" under More, which left closed is a tick, kept the same each week.
 */
export function SessionEditor({
  start,
  startExtra,
  extras,
  onlyExtras,
  fixedOnly,
  taken,
  pick,
  run,
  light = false,
  mine = [],
  afterHard = true,
  askTime = false,
  day: startDay,
  act: startAct,
}: {
  start?: CardioSession;
  /** C8: a walk or an Other to change. */
  startExtra?: CardioExtra;
  /** C8: Walk and Other in the list (a new session, or one of them). */
  extras?: boolean;
  /** C8: only Walk and Other (a suggested week's fixed sessions have their own sheet). */
  onlyExtras?: boolean;
  /** C10: a fixed session in set-up's Suggest a week: on a set day, nothing to keep or build, and the running question
   *  asked above it (so a run is as typed, never a run/walk session). */
  fixedOnly?: boolean;
  /** Days that already have a set-day session. */
  taken: ReadonlySet<number>;
  pick: { current: SessionPick };
  /** Running batch 2: the answer to the starting question, if given before, and whether the plan is on the ladder. */
  run?: { ans?: RunAnswer; onLadder: boolean; noRun?: boolean };
  /** The set-up's lighter sheet. */
  light?: boolean;
  /** Light: the cardio picked on set-up's Cardio page, offered first. */
  mine?: readonly Activity[];
  /** Light: the cardio plan's "no hard session the day before legs" (and the day after), for How hard's lines. */
  afterHard?: boolean;
  /** Set-up's session sheet (owner, 26 Dec): "Time (optional)", the time of day it is at. */
  askTime?: boolean;
  /** A new session's day, when it was added from a day (set-up's week). */
  day?: number;
  /** A new session's activity, picked to start with ("Add your match or training days": Something else). */
  act?: Activity;
}): ReactNode {
  const cur = start,
    [ans, setAns] = useState<RunAnswer | null>(run?.ans ?? null),
    [rf, setRf] = useState<RunFor | null>(null),
    [act, setAct] = useState<Activity | null>(cur?.act ?? startExtra?.act ?? startAct ?? null),
    // C8: a walk's or an Other's days (several, or every day), name, Easy or Hard, and minutes.
    [xdays, setXdays] = useState<number[]>(startExtra?.days ?? []),
    [xname, setXname] = useState(startExtra?.name ?? ''),
    [xhow, setXhow] = useState<CardioExtra['type'] | null>(startExtra ? startExtra.type : null),
    [xmins, setXmins] = useState(startExtra?.mins ?? 0),
    // A class and its minutes start unset (fine comb 31 Dec, L4): Save asks for them.
    [cls, setCls] = useState<ClassKind | null>(cur?.cls ?? null),
    [day, setDay] = useState<number | null>(cur ? (cur.any ? ANY : cur.day) : (startDay ?? null)),
    // Light: More opens by itself for a session that has an amount or builds (closed, it would lose them).
    [more, setMore] = useState(!!cur && (cur.km != null || cur.mins != null || !cur.keep)),
    [measure, setMeasure] = useState<Measure | null>(cur ? (cur.km ? 'dist' : cur.mins ? 'time' : 'tick') : null),
    seed = cur?.km != null ? String(metres(cur.act) ? Math.round(cur.km * 1000) : distIn(cur.km)) : '',
    [amount, setAmount] = useState(cur?.km != null ? seed : cur?.mins != null ? String(cur.mins) : ''),
    [how, setHow] = useState<How | null>(
      cur ? (cur.type === 'long' ? 'long' : cur.type === 'easy' || cur.type === 'recovery' ? 'easy' : 'tempo') : null,
    ),
    [keep, setKeep] = useState<boolean | null>(cur ? !!cur.keep : null),
    [time, setTime] = useState(cur?.at ?? startExtra?.at ?? '');
  // The time of day: as set here when asked, else as it was.
  const atNow = askTime ? time : (cur?.at ?? startExtra?.at ?? ''),
    atPart = atNow ? { at: atNow } : {};
  const cls_ = act === 'class',
    unit = metres(act) ? 'metres' : distWord(),
    // Running batch 2: the starting question the first time running is added (Q4), and run/walk sessions while on the
    // ladder: the stage says what to do, so there's nothing to measure or build.
    askRun = act === 'run' && !run?.ans && !fixedOnly,
    answered = askRun && ans != null && stageFor(ans) != null,
    // A run already in the week stays as it is unless it's a run/walk one (review #2); a new run joins the ladder.
    ladder = !fixedOnly && act === 'run' && (answered || (cur ? !!cur.rw : !!run?.onLadder));
  const extraOn = isExtraAct(act),
    actItems = [
      // C8: a fixed session stays one; a walk or an Other stays one of those.
      ...(light && !startExtra && !onlyExtras
        ? lightActs(mine, !!extras && !cur, false).filter((a) => !(run?.noRun && a.v === 'run'))
        : []),
      ...(startExtra || onlyExtras || light
        ? []
        : [
            ...SPORTS.filter((a) => !(run?.noRun && a === 'run')).map((a) => ({
              v: a as Activity,
              l: ACT_WORDS[a].n,
            })),
            { v: 'class' as Activity, l: 'A class' },
          ]),
      ...(extras && !cur && !(light && !startExtra && !onlyExtras)
        ? [
            // Set-up's sheet offers no Walk (batch D), but a walk being changed keeps its own choice.
            ...(light && startExtra?.act !== 'walk' ? [] : [{ v: 'walk' as Activity, l: 'Walk' }]),
            { v: 'other' as Activity, l: light ? 'Something else' : 'Other' },
          ]
        : []),
    ],
    // Light, More left closed: a tick when it's done, kept the same each week.
    measureNow: Measure | null = light && !more ? 'tick' : light ? (measure ?? 'tick') : measure,
    keepNow: boolean | null = light && !more ? true : light ? (keep ?? true) : keep;
  pick.current = () => {
    if (isExtraAct(act)) {
      const missing = [
        !xdays.length ? 'the days' : '',
        act === 'other' && !xhow ? (light ? 'how hard' : 'how it’s done') : '',
      ].filter(Boolean);
      if (missing.length) return { ok: false, problem: `Choose ${missing.join(', ')}.` };
      const name = xname.trim().slice(0, MAX_EXTRA_NAME);
      return {
        ok: true,
        x: {
          ...(startExtra ? { id: startExtra.id } : {}),
          act,
          ...(act === 'other' && name ? { name } : {}),
          type: act === 'other' && xhow === 'tempo' ? 'tempo' : 'easy',
          days: [...xdays].sort(),
          ...(xmins > 0 ? { mins: xmins } : {}),
          ...atPart,
        },
      };
    }
    if (askRun && !ans) return { ok: false, problem: 'Choose how long you can run without stopping.' };
    if (askRun && ans === '30' && !rf) return { ok: false, problem: 'Choose how long you’ve been running regularly.' };
    if (ladder) {
      if (day == null) return { ok: false, problem: 'Choose the day.' };
      const usual = day === ANY ? (cur?.any ? cur.day : (WEEK.find((d) => !taken.has(d)) ?? 6)) : day;
      if (day !== ANY && taken.has(usual))
        return { ok: false, problem: `${dayFull(usual)} already has a session. Choose Any day, or another day.` };
      return {
        ok: true,
        s: {
          ...(cur ? { id: cur.id } : {}),
          day: usual,
          act: 'run',
          type: 'easy',
          rw: true,
          ...(day === ANY ? { any: true as const } : {}),
          ...atPart,
        },
        ...(ans && askRun ? { ans } : {}),
        ...(rf && askRun && ans === '30' ? { rf } : {}),
      };
    }
    const missing = [
      !act ? 'what it is' : '',
      cls_ && !cls ? 'the class' : '',
      day == null ? 'the day' : '',
      cls_ && !amount.trim() ? 'the minutes' : '',
      !cls_ && !measureNow ? 'how it’s measured' : '',
      !cls_ && measureNow && measureNow !== 'tick' && !amount.trim()
        ? measureNow === 'dist'
          ? 'the distance'
          : 'the minutes'
        : '',
      !cls_ && !how ? (light ? 'how hard' : 'how it’s done') : '',
      keepNow == null && !fixedOnly ? 'keep the same or build' : '',
    ].filter(Boolean);
    if (missing.length) return { ok: false, problem: `Choose ${missing.join(', ')}.` };
    const n = optNum(amount),
      m = cls_ || measureNow === 'time' ? n : null,
      k =
        !cls_ && measureNow === 'dist'
          ? amount === seed && cur?.km != null
            ? cur.km
            : metres(act)
              ? n != null
                ? n / 1000
                : null
              : kmFrom(unitsNow().d, n)
          : null;
    if ((m != null && (m < 5 || m > 300)) || (!cls_ && measureNow === 'dist' && (k == null || k < 0.1 || k > 100)))
      return {
        ok: false,
        problem: !cls_ && measureNow === 'dist' ? `Enter a distance in ${unit}.` : 'Enter minutes from 5 to 300.',
      };
    const usual = day === ANY ? (cur?.any ? cur.day : (WEEK.find((d) => !taken.has(d)) ?? 6)) : (day as number);
    if (day !== ANY && taken.has(usual))
      return { ok: false, problem: `${dayFull(usual)} already has a session. Choose Any day, or another day.` };
    return {
      ok: true,
      s: {
        ...(cur ? { id: cur.id } : {}),
        day: usual,
        act: act as Activity,
        type: cls_ ? 'easy' : (how as How),
        ...(cls_ && cls ? { cls } : {}),
        ...(m != null ? { mins: m } : {}),
        ...(k != null ? { km: Math.round(k * 1000) / 1000 } : {}),
        ...(day === ANY ? { any: true as const } : {}),
        ...(keepNow ? { keep: true as const } : {}),
        ...atPart,
      },
      ...(ans && askRun ? { ans } : {}),
      ...(rf && askRun && ans === '30' ? { rf } : {}),
    };
  };
  return (
    <>
      <div className="f">
        <span aria-hidden="true">Activity</span>
        <RadioGrid
          label="Activity"
          items={actItems}
          value={act}
          onPick={(a) => {
            // Metres and km don't carry over.
            if (metres(a) !== metres(act) && measure === 'dist') setAmount('');
            setAct(a);
          }}
          wrap
          className="chips tap"
        />
      </div>
      {extraOn ? (
        <ExtraFields
          act={act as ExtraAct}
          days={xdays}
          setDays={setXdays}
          name={xname}
          setName={setXname}
          how={xhow}
          setHow={setXhow}
          mins={xmins}
          setMins={setXmins}
          light={light}
        />
      ) : null}
      {cls_ ? (
        <div className="f">
          <span aria-hidden="true">Class</span>
          {/* 44 px to tap, as Activity above. */}
          <RadioGrid label="Class" items={CLASSES} value={cls} onPick={setCls} wrap className="chips tap" />
        </div>
      ) : null}
      {askRun ? <RunQuestion ans={ans} setAns={setAns} rf={rf} setRf={setRf} /> : null}
      {ladder ? (
        <small className="fhint">
          A run/walk session: your stage says what to do, and you move on when you choose.
        </small>
      ) : null}
      {extraOn ? null : (
        <div className="f">
          <span aria-hidden="true">Day</span>
          <DayChip
            label="Day"
            off={taken}
            {...(fixedOnly || light ? {} : { extra: { v: ANY, l: 'Any day' } })}
            value={day}
            onPick={setDay}
          />
        </div>
      )}
      {askTime ? <TimeField label="Time (optional)" value={time} onChange={setTime} optional /> : null}
      {cls_ ? (
        <Input type="number" label="Minutes" value={amount} onChange={setAmount} mode="numeric" step="1" />
      ) : null}
      {light && !ladder && !extraOn && !cls_ ? (
        <>
          <div className="f">
            <span aria-hidden="true">How hard</span>
            {/* Each choice says what it does to the week, from the rules (batch D, Tom's review item 11). */}
            <ChoiceRows label="How hard" className="group">
              {LIGHT_HOWS.map((x) => (
                <RowBtn
                  key={x.v}
                  title={x.l}
                  meta={howLine(x.v, act, afterHard)}
                  checked={how === x.v}
                  onClick={() => setHow(x.v)}
                />
              ))}
            </ChoiceRows>
          </div>
          <button
            type="button"
            className="btn text sm self-start more"
            aria-expanded={more}
            onClick={() => setMore(!more)}
          >
            More
          </button>
          {more ? (
            <>
              <div className="f">
                <span aria-hidden="true">Track by</span>
                <RadioGrid
                  label="Track by"
                  items={[
                    { v: 'time' as Measure, l: 'Time' },
                    { v: 'dist' as Measure, l: 'Distance' },
                    { v: 'tick' as Measure, l: 'Just a tick' },
                  ]}
                  value={measureNow}
                  onPick={(v) => {
                    if (v !== measureNow) setAmount('');
                    setMeasure(v);
                  }}
                />
              </div>
              {measureNow === 'time' ? (
                <Input type="number" label="Minutes" value={amount} onChange={setAmount} mode="numeric" step="5" />
              ) : measureNow === 'dist' ? (
                <Input
                  type="number"
                  label={`Distance in ${unit}`}
                  value={amount}
                  onChange={setAmount}
                  step={metres(act) ? '50' : '0.5'}
                />
              ) : null}
              <div className="f">
                <span aria-hidden="true">Each week</span>
                <RadioGrid
                  label="Each week"
                  items={[
                    { v: 'keep', l: 'Keep the same' },
                    { v: 'build', l: 'Build' },
                  ]}
                  value={keepNow ? 'keep' : 'build'}
                  onPick={(v) => setKeep(v === 'keep')}
                />
                <small className="fhint">Build adds a little each week.</small>
              </div>
            </>
          ) : null}
        </>
      ) : null}
      {light || ladder || extraOn || cls_ ? null : (
        <>
          <div className="f">
            <span aria-hidden="true">How it’s measured</span>
            <RadioGrid
              label="How it’s measured"
              items={[
                { v: 'time' as Measure, l: 'Time' },
                { v: 'dist' as Measure, l: 'Distance' },
                { v: 'tick' as Measure, l: 'Just a tick' },
              ]}
              value={measure}
              onPick={(v) => {
                if (v !== measure) setAmount('');
                setMeasure(v);
              }}
            />
          </div>
          {measure === 'time' ? (
            <Input type="number" label="Minutes" value={amount} onChange={setAmount} mode="numeric" step="5" />
          ) : measure === 'dist' ? (
            <Input
              type="number"
              label={`Distance in ${unit}`}
              value={amount}
              onChange={setAmount}
              step={metres(act) ? '50' : '0.5'}
            />
          ) : null}
          <div className="f">
            <span aria-hidden="true">How it’s done</span>
            <RadioGrid label="How it’s done" items={HOWS} value={how} onPick={setHow} />
          </div>
        </>
      )}
      {extraOn || fixedOnly || light ? null : (
        <div className="f" hidden={ladder}>
          <span aria-hidden="true">Each week</span>
          <RadioGrid
            label="Each week"
            items={[
              { v: 'keep', l: 'Keep the same' },
              { v: 'build', l: 'Build' },
            ]}
            value={keep == null ? null : keep ? 'keep' : 'build'}
            onPick={(v) => setKeep(v === 'keep')}
          />
        </div>
      )}
    </>
  );
}
/**
 * The running question (running batch 2, R9), asked once when running is added, with its one follow-up for "30
 * minutes or more" (C9, owner 19 Dec: "Running regularly for"), as choices in the session editor. Set-up asks it on a
 * page of its own (onboarding redesign, 20 Dec) with the same words. Nothing picked until picked.
 */
export function RunQuestion(p: {
  ans: RunAnswer | null;
  setAns: (a: RunAnswer) => void;
  rf: RunFor | null;
  setRf: (v: RunFor) => void;
}): ReactNode {
  return (
    <>
      <div className="f">
        <span aria-hidden="true">{RUN_QUESTION}</span>
        <ChoiceRows label={RUN_QUESTION}>
          {RUN_ANSWERS.map((x) => (
            <RowBtn key={x.v} title={x.l} meta={runMeta(x.v)} checked={p.ans === x.v} onClick={() => p.setAns(x.v)} />
          ))}
        </ChoiceRows>
      </div>
      {p.ans === '30' ? (
        <div className="f">
          <span aria-hidden="true">{RUN_FOR_QUESTION}</span>
          <ChoiceRows label={RUN_FOR_QUESTION}>
            {RUN_FOR.map((x) => (
              <RowBtn key={x.v} title={x.l} checked={p.rf === x.v} onClick={() => p.setRf(x.v)} />
            ))}
          </ChoiceRows>
        </div>
      ) : null}
    </>
  );
}
/**
 * C8 (the approved mockup, screen 7): a walk's or an Other's days as seven chips and "Every day" (several at once, any
 * day already holding a session), an Other's name and Easy (suggested) or Hard, and its time, optional.
 */
function ExtraFields(p: {
  act: ExtraAct;
  days: number[];
  setDays: (d: number[]) => void;
  name: string;
  setName: (v: string) => void;
  how: CardioExtra['type'] | null;
  setHow: (v: CardioExtra['type']) => void;
  mins: number;
  setMins: (m: number) => void;
  /** Set-up's lighter sheet: Easy or Hard as chips. */
  light?: boolean;
}): ReactNode {
  const all = p.days.length === 7;
  return (
    <>
      {p.act === 'other' ? (
        <Input label="Name" value={p.name} onChange={p.setName} max={MAX_EXTRA_NAME} placeholder="Football" />
      ) : null}
      <div className="f">
        <span className="flab" id="xs-days">
          Days
        </span>
        <DayChips
          label="Days"
          labelledBy="xs-days"
          value={p.days}
          onTap={(d, on) => p.setDays(on ? p.days.filter((x) => x !== d) : [...p.days, d])}
          extra={{ l: 'Every day', on: all, onTap: () => p.setDays(all ? [] : [...WEEK]) }}
        />
      </div>
      {p.act === 'other' && p.light ? (
        <div className="f">
          <span aria-hidden="true">How hard</span>
          <RadioGrid
            label="How hard"
            items={[
              { v: 'easy' as const, l: 'Easy' },
              { v: 'tempo' as const, l: 'Hard' },
            ]}
            value={p.how}
            onPick={p.setHow}
            className="chips tap"
            wrap
          />
        </div>
      ) : p.act === 'other' ? (
        <div className="f">
          <span aria-hidden="true">How it’s done</span>
          <ChoiceRows label="How it’s done">
            {OTHER_HOWS.map((x) => (
              <RowBtn
                key={x.v}
                title={x.l}
                {...(x.meta ? { meta: x.meta } : {})}
                checked={p.how === x.v}
                onClick={() => p.setHow(x.v)}
              />
            ))}
          </ChoiceRows>
        </div>
      ) : null}
      <DurationField label="Time (optional)" mins={p.mins} maxH={6} optional onChange={p.setMins} />
    </>
  );
}
/** A session in your own week, on the cardio plan: the editor, saved into the plan from today with Undo. */
function OwnSessionSheet({ id, onlyExtras = false }: { id: string | null; onlyExtras?: boolean }): ReactNode {
  const p = exercisePlan().plan?.cardio,
    cur = id ? p?.fixed.find((x) => x.id === id) : undefined,
    curX = id ? p?.extra?.find((x) => x.id === id) : undefined,
    taken = new Set((p?.fixed ?? []).filter((x) => x.id !== id && !x.any).map((x) => x.day)),
    pick = useRef<SessionPick>(() => ({ ok: false, problem: '' }));
  if (!p) return <SheetPage title="Session">Start a cardio plan first.</SheetPage>;
  const save = (): void => {
    const got = pick.current();
    if (!got.ok) {
      fail(got.problem);
      return;
    }
    if ('x' in got) {
      const x = setExtra(p, got.x);
      if (!x.ok) {
        fail(x.reason === 'too-many' ? 'Up to ten walks and others.' : 'Check the session.');
        return;
      }
      A.saveCardioPlan(x.plan, curX ? 'Session saved' : 'Session added');
      return;
    }
    const r = setFixed(withRunAnswer(p, got.ans, today(), got.rf), got.s);
    if (!r.ok) {
      fail(r.reason === 'too-many' ? 'Up to seven sessions a week.' : 'Check the session.');
      return;
    }
    A.saveCardioPlan(r.plan, cur ? 'Session saved' : 'Session added');
  };
  return (
    <SheetPage title={cur ? ownTitle(cur) : curX ? extraTitle(curX) : 'Add a session'} save={{ l: 'Save', on: save }}>
      <SessionEditor
        start={cur}
        {...(curX ? { startExtra: curX } : {})}
        extras
        onlyExtras={onlyExtras}
        taken={taken}
        pick={pick}
        run={{ ...(p.runAns ? { ans: p.runAns } : {}), onLadder: !!p.rw, noRun: !!p.goal }}
      />
      {curX ? (
        <button
          type="button"
          className="btn text bad self-start"
          onClick={() => {
            const next = removeExtra(p, curX.id);
            if (next) A.saveCardioPlan(next, 'Session removed', true);
            else closeSheet();
          }}
        >
          Remove this session
        </button>
      ) : null}
      {cur ? (
        <button
          type="button"
          className="btn text bad self-start"
          onClick={() => {
            const next = removeFixed(p, cur.id);
            if (next) A.saveCardioPlan({ ...next, perWeek: Math.max(1, next.fixed.length) }, 'Session removed', true);
            else closeSheet();
          }}
        >
          Remove this session
        </button>
      ) : null}
    </SheetPage>
  );
}

function FixedSessionSheet({ id }: { id: string | null }): ReactNode {
  const p = exercisePlan().plan?.cardio,
    cur = id ? p?.fixed.find((x) => x.id === id) : undefined,
    taken = new Set((p?.fixed ?? []).filter((x) => x.id !== id).map((x) => x.day)),
    // A new set session's day, activity and kind start unset (fine comb 31 Dec): Save asks for them.
    [day, setDay] = useState<number | null>(cur?.day ?? null),
    [act, setAct] = useState<Activity | null>(cur?.act ?? null),
    [type, setType] = useState<SessionType | null>(cur?.type ?? null),
    // A class and its minutes start unset (fine comb 31 Dec, L4): Save asks for them.
    [cls, setCls] = useState<ClassKind | null>(cur?.cls ?? null),
    [mins, setMins] = useState(cur?.mins != null ? String(cur.mins) : ''),
    // Third review of batch G (S2): a swim or a row in metres, as the log sheet has it.
    seedKm = distBox(cur?.act ?? null, cur?.km),
    [km, setKm] = useState(seedKm);
  if (!p) return <SheetPage title="Set session">Start a cardio plan first.</SheetPage>;
  const save = (): void => {
    const missing = [
      day == null ? 'the day' : '',
      !act ? 'what it is' : '',
      ...(act === 'class'
        ? [!cls ? 'the class' : '', !mins.trim() ? 'the minutes' : '']
        : act
          ? [!type ? 'the kind of session' : '']
          : []),
    ].filter(Boolean);
    if (missing.length || day == null || !act) {
      fail(`Choose ${missing.join(', ')}.`);
      return;
    }
    const m = optNum(mins),
      k = act === 'class' ? null : km === seedKm && cur?.km != null && act === cur.act ? cur.km : kmOfBox(act, km);
    if ((mins.trim() && (m == null || m < 5 || m > 600)) || (act !== 'class' && km.trim() && (k == null || k <= 0))) {
      fail('Enter minutes from 5 to 600 and a distance above 0, or leave them blank.');
      return;
    }
    const r = setFixed(p, {
      ...(cur ? { id: cur.id } : {}),
      day,
      act,
      type: act === 'class' ? 'easy' : (type ?? 'easy'),
      ...(act === 'class' && cls ? { cls } : {}),
      ...(m != null ? { mins: m } : {}),
      ...(k != null ? { km: k } : {}),
      ...(cur?.at ? { at: cur.at } : {}),
    });
    if (!r.ok) {
      fail(
        r.reason === 'day-taken'
          ? `${dayFull(day)} already has a set session.`
          : r.reason === 'too-many'
            ? 'Up to one set session a day.'
            : 'Check the session.',
      );
      return;
    }
    A.saveCardioPlan(r.plan, cur ? 'Set session saved' : 'Set session added');
  };
  return (
    <SheetPage title={cur ? sessionTitle(cur) : 'Add a set session'} save={{ l: 'Save', on: save }}>
      <div className="f">
        <span aria-hidden="true">Day</span>
        <RadioGrid
          label="Day"
          items={WEEK.map((d) => ({ v: d, l: DN[d] ?? '', aria: dayFull(d), off: taken.has(d) }))}
          value={day}
          onPick={setDay}
          cols={7}
        />
      </div>
      <div className="f">
        <span aria-hidden="true">Activity</span>
        <RadioGrid
          label="Activity"
          items={[
            ...SPORTS.map((a) => ({ v: a as Activity, l: ACT_WORDS[a].n })),
            { v: 'class' as Activity, l: 'A class' },
            // Review of C8–C11: a suggested week's Add a session can add a walk or an Other too (their own sheet).
            ...(cur
              ? []
              : [
                  { v: 'walk' as Activity, l: 'Walk' },
                  { v: 'other' as Activity, l: 'Other' },
                ]),
          ]}
          value={act}
          onPick={(a: Activity) => {
            if (isExtraAct(a)) return openSheet({ k: 'cardioFixed', id: 'e' });
            // Metres and km don't carry over.
            if (metres(a) !== metres(act)) setKm('');
            setAct(a);
          }}
          wrap
        />
      </div>
      {act === 'class' ? (
        <div className="f">
          <span aria-hidden="true">Class</span>
          <RadioGrid label="Class" items={CLASSES} value={cls} onPick={setCls} wrap />
        </div>
      ) : (
        <div className="f">
          <span aria-hidden="true">Kind of session</span>
          <RadioGrid
            label="Kind of session"
            items={TYPES.map((x) => ({ ...x, off: x.v === 'hills' && act !== 'run' }))}
            value={type}
            onPick={setType}
            wrap
          />
        </div>
      )}
      <div className="grid2">
        <Input
          type="number"
          label={act === 'class' ? 'Minutes' : 'Minutes (optional)'}
          value={mins}
          onChange={setMins}
          mode="numeric"
          step="1"
        />
        {act === 'class' ? null : (
          <Input
            type="number"
            label={`Distance in ${metres(act) ? 'metres' : distWord()} (optional)`}
            value={km}
            onChange={setKm}
            step={metres(act) ? '50' : '0.1'}
          />
        )}
      </div>
      {cur ? (
        <button
          type="button"
          className="btn text bad self-start"
          onClick={() => {
            const next = removeFixed(p, cur.id);
            if (next) A.saveCardioPlan(next, 'Set session removed', true);
            else closeSheet();
          }}
        >
          Remove this session
        </button>
      ) : null}
    </SheetPage>
  );
}

/** The plan's activities: at least one. A class stays when the plan had one. One newly picked with no answer kept
 *  asks how long you can keep going, as set-up does (M7, review of F2), and Save needs it. */
export function CardioActsSheet(): ReactNode {
  const p = exercisePlan().plan?.cardio,
    [acts, setActs] = useState<Activity[]>(p?.acts ?? ['run']),
    [ans, setAns] = useState<Partial<Record<Sport, ActAnswer>>>({});
  if (!p) return <SheetPage title="Activities">Start a cardio plan first.</SheetPage>;
  const sports = acts.filter((a) => a !== 'class'),
    asked = actsToAsk(p, acts),
    put = (a: Sport, x: Partial<ActAnswer>): void => {
      const was = ans[a] ?? { ans: null, rf: null };
      setAns({ ...ans, [a]: { ...was, ...x, ...(x.ans && x.ans !== '30' ? { rf: null } : {}) } });
    };
  return (
    <SheetPage
      title="Activities"
      save={{
        l: 'Save',
        on: () => {
          if (!sports.length) {
            fail('Pick at least one.');
            return;
          }
          const gap = actsAnswerGap(asked, ans);
          if (gap) {
            fail(gap);
            return;
          }
          // Batch G: each activity keeps its own count; one newly picked starts at 1.
          A.saveCardioPlan(
            withActAnswers(cardioActs(p, acts), ans, today()),
            cardioActsWords(p, acts) || 'Activities saved',
          );
        },
      }}
    >
      <div className="list">
        {SPORTS.map((a) => {
          const on = acts.includes(a);
          return (
            <button
              key={a}
              type="button"
              className="row rowb"
              role="switch"
              aria-checked={on}
              onClick={() => setActs(on ? acts.filter((x) => x !== a) : [...acts, a])}
            >
              <span className="lbl">
                <span className="what">{ACT_WORDS[a].n}</span>
              </span>
              <span className={`switch${on ? ' on' : ''}`} aria-hidden="true" />
            </button>
          );
        })}
      </div>
      <small>
        {sports.length > 1
          ? 'Each one has its own sessions a week. Classes come from your set sessions.'
          : 'Classes come from your set sessions.'}
      </small>
      {asked.map((a) =>
        a === 'run' ? (
          <RunQuestion
            key={a}
            ans={(ans.run?.ans as RunAnswer | undefined) ?? null}
            setAns={(v) => put('run', { ans: v })}
            rf={ans.run?.rf ?? null}
            setRf={(v) => put('run', { rf: v })}
          />
        ) : (
          <AbilityQuestion
            key={a}
            act={a}
            ans={(ans[a]?.ans as AbilityAnswer | undefined) ?? null}
            setAns={(v) => put(a, { ans: v })}
            rf={ans[a]?.rf ?? null}
            setRf={(v) => put(a, { rf: v })}
          />
        ),
      )}
    </SheetPage>
  );
}
/** M7 (review of F2): set-up's question for a ride, a swim or a row, with its follow-up for 30 minutes or more, as
 *  choices in a sheet (the run question's form). Nothing picked until picked. */
function AbilityQuestion(p: {
  act: AbilityAct;
  ans: AbilityAnswer | null;
  setAns: (a: AbilityAnswer) => void;
  rf: RunFor | null;
  setRf: (v: RunFor) => void;
}): ReactNode {
  const meta = (v: AbilityAnswer) => abilityMeta(v);
  return (
    <>
      <div className="f">
        <span aria-hidden="true">{ABILITY_Q[p.act]}</span>
        <ChoiceRows label={ABILITY_Q[p.act]}>
          {ABILITY_WORDS.map((x) => (
            <RowBtn
              key={x.v}
              title={x.l}
              {...(meta(x.v) ? { meta: meta(x.v) } : {})}
              checked={p.ans === x.v}
              onClick={() => p.setAns(x.v)}
            />
          ))}
        </ChoiceRows>
      </div>
      {p.ans === '30' ? (
        <div className="f">
          <span aria-hidden="true">{ABILITY_FOR_Q[p.act]}</span>
          <ChoiceRows label={ABILITY_FOR_Q[p.act]}>
            {RUN_FOR.map((x) => (
              <RowBtn key={x.v} title={x.l} checked={p.rf === x.v} onClick={() => p.setRf(x.v)} />
            ))}
          </ChoiceRows>
        </div>
      ) : null}
    </>
  );
}

/** The one name for the count (Your week, 27 Dec). */
export const COUNT_NAME = 'Cardio sessions a week';
/** Cardio sessions a week (Your week, D2: one name, set sessions not counted, so 1 up to the days left): the plan keeps
 *  the total, these and the set sessions together. */
export function CardioCountSheet(): ReactNode {
  const p = exercisePlan().plan?.cardio,
    fixed = p?.fixed.length ?? 0,
    [n, setN] = useState(Math.max(1, (p?.perWeek ?? 3) - fixed)),
    // Batch G: with two or more activities, a count for each (one newly picked at 1).
    // Batch G: with two or more activities, a count for each, from the saved ones or the plan's one count shared out
    // (perOf); fewer sessions than activities stays one count for all (re-review S4).
    start = p ? perOf(p) : null,
    many = !!start,
    [per, setPer] = useState(() => start ?? {});
  if (!p) return <SheetPage title={COUNT_NAME}>Start a cardio plan first.</SheetPage>;
  if (many) {
    const all = Object.values(per).reduce((t, v) => t + (v ?? 0), 0),
      room = cardioCountMost(p);
    return (
      <SheetPage
        title={COUNT_NAME}
        save={{
          l: 'Save',
          on: () =>
            // Unchanged on a plan with one count: nothing is saved (re-review N1), so its weeks stay as they were.
            !p.per && JSON.stringify(per) === JSON.stringify(start)
              ? closeSheet()
              : A.saveCardioPlan(cardioCounts(p, per), `${COUNT_NAME}: ${all}`),
        }}
      >
        <span hidden id="cc-l">
          {COUNT_NAME}
        </span>
        <PerActRows labelledBy="cc-l" per={per} room={room} onChange={(a, k) => setPer({ ...per, [a]: k })} />
        <div className="pertot">
          <small>{`${all} a week in all`}</small>
          <small>{`Room for ${room}`}</small>
        </div>
        {fixed ? <small>{`Your ${fixed} set ${fixed === 1 ? 'session comes' : 'sessions come'} on top.`}</small> : null}
      </SheetPage>
    );
  }
  // As many days as sessions, from the days you could do cardio (review, 27 Dec; G5): never more than there are.
  const most = cardioCountMost(p),
    line = cardioCountLine(p);
  return (
    <SheetPage
      title={COUNT_NAME}
      save={{
        l: 'Save',
        on: () => A.saveCardioPlan(cardioCount(p, Math.min(n, most)), `${COUNT_NAME}: ${Math.min(n, most)}`),
      }}
    >
      <RadioGrid
        label={COUNT_NAME}
        items={Array.from({ length: most }, (_, i) => ({ v: i + 1, l: String(i + 1) }))}
        value={Math.min(n, most)}
        onPick={setN}
      />
      {line ? <small>{line}</small> : null}
      {fixed ? <small>{`Your ${fixed} set ${fixed === 1 ? 'session comes' : 'sessions come'} on top.`}</small> : null}
    </SheetPage>
  );
}

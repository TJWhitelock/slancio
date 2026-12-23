// Workout mode: the day's workout full screen, over the tabs (design review mockup 2). One exercise at a time, with
// its set table (last session's numbers to carry forward, a tick per set), the rest of the workout under it, and a
// dock at the bottom with the rest timer and the way on. The chevron minimises it to the "Workout in progress" bar.
import { useEffect, useState, type ReactNode } from 'react';
import { fmtS, num, today } from '../../../shared/model/dates.ts';
import { meta } from '../../../shared/model/defaults.ts';
import { EFFORTS, type Effort, type Exercise, type GymLog, type SetLog } from '../../../shared/model/types.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import { exDone, exFor, lastSets, setsDone, setVals, target, type Target, workoutUnderWay } from '../../lib/plan.ts';
import {
  bestBefore,
  bwWarm,
  lastLine,
  levelOf,
  newBests,
  nextTodo,
  range,
  restNext,
  setText,
} from '../../lib/train.ts';
import { kitNow } from '../../lib/exercise.ts';
import { EXERCISES } from '../../../shared/model/library.ts';
import { clockOf, clockText, elapsed } from '../../lib/clock.ts';
import { closeWorkout, openSheet, setUi, ui } from '../../lib/ui.ts';
import { holdScreen } from '../../lib/wake.ts';
import * as A from '../../lib/actions.ts';
import { Check, MoreIcon, RadioGrid, RowBtn, SaveOnLeave } from '../../components/ui.tsx';
import { ChevronDown, Play } from '../../components/icons.tsx';
import { RestTimer } from '../../components/Overlays.tsx';
import { PhysioInWorkout } from './Physio.tsx';
import { StretchStep } from '../../components/sheets/stretch.tsx';
import { afterForGym, stretchSize } from '../../lib/stretch.ts';

/** How long the workout has been going, from the start time kept on this phone. */
function WorkoutClock({ d }: { d: string }): ReactNode {
  const [, tick] = useState(0);
  const s = elapsed(d),
    // Only today's clock counts up; an older day that was never finished on this phone shows nothing.
    running = s != null && clockOf(d).e == null && d === today();
  useEffect(() => {
    if (!running) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [running]);
  if (s == null || (clockOf(d).e == null && !running)) return null;
  // Plain text with a hidden label, so screen readers read the time itself (a timer role with a label hides it).
  return (
    <span className="wclock">
      <span className="sr">Workout time: </span>
      <span className="num">{clockText(s)}</span>
    </span>
  );
}

/** Keeps the screen on while today's workout is open (see lib/wake.ts). A workout opened on a past day doesn't. */
function KeepAwake({ d }: { d: string }): null {
  const on = d === today();
  useEffect(() => (on ? holdScreen() : undefined), [on]);
  return null;
}

/** Reads the current values from the store at the moment of the tap, never from an earlier screen. */
function current(e: Exercise, i: number): { w: number | null; r: number; done: boolean } {
  const g = readDay(ui.date).gym ?? { choice: '' };
  return setVals(e, i, target(e, ui.date), g, lastSets(e.id, ui.date));
}

/** A set from last time as the "Last" column shows it: "40 × 10", "12" with no weight, "30 s" for a hold. */
const shortSet = (x: SetLog, u?: 'sec'): string => `${x.w ? `${x.w} × ` : ''}${x.r ?? 0}${u === 'sec' ? ' s' : ''}`;

function SetRow({
  e,
  i,
  g,
  tg,
  last,
  cur,
  d,
  noKg = false,
}: {
  e: Exercise;
  i: number;
  g: GymLog;
  tg: Target;
  last: ReturnType<typeof lastSets>;
  cur: boolean;
  /** The workout's day: a box saved on leaving saves to it, whatever is on screen by then. */
  d: string;
  /** Reps only (a bodyweight version from the home kit): no kg box. */
  noKg?: boolean;
}): ReactNode {
  const v = setVals(e, i, tg, g, last),
    sv = g.sets?.[e.id]?.[i],
    before = last?.sets[i],
    unit = e.u === 'sec' ? 'seconds' : 'reps',
    // Numbers not saved yet (today's aim, or last time's reps) are greyed, so they don't look typed (review E r1a #6).
    autoW = !v.done && sv?.w == null && v.w != null,
    autoR = !v.done && sv?.pr == null;
  return (
    <div className={`setr${v.done ? ' done' : cur ? ' cur' : ''}`}>
      <span className="n num" aria-hidden="true">
        {i + 1}
      </span>
      {/* Last time's set: one tap puts it into this set (while the set is still to do). */}
      {!before ? (
        <span className="prev" />
      ) : v.done ? (
        <span className="prev num">
          {/* The column headings are hidden from screen readers, so the cell says what it is. */}
          <span className="sr">Set {i + 1}, last time </span>
          {shortSet(before, e.u)}
        </span>
      ) : (
        <button
          type="button"
          className="prev num"
          aria-label={`Set ${i + 1}: use last time, ${setText(before.w, before.r ?? 0, e.u)}`}
          onClick={() => A.fillSet(e.id, i, before.w ?? null, before.r ?? 0)}
        >
          {shortSet(before, e.u)}
        </button>
      )}
      {noKg ? null : (
        <SaveOnLeave
          hideLabel
          className={`in num${autoW ? ' auto' : ''}`}
          type="number"
          value={v.w}
          onCommit={(x) => A.typeSet(e.id, i, 'w', num(x), d)}
          label={`${e.n} set ${i + 1} weight in kg`}
          placeholder="kg"
          step="0.5"
        />
      )}
      <SaveOnLeave
        hideLabel
        className={`in num${autoR ? ' auto' : ''}`}
        type="number"
        value={v.r}
        onCommit={(x) => A.typeSet(e.id, i, 'r', num(x), d)}
        label={`${e.n} set ${i + 1} ${unit}`}
        placeholder={e.u === 'sec' ? 'sec' : 'reps'}
        mode="numeric"
        step="1"
      />
      <button
        type="button"
        className={`tick sq${v.done ? ' on' : ''}`}
        onClick={() => {
          const c = current(e, i);
          A.toggleSet(e.id, i, c.r, c.w);
        }}
        aria-pressed={v.done}
        aria-label={`Set ${i + 1} done`}
      >
        <Check />
      </button>
    </div>
  );
}

/**
 * What to do with this exercise today, said once: last time's sets and today's aim in one callout. A target that has
 * gone up gets its own badge, and the best set (or a new best, once today beats it) a quiet line under it.
 */
function Advice({
  e,
  d,
  tg,
  last,
}: {
  e: Exercise;
  d: string;
  tg: Target;
  last: ReturnType<typeof lastSets>;
}): ReactNode {
  const best = bestBefore(e.id, d),
    nb = newBests(d).find((x) => x.id === e.id),
    aim = /[.!]$/.test(tg.txt) ? tg.txt : `${tg.txt}.`;
  return (
    <>
      {tg.up ? (
        <p className="m0">
          <span className="badge up">Up {tg.by} kg</span>
        </p>
      ) : null}
      <p className="callout">
        <span>
          {last ? (
            <>
              Last time <b className="num">{lastLine(last.sets, e.u)}</b> ({fmtS(last.d)}).{' '}
            </>
          ) : null}
          {aim}
        </span>
      </p>
      {nb ? (
        <p className="best" role="status">
          <span className="badge">New best</span> <b className="num">{nb.set}</b> · {nb.up} on your best from {nb.was}
        </p>
      ) : best ? (
        <p className="best">
          Best set <b className="num">{setText(best.w, best.r, e.u)}</b> · {fmtS(best.d)}
        </p>
      ) : null}
    </>
  );
}

function ExerciseView({ e, idx, n, g }: { e: Exercise; idx: number; n: number; g: GymLog }): ReactNode {
  const d = ui.date,
    tg = target(e, d),
    last = lastSets(e.id, d),
    open = Array.from({ length: e.sets }, (_, i) => i).find((i) => !setVals(e, i, tg, g, last).done),
    // Home-kit plan: a home plan from the kit (or Home workout today) knows its ladders; bodyweight is reps only.
    kit = g.home ? g.homeKit : kitNow(),
    // Change version is for a home plan from the kit; "Home workout today" changes nothing from now on.
    lv = kit && !g.home ? levelOf(e.id, kit) : null,
    warm = kit ? bwWarm(e, kit) : null,
    noKg = !!EXERCISES[e.id]?.hk && !!EXERCISES[e.id]?.bw;
  return (
    <section className="wex" aria-labelledby="wex-h">
      <div className="exh">
        <div className="exht">
          <p className="over">
            Exercise {idx + 1} of {n}
          </p>
          <h1 id="wex-h" className="wtitle" tabIndex={-1}>
            {e.n}
          </h1>
          <p className="wsub num">
            {e.sets} {e.sets === 1 ? 'set' : 'sets'} · {range(e)}
            {e.u === 'sec' ? '' : ' reps'}
            {e.side ? ' each side' : ''}
            {e.hold && e.u !== 'sec' ? ` · ${e.hold} s hold` : ''} · rest {meta(e).rest}
          </p>
          {/* Home-kit plan (mockup 7): where the version is on its ladder, and Change version. */}
          {lv ? (
            <div className="lvrow">
              <span className="lvchip num">
                Level {lv.at} of {lv.of}
              </span>
              <button
                type="button"
                className="btn text sm"
                aria-haspopup="dialog"
                onClick={() => openSheet({ k: 'version', id: e.id })}
              >
                Change version
              </button>
            </div>
          ) : null}
        </div>
        <div className="exact">
          <button
            type="button"
            className="iconbtn fill"
            aria-label={`How to do it: ${e.n}`}
            aria-haspopup="dialog"
            onClick={() => openSheet({ k: 'demo', id: e.id, name: e.n, cue: meta(e).cue })}
          >
            <Play />
          </button>
          <button
            type="button"
            className="iconbtn fill dots"
            aria-label="More for this workout"
            aria-haspopup="dialog"
            onClick={() => openSheet({ k: 'workoutMenu', id: e.id })}
          >
            <MoreIcon />
          </button>
        </div>
      </div>
      <Advice e={e} d={d} tg={tg} last={last} />
      <section className={`sets${noKg ? ' nokg' : ''}`} aria-label={`Sets of ${e.n}`}>
        <div className="seth" aria-hidden="true">
          <span>Set</span>
          <span>Last</span>
          {noKg ? null : <span>Kg</span>}
          <span>{e.u === 'sec' ? 'Sec' : 'Reps'}</span>
          <span />
        </div>
        {warm ? (
          <div className="setw">
            <span className="n" aria-hidden="true">
              W
            </span>
            <p className="m0">
              <span className="over">Warm-up</span> {warm}
            </p>
          </div>
        ) : null}
        {Array.from({ length: e.sets }, (_, i) => (
          <SetRow key={i} e={e} i={i} g={g} tg={tg} last={last} cur={i === open} d={d} noKg={noKg} />
        ))}
      </section>
      {/* Workout extras (23 Dec): the hold timer for the set to do, for seconds or a hold on each rep. Today only. */}
      {open !== undefined && d === today() && (e.u === 'sec' || e.hold) ? (
        <button
          type="button"
          className="btn tonal sm self-start"
          aria-label={`Start timer: ${e.n}, set ${open + 1}`}
          aria-haspopup="dialog"
          onClick={() => openSheet({ k: 'setHold', id: e.id, i: open })}
        >
          <Play />
          Start timer
        </button>
      ) : null}
      {open === undefined && d === today() && cfg().settings.effortTap ? <EffortTap e={e} g={g} /> : null}
    </section>
  );
}

const EFFORT: Record<Effort, string> = {
  easy: 'Easy',
  right: 'About right',
  all: 'All out',
  fail: 'Couldn’t finish',
};
/** The optional effort tap after an exercise's last set (23 Dec; switched on in Settings › Exercise). One answer; the
 *  same tap again clears it. It only ever holds a weight back, and is never counted or shared. */
function EffortTap({ e, g }: { e: Exercise; g: GymLog }): ReactNode {
  return (
    <div className="q segbox">
      <span className="ql" aria-hidden="true">
        Effort
      </span>
      <RadioGrid
        className="seg tap"
        label={`Effort: ${e.n}`}
        cols={2}
        items={EFFORTS.map((v) => ({ v, l: EFFORT[v] }))}
        value={g.eff?.[e.id] ?? null}
        onPick={(v) => A.setEffort(e.id, v)}
      />
    </div>
  );
}

/** Moves to another exercise, at the top of the screen. */
const toExercise = (i: number): void => {
  setUi({ gymStep: i });
  window.scrollTo(0, 0);
  // The screen is drawn afresh, so the button pressed is gone: the focus goes to the new exercise's name.
  requestAnimationFrame(() => document.querySelector<HTMLElement>('#wex-h')?.focus({ preventScroll: true }));
};

/** The other exercises, those after this one first: each opens with a tap. */
function UpNext({ exs, gx, g }: { exs: Exercise[]; gx: number; g: GymLog }): ReactNode {
  const order = [...exs.keys()]
    .filter((i) => i !== gx)
    .sort((a, b) => (a < gx ? a + exs.length : a) - (b < gx ? b + exs.length : b));
  if (!order.length) return null;
  const left = order.filter((i) => !exDone(exs[i] as Exercise, g)).length;
  return (
    <section className="tsec" aria-labelledby="upnext-h">
      <div className="secth">
        <h2 id="upnext-h">Up next</h2>
        <span className="cnt num">{left ? `${left} to go` : 'All done'}</span>
      </div>
      <div className="list group upnext">
        {order.map((i) => {
          const e = exs[i] as Exercise,
            done = exDone(e, g),
            sd = setsDone(e, g);
          return (
            <RowBtn
              key={e.id}
              className={done ? 'done' : undefined}
              title={e.n}
              value={done ? 'Done' : sd ? `${sd} of ${e.sets} sets` : `${e.sets} × ${range(e)}`}
              label={`${i + 1}. ${e.n}${done ? ', done' : sd ? `, ${sd} of ${e.sets} sets done` : ''}`}
              onClick={() => toExercise(i)}
            />
          );
        })}
      </div>
    </section>
  );
}

export function Workout(): ReactNode {
  const d = ui.date,
    g = workoutUnderWay(d) as GymLog,
    exs = exFor(g.choice, d),
    n = exs.length,
    gx = Math.max(0, Math.min(ui.gymStep, n - 1)),
    e = exs[gx],
    // The rest timer's "then …" and the dock's button both go to the next exercise not done yet, wherever it is.
    ti = nextTodo(exs, g, gx),
    todo = ti === undefined ? undefined : exs[ti],
    name = cfg().workouts[g.choice]?.name ?? 'Workout',
    doneN = exs.filter((x) => exDone(x, g)).length,
    left = exs.reduce((n, x) => n + x.sets - setsDone(x, g), 0);
  // Finishing with sets still to do asks first (review E r1a #1); with all done, it just finishes.
  const finish = (): void => (left > 0 ? openSheet({ k: 'finish' }) : A.toggleGymDone());
  return (
    <>
      <KeepAwake d={d} />
      <header className="wbar">
        <button type="button" className="iconbtn" aria-label="Minimise workout" onClick={closeWorkout}>
          <ChevronDown />
        </button>
        <p className="mid">
          <b>{name}</b>
          {d === today() ? <WorkoutClock d={d} /> : <span className="num">{fmtS(d)}</span>}
        </p>
        <button type="button" className="btn text sm" onClick={finish} aria-haspopup={left > 0 ? 'dialog' : undefined}>
          Finish
        </button>
      </header>
      <div className="pips" role="img" aria-label={`Exercise ${gx + 1} of ${n}, ${doneN} done`}>
        {exs.map((x, i) => (
          <i key={x.id} className={exDone(x, g) ? 'd' : i === gx ? 'c' : undefined} />
        ))}
      </div>
      {e ? <ExerciseView e={e} idx={gx} n={n} g={g} /> : <p className="m0">This workout has no exercises.</p>}
      <UpNext exs={exs} gx={gx} g={g} />
      {/* The given exercises done with gym sessions (21 Dec): after the workout, never part of it. */}
      <PhysioInWorkout d={d} />
      {/* Yoga batch C (item 17): the optional last step, after everything else; never before the session. */}
      {d === today() && stretchSize() ? (
        <section className="tsec" aria-labelledby="stw-h">
          <div className="secth">
            <h2 id="stw-h">Last step</h2>
          </div>
          <StretchStep after={afterForGym(g.choice)} />
        </section>
      ) : null}
      <div className="wdock">
        {e ? <RestTimer next={restNext(exs, g, gx)} /> : null}
        {todo && ti !== undefined ? (
          <button type="button" className="btn tonal wide" onClick={() => toExercise(ti)}>
            Next: {todo.n}
          </button>
        ) : (
          <button type="button" className="btn wide" onClick={finish} aria-haspopup={left > 0 ? 'dialog' : undefined}>
            Finish workout
          </button>
        )}
      </div>
    </>
  );
}

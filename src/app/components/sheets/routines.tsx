// Yoga batch A (owner, 19 Dec: recommended answers and mockups). A Yoga or Stretch habit's routines: the list with length
// chips (none chosen), each routine's whole list first with "Anything to leave out?", then the step player, timed or at
// your own pace. One position at a time: the figure, its plain name, one cue, "about 5 slow breaths" and a 30-second
// count, with Back, Pause and Next always there and +15 s. "How to do it" for every position (owner, 09:34), as the
// lifts have. Finishing ticks the habit for the day. No routine history is kept, and nothing is said about stress,
// sleep, backs or recovery (the research: effects at this dose are small).
import { lastNightOf } from '../../lib/dated.ts';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { frameFor, repShapes } from '../../../shared/content/draw.ts';
import { LEAVE_KINDS, type PoseKind, type Position, positionFor } from '../../../shared/content/poses.ts';
import { ROUTINES, minutesOf, type Routine, routineFor, type Step, stepsOf } from '../../../shared/content/routines.ts';
import { today } from '../../../shared/model/dates.ts';
import * as A from '../../lib/actions.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import { openSheet, type Sheet } from '../../lib/ui.ts';
import { holdScreen } from '../../lib/wake.ts';
import { ChevronLeft } from '../icons.tsx';
import { Check, RowBtn } from '../ui.tsx';
import { Figure } from './demo.tsx';
import { SheetPage } from './frame.tsx';
import { Gone } from './parts.tsx';
import { useEverySecond } from '../useEverySecond.ts';
import { CAP } from '../../../shared/content/stretch.ts';
import { sessionSoon } from '../../lib/stretch.ts';

const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
/** "Anything to leave out?" as answered: for every routine and stretch (stretch.tsx too). */
export const leaveNow = (): PoseKind[] => [...(cfg().settings.leaveOut ?? [])];

/** A position drawn still: the hold, as one picture. */
export function PoseFigure({ p, small }: { p: Position; small?: boolean }): ReactNode {
  const box = useMemo(() => frameFor(repShapes(p)).join(' '), [p]);
  return (
    <div className={`demo${small ? ' sm' : ''}`}>
      <svg viewBox={box} role="img" aria-label={`${p.name}: the position to hold`}>
        <Figure d={p} f={0} />
      </svg>
    </div>
  );
}

/** "How to do it" for a position: where you feel it, the points, its easier and harder versions, a video search. */
function HowTo({ p, onOther }: { p: Position; onOther?: (id: string) => void }): ReactNode {
  const easier = p.easier ? positionFor(p.easier) : null,
    harder = p.harder ? positionFor(p.harder) : null;
  return (
    <>
      <p className="m0">
        <b>Where you feel it: </b>
        {p.feel}
      </p>
      <ol className="points">
        {p.points.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ol>
      {p.sides ? <small>Hold it on one side, then the other.</small> : null}
      {onOther && (easier || harder) ? (
        <div className="list group">
          {easier && p.easier ? (
            <RowBtn title={easier.name} meta="Easier" chevron onClick={() => onOther(p.easier ?? '')} />
          ) : null}
          {harder && p.harder ? (
            <RowBtn title={harder.name} meta="Harder" chevron onClick={() => onOther(p.harder ?? '')} />
          ) : null}
        </div>
      ) : null}
      <a
        className="btn tonal"
        href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${p.name} stretch how to`)}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        Watch a video
      </a>
    </>
  );
}

/** "How to do it" for one position, opened from a routine's list (and back to it). */
export function PoseSheet({ id, back }: { id: string; back?: Sheet }): ReactNode {
  const p = positionFor(id);
  if (!p) return <Gone />;
  return (
    <SheetPage
      title={p.name}
      done
      size="full"
      lead={
        back ? (
          <button type="button" className="iconbtn" aria-label="Back to the routine" onClick={() => openSheet(back)}>
            <ChevronLeft />
          </button>
        ) : undefined
      }
    >
      <PoseFigure p={p} />
      <HowTo p={p} onOther={(o) => openSheet({ k: 'pose', id: o, ...(back ? { back } : {}) })} />
    </SheetPage>
  );
}

/** A Yoga or Stretch habit's routines (from its menu on Today, or Settings › Habits): length chips, none chosen. */
export function RoutinesSheet({ habit }: { habit: string }): ReactNode {
  const h = cfg().habits.find((x) => x.k === habit),
    [len, setLen] = useState<number | null>(null);
  if (!h) return <Gone />;
  const list = ROUTINES.filter((r) => r.kind === 'yoga' && (len == null || r.minutes === len)),
    on = !!readDay(today()).hab?.[habit];
  return (
    <SheetPage title={h.label} done size="full">
      {/* Length chips, none chosen; a second tap clears one (toggle buttons, not radios: review). */}
      <div className="chips" role="group" aria-label="How long">
        {[5, 10, 20].map((v) => (
          <button
            key={v}
            type="button"
            className={`chip${len === v ? ' on' : ''}`}
            aria-pressed={len === v}
            onClick={() => setLen(len === v ? null : v)}
          >
            {`${v} min`}
          </button>
        ))}
      </div>
      <h2 className="sect">Routines</h2>
      <div className="list group">
        {list.map((r) => (
          <RowBtn
            key={r.id}
            title={r.name}
            meta={`${r.minutes} min · ${r.when}`}
            chevron
            onClick={() => openSheet({ k: 'routine', id: r.id, habit })}
          />
        ))}
      </div>
      <button type="button" className="btn tonal" aria-pressed={on} onClick={() => A.toggleHabitToday(habit)}>
        {on ? `${h.label}: ticked for today` : `Tick ${h.label} for today`}
      </button>
    </SheetPage>
  );
}

/** One routine: the whole list first, "Anything to leave out?", then the player; finishing ticks the habit. */
export function RoutineSheet({ id, habit }: { id: string; habit: string }): ReactNode {
  const r = routineFor(id),
    h = cfg().habits.find((x) => x.k === habit),
    [leave, setLeave] = useState<PoseKind[]>(leaveNow),
    [mode, setMode] = useState<'list' | 'leave' | 'timed' | 'own' | 'end' | 'read'>('list'),
    [ticked, setTicked] = useState<'today' | 'night' | false>(false),
    // Yoga batch C (item 18): with a session coming up, every hold is 30 s at most (no held-stretch routine before a
    // session), said in one line. Read when the routine opens.
    [cap] = useState(sessionSoon);
  if (!r || !h) return <Gone />;
  const all = stepsOf(r, leave),
    steps = cap ? all.steps.map((x) => ({ ...x, secs: Math.min(x.secs, CAP) })) : all.steps,
    notes = all.notes,
    back: Sheet = { k: 'routine', id, habit };
  if (mode === 'timed' || mode === 'own')
    return (
      <Player
        r={r}
        steps={steps}
        timed={mode === 'timed'}
        cap={cap}
        stop={() => setMode('list')}
        done={() => {
          // Always today, and never un-ticked (review): a frozen day says so and stays as it was.
          setTicked(A.tickHabitToday(habit) && 'today');
          setMode('end');
        }}
      />
    );
  if (mode === 'end')
    return (
      <SheetPage title={r.name} done size="full">
        <p className="m0">
          <b>Done.</b>
          {ticked ? ` ${h.label} is ticked for today.` : ''}
        </p>
        <button type="button" className="btn tonal" onClick={() => openSheet({ k: 'routines', habit })}>
          Another routine
        </button>
      </SheetPage>
    );
  if (mode === 'leave') return <LeaveOut leave={leave} set={setLeave} back={() => setMode('list')} />;
  // Yoga batch C (item 20, Q11): the floor routine read first, then done with the phone down: the positions on one
  // screen, no timer and no tone, ticked now or, until midday, for last night.
  if (mode === 'read') {
    const night = lastNightOf(habit);
    return (
      <SheetPage
        title={r.name}
        done
        size="full"
        lead={
          <button type="button" className="iconbtn" aria-label="Back to the routine" onClick={() => setMode('list')}>
            <ChevronLeft />
          </button>
        }
      >
        <ol className="points">
          {steps
            .filter((x, i) => steps[i - 1]?.pose !== x.pose)
            .map((x, i) => {
              const p = positionFor(x.pose);
              return p ? <li key={`${x.pose}-${i}`}>{`${p.name}. ${p.cue}${p.sides ? ' Each side.' : ''}`}</li> : null;
            })}
        </ol>
        {ticked ? (
          <p className="m0">{`${h.label} is ticked for ${ticked === 'night' ? 'last night' : 'today'}.`}</p>
        ) : (
          <div className="btns col">
            <button type="button" className="btn wide" onClick={() => setTicked(A.tickHabitToday(habit) && 'today')}>
              {`Tick ${h.label}`}
            </button>
            {night ? (
              <button
                type="button"
                className="btn tonal wide"
                onClick={() => setTicked(A.tickLastNight(habit) && 'night')}
              >
                {`Tick ${h.label} for last night`}
              </button>
            ) : null}
          </div>
        )}
      </SheetPage>
    );
  }
  return (
    <SheetPage
      title={r.name}
      done
      size="full"
      lead={
        <button
          type="button"
          className="iconbtn"
          aria-label="Back to the routines"
          onClick={() => openSheet({ k: 'routines', habit })}
        >
          <ChevronLeft />
        </button>
      }
    >
      <p className="m0 muted">{`${steps.length} ${steps.length === 1 ? 'position' : 'positions'} · ${minutesOf(steps)} min`}</p>
      {notes.length ? <p className="m0">{notes.join(' ')}</p> : null}
      {cap && all.steps.some((x) => x.secs > CAP) ? <p className="m0">{CAP_LINE}</p> : null}
      <ol className="list group rtlist">
        {steps.map((st, i) => {
          const p = positionFor(st.pose);
          if (!p) return null;
          return (
            <li key={`${st.pose}-${i}`}>
              <RowBtn
                title={`${i + 1}. ${p.name}`}
                meta={[st.side ? `${st.side === 'right' ? 'Right' : 'Left'} side` : '', `${st.secs} s`]
                  .filter(Boolean)
                  .join(' · ')}
                chevron
                onClick={() => openSheet({ k: 'pose', id: st.pose, back })}
              />
            </li>
          );
        })}
      </ol>
      <div className="list group">
        <RowBtn
          title="Anything to leave out?"
          value={leave.length ? String(leave.length) : 'None'}
          chevron
          onClick={() => setMode('leave')}
        />
      </div>
      <div className="btns fill">
        <button type="button" className="btn" disabled={!steps.length} onClick={() => setMode('timed')}>
          Start
        </button>
        <button type="button" className="btn tonal" disabled={!steps.length} onClick={() => setMode('own')}>
          At my own pace
        </button>
      </div>
      {r.floorOnly ? (
        <button
          type="button"
          className="btn text sm self-start"
          disabled={!steps.length}
          onClick={() => setMode('read')}
        >
          Read it, then put the phone down
        </button>
      ) : null}
    </SheetPage>
  );
}

/** Yoga batch C (item 18): the one line when holds are kept to 30 s because a session is coming up. */
export const CAP_LINE = 'Holds are 30 s at most before a session.';

/** "Anything to leave out?" (Q4): six kinds of position, none ticked until ticked; for every routine and stretch. */
export function LeaveOut({
  leave,
  set,
  back,
}: {
  leave: readonly PoseKind[];
  set: (v: PoseKind[]) => void;
  back: () => void;
}): ReactNode {
  return (
    <SheetPage
      title="Anything to leave out?"
      size="full"
      lead={
        <button type="button" className="iconbtn" aria-label="Back to the routine" onClick={back}>
          <ChevronLeft />
        </button>
      }
    >
      <div className="list group" role="group" aria-label="Anything to leave out?">
        {LEAVE_KINDS.map((x) => {
          const ticked = leave.includes(x.v);
          return (
            <button
              key={x.v}
              type="button"
              role="checkbox"
              aria-checked={ticked}
              className="row rowb"
              onClick={() => {
                const next = ticked ? leave.filter((y) => y !== x.v) : [...leave, x.v];
                set(next);
                A.setLeaveOut(next);
              }}
            >
              <span className="lbl">
                <span className="what">{x.l}</span>
              </span>
              {ticked ? (
                <span className="mark">
                  <Check />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <small>
        Positions of a kind you tick are swapped for an easier one, or left out. This applies to every routine.
      </small>
    </SheetPage>
  );
}

/** The step player: one position at a time; timed counts each hold down and moves on, at your own pace waits for Next. */
export function Player({
  r,
  steps,
  timed,
  cap = false,
  stop,
  done,
}: {
  r: Pick<Routine, 'name'>;
  steps: readonly Step[];
  timed: boolean;
  /** Holds kept to 30 s (a session coming up): no +15 s. */
  cap?: boolean;
  stop: () => void;
  done: () => void;
}): ReactNode {
  const [i, setI] = useState(0),
    [left, setLeft] = useState(steps[0]?.secs ?? 30),
    [paused, setPaused] = useState(false),
    [how, setHow] = useState(false),
    last = useRef(-1);
  useEffect(() => holdScreen(), []);
  const st = steps[i],
    p = st ? positionFor(st.pose) : null;
  const go = (n: number): void => {
    if (n >= steps.length) {
      done();
      return;
    }
    last.current = -1;
    const k = Math.max(0, n);
    setI(k);
    setLeft(steps[k]?.secs ?? 30);
    setHow(false);
  };
  // Paused when the page goes out of view (the phone locked): "Carry on" on return.
  useEverySecond(
    timed && !paused,
    (n) => setLeft((s) => Math.max(0, s - n)),
    () => setPaused(true),
  );
  // At zero, on to the next position.
  useEffect(() => {
    if (timed && left <= 0 && last.current !== i) {
      last.current = i;
      go(i + 1);
    }
  });
  if (!st || !p) return <Gone />;
  const side = st.side ? `${st.side === 'right' ? 'Right' : 'Left'} side` : '';
  return (
    <SheetPage
      title={`${r.name} · ${i + 1} of ${steps.length}`}
      size="full"
      lead={
        <button type="button" className="btn text sm" onClick={stop}>
          Stop
        </button>
      }
    >
      <PoseFigure p={p} />
      {/* One announcement a step: its name and side. */}
      <p className="m0 rtname" aria-live="polite">
        <b>{p.name}</b>
        {side ? ` · ${side}` : ''}
      </p>
      <p className="m0">{p.cue}</p>
      {timed ? (
        <p className="rtcount" aria-hidden="true">
          {mmss(Math.max(0, left))}
        </p>
      ) : null}
      <small>{st.secs === 30 ? 'About 5 slow breaths' : 'Breathe easily'}</small>
      <div className="btns fill">
        <button type="button" className="btn tonal" disabled={i === 0} onClick={() => go(i - 1)}>
          Back
        </button>
        {timed ? (
          <button type="button" className="btn" onClick={() => setPaused(!paused)}>
            {paused ? 'Carry on' : 'Pause'}
          </button>
        ) : null}
        <button type="button" className={timed ? 'btn tonal' : 'btn'} onClick={() => go(i + 1)}>
          {i === steps.length - 1 ? 'Finish' : 'Next'}
        </button>
      </div>
      {timed && !cap ? (
        <button
          type="button"
          className="btn text sm self-start"
          onClick={() => {
            last.current = -1;
            setLeft((s) => Math.max(0, s) + 15);
          }}
        >
          +15 s
        </button>
      ) : null}
      <button type="button" className="btn text sm self-start" aria-expanded={how} onClick={() => setHow(!how)}>
        How to do it
      </button>
      {how ? <HowTo p={p} /> : null}
    </SheetPage>
  );
}

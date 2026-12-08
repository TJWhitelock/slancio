import { useEffect, useState, type ReactNode } from 'react';
import { fmtS, num, pad, today } from '../../shared/model/dates.ts';
import { CLASS_ID, meta, RULES0 } from '../../shared/model/defaults.ts';
import {
  classLabel,
  exDone,
  exFor,
  lastSets,
  activeGym,
  examFortnight,
  freedStudy,
  phase,
  setVals,
  setsDone,
  suggestion,
  target,
  weekNo,
  weekStats,
  type Target,
  cap,
  classNoun,
  classesNoun,
} from '../lib/plan.ts';
import { cfg, readDay } from '../lib/docs.ts';
import { go, isOpen, openSheet, setUi, toggleOpen, ui } from '../lib/ui.ts';
import * as A from '../lib/actions.ts';
import { Acc, Bar, Check, RadioGrid, RowLink, SaveOnLeave, usePop } from '../components/ui.tsx';
import type { Exercise, GymLog } from '../../shared/model/types.ts';
import { DayStrip } from '../components/TopBar.tsx';
import { holdScreen } from '../lib/wake.ts';
import { RestTimer } from '../components/Overlays.tsx';
import { bestBefore, newBests, sessionTotals, setText, workoutHistory } from '../lib/train.ts';
import { clockOf, elapsed } from '../lib/clock.ts';
import type { Feel } from '../../shared/model/types.ts';
import { Minus, Plus } from '../components/icons.tsx';

const FEEL: Record<Feel, string> = { easy: 'Easy', right: 'Just right', hard: 'Hard' };

/** "4:05" or "1:02:30". */
const clockText = (s: number): string => {
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
};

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
    <p className="wclock">
      <span className="sr">Workout time: </span>
      <span className="num">{clockText(s)}</span>
    </p>
  );
}

function warmLine(e: Exercise, tg: Target): ReactNode {
  if (!meta(e).warm || !tg.w) return null;
  const w = tg.w,
    r = (x: number) => Math.max(2.5, Math.round((w * x) / 2.5) * 2.5);
  return (
    <small className="num">
      Warm-up: 8 reps at {r(0.5)} kg, then 5 reps at {r(0.75)} kg. These do not count as sets.
    </small>
  );
}
const range = (e: Exercise): string =>
  (e.lo === e.hi ? String(e.lo) : `${e.lo}–${e.hi}`) + (e.u === 'sec' ? ' sec' : '');

/** Reads the current values from the store at the moment of the tap, never from an earlier screen. */
function current(e: Exercise, i: number): { w: number | null; r: number; done: boolean } {
  const g = readDay(ui.date).gym ?? { choice: '' };
  return setVals(e, i, target(e, ui.date), g, lastSets(e.id, ui.date));
}

function SetRow({
  e,
  i,
  g,
  tg,
  last,
}: {
  e: Exercise;
  i: number;
  g: GymLog;
  tg: Target;
  last: ReturnType<typeof lastSets>;
}): ReactNode {
  const v = setVals(e, i, tg, g, last),
    unit = e.u === 'sec' ? 'seconds' : 'reps';
  return (
    <div className={`setr${v.done ? ' done' : ''}`}>
      <span className="n">{i + 1}</span>
      <span className="stp">
        <button type="button" onClick={() => A.stepSet(e.id, i, 'w', -1, current(e, i).w)} aria-label="Less weight">
          <Minus />
        </button>
        <SaveOnLeave
          hideLabel
          type="number"
          value={v.w}
          onCommit={(x) => A.typeSet(e.id, i, 'w', num(x))}
          label={`${e.n} set ${i + 1} weight in kg`}
          placeholder="kg"
          step="0.5"
        />
        <button type="button" onClick={() => A.stepSet(e.id, i, 'w', 1, current(e, i).w)} aria-label="More weight">
          <Plus />
        </button>
      </span>
      <span className="stp">
        <button type="button" onClick={() => A.stepSet(e.id, i, 'r', -1, current(e, i).r)} aria-label="Fewer">
          <Minus />
        </button>
        <SaveOnLeave
          hideLabel
          type="number"
          value={v.r}
          onCommit={(x) => A.typeSet(e.id, i, 'r', num(x))}
          label={`${e.n} set ${i + 1} ${unit}`}
          placeholder={e.u === 'sec' ? 'sec' : 'reps'}
          mode="numeric"
          step="1"
        />
        <button type="button" onClick={() => A.stepSet(e.id, i, 'r', 1, current(e, i).r)} aria-label="More">
          <Plus />
        </button>
      </span>
      <SetOk
        on={v.done}
        onTap={() => {
          const c = current(e, i);
          A.toggleSet(e.id, i, c.r, c.w);
        }}
        label={`Set ${i + 1} done`}
      />
    </div>
  );
}
/** The plan's advice for this week (settling in), shown where training happens. */
function PhaseTip({ d }: { d: string }): ReactNode {
  const ph = phase(weekNo(d)),
    ex = examFortnight(d);
  if (d !== today()) return null;
  // The two weeks before the exam come first: they change the week's training.
  if (ex != null)
    return (
      <p className="tip">
        <b>{ex === 0 ? 'Exam day. ' : `Exam in ${ex} ${ex === 1 ? 'day' : 'days'}. `}</b>
        {freedStudy(d) > 0
          ? 'One session fewer this week and one set fewer of each, at the same weights. The time goes to study.'
          : 'One set fewer of each, at the same weights, to keep you fresh for the exam.'}
      </p>
    );
  // A lighter week is already explained on the workout card itself.
  if (!ph.tip) return null;
  return (
    <p className="tip">
      <b>{ph.name}. </b>
      {ph.tip}
    </p>
  );
}

/** Keeps the screen on while today's workout is open (see lib/wake.ts). A workout opened on a past day doesn't. */
function KeepAwake({ d }: { d: string }): null {
  const on = d === today();
  useEffect(() => (on ? holdScreen() : undefined), [on]);
  return null;
}

function SetOk({ on, onTap, label }: { on: boolean; onTap: () => void; label: string }): ReactNode {
  const pop = usePop(on);
  return (
    <button
      type="button"
      className={`setok${on ? ' on' : ''}${pop}`}
      onClick={onTap}
      aria-pressed={on}
      aria-label={label}
    >
      <Check />
    </button>
  );
}

function ExCard({
  e,
  idx,
  n,
  g,
  solo,
  defOpen,
  next,
}: {
  e: Exercise;
  idx: number;
  n: number;
  g: GymLog;
  solo: boolean;
  defOpen?: boolean;
  next?: Exercise;
}): ReactNode {
  const d = ui.date,
    tg = target(e, d),
    last = lastSets(e.id, d),
    unit = e.u === 'sec' ? 'Seconds' : 'Reps';
  const all = exDone(e, g),
    rng = `${e.sets} × ${range(e)}`,
    how = isOpen('howto');
  const rows = Array.from({ length: e.sets }, (_, i) => <SetRow key={i} e={e} i={i} g={g} tg={tg} last={last} />);
  const head = (
    <div className="seth">
      <span>Set</span>
      <span>Kg</span>
      <span>{unit}</span>
      <span>Done</span>
    </div>
  );
  const lt =
    tg.lt && last ? (
      <small className="num">
        {tg.lt} ({fmtS(last.d)})
      </small>
    ) : null;
  // Named with the exercise, as the whole-workout view shows several at once.
  const demo = (
    <button
      type="button"
      className="chip self-start"
      aria-label={`How to do it: ${e.n}`}
      onClick={() => openSheet({ k: 'demo', id: e.id, name: e.n, cue: meta(e).cue })}
    >
      How to do it
    </button>
  );
  if (!solo) {
    const k = `sx-${e.id}`,
      o = isOpen(k, !!defOpen);
    const hd = (
      <h2 className="acch-h">
        <button type="button" className="acch" onClick={() => toggleOpen(k, o)} aria-expanded={o}>
          <span className="tt">
            {idx + 1}. {e.n}
          </span>
          <span className="sum num">
            {all ? <span className="pill">Done</span> : `${setsDone(e, g)} of ${e.sets} sets`}
          </span>
        </button>
      </h2>
    );
    if (!o)
      return (
        <section className="card acc">
          {hd}
          <small className="num">
            {rng}
            {tg.w != null ? ` · ${tg.w} kg` : ''}
          </small>
        </section>
      );
    return (
      <section className="card acc open">
        {hd}
        {demo}
        <div className={`hint${tg.up ? ' up' : ''}`}>{tg.txt}</div>
        {lt}
        {head}
        {rows}
      </section>
    );
  }
  return (
    <section className="card">
      <div className="head">
        <small>
          Exercise {idx + 1} of {n} · {rng} · rest {meta(e).rest}
        </small>
        {all ? <span className="pill">Done</span> : null}
      </div>
      <div className="row1">
        <h2 className="exn">{e.n}</h2>
        {demo}
      </div>
      <Bests e={e} d={d} />
      <div className={`hint${tg.up ? ' up' : ''}`}>{tg.txt}</div>
      {lt}
      <RowLink expanded={how} onClick={() => toggleOpen('howto', how)}>
        {how ? 'Hide form tips' : 'Show form tips and warm-up'}
      </RowLink>
      {how ? (
        <>
          {meta(e).cue ? <small>{meta(e).cue}</small> : null}
          {warmLine(e, tg)}
        </>
      ) : null}
      {head}
      {rows}
      <RestTimer docked next={nextText(e, g, next)} />
      <div className="btns fill">
        {idx > 0 ? (
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              setUi({ gymStep: idx - 1 });
              window.scrollTo(0, 0);
            }}
          >
            Back
          </button>
        ) : null}
        {idx < n - 1 ? (
          <button
            type="button"
            className={`btn${all ? '' : ' ghost'}`}
            onClick={() => {
              setUi({ gymStep: idx + 1 });
              window.scrollTo(0, 0);
            }}
          >
            Next exercise
          </button>
        ) : (
          <button type="button" className="btn" onClick={A.toggleGymDone}>
            Finish workout
          </button>
        )}
      </div>
    </section>
  );
}

/** The best set from before today, and a "New best" line once today beats it. */
function Bests({ e, d }: { e: Exercise; d: string }): ReactNode {
  const best = bestBefore(e.id, d),
    nb = newBests(d).find((x) => x.id === e.id);
  if (!best) return null;
  return (
    <>
      <p className="best">
        Best set <b className="num">{setText(best.w, best.r, e.u)}</b> · {fmtS(best.d)}
      </p>
      {nb ? (
        <p className="newbest" role="status">
          <b>New best: {nb.set}</b> · {nb.up} on your best from {nb.was}
        </p>
      ) : null}
    </>
  );
}

/** What the rest timer says comes next: the first set not done yet, or the next exercise still to do. */
function nextText(e: Exercise, g: GymLog, nx: Exercise | undefined): string {
  const a = g.sets?.[e.id] ?? [],
    open = Array.from({ length: e.sets }, (_, i) => i).find((i) => !((a[i]?.r ?? 0) > 0));
  if (open !== undefined) return `set ${open + 1} of ${e.sets}`;
  if (!nx) return 'finish the workout';
  const w = target(nx, ui.date).w;
  return `${nx.n} · ${nx.sets} × ${range(nx)}${w != null ? ` · ${w} kg` : ''}`;
}

/** The finished screen: what the workout came to, any new bests, this workout over time, and how it felt. */
function Done({ g, d, exs }: { g: GymLog; d: string; exs: Exercise[] }): ReactNode {
  const name = cfg().workouts[g.choice]?.name ?? 'Workout',
    st = weekStats(d),
    tot = sessionTotals(g),
    planned = exs.reduce((n, e) => n + e.sets, 0),
    // Time only when this phone saw both the start and the finish, and only if it is believable (5 hours at most).
    took = clockOf(d).e != null ? elapsed(d) : null,
    secs = took != null && took <= 5 * 3600 ? took : null,
    bests = newBests(d),
    hist = workoutHistory(g.choice, d),
    max = Math.max(1, ...hist.map((h) => h.kg));
  return (
    <>
      <DayStrip />
      <section className="card donecard" aria-labelledby="done-h">
        <h2 id="done-h" className="exn">
          Workout done
        </h2>
        <small>
          {name} · {st.lifts} of {st.liftTarget} lifts this week
        </small>
        <dl className="donestats">
          <div>
            <dt>Time</dt>
            <dd className="num">{secs != null ? `${Math.max(1, Math.round(secs / 60))} min` : '–'}</dd>
          </div>
          <div>
            <dt>Lifted</dt>
            <dd className="num">{tot.kg.toLocaleString('en-GB')} kg</dd>
          </div>
          <div>
            <dt>Sets</dt>
            <dd className="num">
              {tot.sets} of {planned}
            </dd>
          </div>
        </dl>
        {secs == null ? <small>Time shows when the workout is started and finished on this phone.</small> : null}
      </section>
      {bests.length ? (
        <section className="card" aria-labelledby="bests-h">
          <h2 id="bests-h">{bests.length === 1 ? '1 new best' : `${bests.length} new bests`}</h2>
          <ul className="bests">
            {bests.map((b) => (
              <li key={b.id}>
                <span>{b.name}</span>
                <b className="num">{b.set}</b>
                <small>
                  {b.up} on {b.was}
                </small>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {hist.length > 1 ? (
        <section className="card" aria-labelledby="vol-h">
          <h2 id="vol-h">Kg lifted per {name} session</h2>
          <ol className="volbars">
            {hist.map((h) => (
              <li key={h.d} className={h.d === d ? 'now' : ''}>
                <span className="kg num">{h.kg.toLocaleString('en-GB')}</span>
                <i aria-hidden="true" style={{ height: `${Math.max(4, Math.round((h.kg / max) * 64))}px` }} />
                <span className="wk">{h.d === d ? 'Today' : fmtS(h.d)}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      <section className="card" aria-labelledby="feel-h">
        <h2 id="feel-h">How did it feel?</h2>
        <RadioGrid
          items={(['easy', 'right', 'hard'] as const).map((f) => ({ v: f, l: FEEL[f] }))}
          value={g.feel ?? null}
          onPick={(f) => (f === g.feel ? undefined : A.setFeel(f))}
          label="How did it feel?"
        />
        {g.feel ? (
          <button type="button" className="btn sm ghost self-start" onClick={() => A.setFeel(g.feel ?? 'right')}>
            Clear answer
          </button>
        ) : null}
        <small>Worth remembering when you choose whether to add weight next time.</small>
      </section>
      <button type="button" className="btn wide" onClick={() => go('today')}>
        Back to Today
      </button>
      <button type="button" className="btn wide ghost" onClick={A.toggleGymDone}>
        Not finished? Carry on
      </button>
    </>
  );
}

function Plans({ openKey }: { openKey: string }): ReactNode {
  const W = cfg().workouts,
    d = ui.date;
  return (
    <>
      <h2 className="sect">Your lift days</h2>
      {cfg()
        .order.filter((k) => W[k])
        .map((k) => {
          const w = W[k];
          if (!w) return null;
          return (
            <Acc
              key={k}
              h={3}
              k={`pl-${k}`}
              def={k === openKey}
              title={
                <>
                  {w.name}
                  {w.mins ? <span className="wmins"> about {w.mins} min</span> : null}
                </>
              }
            >
              <ul className="rows">
                {exFor(k, d).map((e, i) => {
                  const tg = target(e, d),
                    kk = `px-${k}-${e.id}`,
                    o = isOpen(kk);
                  return (
                    <li key={e.id} className="row exrow">
                      <button type="button" className="rowbtn" onClick={() => toggleOpen(kk, o)} aria-expanded={o}>
                        <span className="time idx" aria-hidden="true">
                          {i + 1}
                        </span>
                        <span className="lbl">
                          <b>{e.n}</b>
                          <span className="num muted">
                            {e.sets} × {range(e)}
                            {tg.w != null ? ` · ${tg.w} kg` : ''}
                          </span>
                          {o ? (
                            <>
                              <small>
                                Rest {meta(e).rest}. {meta(e).cue}
                              </small>
                              {warmLine(e, tg)}
                            </>
                          ) : null}
                        </span>
                        <span className="chev" aria-hidden="true">
                          {o ? <Minus /> : <Plus />}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="btns">
                <button type="button" className="btn sm" onClick={() => A.train(k)}>
                  Start {w.name}
                </button>
                <button
                  type="button"
                  className="mini"
                  onClick={() => {
                    setUi({ editingWorkout: k });
                    go('more', 'workouts');
                  }}
                >
                  Edit exercises
                </button>
              </div>
            </Acc>
          );
        })}
    </>
  );
}

function Rules(): ReactNode {
  const r = cfg().copy.rules;
  return (
    <Acc k="rules" title="Rules for every session">
      <ul className="rows">
        {(r.length ? r : RULES0).map((x, i) => (
          <li key={i} className="row plain">
            <span className="lbl">
              <span>
                {x.t ? <b>{x.t}. </b> : null}
                {x.b}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Acc>
  );
}

export function Gym(): ReactNode {
  const d = ui.date,
    W = cfg().workouts,
    g = activeGym(d),
    ph = phase(weekNo(d)),
    st = weekStats(d);
  const others = (cur: string) =>
    [...cfg().order.filter((x) => W[x] && x !== cur), ...(cur === CLASS_ID ? [] : [CLASS_ID])].map((x) => (
      <button type="button" key={x} className="chip" onClick={() => A.train(x)}>
        {x === CLASS_ID ? classLabel() : W[x]?.name}
      </button>
    ));

  if (!g || g.choice === 'none' || !g.choice) {
    const sg = suggestion(d),
      nm = sg.choice === CLASS_ID ? cap(classNoun()) : (W[sg.choice]?.name ?? ''),
      mn = W[sg.choice]?.mins;
    return (
      <>
        <DayStrip />
        <PhaseTip d={d} />
        <section className="card">
          <div className="head">
            <span className="eyebrow">{g?.choice === 'none' ? 'Rest day. Next up' : 'Next up'}</span>
            <span className="muted num">
              {st.lifts} of {st.liftTarget} lifts
              {cfg().settings.pilates > 0 ? ` · ${st.classes} of ${st.classTarget} ${classesNoun()}` : ''}
            </span>
          </div>
          <h2 className="exn">{nm}</h2>
          <small>
            {mn ? `About ${mn} minutes. ` : ''}
            {ph.name}.{ph.light ? ' One fewer set of everything this week.' : ''}
            {freedStudy(d) > 0 ? ' Exam fortnight: a session fewer this week.' : ''}
            {sg.warn ? ` ${sg.warn}` : ''}
          </small>
          <button type="button" className="btn wide" onClick={() => A.train(sg.choice)}>
            {sg.choice === CLASS_ID ? `Log ${classNoun()}` : 'Start workout'}
          </button>
          <h3>Or do a different one</h3>
          <div className="chips">{others(sg.choice)}</div>
        </section>
        <Plans openKey={sg.choice} />
        <Rules />
      </>
    );
  }
  if (g.choice === CLASS_ID) {
    return (
      <>
        <DayStrip />
        <PhaseTip d={d} />
        <section className="card">
          <div className="mrow">
            <div className="lbl">
              <span className="eyebrow">Today</span>
              <h2 className="big">{cap(classNoun())}</h2>
              <small>{cfg().copy.classNote || 'Counts towards your sessions this week.'}</small>
            </div>
            <button
              type="button"
              className={`bigtick${g.done ? ' on' : ''}`}
              onClick={A.toggleGymDone}
              aria-pressed={!!g.done}
              aria-label="Class done"
            >
              <Check />
            </button>
          </div>
          <div className="btns">
            <button type="button" className="mini" onClick={() => A.train('')}>
              Not doing this today
            </button>
          </div>
        </section>
        <Plans openKey="" />
        <Rules />
      </>
    );
  }
  const exs = exFor(g.choice, d),
    n = exs.length;
  const gx = Math.max(0, Math.min(ui.gymStep, n - 1));
  const doneN = exs.filter((e) => exDone(e, g)).length;
  const firstOpen = exs.findIndex((e) => !exDone(e, g));
  const cur = exs[gx];
  if (g.done) return <Done g={g} d={d} exs={exs} />;
  return (
    <>
      <DayStrip />
      <KeepAwake d={d} />
      <PhaseTip d={d} />
      <section className="card">
        <div className="head">
          <h2>{W[g.choice]?.name ?? 'Workout'}</h2>
          <WorkoutClock d={d} />
        </div>
        <small className="muted num">
          {doneN} of {n} exercises done
        </small>
        {ui.gymShowAll ? (
          <Bar v={doneN} t={n} ok={doneN >= n} />
        ) : (
          <div className="exnav" role="group" aria-label="Exercises">
            {exs.map((e, i) => (
              <button
                type="button"
                key={e.id}
                className={`exchip${i === gx ? ' on' : ''}${exDone(e, g) ? ' done' : ''}`}
                onClick={() => setUi({ gymStep: i })}
                aria-label={`${i + 1}. ${e.n}${exDone(e, g) ? ', done' : ''}`}
                aria-current={i === gx ? 'step' : undefined}
              >
                {exDone(e, g) ? <Check /> : null}
                {e.n}
              </button>
            ))}
          </div>
        )}
        <div className="btns fill">
          <button type="button" className="btn sm ghost" onClick={() => setUi({ gymShowAll: !ui.gymShowAll })}>
            {ui.gymShowAll ? 'One at a time' : 'Whole workout'}
          </button>
          <button type="button" className="btn sm ghost" onClick={() => openSheet({ k: 'changeSession' })}>
            Change or cancel
          </button>
        </div>
      </section>
      {ui.gymShowAll ? (
        <>
          {exs.map((e, i) => (
            <ExCard key={e.id} e={e} idx={i} n={n} g={g} solo={false} defOpen={i === firstOpen} />
          ))}
          <button type="button" className="btn wide" onClick={A.toggleGymDone}>
            Finish workout
          </button>
        </>
      ) : cur ? (
        <ExCard e={cur} idx={gx} n={n} g={g} solo next={exs.find((x, i) => i > gx && !exDone(x, g))} />
      ) : null}
      {W[g.choice]?.lower ? null : (
        <div className="hint">
          Optional finisher for your heart: 10 minutes of incline walking or the bike. Add the minutes to brisk minutes
          on Today.
        </div>
      )}
      <Rules />
    </>
  );
}

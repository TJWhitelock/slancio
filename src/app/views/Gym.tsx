import type { ReactNode } from 'react';
import { fmtS, num } from '../../shared/model/dates.ts';
import { CLASS_ID, meta, RULES0 } from '../../shared/model/defaults.ts';
import {
  classLabel,
  exDone,
  exFor,
  lastSets,
  phase,
  setVals,
  setsDone,
  suggestion,
  target,
  weekNo,
  weekStats,
  type Target,
} from '../lib/plan.ts';
import { cfg, readDay } from '../lib/docs.ts';
import { go, isOpen, openSheet, setUi, toggleOpen, ui } from '../lib/ui.ts';
import * as A from '../lib/actions.ts';
import { Acc, Bar, Check, SaveOnLeave } from '../components/ui.tsx';
import type { Exercise, GymLog } from '../../shared/model/types.ts';
import { DateLine } from '../components/TopBar.tsx';
import { RestTimer } from '../components/Overlays.tsx';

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
          −
        </button>
        <SaveOnLeave
          hideLabel
          type="number"
          value={v.w}
          onCommit={(x) => A.typeSet(e.id, i, 'w', num(x))}
          label={`${e.n} set ${i + 1} weight in kg`}
          placeholder="–"
          step="0.5"
        />
        <button type="button" onClick={() => A.stepSet(e.id, i, 'w', 1, current(e, i).w)} aria-label="More weight">
          +
        </button>
      </span>
      <span className="stp">
        <button type="button" onClick={() => A.stepSet(e.id, i, 'r', -1, current(e, i).r)} aria-label="Fewer">
          −
        </button>
        <SaveOnLeave
          hideLabel
          type="number"
          value={v.r}
          onCommit={(x) => A.typeSet(e.id, i, 'r', num(x))}
          label={`${e.n} set ${i + 1} ${unit}`}
          mode="numeric"
          step="1"
        />
        <button type="button" onClick={() => A.stepSet(e.id, i, 'r', 1, current(e, i).r)} aria-label="More">
          +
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
function SetOk({ on, onTap, label }: { on: boolean; onTap: () => void; label: string }): ReactNode {
  return (
    <button type="button" className={`setok${on ? ' on' : ''}`} onClick={onTap} aria-pressed={on} aria-label={label}>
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
}: {
  e: Exercise;
  idx: number;
  n: number;
  g: GymLog;
  solo: boolean;
  defOpen?: boolean;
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
      <h2 className="exn">{e.n}</h2>
      <div className={`hint${tg.up ? ' up' : ''}`}>{tg.txt}</div>
      {lt}
      <button type="button" className="link self-start" onClick={() => toggleOpen('howto', how)} aria-expanded={how}>
        {how ? 'Hide form tips' : 'Show form tips and warm-up'}
      </button>
      {how ? (
        <>
          {meta(e).cue ? <small>{meta(e).cue}</small> : null}
          {warmLine(e, tg)}
        </>
      ) : null}
      {head}
      {rows}
      <RestTimer docked />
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
            {g.done ? 'Mark as not finished' : 'Finish workout'}
          </button>
        )}
      </div>
    </section>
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
                          {o ? '–' : '+'}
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
    g = readDay(d).gym,
    W = cfg().workouts,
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
      nm = sg.choice === CLASS_ID ? `${classLabel()} class` : (W[sg.choice]?.name ?? ''),
      mn = W[sg.choice]?.mins;
    return (
      <>
        <DateLine arrows />
        <section className="card">
          <div className="head">
            <span className="eyebrow">{g?.choice === 'none' ? 'Rest day. Next up' : 'Next up'}</span>
            <span className="muted num">
              {st.lifts} of {st.liftTarget} lifts
              {cfg().settings.pilates > 0 ? ` · ${st.classes} of ${st.classTarget} ${classLabel()}` : ''}
            </span>
          </div>
          <h2 className="exn">{nm}</h2>
          <small>
            {mn ? `About ${mn} minutes. ` : ''}
            {ph.name}.{ph.light ? ' One fewer set of everything this week.' : ''}
            {sg.warn ? ` ${sg.warn}` : ''}
          </small>
          <button type="button" className="btn wide" onClick={() => A.train(sg.choice)}>
            {sg.choice === CLASS_ID ? `Log ${classLabel()} class` : 'Start workout'}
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
        <DateLine arrows />
        <section className="card">
          <div className="mrow">
            <div className="lbl">
              <span className="eyebrow">Today</span>
              <h2 className="big">{classLabel()} class</h2>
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
  return (
    <>
      <DateLine arrows />
      <section className="card">
        <div className="head">
          <h2>{W[g.choice]?.name}</h2>
          {g.done ? (
            <span className="pill">Finished</span>
          ) : (
            <span className="muted num">
              {doneN} of {n} done
            </span>
          )}
        </div>
        {ui.gymShowAll ? (
          <Bar v={doneN} t={n} ok={doneN >= n} />
        ) : (
          <div className="exnav" role="group" aria-label="Exercises">
            {exs.map((e, i) => (
              <button
                type="button"
                key={e.id}
                className={`exdot${i === gx ? ' on' : ''}${exDone(e, g) ? ' done' : ''}`}
                onClick={() => setUi({ gymStep: i })}
                aria-label={`${i + 1}. ${e.n}`}
                aria-current={i === gx ? 'step' : undefined}
              >
                {i + 1}
              </button>
            ))}
          </div>
        )}
        <div className="linkrow">
          <button type="button" className="link" onClick={() => setUi({ gymShowAll: !ui.gymShowAll })}>
            {ui.gymShowAll ? 'One exercise at a time' : 'Show whole workout'}
          </button>
          <button type="button" className="link" onClick={() => openSheet({ k: 'changeSession' })}>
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
            {g.done ? 'Mark as not finished' : 'Finish workout'}
          </button>
        </>
      ) : cur ? (
        <ExCard e={cur} idx={gx} n={n} g={g} solo />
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

// Sheets for training and for editing the plan's workouts and meal options.
import { useState, type ReactNode } from 'react';
import { num } from '../../../shared/model/dates.ts';
import { CLASS_ID, meta, PLAN } from '../../../shared/model/defaults.ts';
import * as A from '../../lib/actions.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import { classLabel } from '../../lib/plan.ts';
import { openSheet, ui } from '../../lib/ui.ts';
import { Input } from '../ui.tsx';
import { Cancel } from './parts.tsx';

/** Switch today's session to another workout or the class, or cancel it. */
export function ChangeSessionSheet(): ReactNode {
  const c = cfg(),
    W = c.workouts,
    cur = readDay(ui.date).gym?.choice;
  return (
    <>
      <h2>Change this session</h2>
      {[...c.order.filter((x) => W[x]), CLASS_ID].map((x) => (
        <button type="button" key={x} className={`opt${cur === x ? ' on' : ''}`} onClick={() => A.train(x)}>
          <span className="lbl">
            <b>{x === CLASS_ID ? `${classLabel()} class` : W[x]?.name}</b>
          </span>
        </button>
      ))}
      <button type="button" className="btn danger ghost" onClick={() => A.train('')}>
        Cancel this session
      </button>
      <Cancel l="Close" />
    </>
  );
}

export function ExerciseSheet({ i }: { i: number }): ReactNode {
  const e = cfg().workouts[ui.editingWorkout]?.items[i];
  const str = (v: number | null | undefined) => (v == null ? '' : String(v));
  const start = {
    n: e?.n ?? '',
    sets: str(e?.sets),
    lo: str(e?.lo),
    hi: str(e?.hi),
    w: str(e?.w),
    step: str(e?.step),
    blk: e?.blk?.join(',') ?? '',
    cue: e ? meta(e).cue : '',
  };
  const [v, setV] = useState(start);
  // Leaving for the demo would lose unsaved edits, so the button shows only while nothing has changed.
  const edited = (Object.keys(start) as (keyof typeof start)[]).some((k) => v[k] !== start[k]);
  if (!e) return <Cancel l="Close" />;
  const f = (k: 'sets' | 'lo' | 'hi' | 'w' | 'step', l: string) => (
    <Input type="number" key={k} label={l} value={v[k]} onChange={(x) => setV({ ...v, [k]: x })} step="0.5" />
  );
  return (
    <>
      <h2>Edit exercise</h2>
      {edited ? null : (
        <button
          type="button"
          className="chip self-start"
          onClick={() => openSheet({ k: 'demo', id: e.id, name: e.n, cue: meta(e).cue, back: { k: 'exercise', i } })}
        >
          How to do it
        </button>
      )}
      <Input label="Name" value={v.n} onChange={(x) => setV({ ...v, n: x })} max={80} />
      <div className="grid3">
        {f('sets', 'Sets')}
        {f('lo', 'Reps from')}
        {f('hi', 'Reps to')}
      </div>
      <div className="grid2">
        {f('w', 'Starting weight (kg)')}
        {f('step', 'Add when ready (kg)')}
      </div>
      <small>When every set reaches the top of the rep range, the next session adds this much weight.</small>
      <label className="f">
        Which weeks
        <select value={v.blk} onChange={(x) => setV({ ...v, blk: x.target.value })}>
          <option value="">All {PLAN.weeks} weeks</option>
          <option value="1,3">
            Weeks 1–{PLAN.lighter[0]} and {PLAN.lighter[1] + 1}–{PLAN.weeks}
          </option>
          <option value="2">
            Weeks {PLAN.lighter[0] + 1}–{PLAN.lighter[1]} only
          </option>
        </select>
      </label>
      <Input label="Form cue" value={v.cue} onChange={(x) => setV({ ...v, cue: x })} max={240} />
      <button
        type="button"
        className="btn"
        onClick={() =>
          A.saveExercise(i, {
            n: v.n,
            sets: num(v.sets),
            lo: num(v.lo),
            hi: num(v.hi),
            w: num(v.w),
            step: num(v.step),
            blk: v.blk,
            cue: v.cue,
          })
        }
      >
        Save
      </button>
      <button type="button" className="btn danger ghost" onClick={() => A.deleteExercise(i)}>
        Delete exercise
      </button>
      <Cancel />
    </>
  );
}

export function MealOptionSheet({ i }: { i: number }): ReactNode {
  const m = cfg().meals[ui.editingSlot][i];
  const [n, setN] = useState(m?.n ?? ''),
    [k, setK] = useState(String(m?.kcal ?? '')),
    [p, setP] = useState(String(m?.p ?? ''));
  if (!m) return <Cancel l="Close" />;
  return (
    <>
      <h2>Edit meal option</h2>
      <Input label="Meal" value={n} onChange={setN} />
      <div className="grid2">
        <Input type="number" label="Calories" value={k} onChange={setK} mode="numeric" />
        <Input type="number" label="Protein (g)" value={p} onChange={setP} mode="numeric" />
      </div>
      <button type="button" className="btn" onClick={() => A.saveMealOption(i, n, num(k), num(p))}>
        Save
      </button>
      <button type="button" className="btn danger ghost" onClick={() => A.deleteMealOption(i)}>
        Delete option
      </button>
      <Cancel />
    </>
  );
}

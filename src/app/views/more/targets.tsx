// More: Targets and dates.
import { useState, type ReactNode } from 'react';
import { classesLabel } from '../../lib/plan.ts';
import { cfg } from '../../lib/docs.ts';
import * as A from '../../lib/actions.ts';
import { FormError, Input, SaveOnLeave } from '../../components/ui.tsx';
import { DateField } from '../../components/pickers.tsx';
import { dateLimits } from '../../lib/pickers.ts';
import { PlanLength } from '../../components/PlanLength.tsx';
import type { NumSetting } from '../../../shared/model/types.ts';

import { Back } from './parts.tsx';

export function Targets(): ReactNode {
  const c = cfg(),
    s = c.settings;
  const n = (k: NumSetting, l: string, step?: string) => (
    <SaveOnLeave key={k} label={l} type="number" step={step} value={s[k]} onCommit={(v) => A.setNumSetting(k, v)} />
  );
  return (
    <>
      <Back />
      <h1>Targets and dates</h1>
      <section className="card">
        <h2>Food</h2>
        <div className="grid2">
          {s.track.kcal ? n('kcal', 'Calories a day') : null}
          {n('protein', 'Protein a day (g)')}
          {n('carbs', 'Carbs a day (g)')}
          {n('fat', 'Fat a day (g)')}
          {n('fibre', 'Fibre a day (g)')}
        </div>
        {c.copy.kcalNote && s.track.kcal ? <small>{c.copy.kcalNote}</small> : null}
      </section>
      <section className="card">
        <h2>Week</h2>
        <div className="grid2">
          {n('studyMin', 'Study minimum (h)', '0.5')}
          {n('lifts', 'Lifts a week')}
          {n('pilates', classesLabel())}
          <SaveOnLeave
            label="Name of your class"
            value={s.className}
            onCommit={(v) => A.setTextSetting('className', v)}
          />
          {n('brisk', 'Brisk minutes a week')}
          {n('steps', 'Steps a day')}
        </div>
      </section>
      {s.track.study ? <Subjects list={s.subjects} /> : null}
      <section className="card">
        <h2>Dates and goal</h2>
        <div className="grid2">
          <DateField
            label="Plan start date"
            value={s.start}
            onChange={(v) => A.setDateSetting('start', v)}
            {...dateLimits('start', s.start)}
          />
          <DateField
            label="Exam date"
            value={s.exam}
            onChange={(v) => A.setDateSetting('exam', v)}
            optional
            {...dateLimits('exam', s.exam)}
          />
        </div>
        <SaveOnLeave label="Exam name" value={s.examName} onCommit={(v) => A.setTextSetting('examName', v)} />
        {s.exam && s.track.train ? (
          <ul className="rows">
            <li className="row">
              <button
                type="button"
                className="rowbtn"
                role="switch"
                aria-checked={s.taper}
                aria-labelledby="taper-t"
                aria-describedby="taper-d"
                onClick={() => A.setTaper(!s.taper)}
              >
                <span className="lbl">
                  <b id="taper-t">Ease training before the exam</b>
                  <small id="taper-d">
                    The last two weeks: a session fewer a week, a set fewer of each, the same weights, and the time goes
                    to study
                  </small>
                </span>
                <span className={`switch${s.taper ? ' on' : ''}`} aria-hidden="true" />
              </button>
            </li>
          </ul>
        ) : null}
        <PlanLength weeks={s.weeks} start={s.start} exam={s.exam} onPick={A.setPlanWeeks} />
        <SaveOnLeave label="Your goal, in your words" value={s.goal} onCommit={(v) => A.setTextSetting('goal', v)} />
        <small>Changes save as you go.</small>
      </section>
    </>
  );
}

/** The study subjects: tag study sessions with one, and see hours by subject on the Study tab. */
function Subjects({ list }: { list: string[] }): ReactNode {
  const [name, setName] = useState('');
  return (
    <section className="card" aria-labelledby="subj-h">
      <h2 id="subj-h">Study subjects</h2>
      {list.length ? (
        // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
        <ul className="rows" role="list">
          {list.map((x) => (
            <li key={x} className="row">
              <span className="lbl">
                <span className="what">{x}</span>
              </span>
              <button type="button" className="x" onClick={() => A.removeSubject(x)} aria-label={`Remove ${x}`}>
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <small>None yet. Add the subjects you study to see your hours for each.</small>
      )}
      <Input label="Add a subject" value={name} onChange={setName} placeholder="e.g. Contract law" max={40} />
      <FormError at="subject" />
      <button
        type="button"
        className="btn ghost self-start"
        disabled={!name.trim()}
        onClick={() => {
          if (A.addSubject(name)) setName('');
        }}
      >
        Add
      </button>
      <small>Removing a subject keeps the hours already logged under it.</small>
    </section>
  );
}

// More: Targets and dates.
import type { ReactNode } from 'react';
import { classLabel } from '../../lib/plan.ts';
import { cfg } from '../../lib/docs.ts';
import * as A from '../../lib/actions.ts';
import { SaveOnLeave } from '../../components/ui.tsx';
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
          {n('kcal', 'Calories a day')}
          {n('protein', 'Protein a day (g)')}
          {n('carbs', 'Carbs a day (g)')}
          {n('fat', 'Fat a day (g)')}
          {n('fibre', 'Fibre a day (g)')}
        </div>
        {c.copy.kcalNote ? <small>{c.copy.kcalNote}</small> : null}
      </section>
      <section className="card">
        <h2>Week</h2>
        <div className="grid2">
          {n('studyMin', 'Study minimum (h)', '0.5')}
          {n('lifts', 'Lifts a week')}
          {n('pilates', `${classLabel()} classes a week`)}
          <SaveOnLeave
            label="Name of your class"
            value={s.className}
            onCommit={(v) => A.setTextSetting('className', v)}
          />
          {n('brisk', 'Brisk minutes a week')}
          {n('steps', 'Steps a day')}
        </div>
      </section>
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
        <PlanLength weeks={s.weeks} start={s.start} exam={s.exam} onPick={A.setPlanWeeks} />
        <SaveOnLeave label="Your goal, in your words" value={s.goal} onCommit={(v) => A.setTextSetting('goal', v)} />
        <small>Changes save as you go.</small>
      </section>
    </>
  );
}

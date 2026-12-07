// The setup questions, one component per step. Each gets the answers so far and the Back/Next buttons.
import { useState, type ReactNode } from 'react';
import { dayFull, fmtD } from '../../../shared/model/dates.ts';
import { buildPlan, planEndFrom, type SetupAnswers } from '../../lib/setup.ts';
import { timeOf } from '../../lib/plan.ts';
import { toast } from '../../lib/ui.ts';
import { Input } from '../../components/ui.tsx';
import { DateField, TimeField } from '../../components/pickers.tsx';
import { dateLimits } from '../../lib/pickers.ts';

import { DayPicker, Num, Suggest, WEEK } from './fields.tsx';
import { TrackChoices } from '../more/track.tsx';
import { PlanLength } from '../../components/PlanLength.tsx';

export type SetAnswer = <K extends keyof SetupAnswers>(k: K, v: SetupAnswers[K]) => void;

/** What to track. The steps for anything switched off are skipped. */
export function TrackStep({
  a,
  setA,
  nav,
}: {
  a: SetupAnswers;
  setA: (f: (o: SetupAnswers) => SetupAnswers) => void;
  nav: ReactNode;
}): ReactNode {
  return (
    <section className="card">
      <h1 className="h2">What do you want to track?</h1>
      <small>Switch on only what you use. You can change this any time in Settings.</small>
      <TrackChoices t={a.track} set={(p) => setA((o) => ({ ...o, track: { ...o.track, ...p } }))} />
      {nav}
    </section>
  );
}

export function DayStep({ a, set, nav }: { a: SetupAnswers; set: SetAnswer; nav: ReactNode }): ReactNode {
  return (
    <section className="card">
      <h1 className="h2">Your day</h1>
      <div className="grid2">
        <TimeField label="Wake up" value={a.wake} onChange={(v) => set('wake', v)} />
        <TimeField label="Go to bed" value={a.bed} onChange={(v) => set('bed', v)} />
      </div>
      <DayPicker label="Days you work" value={a.workDays} onChange={(v) => set('workDays', v)} />
      <div className="grid2">
        <TimeField label="Work starts" value={a.workStart} onChange={(v) => set('workStart', v)} />
        <TimeField label="Work ends" value={a.workEnd} onChange={(v) => set('workEnd', v)} />
      </div>
      <small>Work shows on your schedule for planning. It never needs ticking.</small>
      {nav}
    </section>
  );
}

export function TrainingStep({ a, set, nav }: { a: SetupAnswers; set: SetAnswer; nav: ReactNode }): ReactNode {
  return (
    <section className="card">
      <h1 className="h2">Training</h1>
      <DayPicker label="Days you could go to the gym" value={a.gymDays} onChange={(v) => set('gymDays', v)} />
      <small>These are the days you could go, not the days you must. Pick more days than you need.</small>
      <div className="grid2">
        <TimeField label="Weekday time" value={a.gymWeekday} onChange={(v) => set('gymWeekday', v)} />
        <TimeField label="Weekend time" value={a.gymWeekend} onChange={(v) => set('gymWeekend', v)} />
        <Num label="Session length (min)" value={a.gymMins} onChange={(v) => set('gymMins', v)} max={240} />
        <Num label="Weights sessions a week" value={a.lifts} onChange={(v) => set('lifts', Math.round(v))} max={7} />
      </div>
      <h2 className="h3">A regular class (optional)</h2>
      <div className="grid2">
        <Input
          label="Class name"
          value={a.className}
          onChange={(v) => set('className', v)}
          placeholder="e.g. Reformer Pilates"
          max={30}
        />
        <Num label="Classes a week" value={a.classes} onChange={(v) => set('classes', Math.round(v))} max={7} />
      </div>
      <small>
        You start with three general workouts (two lower body, one upper body). You can change every exercise later in
        Settings.
      </small>
      {nav}
    </section>
  );
}

export function StudyStep({ a, set, nav }: { a: SetupAnswers; set: SetAnswer; nav: ReactNode }): ReactNode {
  return (
    <section className="card">
      <h1 className="h2">Your study</h1>
      <Num label="Study hours a week" value={a.studyHours} onChange={(v) => set('studyHours', v)} step="0.5" max={80} />
      {a.studyHours > 0 ? (
        <>
          <DayPicker label="Days you study" value={a.studyDays} onChange={(v) => set('studyDays', v)} />
          <TimeField label="Study time" value={a.studyTime} onChange={(v) => set('studyTime', v)} />
          <small>Your hours are split across these days. You can move or add study blocks any time.</small>
        </>
      ) : null}
      <h2 className="h3">Your exam (optional)</h2>
      <div className="grid2">
        <Input
          label="Exam name"
          value={a.examName}
          onChange={(v) => set('examName', v)}
          placeholder="e.g. SQE1"
          max={60}
        />
        <DateField
          label="Exam date"
          value={a.exam}
          onChange={(v) => set('exam', v)}
          optional
          {...dateLimits('exam', a.exam)}
        />
      </div>
      <small>With a date, your plan can run until the exam.</small>
      {nav}
    </section>
  );
}

/** The goal in your own words, when the plan starts and how long it runs. */
export function GoalStep({ a, set, nav }: { a: SetupAnswers; set: SetAnswer; nav: ReactNode }): ReactNode {
  return (
    <section className="card">
      <h1 className="h2">Your goal</h1>
      <Input
        label="Your goal, in your words"
        value={a.goal}
        onChange={(v) => set('goal', v)}
        max={200}
        placeholder="e.g. Pass SQE1 and get stronger"
      />
      <DateField
        label="Plan start date"
        value={a.start}
        onChange={(v) => set('start', v)}
        {...dateLimits('start', a.start)}
      />
      <PlanLength weeks={a.weeks} start={a.start} exam={a.track.study ? a.exam : ''} onPick={(w) => set('weeks', w)} />
      {nav}
    </section>
  );
}

/** Food targets: worked out from a few details, or typed in. */
export function FoodStep({
  a,
  set,
  setA,
  nav,
}: {
  a: SetupAnswers;
  set: SetAnswer;
  setA: (f: (o: SetupAnswers) => SetupAnswers) => void;
  nav: ReactNode;
}): ReactNode {
  const [own, setOwn] = useState(false);
  return (
    <section className="card">
      <h1 className="h2">Food targets</h1>
      <Suggest
        onUse={(v) => {
          setA((o) => ({ ...o, ...v }));
          toast('Targets filled in. You can still change them.');
        }}
      />
      <p className="m0 num">
        Now: <b>{a.kcal} kcal</b> and <b>{a.protein} g protein</b> a day, {a.carbs} g carbs, {a.fat} g fat, {a.fibre} g
        fibre.
      </p>
      <button type="button" className="chip self-start" aria-expanded={own} onClick={() => setOwn(!own)}>
        {own ? 'Hide the numbers' : 'Set my own numbers'}
      </button>
      {own ? (
        <div className="grid2">
          <Num label="Calories a day" value={a.kcal} onChange={(v) => set('kcal', v)} max={20000} />
          <Num label="Protein a day (g)" value={a.protein} onChange={(v) => set('protein', v)} max={1000} />
          <Num label="Carbs a day (g)" value={a.carbs} onChange={(v) => set('carbs', v)} max={2000} />
          <Num label="Fat a day (g)" value={a.fat} onChange={(v) => set('fat', v)} max={1000} />
          <Num label="Fibre a day (g)" value={a.fibre} onChange={(v) => set('fibre', v)} max={500} />
        </div>
      ) : null}
      <small>
        These are starting points you can change any time in Settings. They are not medical advice. If you have a health
        condition, check your targets with your GP or a dietitian.
      </small>
      {nav}
    </section>
  );
}

/** Daily habits: steps, brisk minutes and weigh-in days. */
export function HabitsStep({ a, set, nav }: { a: SetupAnswers; set: SetAnswer; nav: ReactNode }): ReactNode {
  return (
    <section className="card">
      <h1 className="h2">Daily habits</h1>
      <div className="grid2">
        <Num
          label="Steps a day (0 to hide)"
          value={a.steps}
          onChange={(v) => set('steps', Math.round(v))}
          max={200000}
        />
        <Num label="Brisk minutes a week" value={a.brisk} onChange={(v) => set('brisk', Math.round(v))} max={10080} />
      </div>
      <DayPicker label="Weigh-in days" value={a.weighDays} onChange={(v) => set('weighDays', v)} />
      <small>Only the weekly average weight counts, so a single day never matters.</small>
      {nav}
    </section>
  );
}

/** The week the answers make, before it is saved. */
export function CheckStep({ a, nav }: { a: SetupAnswers; nav: ReactNode }): ReactNode {
  const plan = buildPlan(a),
    s = plan.settings,
    tr = s.track;
  const week = [
    tr.train ? `${s.lifts} weights sessions` : '',
    tr.train && s.pilates ? `${s.pilates} ${s.className}` : '',
    tr.study && s.studyMin ? `${s.studyMin} h study` : '',
    tr.habits && s.brisk ? `${s.brisk} brisk minutes` : '',
  ].filter(Boolean);
  return (
    <section className="card">
      <h1 className="h2">Check your plan</h1>
      <small>This is the week you will start with. Everything can be changed later in Settings.</small>
      {WEEK.map((d) => (
        <div className="preview" key={d}>
          <b>{dayFull(d)}</b>
          <span className="muted">
            {(plan.schedule[d] ?? []).map((x) => `${timeOf(x, '')} ${x.label}`).join(' · ')}
          </span>
        </div>
      ))}
      {week.length ? <p className="m0 num">Each week: {week.join(', ')}.</p> : null}
      <p className="m0 num">
        {s.weeks} weeks, ending {fmtD(planEndFrom(a.start, s.weeks))}
        {s.exam ? `, ${s.examName ? `${s.examName} on` : 'exam on'} ${fmtD(s.exam)}` : ''}.
      </p>
      {s.track.food === 'off' ? null : (
        <p className="m0 num">
          Each day: {s.kcal} kcal and {s.protein} g protein
          {s.track.food === 'mfp' ? ', from your MyFitnessPal totals' : ''}.
        </p>
      )}
      {nav}
    </section>
  );
}

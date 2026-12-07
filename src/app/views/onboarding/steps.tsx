// The setup questions, one component per step. Each gets the answers so far and the Back/Next buttons.
import type { ReactNode } from 'react';
import { dayFull } from '../../../shared/model/dates.ts';
import { buildPlan, type SetupAnswers } from '../../lib/setup.ts';
import { timeOf } from '../../lib/plan.ts';
import { toast } from '../../lib/ui.ts';
import { Input } from '../../components/ui.tsx';

import { DayPicker, Num, Suggest, WEEK } from './fields.tsx';
import { TrackChoices } from '../more/track.tsx';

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
        <Input label="Wake up" type="time" value={a.wake} onChange={(v) => set('wake', v)} />
        <Input label="Go to bed" type="time" value={a.bed} onChange={(v) => set('bed', v)} />
      </div>
      <DayPicker label="Days you work" value={a.workDays} onChange={(v) => set('workDays', v)} />
      <div className="grid2">
        <Input label="Work starts" type="time" value={a.workStart} onChange={(v) => set('workStart', v)} />
        <Input label="Work ends" type="time" value={a.workEnd} onChange={(v) => set('workEnd', v)} />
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
        <Input label="Weekday time" type="time" value={a.gymWeekday} onChange={(v) => set('gymWeekday', v)} />
        <Input label="Weekend time" type="time" value={a.gymWeekend} onChange={(v) => set('gymWeekend', v)} />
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
      <h1 className="h2">Study (optional)</h1>
      <Num
        label="Study hours a week (0 for none)"
        value={a.studyHours}
        onChange={(v) => set('studyHours', v)}
        step="0.5"
        max={80}
      />
      {a.studyHours > 0 ? (
        <>
          <DayPicker label="Days you study" value={a.studyDays} onChange={(v) => set('studyDays', v)} />
          <Input label="Study time" type="time" value={a.studyTime} onChange={(v) => set('studyTime', v)} />
          <small>Your hours are split across these days. You can move or add study blocks any time.</small>
        </>
      ) : null}
      {nav}
    </section>
  );
}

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
  const food = a.track.food !== 'off',
    habits = a.track.habits;
  return (
    <section className="card">
      <h1 className="h2">{food ? 'Food and goal' : habits ? 'Habits and goal' : 'Your goal'}</h1>
      {food ? (
        <>
          <Suggest
            onUse={(v) => {
              setA((o) => ({ ...o, ...v }));
              toast('Targets filled in. You can still change them.');
            }}
          />
          <div className="grid2">
            <Num label="Calories a day" value={a.kcal} onChange={(v) => set('kcal', v)} max={20000} />
            <Num label="Protein a day (g)" value={a.protein} onChange={(v) => set('protein', v)} max={1000} />
            <Num label="Carbs a day (g)" value={a.carbs} onChange={(v) => set('carbs', v)} max={2000} />
            <Num label="Fat a day (g)" value={a.fat} onChange={(v) => set('fat', v)} max={1000} />
            <Num label="Fibre a day (g)" value={a.fibre} onChange={(v) => set('fibre', v)} max={500} />
          </div>
        </>
      ) : null}
      {habits ? (
        <>
          <div className="grid2">
            <Num
              label="Steps a day (0 to hide)"
              value={a.steps}
              onChange={(v) => set('steps', Math.round(v))}
              max={200000}
            />
            <Num
              label="Brisk minutes a week"
              value={a.brisk}
              onChange={(v) => set('brisk', Math.round(v))}
              max={10080}
            />
          </div>
          <DayPicker label="Weigh-in days" value={a.weighDays} onChange={(v) => set('weighDays', v)} />
        </>
      ) : null}
      <Input label="Plan start date" type="date" value={a.start} onChange={(v) => set('start', v)} />
      <Input label="Your goal, in your words" value={a.goal} onChange={(v) => set('goal', v)} max={200} />
      <small>
        These are starting points you can change any time in Settings. They are not medical advice. If you have a health
        condition, check your targets with your GP or a dietitian.
      </small>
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

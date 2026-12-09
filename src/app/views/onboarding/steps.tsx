// The set-up questions: what to track, your day, training, study, the goal and targets, and a check. The training
// and study steps, and the parts of the goal step, are left out for areas switched off.
import { createContext, useContext, useState, type ReactNode } from 'react';
import { dayFull, fmtD } from '../../../shared/model/dates.ts';
import { words } from '../../lib/words.ts';
import { buildPlan, defaultAnswers, planEndFrom, type SetupAnswers } from '../../lib/setup.ts';
import type { Block } from '../../../shared/model/types.ts';
import { timeOf } from '../../lib/plan.ts';
import { pos, span } from '../../lib/weekgrid.ts';
import { toast } from '../../lib/ui.ts';
import { Input } from '../../components/ui.tsx';
import { InfoButton } from '../../components/sheets/about.tsx';
import { DateField, TimeField } from '../../components/pickers.tsx';
import { dateLimits } from '../../lib/pickers.ts';

import { DayPicker, Num, Suggest, WEEK } from './fields.tsx';
import { TrackChoices } from '../more/track.tsx';
import { PlanLengthField } from '../../components/PlanLength.tsx';

export type SetAnswer = <K extends keyof SetupAnswers>(k: K, v: SetupAnswers[K]) => void;

/** Which step this is ("Step 2 of 5"), for the step's heading. */
export const StepNo = createContext('');
/**
 * A step's heading, focused on arrival. It starts with "Step 2 of 5: " for screen readers, as the focus lands on it
 * and passes over the step bar (G review r1a #2).
 */
function StepTitle({ children }: { children: ReactNode }): ReactNode {
  const n = useContext(StepNo);
  return (
    <h1 className="h2" tabIndex={-1}>
      {n ? <span className="sr">{n}: </span> : null}
      {children}
    </h1>
  );
}

/** A heading inside a part. */
const Sub = ({ children }: { children: ReactNode }): ReactNode => <h3>{children}</h3>;

/** A part of a combined step: its own heading under the step's, and no buttons. */
function Part({ title, info, children }: { title: string; info?: ReactNode; children: ReactNode }): ReactNode {
  return (
    <div className="part">
      {info ? (
        <div className="infoline">
          <h2 className="part-h">{title}</h2>
          {info}
        </div>
      ) : (
        <h2 className="part-h">{title}</h2>
      )}
      {children}
    </div>
  );
}

/** What to track. Parts of later steps for anything switched off are left out. */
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
      <StepTitle>What to track</StepTitle>
      <small>Switch on only what you use. You can change this any time.</small>
      <TrackChoices t={a.track} set={(p) => setA((o) => ({ ...o, track: { ...o.track, ...p } }))} />
      {nav}
    </section>
  );
}

/** A step of its own: a card with the step's heading (focused on arrival) and the Back and Next buttons. */
function StepCard({ title, children, nav }: { title: string; children: ReactNode; nav: ReactNode }): ReactNode {
  return (
    <section className="card">
      <StepTitle>{title}</StepTitle>
      {children}
      {nav}
    </section>
  );
}

/** Your day: waking, bedtime and work. */
export function DayStep({ a, set, nav }: { a: SetupAnswers; set: SetAnswer; nav: ReactNode }): ReactNode {
  return (
    <StepCard title="Your day" nav={nav}>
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
    </StepCard>
  );
}

/** Training, while it is tracked: the days you could go, when, and how often. */
export function TrainingStep({ a, set, nav }: { a: SetupAnswers; set: SetAnswer; nav: ReactNode }): ReactNode {
  return (
    <StepCard title="Training" nav={nav}>
      <DayPicker label="Days you could go to the gym" value={a.gymDays} onChange={(v) => set('gymDays', v)} />
      <div className="grid2">
        <TimeField label="Weekday time" value={a.gymWeekday} onChange={(v) => set('gymWeekday', v)} />
        <TimeField label="Weekend time" value={a.gymWeekend} onChange={(v) => set('gymWeekend', v)} />
        <Num label="Session length (min)" value={a.gymMins} onChange={(v) => set('gymMins', v)} max={240} />
        <Num label="Weights sessions a week" value={a.lifts} onChange={(v) => set('lifts', Math.round(v))} max={7} />
      </div>
      <Sub>A regular class</Sub>
      <div className="grid2">
        <Input
          label="Class name"
          value={a.className}
          onChange={(v) => set('className', v)}
          placeholder="e.g. Pilates"
          max={30}
        />
        <Num label="Classes a week" value={a.classes} onChange={(v) => set('classes', Math.round(v))} max={7} />
      </div>
      <small>Pick more days than you need: these are the days you could go, not the days you must.</small>
    </StepCard>
  );
}

/** Study, while it is tracked: hours a week, when, and an exam. Study is about time, not content. */
export function StudyStep({ a, set, nav }: { a: SetupAnswers; set: SetAnswer; nav: ReactNode }): ReactNode {
  return (
    <StepCard title="Your study" nav={nav}>
      <Num label="Study hours a week" value={a.studyHours} onChange={(v) => set('studyHours', v)} step="0.5" max={80} />
      {a.studyHours > 0 ? (
        <>
          <DayPicker label="Days you study" value={a.studyDays} onChange={(v) => set('studyDays', v)} />
          <TimeField label="Study time" value={a.studyTime} onChange={(v) => set('studyTime', v)} />
          <small>Your hours are split across these days. You can move or add study blocks any time.</small>
        </>
      ) : null}
      <Sub>Your exam</Sub>
      <div className="fieldstack">
        <Input
          label="Exam name"
          value={a.examName}
          onChange={(v) => set('examName', v)}
          placeholder="e.g. Practice Exam"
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
    </StepCard>
  );
}

/** The goal in your own words, when the plan starts and how long it runs. */
function GoalPart({ a, set }: { a: SetupAnswers; set: SetAnswer }): ReactNode {
  return (
    <Part title="Your goal">
      <Input
        label="Your goal, in your words"
        value={a.goal}
        onChange={(v) => set('goal', v)}
        max={200}
        placeholder="e.g. Get stronger, study steadily"
      />
      <DateField
        label="Plan start date"
        value={a.start}
        onChange={(v) => set('start', v)}
        {...dateLimits('start', a.start)}
      />
      <PlanLengthField
        weeks={a.weeks}
        start={a.start}
        exam={a.track.study ? a.exam : ''}
        onPick={(w) => set('weeks', w)}
      />
    </Part>
  );
}

/** Food targets: worked out from a few details, or typed in. */
function FoodPart({
  a,
  set,
  setA,
}: {
  a: SetupAnswers;
  set: SetAnswer;
  setA: (f: (o: SetupAnswers) => SetupAnswers) => void;
}): ReactNode {
  const [own, setOwn] = useState(false),
    [used, setUsed] = useState(false);
  // Targets that differ from the starting ones were chosen, even after going back to this step or hiding the numbers.
  const d0 = defaultAnswers(),
    chosen = (['kcal', 'protein', 'carbs', 'fat', 'fibre'] as const).some((k) => a[k] !== d0[k]);
  return (
    <Part title="Food targets">
      <Suggest
        kcal={a.track.kcal}
        onUse={(v) => {
          setA((o) => ({ ...o, ...v }));
          setUsed(true);
          toast('Targets filled in. You can still change them.');
        }}
      />
      {used || own || chosen ? (
        <p className="m0 num">
          Your targets: {a.track.kcal ? <b>{a.kcal} kcal</b> : null}
          {a.track.kcal ? ' and ' : null}
          <b>{a.protein} g protein</b> a day, {a.carbs} g carbs, {a.fat} g fat, {a.fibre} g fibre.
        </p>
      ) : (
        <p className="m0 num">
          Starting targets: {a.track.kcal ? `${a.kcal} kcal and ` : ''}
          {a.protein} g protein a day
        </p>
      )}
      <button type="button" className="chip self-start" aria-expanded={own} onClick={() => setOwn(!own)}>
        {own ? 'Hide the numbers' : 'Set my own numbers'}
      </button>
      {own ? (
        <div className="grid2">
          {a.track.kcal ? (
            <Num label="Calories a day" value={a.kcal} onChange={(v) => set('kcal', v)} max={20000} />
          ) : null}
          <Num label="Protein a day (g)" value={a.protein} onChange={(v) => set('protein', v)} max={1000} />
          <Num label="Carbs a day (g)" value={a.carbs} onChange={(v) => set('carbs', v)} max={2000} />
          <Num label="Fat a day (g)" value={a.fat} onChange={(v) => set('fat', v)} max={1000} />
          <Num label="Fibre a day (g)" value={a.fibre} onChange={(v) => set('fibre', v)} max={500} />
        </div>
      ) : null}
      <small>
        Starting points you can change any time, not medical advice. With a health condition, check your targets with
        your GP or a dietitian.
      </small>
    </Part>
  );
}

/** Daily habits: steps and brisk minutes, and weigh-in days, each when switched on. */
function HabitsPart({ a, set }: { a: SetupAnswers; set: SetAnswer }): ReactNode {
  const h = a.track.habits,
    w = a.track.weight;
  return (
    <Part
      title={h ? 'Daily habits' : 'Weigh-ins'}
      info={
        <InfoButton
          title={h ? 'About daily habits' : 'About weigh-ins'}
          lines={[
            h ? 'Set steps a day to 0 to leave steps out.' : '',
            w ? 'Only the weekly average weight counts, so a single day never matters.' : '',
          ].filter(Boolean)}
        />
      }
    >
      {h ? (
        <div className="grid2">
          <Num label="Steps a day" value={a.steps} onChange={(v) => set('steps', Math.round(v))} max={200000} />
          <Num label="Brisk minutes a week" value={a.brisk} onChange={(v) => set('brisk', Math.round(v))} max={10080} />
        </div>
      ) : null}
      {w ? <DayPicker label="Weigh-in days" value={a.weighDays} onChange={(v) => set('weighDays', v)} /> : null}
    </Part>
  );
}

/** The goal and plan length, then food targets and daily habits when they are switched on. */
export function PlanStep({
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
  return (
    <section className="card">
      <StepTitle>Goal and targets</StepTitle>
      <GoalPart a={a} set={set} />
      {a.track.food !== 'off' ? <FoodPart a={a} set={set} setA={setA} /> : null}
      {a.track.habits || a.track.weight ? <HabitsPart a={a} set={set} /> : null}
      {nav}
    </section>
  );
}

type Key = 'gym' | 'study' | 'routine' | 'note' | 'mark';
const LEGEND: { k: Key; l: string }[] = [
  { k: 'gym', l: 'Training' },
  { k: 'study', l: 'Study' },
  { k: 'routine', l: 'Routine' },
  { k: 'note', l: 'Work' },
  { k: 'mark', l: 'Wake-up, bedtime and other set times' },
];
/** Which key item a block belongs to. A block with no end time is a marker. */
const keyOf = (x: Block): Key =>
  !x.e ? 'mark' : x.kind === 'free' ? 'note' : x.kind === 'optional' ? 'routine' : (x.kind as Key);
/** The week as seven bars from 6am to midnight, one per day, with each block where it falls. Each day is also
 *  written out for screen readers. */
function WeekGrid({ schedule }: { schedule: Record<number, Block[]> }): ReactNode {
  // The key lists only what is in the week.
  const used = new Set<Key>();
  for (const d of WEEK) for (const x of schedule[d] ?? []) if (x.s) used.add(keyOf(x));
  return (
    <div className="wgrid">
      <div className="wgrid-hours" aria-hidden="true">
        <b />
        <span>
          {(['06:00', '12:00', '18:00', '23:59'] as const).map((t, i) => (
            <i key={t} style={{ left: `${pos(t) ?? 0}%` }}>
              {['6am', '12pm', '6pm', '12am'][i]}
            </i>
          ))}
        </span>
      </div>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="wgrid-days" role="list">
        {WEEK.map((d) => {
          const list = (schedule[d] ?? []).filter((x) => x.s);
          return (
            <li key={d}>
              <b aria-hidden="true">{dayFull(d).slice(0, 3)}</b>
              <span className="wgrid-bar" aria-hidden="true">
                {list.map((x, i) => {
                  if (!x.e) {
                    // The day's last marker (bedtime) before 6am is after midnight; any other is early in the morning.
                    const p = pos(x.s, i === list.length - 1);
                    return p === null ? null : (
                      <i key={x.id} className="wk-mark" style={{ left: `${Math.min(99.5, p)}%` }} />
                    );
                  }
                  const at = span(x.s, x.e);
                  return at ? (
                    <i key={x.id} className={`wk-${keyOf(x)}`} style={{ left: `${at.left}%`, width: `${at.width}%` }} />
                  ) : null;
                })}
              </span>
              <span className="sr">
                {dayFull(d)}:{' '}
                {list.length ? list.map((x) => `${timeOf(x, '')} ${x.label}`).join(', ') : 'nothing planned'}
              </span>
            </li>
          );
        })}
      </ul>
      <ul className="wgrid-key" aria-hidden="true">
        {LEGEND.filter((x) => used.has(x.k)).map((x) => (
          <li key={x.k}>
            <i className={`wk-${x.k}`} />
            {x.l}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The week the answers make, before it is saved. */
export function CheckStep({ a, nav }: { a: SetupAnswers; nav: ReactNode }): ReactNode {
  const plan = buildPlan(a),
    s = plan.settings,
    tr = s.track;
  const week = [
    tr.train ? `${words(s.lifts)} weights ${s.lifts === 1 ? 'session' : 'sessions'}` : '',
    tr.train && s.pilates
      ? `${words(s.pilates)} ${s.className && s.className !== 'Class' ? `${s.className} ` : ''}${s.pilates === 1 ? 'class' : 'classes'}`
      : '',
    tr.study && s.studyMin ? `${s.studyMin} h study` : '',
    tr.habits && s.brisk ? `${s.brisk} brisk minutes` : '',
  ].filter(Boolean);
  return (
    <section className="card">
      <StepTitle>Check your plan</StepTitle>
      <small>The week you start with. You can change any of it later.</small>
      <WeekGrid schedule={plan.schedule} />
      {week.length ? <p className="m0 num">Each week: {week.join(', ')}.</p> : null}
      <p className="m0 num">
        {s.weeks} weeks, ending {fmtD(planEndFrom(a.start, s.weeks))}
        {s.exam ? `, ${s.examName ? `${s.examName} on` : 'exam on'} ${fmtD(s.exam)}` : ''}.
      </p>
      {s.track.food === 'off' ? null : (
        <p className="m0 num">
          Each day: {s.track.kcal ? `${s.kcal} kcal and ` : ''}
          {s.protein} g protein
          {s.track.food === 'mfp' ? ', from your MyFitnessPal totals' : ''}.
        </p>
      )}
      {nav}
    </section>
  );
}

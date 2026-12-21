// Phase L2: each area's own set-up, in place on its tab the first time it is opened (Planner's on Plan week), and
// Today's quiet "Finish setting up …" rows. Every card starts filled in from the plan as it is (set-up's usual answers
// for a new plan, and Planner from the areas already set up), so Done with nothing changed keeps the plan as it is.
import { exerciseOf } from '../../../shared/model/exerciseplan.ts';
import { GymDays } from './GymDays.tsx';
import { useState, type ReactNode } from 'react';
import { answersNow, fixedNow, fixedText } from '../../lib/changes/setup.ts';
import type { Block, SetupArea } from '../../../shared/model/types.ts';
import { addD, dayFull, dow, today, wkStart } from '../../../shared/model/dates.ts';
import { isWorkBlock, workBlocks, type WorkHours } from '../../../shared/model/work.ts';
import { workNow } from '../../lib/workplan.ts';
import { WorkEditor } from '../../components/WorkEditor.tsx';
import { cleanAnswers, recommend, type SplitCard } from '../../../shared/model/trainer.ts';
import { liftLevel, SPLITS, type SplitKey, splitsForDays } from '../../../shared/model/splits.ts';
import { ageNow } from '../../lib/born.ts';
import { MAX_NAME } from '../../../shared/model/validate.ts';
import { MAX_EXAMS } from '../../../shared/model/studyplans.ts';
import { AREA_NAME, liftsNow } from '../../lib/areas.ts';
import { DIET_NAME, DIETS } from '../../lib/diet.ts';
import { cfg } from '../../lib/docs.ts';
import { type PlannerAnswers, plannerFrom, plannerNext, type SetupAnswers } from '../../lib/setup.ts';
import { timeOf } from '../../lib/plan.ts';
import { dateLimits } from '../../lib/pickers.ts';
import { pos, span } from '../../lib/weekgrid.ts';
import * as A from '../../lib/actions.ts';
import { ChoiceRows, FormError, Input, RadioGrid, RowBtn } from '../../components/ui.tsx';
import { DateField, TimeField } from '../../components/pickers.tsx';
import { InfoButton } from '../../components/sheets/about.tsx';
import { PlanLengthField } from '../../components/PlanLength.tsx';
import { WeighInChoice } from '../../components/WeighIn.tsx';
import { weighFreq } from '../../lib/weighins.ts';
import { DayPicker, Num, WEEK } from '../onboarding/fields.tsx';
import { buildCtx, gatesNow } from '../../lib/health.ts';
import * as HW from '../../lib/healthwords.ts';
import { FOOD } from '../settings/track.tsx';
import { FoodPart, Part, type SetAll, type SetAnswer, TrainerPart } from '../onboarding/steps.tsx';

type Act = NonNullable<SetupAnswers['cardioAct']>;
const ACTS: { v: Act; l: string }[] = [
  { v: 'run', l: 'Run' },
  { v: 'cycle', l: 'Cycle' },
  { v: 'swim', l: 'Swim' },
  { v: 'row', l: 'Row' },
];

/** Puts the focus on the screen's heading once the card has gone, so a screen reader carries on from the top. */
function afterDone(): void {
  requestAnimationFrame(() => {
    // The tab is drawn afresh in place of the card: show it from its top, not where Done was.
    window.scrollTo(0, 0);
    const h = document.querySelector<HTMLElement>('#app h1');
    if (h && !h.hasAttribute('tabindex')) h.tabIndex = -1;
    h?.focus({ preventScroll: true });
  });
}

/** The card around an area's set-up: its heading, the answers, a problem if there is one, and Done. */
function SetupCard(p: { area: SetupArea; children: ReactNode; onDone: () => boolean }): ReactNode {
  const id = `su-${p.area}`;
  return (
    <section className="card setupcard" aria-labelledby={id}>
      <h2 id={id} className="title2" tabIndex={-1}>
        Set up {AREA_NAME[p.area]}
      </h2>
      {p.children}
      <FormError at={`setup-${p.area}`} />
      <button
        type="button"
        className="btn"
        onClick={() => {
          if (p.onDone()) afterDone();
        }}
      >
        Done
      </button>
    </section>
  );
}

/** A switch row inside a set-up card. */
function SwitchRow(p: { id: string; t: string; d: string; on: boolean; flip: () => void }): ReactNode {
  return (
    <ul className="rows">
      <li className="row">
        <button
          type="button"
          className="rowbtn"
          role="switch"
          aria-checked={p.on}
          aria-labelledby={`${p.id}-t`}
          aria-describedby={`${p.id}-d`}
          onClick={p.flip}
        >
          <span className="lbl">
            <b id={`${p.id}-t`}>{p.t}</b>
            <small id={`${p.id}-d`}>{p.d}</small>
          </span>
          <span className={`switch${p.on ? ' on' : ''}`} aria-hidden="true" />
        </button>
      </li>
    </ul>
  );
}

/** A choice with its label shown above it, as the other fields have (the control is named by the same words). */
function Field({ label, children }: { label: string; children: ReactNode }): ReactNode {
  return (
    <div className="f">
      <span aria-hidden="true">{label}</span>
      {children}
    </div>
  );
}

/** One area's answers, kept while its card is on screen. */
function useAnswers(): [SetupAnswers, SetAnswer, SetAll] {
  const [a, setA] = useState<SetupAnswers>(() => answersNow());
  const set: SetAnswer = (k, v) => setA((o) => ({ ...o, [k]: v }));
  return [a, set, setA];
}

/** The one-line facts of a split, as set-up's picker shows them. */
const factLine = (c: SplitCard | undefined): string =>
  c ? `Each muscle ${c.perMuscle.toLowerCase()} · about ${c.sessionMins} min` : '';
/** Phase L4, the split picker in set-up: for 2 to 6 workouts a week, the suggested prebuilt split and the others for
 *  that many days (splits.ts), or the workouts as they are. The trainer below asks more and can choose any split. */
function SplitPart({ a, setA }: { a: SetupAnswers; setA: SetAll }): ReactNode {
  const n = Math.round(a.lifts),
    g = gatesNow();
  if (n < 1 || n > 6) return null;
  // Health answers (20 Dec, Q7): under a stop no split is suggested; the workouts stay as they are.
  if (g.stop) return <p className="callout">{g.until ? HW.stopUntil(g.until) : HW.STOP}</p>;
  // As set-up's picker offers them (16 Dec review): one day too, and none marked not for beginners after the first.
  const ta = cleanAnswers({ ...(a.trainer ?? {}), days: n }),
    ids = splitsForDays(n, liftLevel(ta.level, ageNow())).filter(
      (k, i) => i === 0 || !(ta.level === 'new' && SPLITS[k].notNew),
    ),
    cards = recommend(ta, ageNow(), buildCtx()).cards;
  return (
    <Field label="Split">
      <ChoiceRows label="Split" className="group">
        {ids.map((id, i) => (
          <RowBtn
            key={id}
            title={SPLITS[id].name}
            meta={`${i === 0 ? 'Suggested · ' : ''}${factLine(cards.find((c) => c.id === id))}`}
            checked={a.split === id}
            onClick={() => setA((o) => ({ ...o, trainer: ta, split: id, lifts: SPLITS[id].days }))}
          />
        ))}
        <RowBtn
          title="Keep my workouts"
          checked={!a.split || !ids.includes(a.split as SplitKey)}
          onClick={() => setA((o) => ({ ...o, split: null }))}
        />
      </ChoiceRows>
    </Field>
  );
}

/** Exercise: workouts a week (or the personal trainer's split), how long training runs, a class, an optional cardio
 *  plan, and steps a day. */
function ExerciseSetup(): ReactNode {
  const [a, set, setA] = useAnswers(),
    t = today(),
    // A cardio plan's fixed sessions are the fewest sessions a week it can have (None stops the plan).
    fixed = fixedNow();
  return (
    <SetupCard area="exercise" onDone={() => A.finishSetup('exercise', a)}>
      <Part title="Weight training">
        <Num
          label="Workouts a week"
          value={a.lifts}
          onChange={(v) => setA((o) => ({ ...o, lifts: Math.round(v), split: null }))}
          max={7}
        />
        <SplitPart a={a} setA={setA} />
        <TrainerPart a={a} setA={setA} />
        {/* Ongoing (no end date) unless a length is picked: then training runs to a date (Phase K). */}
        <PlanLengthField
          label="How long training runs"
          ongoing
          weeks={a.dated ? a.weeks : 0}
          start={t}
          exam={a.track.study ? a.exam : ''}
          onPick={(w) => (w ? setA((o) => ({ ...o, dated: true, weeks: w })) : set('dated', false))}
        />
      </Part>
      <Part title="Cardio and classes">
        <Field label="Cardio sessions a week">
          <div className="cardiobox">
            <RadioGrid
              label="Cardio sessions a week"
              className="seg tap"
              items={[0, 1, 2, 3, 4, 5].map((v) => ({ v, l: v ? String(v) : 'None', off: v > 0 && v < fixed }))}
              value={a.cardio ?? 0}
              onPick={(v) => set('cardio', v)}
            />
            {fixed ? <small>{fixedText(fixed)}</small> : null}
          </div>
        </Field>
        {a.cardio ? (
          <Field label="Activity">
            <RadioGrid
              label="Activity"
              className="seg tap"
              items={ACTS}
              value={a.cardioAct ?? 'run'}
              onPick={(v) => set('cardioAct', v)}
            />
          </Field>
        ) : null}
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
      </Part>
      <Part title="Steps">
        <Num label="Steps a day" value={a.steps} onChange={(v) => set('steps', Math.round(v))} max={200000} />
        <small>Set it to 0 to leave steps out.</small>
      </Part>
    </SetupCard>
  );
}

/** Study: the study plan's name, a daily or weekly target, and its exams if it has any (Phase L5: more than one). */
function StudySetup(): ReactNode {
  const [a, set] = useAnswers(),
    daily = a.studyTarget === 'daily',
    more = a.moreExams ?? [],
    setMore = (v: NonNullable<SetupAnswers['moreExams']>): void => set('moreExams', v);
  return (
    <SetupCard area="study" onDone={() => A.finishSetup('study', a)}>
      <Part title="Your study plan">
        <Input
          label="Plan name"
          value={a.planName ?? ''}
          onChange={(v) => set('planName', v)}
          placeholder="e.g. Course A"
          max={MAX_NAME}
        />
        <Field label="Target">
          <RadioGrid
            label="Target"
            className="seg tap"
            items={[
              { v: 'daily', l: 'Daily' },
              { v: 'weekly', l: 'Weekly' },
            ]}
            value={a.studyTarget ?? 'weekly'}
            onPick={(v: 'daily' | 'weekly') => set('studyTarget', v)}
          />
        </Field>
        {daily ? (
          <>
            <Num
              label="Minutes a study day"
              value={a.dailyMins ?? 60}
              onChange={(v) => set('dailyMins', Math.round(v))}
              max={1440}
            />
            <DayPicker label="Days you study" value={a.studyDays} onChange={(v) => set('studyDays', v)} />
          </>
        ) : (
          <Num label="Hours a week" value={a.studyHours} onChange={(v) => set('studyHours', v)} step="0.5" max={168} />
        )}
      </Part>
      <Part title="Exams (optional)">
        <div className="fieldstack">
          <Input
            label="Exam name"
            value={a.examName}
            onChange={(v) => set('examName', v)}
            placeholder="e.g. Part A"
            max={MAX_NAME}
          />
          <DateField
            label="Exam date"
            value={a.exam}
            onChange={(v) => set('exam', v)}
            optional
            {...dateLimits('exam', a.exam)}
          />
        </div>
        {/* Phase L5: a plan can have more than one exam (Part A and Part B). */}
        {more.map((x, i) => (
          <div className="fieldstack" key={i}>
            <Input
              label={`Exam ${i + 2} name`}
              value={x.name}
              onChange={(v) => setMore(more.map((y, j) => (j === i ? { ...y, name: v } : y)))}
              placeholder="e.g. Part B"
              max={MAX_NAME}
            />
            <DateField
              label={`Exam ${i + 2} date`}
              value={x.date}
              onChange={(v) => setMore(more.map((y, j) => (j === i ? { ...y, date: v } : y)))}
              optional
              {...dateLimits('exam', x.date)}
            />
            <button
              type="button"
              className="btn text sm self-start"
              onClick={() => setMore(more.filter((_, j) => j !== i))}
            >
              Remove exam {i + 2}
            </button>
          </div>
        ))}
        {more.length < MAX_EXAMS - 1 ? (
          <button
            type="button"
            className="btn text sm self-start"
            onClick={() => setMore([...more, { name: '', date: '' }])}
          >
            Add another exam
          </button>
        ) : null}
      </Part>
      <small>Studying for more than one thing? Add more plans on the Study tab once this is done.</small>
    </SetupCard>
  );
}

/** Diet: the diet type, meal suggestions, how food is logged, the day's targets and the weigh-in days. */
function DietSetup(): ReactNode {
  const [a, set, setA] = useAnswers(),
    track = (p: Partial<SetupAnswers['track']>): void => setA((o) => ({ ...o, track: { ...o.track, ...p } }));
  return (
    <SetupCard area="diet" onDone={() => A.finishSetup('diet', a)}>
      <Part title="What you eat">
        <ChoiceRows label="Diet" className="group">
          {DIETS.map((v) => (
            <RowBtn
              key={v}
              title={DIET_NAME[v]}
              checked={(a.diet ?? 'vegetarian') === v}
              onClick={() => set('diet', v)}
            />
          ))}
        </ChoiceRows>
        <SwitchRow
          id="su-ideas"
          t="Meal suggestions"
          d="Ideas for each meal. Off: you just log what you eat"
          on={a.mealIdeas !== false}
          flip={() => set('mealIdeas', a.mealIdeas === false)}
        />
        <ChoiceRows label="How you log food" className="group">
          {FOOD.map((f) => (
            <RowBtn
              key={f.k}
              title={f.t}
              meta={f.d}
              checked={(a.track.food === 'mfp' ? 'mfp' : 'meals') === f.k}
              onClick={() => track({ food: f.k })}
            />
          ))}
        </ChoiceRows>
        <SwitchRow
          id="su-kcal"
          t="Show calories"
          d="Off for protein only"
          on={a.track.kcal}
          flip={() => track({ kcal: !a.track.kcal })}
        />
      </Part>
      <FoodPart a={a} set={set} setA={setA} />
      {a.track.weight ? (
        <Part
          title="Weigh-ins"
          info={
            <InfoButton
              title="About weigh-ins"
              lines={['Only the weekly average weight counts, so a single day never matters.']}
            />
          }
        >
          {/* How often first (16 Dec), as on the Weigh-ins page. */}
          <WeighInChoice freq={weighFreq(a.weighDays)} days={a.weighDays} onPick={(v) => set('weighDays', v)} />
        </Part>
      ) : null}
    </SetupCard>
  );
}

/** Planner: waking and bedtime, work, and the gym's days and times when Exercise is on, with the week they make. */
function PlannerSetup(): ReactNode {
  // C5: with a gym split, the gym days are the split's (one place for them), in session order.
  const split = liftsNow() ? exerciseOf(cfg()).plan?.split : undefined,
    [p, setP] = useState<PlannerAnswers>(() => {
      const from = plannerFrom(cfg().schedule);
      return split ? { ...from, gymDays: [...split.weekdays] } : from;
    }),
    // Phase L3: work as its own hours (the same each week, a rota, or changing every week), pre-filled from the plan.
    [w, setW] = useState<WorkHours>(() => workNow(cfg())),
    set = <K extends keyof PlannerAnswers>(k: K, v: PlannerAnswers[K]): void => setP((o) => ({ ...o, [k]: v })),
    gym = liftsNow(),
    ws = wkStart(today());
  return (
    <SetupCard area="planner" onDone={() => A.finishSetup('planner', { ...p, work: w })}>
      <Part title="Your day">
        <div className="grid2">
          <TimeField label="Wake up" value={p.wake} onChange={(v) => set('wake', v)} />
          <TimeField label="Go to bed" value={p.bed} onChange={(v) => set('bed', v)} />
        </div>
      </Part>
      <Part title="Work">
        <WorkEditor w={w} set={setW} idp="su-wk" next={false} />
        <small>Work shows on your schedule for planning. It never needs ticking.</small>
      </Part>
      {gym ? (
        <Part title="Gym">
          {split ? (
            <GymDays
              label="Gym days"
              days={p.gymDays}
              n={split.weekdays.length}
              hint="Same days as Your workouts in Exercise."
              onChange={(v) => set('gymDays', v)}
            />
          ) : (
            <DayPicker label="Days you could go to the gym" value={p.gymDays} onChange={(v) => set('gymDays', v)} />
          )}
          <div className="grid2">
            <TimeField label="Weekday time" value={p.gymWeekday} onChange={(v) => set('gymWeekday', v)} />
            <TimeField label="Weekend time" value={p.gymWeekend} onChange={(v) => set('gymWeekend', v)} />
          </div>
          <Num label="Session length (min)" value={p.gymMins} onChange={(v) => set('gymMins', v)} max={240} />
        </Part>
      ) : null}
      <Part title="Your week">
        {/* This week, with the work the hours give each day. */}
        <WeekGrid
          schedule={withWork(
            plannerNext(cfg().schedule, { ...p, workDays: [] }, gym, () => ''),
            w,
            ws,
          )}
        />
      </Part>
    </SetupCard>
  );
}

/** A week's schedule with each day's work from the hours (the week of `ws`), in place of any "Work" blocks. */
export function withWork(sc: Record<number, Block[]>, w: WorkHours, ws: string): Record<number, Block[]> {
  const out: Record<number, Block[]> = {};
  for (let i = 0; i < 7; i++) {
    const d = addD(ws, i),
      day = dow(d);
    const list = (sc[day] ?? []).filter((b) => !isWorkBlock(b));
    // After waking (first), never after bedtime (last, perhaps after midnight): the grid reads the last marker so.
    out[day] = [...list.slice(0, 1), ...workBlocks(w, d).filter((b) => b.s), ...list.slice(1)];
  }
  return out;
}

/** An area's set-up card. */
export function AreaSetup({ area }: { area: SetupArea }): ReactNode {
  if (area === 'exercise') return <ExerciseSetup />;
  if (area === 'study') return <StudySetup />;
  if (area === 'diet') return <DietSetup />;
  return <PlannerSetup />;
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
/** The week as seven bars from 6am to midnight, one per day, with each block where it falls (it was set-up's "Check
 *  your plan"). Each day is also written out for screen readers. */
export function WeekGrid({
  schedule,
  text,
  train,
}: {
  schedule: Record<number, Block[]>;
  /** Each day in words, in place of its timed blocks (the last look: untimed study is in the words only). */
  text?: Record<number, string>;
  /** The key's word for training ("Training, cardio and walks" when cardio is drawn with it). */
  train?: string;
}): ReactNode {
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
                    const at = pos(x.s, i === list.length - 1);
                    return at === null ? null : (
                      <i key={`${x.label}${i}`} className="wk-mark" style={{ left: `${Math.min(99.5, at)}%` }} />
                    );
                  }
                  const at = span(x.s, x.e);
                  return at ? (
                    <i
                      key={`${x.label}${i}`}
                      className={`wk-${keyOf(x)}`}
                      style={{ left: `${at.left}%`, width: `${at.width}%` }}
                    />
                  ) : null;
                })}
              </span>
              <span className="sr">
                {text?.[d] ??
                  `${dayFull(d)}: ${list.length ? list.map((x) => `${timeOf(x, '')} ${x.label}`).join(', ') : 'nothing planned'}`}
              </span>
            </li>
          );
        })}
      </ul>
      <ul className="wgrid-key" aria-hidden="true">
        {LEGEND.filter((x) => used.has(x.k)).map((x) => (
          <li key={x.k}>
            <i className={`wk-${x.k}`} />
            {x.k === 'gym' && train ? train : x.l}
          </li>
        ))}
      </ul>
    </div>
  );
}

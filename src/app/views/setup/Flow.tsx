// First run phase 1 (15 Dec): the set-up flow after About you, one area per screen (lib/flow.ts), then the last look.
// Every question starts unanswered; Next says what is missing. No Later, no toasts inside the flow.
import { unitsNow } from '../../lib/units.ts';
import { useEffect, useState, type ReactNode } from 'react';
import { ALLERGEN_NAME, ALLERGENS, type Allergen } from '../../../shared/model/meals.ts';
import { DIET_NAME } from '../../../shared/model/diet.ts';
import type { Diet } from '../../../shared/model/prefs.ts';
import { SPLITS } from '../../../shared/model/splits.ts';
import type { SetupArea } from '../../../shared/model/types.ts';
import { wkStart, today } from '../../../shared/model/dates.ts';
import { MAX_NAME } from '../../../shared/model/validate.ts';
import { cfg } from '../../lib/docs.ts';
import { exerciseOf } from '../../../shared/model/exerciseplan.ts';
import * as F from '../../lib/flow.ts';
import { GluteSwitch, SplitPicker } from './SplitPicker.tsx';
import { WeighInChoice } from '../../components/WeighIn.tsx';
import { dateLimits } from '../../lib/pickers.ts';
import { AIM, type Aim, DAY, type DayKind, SESSIONS, type Sessions } from '../../lib/setup.ts';
import { CalcResult, KeepSwitch, paceItems } from '../../components/CalcParts.tsx';
import { studyPlans } from '../../lib/studyplans.ts';
import { RadioGrid, Input } from '../../components/ui.tsx';
import { BornField, DateField, TimeField } from '../../components/pickers.tsx';
import { ageFrom } from '../../lib/born.ts';
import { WorkEditor } from '../../components/WorkEditor.tsx';
import { DayPicker, Num } from '../onboarding/fields.tsx';
import { KcalAsk } from '../../components/KcalAsk.tsx';
import { kcalCheck, kcalInUse } from '../../lib/kcalfloor.ts';
import { Part } from '../onboarding/steps.tsx';
import { WeekGrid, withWork } from './AreaSetup.tsx';
import { workNow } from '../../lib/workplan.ts';

const NAME: Record<SetupArea, string> = {
  exercise: 'Exercise',
  diet: 'Nutrition',
  study: 'Study',
  planner: 'Your week',
};
const DIET_ORDER: readonly Diet[] = ['any', 'pescatarian', 'vegetarian', 'vegan'];
const dietLabel = (d: Diet): string => (d === 'any' ? 'Everything' : DIET_NAME[d]);

/** A one-of choice laid out as a full-width segmented row (44px or more to tap). */
function Seg<T extends string | number>(p: {
  label: string;
  items: readonly { v: T; l: string }[];
  value: T | null;
  onPick: (v: T) => void;
  wrap?: boolean;
}): ReactNode {
  return (
    <div className="f">
      <span className="flab" aria-hidden="true">
        {p.label}
      </span>
      {/* Many or long choices wrap as chips (as About you's Sex); a few short ones are a segmented row. */}
      <RadioGrid
        label={p.label}
        items={p.items}
        value={p.value}
        onPick={p.onPick}
        {...(p.wrap ? { wrap: true } : { className: 'seg tap' })}
      />
    </div>
  );
}
/** Times as chips, with Other for any time (a time box). */
function TimeChips(p: {
  label: string;
  times: readonly string[];
  value: string;
  onPick: (v: string) => void;
}): ReactNode {
  const [other, setOther] = useState(!!p.value && !p.times.includes(p.value));
  return (
    <div className="f">
      <span className="flab" aria-hidden="true">
        {p.label}
      </span>
      <RadioGrid
        label={p.label}
        wrap
        items={[...p.times.map((t) => ({ v: t, l: t })), { v: 'other', l: 'Other' }]}
        value={other ? 'other' : p.value || null}
        onPick={(v) => {
          if (v === 'other') setOther(true);
          else {
            setOther(false);
            p.onPick(v);
          }
        }}
      />
      {other ? <TimeField label={`${p.label}: other time`} value={p.value} onChange={p.onPick} /> : null}
    </div>
  );
}

function ExerciseStep({ d, set }: { d: F.ExDraft; set: (d: F.ExDraft) => void }): ReactNode {
  const choices = F.splitChoices(d),
    // The switch's fact is for the split chosen, or the one "I'll build my own" starts from.
    gluteFor = d.split && d.split !== 'own' ? d.split : choices[0];
  return (
    <>
      <Seg
        label="Workouts a week"
        items={[1, 2, 3, 4, 5, 6].map((v) => ({ v, l: String(v) }))}
        value={d.lifts}
        onPick={(v) => set({ ...d, lifts: v, split: d.split === 'own' ? 'own' : null })}
      />
      <Seg
        label="Where do you train?"
        items={[
          { v: 'gym', l: 'Gym' },
          { v: 'home', l: 'Home' },
          { v: 'both', l: 'Both' },
        ]}
        value={d.place}
        onPick={(v: F.Place) => set({ ...d, place: v, split: d.split === 'own' ? 'own' : null })}
      />
      <Seg
        label="Experience"
        items={[
          { v: 'new', l: 'New' },
          { v: 'some', l: 'Some' },
          { v: 'experienced', l: 'Lots' },
        ]}
        value={d.level}
        onPick={(v: NonNullable<F.ExDraft['level']>) =>
          set({ ...d, level: v, split: d.split === 'own' ? 'own' : null })
        }
      />
      <Seg
        label="What you want from training"
        wrap
        items={[
          { v: 'strength', l: 'Get stronger' },
          { v: 'muscle', l: 'Build muscle' },
          { v: 'general', l: 'General fitness' },
        ]}
        value={d.aim ?? null}
        onPick={(v: NonNullable<F.ExDraft['aim']>) => set({ ...d, aim: v })}
      />
      {d.lifts && d.place && d.level && d.aim ? (
        <>
          <SplitPicker a={F.trainerOf(d)} options={choices} value={d.split} onPick={(v) => set({ ...d, split: v })} />
          {gluteFor ? (
            <div className="list">
              <GluteSwitch a={F.trainerOf(d)} id={gluteFor} flip={() => set({ ...d, glutes: !d.glutes })} />
            </div>
          ) : null}
        </>
      ) : null}
      <Seg
        label="Track a daily step goal?"
        items={[
          { v: 'yes', l: 'Yes' },
          { v: 'no', l: 'Not now' },
        ]}
        value={d.steps}
        onPick={(v: 'yes' | 'no') => set({ ...d, steps: v })}
      />
      {d.steps === 'yes' ? (
        <Seg
          label="Steps a day"
          wrap
          items={[5000, 7500, 10000, 12500].map((v) => ({ v, l: v.toLocaleString('en-GB') }))}
          value={d.stepGoal}
          onPick={(v) => set({ ...d, stepGoal: v })}
        />
      ) : null}
    </>
  );
}

/** A time as hours and minutes (owner, 16 Dec: study was minutes only). Two boxes, read as "Hours a week" and
 *  "Minutes a week"; the value is in minutes. */
function Duration(p: { label: string; mins: number; maxH: number; onChange: (mins: number) => void }): ReactNode {
  const [h, setH] = useState(() => Math.floor(p.mins / 60)),
    [m, setM] = useState(() => p.mins % 60),
    put = (hh: number, mm: number): void => {
      setH(hh);
      setM(mm);
      // Never more than the hours allowed in all (review: 24 h and 59 min went over a day).
      p.onChange(Math.min(p.maxH * 60, Math.max(0, Math.round(hh * 60 + mm))));
    };
  return (
    <div className="grid2">
      <Num label={`Hours ${p.label}`} value={h} blank onChange={(v) => put(Math.floor(v), m)} max={p.maxH} />
      <Num label={`Minutes ${p.label}`} value={m} blank onChange={(v) => put(h, Math.round(v))} max={59} />
    </div>
  );
}

/** Height and weight in the units the person uses (owner, 16 Dec): cm or feet and inches, kg or stone and pounds.
 *  Kept in cm and kg. */
function BodyUnits({ d, set }: { d: F.DietDraft; set: (d: F.DietDraft) => void }): ReactNode {
  // Starting from Settings → Units (16 Dec); what is picked here fills that in.
  const hu = d.hUnit ?? unitsNow().h,
    wu = d.wUnit ?? (unitsNow().w === 'kg' ? 'kg' : 'st');
  return (
    <>
      <Seg
        label="Height in"
        items={[
          { v: 'cm', l: 'cm' },
          { v: 'ft', l: 'ft and in' },
        ]}
        value={hu}
        onPick={(v: 'cm' | 'ft') => set({ ...d, hUnit: v, height: null, ft: null, inch: null })}
      />
      {hu === 'cm' ? (
        <Num label="Height (cm)" value={d.height ?? 0} blank onChange={(v) => set({ ...d, height: v })} max={250} />
      ) : (
        <div className="grid2">
          <Num
            label="Feet"
            value={d.ft ?? 0}
            blank
            onChange={(v) => set({ ...d, ft: v, height: F.fromFeet(v, d.inch) })}
            max={8}
          />
          <Num
            label="Inches"
            value={d.inch ?? 0}
            blank
            onChange={(v) => set({ ...d, inch: v, height: F.fromFeet(d.ft, v) })}
            step="0.1"
            max={11.9}
          />
        </div>
      )}
      <Seg
        label="Weight in"
        items={[
          { v: 'kg', l: 'kg' },
          { v: 'st', l: 'st and lb' },
        ]}
        value={wu}
        onPick={(v: 'kg' | 'st') => set({ ...d, wUnit: v, weight: null, st: null, lb: null })}
      />
      {wu === 'kg' ? (
        <Num label="Weight (kg)" value={d.weight ?? 0} blank onChange={(v) => set({ ...d, weight: v })} max={400} />
      ) : (
        <div className="grid2">
          <Num
            label="Stone"
            value={d.st ?? 0}
            blank
            onChange={(v) => set({ ...d, st: v, weight: F.fromStone(v, d.lb) })}
            max={60}
          />
          <Num
            label="Pounds"
            value={d.lb ?? 0}
            blank
            onChange={(v) => set({ ...d, lb: v, weight: F.fromStone(d.st, v) })}
            step="0.1"
            max={13.9}
          />
        </div>
      )}
    </>
  );
}

function DietStep({ d, set }: { d: F.DietDraft; set: (d: F.DietDraft) => void }): ReactNode {
  const al = d.allergens,
    flip = (a: Allergen): void => {
      const now = al ?? [];
      set({ ...d, allergens: now.includes(a) ? now.filter((x) => x !== a) : [...now, a] });
    },
    r = d.targets === 'calc' ? F.calcResult(d) : null;
  return (
    <>
      <Seg
        label="What do you eat?"
        wrap
        items={DIET_ORDER.map((v) => ({ v, l: dietLabel(v) }))}
        value={d.diet}
        onPick={(v) => set({ ...d, diet: v })}
      />
      <div className="f">
        <span className="flab" aria-hidden="true">
          Allergies
        </span>
        <div className="chips" role="group" aria-label="Allergies">
          <button
            type="button"
            className={`chip${al && !al.length ? ' on' : ''}`}
            aria-pressed={!!al && !al.length}
            onClick={() => set({ ...d, allergens: [] })}
          >
            {al && !al.length ? <span aria-hidden="true">✓ </span> : null}
            None
          </button>
          {ALLERGENS.map((a) => {
            const on = !!al?.includes(a);
            return (
              <button
                key={a}
                type="button"
                className={`chip${on ? ' on' : ''}`}
                aria-pressed={on}
                onClick={() => flip(a)}
              >
                {on ? <span aria-hidden="true">✓ </span> : null}
                {ALLERGEN_NAME[a]}
              </button>
            );
          })}
        </div>
      </div>
      <Seg
        label="How do you log food?"
        wrap
        items={[
          { v: 'meals', l: 'Tick off meals' },
          { v: 'mfp', l: 'MyFitnessPal' },
        ]}
        value={d.food}
        onPick={(v: 'meals' | 'mfp') => set({ ...d, food: v })}
      />
      <Seg
        label="Daily targets"
        wrap
        items={[
          { v: 'calc', l: 'Work them out' },
          { v: 'own', l: 'I know my numbers' },
          { v: 'none', l: 'No targets' },
        ]}
        value={d.targets}
        onPick={(v: 'calc' | 'own' | 'none') => set({ ...d, targets: v })}
      />
      {d.targets === 'own' ? (
        <div className="grid2">
          <Num
            label="Calories"
            value={d.kcal ?? 0}
            blank
            onChange={(v) => set({ ...d, kcal: Math.round(v) })}
            max={20000}
            invalid={kcalCheck(d.kcal ?? 0, cfg().settings.sex) === 'stop' && (d.kcal ?? 0) >= 100}
            describedBy="fl-kcal-floor"
          />
          <Num
            label="Protein (g)"
            value={d.protein ?? 0}
            blank
            onChange={(v) => set({ ...d, protein: Math.round(v) })}
            max={1000}
          />
        </div>
      ) : null}
      {d.targets === 'own' && d.kcal ? (
        <KcalAsk kcal={d.kcal} ok={d.kcalOk} onOk={(n) => set({ ...d, kcalOk: n })} id="fl-kcal-floor" />
      ) : null}
      {d.targets === 'calc' ? (
        <>
          {/* Born comes from About you (17 Dec); asked here only for a plan made before it was asked. */}
          {cfg().settings.born ? null : (
            <BornField
              label="Born"
              value={d.born ?? ''}
              onChange={(v) => set({ ...d, born: v, age: ageFrom(v, today()) })}
            />
          )}
          <BodyUnits d={d} set={set} />
          {/* Activity in two parts (17 Dec): the research's activity levels, not the old multipliers. */}
          <Seg
            label="Your day, mostly"
            wrap
            items={(Object.keys(DAY) as DayKind[]).map((v) => ({ v, l: DAY[v].l }))}
            value={d.day}
            onPick={(v) => set({ ...d, day: v })}
          />
          <Seg
            label="Exercise sessions a week"
            wrap
            items={SESSIONS.map((x) => ({ v: x.v as Sessions, l: x.l }))}
            value={d.sessions}
            onPick={(v) => set({ ...d, sessions: v })}
          />
          <Seg
            label="Your aim"
            wrap
            items={(Object.keys(AIM) as Aim[]).map((v) => ({ v, l: AIM[v].l }))}
            value={d.aim}
            onPick={(v) => set({ ...d, aim: v, pace: null })}
          />
          {paceItems(d.aim).length ? (
            <Seg
              label="How fast?"
              wrap
              items={paceItems(d.aim)}
              value={d.pace ?? null}
              onPick={(v) => set({ ...d, pace: v })}
            />
          ) : null}
          {r && d.aim ? (
            <CalcResult r={r} b={{ aim: d.aim, lifts: F.liftsNow(), age: d.age ?? 0, weight: d.weight ?? 0 }} kcal />
          ) : null}
          <KeepSwitch on={d.keep !== false} flip={() => set({ ...d, keep: d.keep === false })} />
        </>
      ) : null}
      {/* Weigh-ins (16 Dec): how often, nothing picked; once a week asks for the day, Saturday first. */}
      <WeighInChoice
        title="How often do you want to weigh in?"
        freq={d.weigh ?? null}
        days={d.weighDays ?? []}
        onPick={(days, f) => set({ ...d, weigh: f, weighDays: days })}
      />
    </>
  );
}

function StudyStep({ d, set }: { d: F.StudyDraft; set: (d: F.StudyDraft) => void }): ReactNode {
  return (
    <>
      <Input
        label="What are you studying for?"
        value={d.name}
        onChange={(v) => set({ ...d, name: v })}
        placeholder="e.g. Course A"
        max={MAX_NAME}
      />
      <Seg
        label="Target"
        items={[
          { v: 'daily', l: 'Daily' },
          { v: 'weekly', l: 'Weekly' },
        ]}
        value={d.target}
        onPick={(v: 'daily' | 'weekly') => set({ ...d, target: v })}
      />
      {d.target === 'weekly' ? (
        <Duration
          label="a week"
          mins={d.hours ? Math.round(d.hours * 60) : 0}
          maxH={168}
          onChange={(m) => set({ ...d, hours: m / 60 })}
        />
      ) : null}
      {d.target === 'daily' ? (
        <>
          <Duration label="a study day" mins={d.mins ?? 0} maxH={24} onChange={(m) => set({ ...d, mins: m })} />
          <DayPicker label="Days you study" value={d.days} onChange={(v) => set({ ...d, days: v })} />
        </>
      ) : null}
      <Part title="Exam (optional)">
        <div className="fieldstack">
          <Input
            label="Exam name"
            value={d.examName}
            onChange={(v) => set({ ...d, examName: v })}
            placeholder="e.g. Part A"
            max={MAX_NAME}
          />
          <DateField
            label="Exam date"
            value={d.exam}
            onChange={(v) => set({ ...d, exam: v })}
            optional
            {...dateLimits('exam', d.exam)}
          />
        </div>
      </Part>
    </>
  );
}

function WeekStep({ d, set }: { d: F.WeekDraft; set: (d: F.WeekDraft) => void }): ReactNode {
  const gym = cfg().settings.track.train;
  return (
    <>
      <TimeChips
        label="Wake up"
        times={['06:00', '06:30', '07:00', '07:30', '08:00']}
        value={d.wake}
        onPick={(v) => set({ ...d, wake: v })}
      />
      <TimeChips
        label="Go to bed"
        times={['22:00', '22:30', '23:00', '23:30', '00:00']}
        value={d.bed}
        onPick={(v) => set({ ...d, bed: v })}
      />
      <Seg
        label="Do you work set hours?"
        items={[
          { v: 'yes', l: 'Yes' },
          { v: 'no', l: 'No' },
        ]}
        value={d.works === null ? null : d.works ? 'yes' : 'no'}
        onPick={(v) => set({ ...d, works: v === 'yes' })}
      />
      {d.works ? <WorkEditor w={d.work} set={(w) => set({ ...d, work: w })} idp="fl-wk" /> : null}
      {gym ? (
        <>
          <DayPicker
            label="Days you could go to the gym"
            value={d.gymDays}
            onChange={(v) => set({ ...d, gymDays: v })}
          />
          <TimeChips
            label="Gym time"
            times={['07:00', '12:30', '17:30', '18:00', '19:00']}
            value={d.gymTime}
            onPick={(v) => set({ ...d, gymTime: v })}
          />
          <Seg
            label="Session length"
            items={[45, 60, 75, 90].map((v) => ({ v, l: `${v} min` }))}
            value={d.gymMins}
            onPick={(v) => set({ ...d, gymMins: v })}
          />
        </>
      ) : null}
    </>
  );
}

/** One area's screen: its questions, what is missing, Next, and "Don't plan {area}". */
function AreaStep({ area }: { area: SetupArea }): ReactNode {
  const [d, setD] = useState(() => F.draftOf(area)),
    [err, setErr] = useState<string | null>(null),
    [tries, setTries] = useState(0),
    all = F.flowAreas(),
    i = all.indexOf(area),
    lastArea = i === all.length - 1,
    back = F.backFrom(area),
    set = (x: typeof d): void => {
      setErr(null);
      setD(x);
      F.keepDraft(area, x as never);
    };
  return (
    <section className="card about flowstep" aria-labelledby="fl-h">
      <div className="flowtop">
        {back ? (
          <button
            type="button"
            className="iconbtn"
            aria-label={`Back to ${NAME[back]}`}
            onClick={() => F.openArea(back)}
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
        ) : null}
        <h1 id="fl-h" tabIndex={-1}>
          {NAME[area]}
        </h1>
      </div>
      <div className="flowbar" aria-hidden="true">
        {all.map((a, j) => (
          <i key={a} className={j <= i ? 'on' : ''} />
        ))}
      </div>
      {area === 'exercise' ? <ExerciseStep d={d as F.ExDraft} set={set as never} /> : null}
      {area === 'diet' ? <DietStep d={d as F.DietDraft} set={set as never} /> : null}
      {area === 'study' ? <StudyStep d={d as F.StudyDraft} set={set as never} /> : null}
      {area === 'planner' ? <WeekStep d={d as F.WeekDraft} set={set as never} /> : null}
      {err ? (
        <p className="err" role="alert" key={tries}>
          {err}
        </p>
      ) : null}
      <button
        type="button"
        className="btn"
        aria-disabled={!!F.problemOf(area, d)}
        onClick={() => {
          setTries((n) => n + 1);
          setErr(F.saveArea(area, d));
        }}
      >
        {lastArea ? 'See my plan' : 'Next'}
      </button>
      {F.canDrop() ? (
        <button type="button" className="btn text sm self-center" onClick={() => F.dropArea(area)}>
          Don’t plan {NAME[area]}
        </button>
      ) : null}
    </section>
  );
}

/** What an area was set up with, in a line, for the last look. */
function summary(area: SetupArea): string {
  const s = cfg().settings;
  if (area === 'exercise') {
    const id = exerciseOf(cfg()).plan?.split?.id;
    return `${s.lifts} ${s.lifts === 1 ? 'workout' : 'workouts'} a week · ${id && id !== 'own' ? SPLITS[id].name : 'Your own'}`;
  }
  if (area === 'diet') {
    // A target under the floor is kept but not in use (calorie floors, 17 Dec), so it isn't shown as one.
    const kcal = kcalInUse(s.kcal, s.sex);
    return `${dietLabel(s.diet ?? 'any')} · ${kcal || s.protein ? `${kcal ? `${kcal.toLocaleString('en-GB')} kcal · ` : ''}${s.protein} g protein` : 'No targets'}`;
  }
  if (area === 'study') {
    const p = studyPlans()[0];
    const hm = p ? `${Math.floor(p.week / 60)} h${p.week % 60 ? ` ${p.week % 60}` : ''}` : '';
    return p ? `${p.name} · ${p.target === 'daily' ? 'Daily' : `${hm} a week`}` : '';
  }
  return 'Wake-up, bedtime, work and gym';
}

/** The last look: the week the answers made, a row per area that opens it again, then Today. */
function LastLook(): ReactNode {
  const ws = wkStart(today());
  return (
    <section className="card about flowstep" aria-labelledby="fl-h">
      <h1 id="fl-h" tabIndex={-1}>
        Your plan
      </h1>
      {F.flowAreas().includes('planner') ? <WeekGrid schedule={withWork(cfg().schedule, workNow(cfg()), ws)} /> : null}
      <div className="list group">
        {F.flowAreas().map((a) => (
          <button key={a} type="button" className="row rowb" onClick={() => F.openArea(a)}>
            <span className="lbl">
              <span className="what">{NAME[a]}</span>
              <small>{summary(a)}</small>
            </span>
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
        ))}
      </div>
      <button type="button" className="btn" onClick={F.finishFlow}>
        Go to Today
      </button>
    </section>
  );
}

/** The flow's screen: the area to set up, or the last look. */
export function SetupFlow({ view }: { view: SetupArea | 'last' }): ReactNode {
  // A new screen: back to the top, with the focus on its heading so a screen reader starts there.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on each new screen, though it does not read it
  useEffect(() => {
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>('#fl-h')?.focus({ preventScroll: true });
  }, [view]);
  return (
    <main id="app" className="onboard">
      {view === 'last' ? <LastLook /> : <AreaStep key={view} area={view} />}
    </main>
  );
}

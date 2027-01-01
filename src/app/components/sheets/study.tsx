// Phase L5 (screens): the study plans' sheets. A plan (its name, shade and DAILY or WEEKLY target), one of its exams,
// "Log time" (study already done, with when it started) and the study timer's "···". Every plan change applies from
// today (the owner's rule: the past never changes), with Undo.
import { loadNotes } from '../../lib/loadnotes.ts';
import { useEffect, useState, type ReactNode } from 'react';
import { addD, DN, earlier, fmtD, hm, today } from '../../../shared/model/dates.ts';
import {
  EXTRA_TIMES,
  isStudyType,
  MAX_EXAMS,
  MAX_PAPER_NAME,
  MAX_SCORE,
  MAX_TOPIC,
  monthOf,
  monthShare,
  STUDY_TYPES,
  type StudyPlan,
  type StudyType,
} from '../../../shared/model/studyplans.ts';

type ExtraTime = (typeof EXTRA_TIMES)[number];
import * as A from '../../lib/actions.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import { dateLimits } from '../../lib/pickers.ts';
import { examsAhead, plansOn, studyPlans } from '../../lib/studyplans.ts';
import { endOf, logStart } from '../../lib/studylog.ts';
import { defaultPlan, fig, logCap, SHADE_NAMES, weekFigureText } from '../../lib/studyview.ts';
import { fail, openSheet, ui } from '../../lib/ui.ts';
import { DateField, ChoiceField, TimeField } from '../pickers.tsx';
import { FormError, Input, RadioGrid, RowBtn } from '../ui.tsx';
import { Trash } from '../icons.tsx';
import { DayPicker, Num, WEEK } from '../../views/onboarding/fields.tsx';
import { SheetPage } from './frame.tsx';
import { timerPick, timerPlan, setTimerPick } from '../StudyTimer.tsx';

/** A choice with its label shown above it, as the boxes have (the control is named by the same words). */
function Field({ label, children }: { label: string; children: ReactNode }): ReactNode {
  return (
    <div className="f">
      <span aria-hidden="true">{label}</span>
      {children}
    </div>
  );
}

/** A switch row inside a sheet. */
function Switch(p: { id: string; t: string; d?: string; on: boolean; flip: () => void }): ReactNode {
  return (
    <button
      type="button"
      className="row rowb"
      role="switch"
      aria-checked={p.on}
      aria-labelledby={`${p.id}-t`}
      aria-describedby={p.d ? `${p.id}-d` : undefined}
      onClick={p.flip}
    >
      <span className="lbl">
        <span className="what" id={`${p.id}-t`}>
          {p.t}
        </span>
        {p.d ? <small id={`${p.id}-d`}>{p.d}</small> : null}
      </span>
      <span className={`switch${p.on ? ' on' : ''}`} aria-hidden="true" />
    </button>
  );
}

/**
 * A study plan: its name, colour and target. DAILY is minutes on chosen days (the same each day, or different each
 * day), with the weekly figure worked out and shown; WEEKLY is hours a week, which the Planner spreads out. Both figures
 * are kept, so switching back finds the old one. An existing plan can be removed from here (days gone by keep it).
 */
export function StudyPlanSheet({ id }: { id: string | null }): ReactNode {
  const plans = studyPlans(),
    was = id ? plans.find((p) => p.id === id) : undefined,
    paused = !!was && (cfg().settings.pausedPlans ?? []).includes(was.id),
    // A new plan, in the first shade not taken, has no target, hours, minutes or days until chosen (fine comb 31 Dec):
    // Add asks for them.
    start: StudyPlan = was ?? {
      id: '',
      name: '',
      shade: [0, 1, 2, 3, 4, 5].find((n) => !plans.some((p) => p.shade === n)) ?? 0,
      target: 'weekly',
      week: 0,
      days: [0, 0, 0, 0, 0, 0, 0],
      exams: [],
    },
    on = start.days.filter((m) => m > 0),
    [name, setName] = useState(start.name),
    [shade, setShade] = useState(start.shade),
    // A monthly target shows as monthly (set-up audit W4), in whole hours, never a weekly share like 4.6166.
    month = was ? monthOf(was, cfg().settings.studyMonth) : null,
    [target, setTarget] = useState<StudyPlan['target'] | 'monthly' | null>(
      was ? (month ? 'monthly' : start.target) : null,
    ),
    shown = month ? month / 60 : Math.round(start.week / 6) / 10,
    [hours, setHours] = useState(shown),
    [each, setEach] = useState(on[0] ?? 0),
    [chosen, setChosen] = useState<number[]>(WEEK.filter((d) => (start.days[d] ?? 0) > 0)),
    // Different minutes on different days: each day's own box.
    [perDay, setPerDay] = useState(on.some((m) => m !== on[0])),
    [days, setDays] = useState<number[]>([...start.days]),
    // A topic typed and not yet added: Save adds it too (review), so it is never lost.
    [topic, setTopic] = useState('');
  if (id && !was)
    return (
      <SheetPage title="Study plan" done>
        <p>That plan has gone.</p>
      </SheetPage>
    );
  const daily = target === 'daily',
    dayMins = perDay ? days : Array.from({ length: 7 }, (_, d) => (chosen.includes(d) ? Math.round(each) : 0)),
    save = (): void => {
      if (!name.trim()) {
        fail('Give the subject a name');
        return;
      }
      const gap = !target
        ? 'Choose Daily, Weekly or Monthly'
        : !daily
          ? hours > 0
            ? ''
            : target === 'monthly'
              ? 'Enter the hours a month'
              : 'Enter the hours a week'
          : perDay
            ? dayMins.some((m) => m > 0)
              ? ''
              : 'Enter the minutes for a day'
            : !(each > 0)
              ? 'Enter the minutes a study day'
              : chosen.length
                ? ''
                : 'Choose the days you study';
      if (gap || !target) {
        fail(gap);
        return;
      }
      // A figure left as it was is saved exactly as it was (the one shown is rounded).
      const mins = hours === shown && was ? (month ?? start.week) : Math.round(hours * 60),
        f = {
          name,
          target: daily ? ('daily' as const) : ('weekly' as const),
          shade,
          ...(daily ? { days: dayMins } : { week: target === 'monthly' ? monthShare(mins) : mins }),
        },
        m = target === 'monthly' ? mins : null;
      if (was && topic.trim()) {
        if (!A.addTopic(was.id, topic)) return;
        setTopic('');
      }
      if (was) A.editStudyPlan(was.id, f, m);
      else A.addStudyPlan(f, m);
    };
  return (
    <SheetPage title={was ? 'Subject' : 'Add a subject'} save={{ l: was ? 'Save' : 'Add', on: save }} size="full">
      <Input label="Subject name" value={name} onChange={setName} placeholder="e.g. Spanish" max={40} />
      <Field label="Colour">
        <RadioGrid
          label="Colour"
          items={SHADE_NAMES.map((l, v) => ({ v, l }))}
          value={shade}
          onPick={setShade}
          className="chips shades"
          wrap
        />
      </Field>
      <Field label="Target">
        <RadioGrid
          label="Target"
          items={[
            { v: 'daily', l: 'Daily' },
            { v: 'weekly', l: 'Weekly' },
            { v: 'monthly', l: 'Monthly' },
          ]}
          value={target}
          onPick={(v: 'daily' | 'weekly' | 'monthly') => setTarget(v)}
        />
      </Field>
      {daily ? (
        <>
          {perDay ? (
            <div className="perday">
              {WEEK.map((d) => (
                <Num
                  key={d}
                  label={DN[d] ?? ''}
                  value={days[d] ?? 0}
                  max={1440}
                  onChange={(v) => setDays((o) => o.map((m, i) => (i === d ? Math.round(v) : m)))}
                />
              ))}
            </div>
          ) : (
            <>
              <Num label="Minutes a study day" value={each} onChange={setEach} max={1440} blank />
              <DayPicker label="Days you study" value={chosen} onChange={setChosen} />
            </>
          )}
          <Switch
            id="sp-perday"
            t="Different minutes each day"
            on={perDay}
            flip={() => {
              // The boxes start from what the simple form says, and back again.
              if (!perDay) setDays(dayMins);
              else {
                const set = days.filter((m) => m > 0);
                setEach(set[0] ?? each);
                setChosen(WEEK.filter((d) => (days[d] ?? 0) > 0));
              }
              setPerDay(!perDay);
            }}
          />
          <small className="num">{weekFigureText(dayMins)}</small>
        </>
      ) : // Neither figure until Daily or Weekly is chosen (31 Dec).
      target === 'weekly' ? (
        <Num label="Hours a week" value={hours} onChange={setHours} step="0.5" max={168} blank />
      ) : target === 'monthly' ? (
        <Num label="Hours a month" value={hours} onChange={setHours} step="0.5" max={200} blank />
      ) : null}
      {/* Ranked list 5 (17 Dec): facts about the load, never a block; the plan saves whatever they say. */}
      <div className="loadnotes" aria-live="polite">
        {loadNotes({
          planId: was?.id ?? null,
          weekMins: daily
            ? dayMins.reduce((n, m) => n + m, 0)
            : target === 'monthly'
              ? monthShare(Math.round(hours * 60))
              : Math.round(hours * 60),
          dayMins: daily ? dayMins : null,
        }).map((n, i) => (
          // Keyed by place, so a note survives typing; read out through the one polite region around them (review).
          <p key={i} className={`callout${n.k === 'warn' ? ' warn' : ''}`}>
            {n.text}
          </p>
        ))}
      </div>
      {was ? <TopicsField planId={was.id} name={topic} setName={setTopic} /> : null}
      {was ? (
        <>
          {/* Ranked list 7 (17 Dec): a pause in place of removing it; its exams and history stay. */}
          <button type="button" className="btn tonal self-start" onClick={() => A.pauseStudyPlan(was.id, !paused)}>
            {paused ? 'Pick this subject up again' : 'Pause this subject'}
          </button>
          {paused ? null : (
            <small>No target, pace or reminders while it’s paused. Its exams and history are kept.</small>
          )}
          <button type="button" className="btn text bad self-start" onClick={() => A.removeStudyPlan(was.id)}>
            Remove this subject
          </button>
        </>
      ) : null}
    </SheetPage>
  );
}

/** A plan's topics (study round two, AR 44): added here at once, removed with Undo. A session can name one, and the
 *  plan card says when each is next up for review. */
function TopicsField(p: { planId: string; name: string; setName: (v: string) => void }): ReactNode {
  const { planId, name, setName } = p,
    list = cfg().settings.topics?.[planId] ?? [];
  return (
    <div className="f topics" role="group" aria-labelledby="sp-topics">
      <span id="sp-topics">Topics</span>
      {list.length ? (
        // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
        <ul className="rows group" role="list">
          {list.map((x) => (
            <li key={x} className="row">
              <span className="lbl">
                <span className="what">{x}</span>
              </span>
              <button
                type="button"
                className="iconbtn"
                aria-label={`Remove ${x}`}
                onClick={() => A.removeTopic(planId, x)}
              >
                <Trash />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <Input label="New topic" value={name} onChange={setName} placeholder="e.g. Topic A" max={MAX_TOPIC} />
      <FormError at="topic-t" />
      <button
        type="button"
        className="btn sm tonal self-start"
        onClick={() => {
          if (A.addTopic(planId, name)) setName('');
        }}
      >
        Add
      </button>
    </div>
  );
}

/** Which plan and exam the old exam sheet's address means (and Study tips' "Plan with extra time"): the exam that
 *  matters today, or a new one. */
export function examNow(): { plan: string | null; id: string | null } {
  const next = examsAhead(today())[0];
  return next ? { plan: next.plan.id, id: next.exam.id } : { plan: null, id: null };
}

/**
 * One exam of a study plan: its name (optional: an unnamed exam goes by its plan's name) and date. A new exam picks its
 * plan when there are several. Clearing the date of an exam, or Remove, takes it away.
 */
export function StudyExamSheet(
  p: { plan: string | null; id: string | null; date?: true; hours?: true } | { legacy: true },
): ReactNode {
  const at = 'legacy' in p ? examNow() : p,
    plans = studyPlans(),
    [planId, setPlan] = useState(at.plan ?? plans[0]?.id ?? ''),
    plan = plans.find((x) => x.id === planId),
    was = at.id ? plan?.exams.find((e) => e.id === at.id) : undefined,
    [name, setName] = useState(was?.name ?? ''),
    [date, setDate] = useState(was?.date ?? ''),
    // Study round two: hours needed (empty: Not sure) and "Plan with extra time" (0: none).
    pace = was ? cfg().settings.examPace?.[planId]?.[was.id] : undefined,
    [hours, setHours] = useState(pace?.h ? String(pace.h) : ''),
    [extra, setExtra] = useState<0 | ExtraTime>(pace?.x ?? 0),
    focusHours = 'hours' in p && !!p.hours;
  // Study tips' "Plan with extra time": Hours needed takes the focus once the sheet has taken it (a frame later).
  useEffect(() => {
    if (!focusHours) return undefined;
    const t = requestAnimationFrame(() => document.getElementById('exam-hours')?.focus());
    return () => cancelAnimationFrame(t);
  }, [focusHours]);
  if (!plans.length)
    return (
      <SheetPage title="Exam" done>
        <p>Add a subject first: each exam belongs to one.</p>
        <button type="button" className="btn tonal self-start" onClick={() => openSheet({ k: 'studyPlan', id: null })}>
          Add a subject
        </button>
      </SheetPage>
    );
  if (at.id && !was)
    return (
      <SheetPage title="Exam" done>
        <p>That exam has gone.</p>
      </SheetPage>
    );
  const full = !was && !!plan && plan.exams.length >= MAX_EXAMS,
    save = (): void => {
      if (was && !date) A.removeStudyExam(planId, was.id);
      else if (!date) fail('Pick a date');
      else {
        const h = Math.round(Number(hours));
        A.saveStudyExam(planId, name, date, was?.id, h >= 1 ? { h, ...(extra ? { x: extra } : {}) } : {});
      }
    },
    hasHours = Math.round(Number(hours)) >= 1,
    limits = dateLimits('exam', date);
  return (
    <SheetPage title={was ? 'Exam' : 'Add an exam'} save={{ l: 'Save', on: save, off: full }}>
      {!was && plans.length > 1 ? (
        <ChoiceField
          label="Plan"
          value={planId}
          items={plans.map((x) => ({ v: x.id, l: x.name }))}
          onChange={(v) => setPlan(v)}
        />
      ) : null}
      <Input label="Exam name" value={name} onChange={setName} max={40} placeholder="e.g. Part A" />
      <DateField
        label="Exam date"
        value={date}
        onChange={setDate}
        optional
        {...limits}
        // An exam gone by can still be corrected or removed: its own date stays pickable.
        min={date ? earlier(limits.min, date) : limits.min}
        // Study's "A later sitting" opens straight on the date.
        startOpen={'date' in p && !!p.date}
      />
      {full ? <small>Up to {MAX_EXAMS} exams a plan.</small> : null}
      {name.trim() ? null : <small>Left without a name, it goes by the plan’s.</small>}
      <Input
        id="exam-hours"
        label="Hours needed"
        type="number"
        mode="numeric"
        step="1"
        value={hours}
        onChange={setHours}
        placeholder="Not sure"
      />
      {hasHours ? (
        <Field label="Plan with extra time">
          <RadioGrid
            label="Plan with extra time"
            items={[{ v: 0, l: 'None' }, ...EXTRA_TIMES.map((v) => ({ v, l: `+${v}%` }))]}
            value={extra}
            onPick={(v: 0 | ExtraTime) => setExtra(v)}
          />
        </Field>
      ) : null}
      {was ? (
        <button type="button" className="btn text bad self-start" onClick={() => A.removeStudyExam(planId, was.id)}>
          Remove this exam
        </button>
      ) : null}
    </SheetPage>
  );
}
/** The old exam sheet's address (Targets and dates, Goals): the exam that matters today. */
export const OldExamSheet = (): ReactNode => <StudyExamSheet legacy />;

/**
 * "Log time": study already done on the day shown. The plan, the minutes, and when it started (now less the minutes
 * by default, never before midnight). Today it can't end after now, so the minutes are capped at the time since
 * midnight. It attaches to a planned block of its plan that it overlaps (adding to it), or shows as its own row.
 */
export function LogTimeSheet(): ReactNode {
  const d = ui.date,
    t = today(),
    // The plans of the day being logged: a day gone by offers the plans it had.
    plans = plansOn(d),
    subjects = cfg().settings.subjects,
    cap = logCap(d, Date.now(), t),
    [planId, setPlan] = useState(() => (d === t ? defaultPlan(t) : (plans[0]?.id ?? ''))),
    // No minutes chosen to start with (fine comb 31 Dec, L4): Log asks for them.
    [m, setM] = useState(''),
    [start, setStart] = useState<string | null>(null),
    [sub, setSub] = useState(''),
    [ty, setTy] = useState<StudyType | ''>(''),
    [tp, setTp] = useState('');
  const topics = cfg().settings.topics?.[planId] ?? [],
    mins = Math.round(Number(m)),
    ok = Number.isFinite(mins) && mins >= 1,
    // The start follows the minutes until it is changed by hand.
    from = start ?? logStart(Date.now(), ok ? mins : 0),
    // Typed past the cap: the most there is, said beside the box.
    over = ok && mins > cap;
  if (d > t || cap < 1)
    return (
      <SheetPage title="Log study time" done>
        <p>{d > t ? 'Study can be logged once it is done.' : 'Nothing to log yet today: it has only just begun.'}</p>
      </SheetPage>
    );
  return (
    <SheetPage
      title={d === t ? 'Log study time' : `Log study for ${fmtD(d)}`}
      save={{
        l: 'Log',
        on: () => {
          if (!ok) {
            fail('Choose how long you studied.');
            return;
          }
          A.logStudy(mins, from, planId || undefined, sub || undefined, {
            ...(ty ? { ty } : {}),
            ...(tp && topics.includes(tp) ? { tp } : {}),
          });
        },
        off: over,
      }}
    >
      {plans.length > 1 ? (
        <ChoiceField
          label="Plan"
          value={planId}
          items={plans.map((x) => ({ v: x.id, l: x.name }))}
          onChange={(v) => setPlan(v)}
        />
      ) : null}
      <Field label="Minutes studied">
        <RadioGrid
          label="Minutes studied"
          items={[15, 30, 45, 60, 90].map((v) => ({ v, l: hm(v), off: v > cap }))}
          value={[15, 30, 45, 60, 90].includes(mins) ? mins : null}
          onPick={(v) => setM(String(v))}
          wrap
        />
      </Field>
      <Input label="Minutes" type="number" mode="numeric" step="1" value={m} onChange={setM} />
      {over ? (
        <p className="err" role="alert">
          {d === t ? `Up to ${fig(cap)} today: that is the time since midnight.` : 'Up to 24 hours.'}
        </p>
      ) : null}
      <TimeField label="Started at" value={from} onChange={setStart} />
      {ok && !over ? <p className="logends num">Ends {endOf(from, mins)}</p> : null}
      {subjects.length ? (
        <ChoiceField
          label="Subject"
          value={subjects.includes(sub) ? sub : ''}
          items={[{ v: '', l: 'No subject' }, ...subjects.map((x) => ({ v: x, l: x }))]}
          onChange={setSub}
        />
      ) : null}
      <TypeField value={ty} onChange={setTy} />
      <TopicField topics={topics} value={tp} onChange={setTp} />
    </SheetPage>
  );
}

/** What kind of study a session is (study round two, AR 46): optional, counted only in the weekly check. */
function TypeField({ value, onChange }: { value: StudyType | ''; onChange: (v: StudyType | '') => void }): ReactNode {
  return (
    <ChoiceField
      label="Type"
      value={value}
      items={[{ v: '', l: 'No type' }, ...STUDY_TYPES]}
      onChange={(v) => onChange(isStudyType(v) ? v : '')}
    />
  );
}

/** Which of the plan's topics a session was on (study round two): shown once the plan has topics. */
function TopicField(p: { topics: readonly string[]; value: string; onChange: (v: string) => void }): ReactNode {
  if (!p.topics.length) return null;
  return (
    <ChoiceField
      label="Topic"
      value={p.topics.includes(p.value) ? p.value : ''}
      items={[{ v: '', l: 'No topic' }, ...p.topics.map((x) => ({ v: x, l: x }))]}
      onChange={p.onChange}
    />
  );
}

/** The study timer's "···": the subject the next session is for, and logging time done without the timer. */
export function StudyMenuSheet(): ReactNode {
  const subjects = cfg().settings.subjects,
    sub = timerPick.sub;
  return (
    <SheetPage title="Study timer" done>
      <ChoiceField
        label="Subject"
        value={sub !== null && subjects.includes(sub) ? sub : ''}
        items={[{ v: '', l: 'No subject' }, ...subjects.map((x) => ({ v: x, l: x }))]}
        onChange={(v) => setTimerPick({ sub: v })}
      />
      <TypeField value={timerPick.ty ?? ''} onChange={(v) => setTimerPick({ ty: v || null })} />
      <TopicField
        topics={cfg().settings.topics?.[timerPlan()] ?? []}
        value={timerPick.tp ?? ''}
        onChange={(v) => setTimerPick({ tp: v || null })}
      />
      <div className="list">
        <RowBtn
          title="Add a subject"
          chevron
          haspopup
          onClick={() => openSheet({ k: 'subject' })}
          meta="To tag your sessions"
        />
        <RowBtn
          title="Log time"
          meta="Study done without the timer"
          chevron
          haspopup
          onClick={() => openSheet({ k: 'logStudy' })}
        />
        <RowBtn
          title="Log a practice paper"
          chevron
          haspopup
          onClick={() => openSheet({ k: 'paper', day: null, id: null })}
        />
      </div>
    </SheetPage>
  );
}

/** A practice paper (study round two, AR 45): its name, the day it was done and its score as written, all in a plain
 *  log. A new one (`id` null) is for today unless another day is picked. */
export function PaperSheet({ day, id }: { day: string | null; id: string | null }): ReactNode {
  const t = today(),
    was = day && id ? (readDay(day).pp ?? []).find((x) => x.id === id) : undefined,
    [n, setN] = useState(was?.n ?? ''),
    [d, setD] = useState(day ?? t),
    [sc, setSc] = useState(was?.sc ?? '');
  if (id && !was)
    return (
      <SheetPage title="Practice paper" done>
        <p>That paper has gone.</p>
      </SheetPage>
    );
  const at = was && day && id ? { day, id } : undefined;
  return (
    <SheetPage
      title={was ? 'Practice paper' : 'Log a practice paper'}
      save={{ l: was ? 'Save' : 'Log', on: () => A.savePaper({ n, d, sc }, at) }}
    >
      <Input label="Paper" value={n} onChange={setN} max={MAX_PAPER_NAME} placeholder="e.g. 2024 Paper 1" />
      <DateField label="Date" value={d} onChange={setD} max={t} min={earlier(addD(t, -730), d)} />
      <Input label="Score" value={sc} onChange={setSc} max={MAX_SCORE} placeholder="e.g. 62/80" />
      {at ? (
        <button type="button" className="btn text bad self-start" onClick={() => A.removePaper(at.day, at.id)}>
          Remove this paper
        </button>
      ) : null}
    </SheetPage>
  );
}

// The set-up flow's Study step (split from Flow.tsx, 20 Dec): subjects as a list, each opened in its sheet.
import { Seg, WeekendTime } from './parts.tsx';
import { loadNotes } from '../../lib/loadnotes.ts';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { MAX_NAME } from '../../../shared/model/validate.ts';
import * as F from '../../lib/flow.ts';
import { dateLimits } from '../../lib/pickers.ts';
import { Input } from '../../components/ui.tsx';
import { DateField, DurationField, durText, TimeField, usePageSheet } from '../../components/pickers.tsx';
import { closeSheet, openSheet } from '../../lib/ui.ts';
import { MAX_PLANS, monthShare } from '../../../shared/model/studyplans.ts';
import { DayPicker } from '../onboarding/fields.tsx';
import { daysWords } from '../../lib/studyview.ts';

/** The minutes each of a week's or a month's days gets (review nit): "About 1 h on each of those days", or "1 h 25 to
 *  1 h 30 a day" when they differ. */
const shareWords = ([lo, hi]: [number, number]): string =>
  lo === hi ? `About ${durText(lo)} on each of those days.` : `${durText(lo)} to ${durText(hi)} a day.`;
/** A study target in words, as Study and Your first week say it (review 4): "1 h on Sat, Sun", "30 min every day",
 *  "3 h a week", "12 h a month". */
const subjectLine = (x: F.SubjectDraft): string =>
  !x.target || x.mins <= 0
    ? 'Not finished'
    : !x.days.length
      ? 'No study days yet'
      : x.target === 'daily'
        ? `${durText(x.mins)} ${daysWords(x.days)}`
        : `${durText(x.mins)} ${x.target === 'weekly' ? 'a week' : 'a month'}, ${daysWords(x.days)}`;
const PRESETS: { v: F.DayPreset; l: string }[] = [
  { v: 'every', l: 'Every day' },
  { v: 'weekdays', l: 'Weekdays' },
  { v: 'weekends', l: 'Weekends' },
  { v: 'custom', l: 'Custom' },
];

/** One subject's editor in its sheet (owner, 18 Dec): what it is, a target by day, week or month on the hours and
 *  minutes wheels, the days (daily), and an exam date if there is one. Held until Done (`pick`). */
function SubjectEditor(p: {
  start: F.SubjectDraft;
  pick: { current: F.SubjectDraft };
  err: { current: (e: string) => void };
}): ReactNode {
  const [x, setX] = useState(p.start),
    [err, setErr] = useState<string | null>(null),
    put = (y: F.SubjectDraft): void => {
      setErr(null);
      setX(y);
    };
  p.pick.current = x;
  p.err.current = setErr;
  const per = x.target === 'daily' ? 'a day' : x.target === 'monthly' ? 'a month' : 'a week';
  return (
    <div className="subjed">
      <Input
        label="What are you studying?"
        value={x.name}
        onChange={(v) => put({ ...x, name: v })}
        placeholder="e.g. AWS certification"
        max={MAX_NAME}
      />
      <Seg
        label="Target"
        items={[
          { v: 'daily', l: 'Day' },
          { v: 'weekly', l: 'Week' },
          { v: 'monthly', l: 'Month' },
        ]}
        value={x.target}
        // A new target asks the time again: "1 h a day" must not become "1 h a month" unseen (review).
        onPick={(v: 'daily' | 'weekly' | 'monthly') => put({ ...x, target: v, mins: v === x.target ? x.mins : 0 })}
      />
      {x.target ? (
        <DurationField
          label={`Time ${per}`}
          mins={x.mins}
          maxH={x.target === 'daily' ? 24 : x.target === 'weekly' ? 168 : 200}
          start={x.target === 'daily' ? 60 : x.target === 'weekly' ? 180 : 600}
          onChange={(m) => put({ ...x, mins: m })}
        />
      ) : null}
      {x.target === 'monthly' && x.mins > 0 ? (
        <small className="fhelp">Planned as about {durText(monthShare(x.mins))} a week.</small>
      ) : null}
      {/* The days, for every target (set-up audit C12): a week or a month is shared out over them. */}
      {x.target ? (
        <>
          <Seg
            label="Days you study"
            wrap
            // A week or a month can go on any day (set-up audit C12): shared out over all seven.
            // "All days" (re-check nit): it ticks all seven, the week shared out over them.
            items={x.target === 'daily' ? PRESETS : PRESETS.map((p) => (p.v === 'every' ? { ...p, l: 'All days' } : p))}
            value={x.preset}
            onPick={(v: F.DayPreset) => put({ ...x, preset: v, days: v === 'custom' ? x.days : F.PRESET_DAYS[v] })}
          />
          {x.preset === 'custom' ? (
            <DayPicker
              label="Which days"
              value={x.days}
              onChange={(v) => put({ ...x, days: v })}
              all={x.target === 'daily' ? 'Every day' : 'All days'}
            />
          ) : null}
          {x.target !== 'daily' && x.mins > 0 && x.days.length ? (
            <small className="fhelp">{shareWords(F.shareRange(x))}</small>
          ) : null}
        </>
      ) : null}
      <DateField
        label="Exam date (optional)"
        value={x.exam}
        onChange={(v) => put({ ...x, exam: v, ...(v ? {} : { until: null }) })}
        optional
        {...dateLimits('exam', x.exam)}
      />
      {/* With an exam (set-up audit C13): stop at it, or keep going; nothing picked. */}
      {x.exam ? (
        <Seg
          label="After the exam"
          items={[
            { v: 'exam', l: 'Stop at the exam' },
            { v: 'on', l: 'Keep going' },
          ]}
          value={x.until ?? null}
          onPick={(v: 'exam' | 'on') => put({ ...x, until: v })}
        />
      ) : null}
      {err ? (
        <p className="err" role="alert">
          {err}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Study (owner, 18 Dec: the recommended mockup): what you are studying, as a list. Each subject is a row with its
 * target ("1 h a day"); "Add a subject" and a tap on a row open its sheet. Up to MAX_PLANS.
 */
/** Common study times, one tap each (set-up audit F10). */
const STUDY_TIMES = ['09:00', '18:00', '19:00', '20:00'] as const;
export function StudyStep({ d, set }: { d: F.StudyDraft; set: (d: F.StudyDraft) => void }): ReactNode {
  const id = useId(),
    hintId = useId(),
    [at, setAt] = useState<number>(-1),
    // Each opening of the sheet: its editor is drawn once per opening, so nothing typed is lost while it is open.
    [opened, setOpened] = useState(0),
    pick = useRef<F.SubjectDraft>(F.subjectDraft()),
    err = useRef<(e: string) => void>(() => {}),
    // The subject just removed, for Undo (set-up audit M11).
    [gone, setGone] = useState<{ x: F.SubjectDraft; i: number; d: F.StudyDraft } | null>(null),
    editing = at >= 0 ? (d.subjects[at] ?? F.subjectDraft()) : F.subjectDraft(),
    isNew = at >= d.subjects.length;
  const done = (): void => {
    const x = pick.current,
      problem = F.subjectProblem(x);
    if (problem) {
      err.current(problem);
      return;
    }
    const subjects = [...d.subjects];
    subjects[at] = { ...x, name: x.name.trim() };
    set({ ...d, subjects });
    closeSheet();
  };
  usePageSheet(id, {
    title: isNew ? 'New subject' : editing.name || 'Subject',
    body: <SubjectEditor key={opened} start={editing} pick={pick} err={err} />,
    set: done,
    setLabel: isNew ? 'Add' : 'Done',
  });
  // The sheet opens once the subject is set, so it draws that subject (its title and fields), not the one before.
  useEffect(() => {
    if (opened) openSheet({ k: 'pick', id });
  }, [opened, id]);
  const open = (i: number): void => {
    setAt(i);
    pick.current = d.subjects[i] ?? F.subjectDraft();
    setOpened((n) => n + 1);
  };
  const weekMins = d.subjects.reduce(
    (n, x) =>
      n +
      (x.target === 'daily'
        ? x.mins * x.days.length
        : x.target === 'monthly'
          ? monthShare(x.mins)
          : x.target === 'weekly'
            ? x.mins
            : 0),
    0,
  );
  return (
    <>
      <div className="fsec">
        <div className="list group" data-q="subjects">
          {d.subjects.map((x, i) => (
            <div key={`${x.id ?? 'n'}${i}`} className="row subjrow">
              <button type="button" className="rowbtn" aria-haspopup="dialog" onClick={() => open(i)}>
                {/* The time and days under the name, so a long name has the row's width at 320px. */}
                <span className="lbl">
                  <span className="what">{x.name}</span>
                  <small>{subjectLine(x)}</small>
                </span>
              </button>
              <button
                type="button"
                className="iconbtn x"
                aria-label={`Remove ${x.name}`}
                onClick={() => {
                  // The rest of the page stays (set-up audit M11: the study time went with the subject), and Undo
                  // brings it back where it was.
                  setGone({ x, i, d });
                  set({
                    ...d,
                    subjects: d.subjects.filter((_, j) => j !== i),
                    gone: x.id ? [...d.gone, x.id] : d.gone,
                  });
                }}
              >
                ×
              </button>
            </div>
          ))}
          {gone && !d.subjects.includes(gone.x) ? (
            <div className="row subjgone">
              <span className="lbl">
                <span className="what">{gone.x.name} removed</span>
              </span>
              <button
                type="button"
                className="btn text sm"
                onClick={() => {
                  set(gone.d);
                  setGone(null);
                }}
              >
                Undo
              </button>
            </div>
          ) : null}
          {d.subjects.length < MAX_PLANS ? (
            <button
              type="button"
              className="row rowb subjadd"
              aria-haspopup="dialog"
              onClick={() => open(d.subjects.length)}
            >
              <span className="lbl">
                <span className="what accent">+ {d.subjects.length ? 'Add another subject' : 'Add a subject'}</span>
              </span>
            </button>
          ) : null}
        </div>
      </div>
      {/* One time for each study day (26 Dec), always asked (31 Dec); blank is any time that day, and on a gym day
          study goes after the workout. */}
      {F.studyTimeAsked(d) ? (
        <div className="f" data-q="study-time">
          <TimeField
            label={F.studyWeekendOn(d) ? 'Weekday study time (optional)' : 'Study time (optional)'}
            value={d.time ?? ''}
            onChange={(v) => set({ ...d, time: v })}
            optional
            recall
            chips={STUDY_TIMES}
            {...(F.studyTimeLine(d) ? { describedBy: hintId } : {})}
          />
          {F.studyTimeLine(d) ? (
            <small className="fhint" id={hintId}>
              {F.studyTimeLine(d)}
            </small>
          ) : null}
        </div>
      ) : null}
      {/* "Different time at weekends" (31 Dec), as the gym's: only with a study day on a Saturday or Sunday. */}
      {F.studyTimeAsked(d) && F.weekendStudy(d) ? (
        <WeekendTime
          q="study"
          noun="study time"
          value={d.timeWeekend ?? null}
          onChange={(v) => set({ ...d, timeWeekend: v })}
        />
      ) : null}
      {/* Ranked list 5 (17 Dec): the weekly load note, never a block (work comes later, in Your week). */}
      <div className="loadnotes" aria-live="polite">
        {loadNotes({ planId: null, weekMins, dayMins: null, alone: true }).map((n, i) => (
          // Keyed by place, so a note survives typing; read out through the one polite region around them (review).
          <p key={i} className={`callout${n.k === 'warn' ? ' warn' : ''}`}>
            {n.text}
          </p>
        ))}
      </div>
    </>
  );
}
